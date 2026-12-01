import { NextRequest } from "next/server";
import { brandedFlightJson } from "@/lib/brandedFlightApiResponse";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { cancelOrPenalty } from "@/lib/airiqClient";
import type {
	AiriqCancellationRequest,
	AiriqCancellationResponse,
} from "@/types/airiq";
import { isAiriqRestEnabled } from "@/services/airiqRestAuth";
import {
	cancelBookingRest,
	getCancellationChargesRest,
	looksLikeAiriqRestBookingId,
	AiriqRestApiError,
} from "@/lib/airiqRestClient";

export async function POST(req: NextRequest) {
	try {
		const session = await getServerSession(authOptions);
		if (!session?.user) {
			return brandedFlightJson({ error: "Unauthorized" }, { status: 401 });
		}

		const body = await req.json().catch(() => null);
		if (!body || typeof body !== "object") {
			return brandedFlightJson(
				{ error: "Invalid JSON body" },
				{ status: 400 },
			);
		}

		const {
			flag,
			airIqPNR,
			remarks,
			booking_id,
			apiVersion,
			cancelType,
			passengers,
		} = body as {
			flag?: string;
			airIqPNR?: string;
			remarks?: string;
			booking_id?: string;
			apiVersion?: string;
			cancelType?: "CANCELLATION" | "VOID" | "NO_SHOW";
			passengers?: Array<{
				passenger_index: number;
				first_name: string;
				last_name: string;
				journey_indexes: number[];
			}>;
		};

		const normalizedFlag = (flag || "").toString().toUpperCase();
		if (normalizedFlag !== "PENALTY" && normalizedFlag !== "CANCEL") {
			return brandedFlightJson(
				{ error: 'Invalid flag. Expected "PENALTY" or "CANCEL".' },
				{ status: 400 },
			);
		}

		const restBookingId = (
			(typeof booking_id === "string" && booking_id.trim()) ||
			(typeof airIqPNR === "string" && airIqPNR.trim()) ||
			""
		).trim();

		const useRest =
			isAiriqRestEnabled() &&
			(apiVersion === "rest" ||
				Boolean(booking_id?.trim()) ||
				looksLikeAiriqRestBookingId(restBookingId));

		if (useRest) {
			if (!restBookingId) {
				return brandedFlightJson(
					{ error: "booking_id / airIqPNR is required" },
					{ status: 400 },
				);
			}

			const type = cancelType || "CANCELLATION";

			if (normalizedFlag === "PENALTY") {
				try {
					const charges = await getCancellationChargesRest({
						booking_id: restBookingId,
						type,
						passengers,
					});
					const totalCharges = charges.total?.total_charges ?? 0;
					const totalPaid = charges.total?.total_paid ?? 0;
					return brandedFlightJson({
						cancelStatus: "SUCCESS",
						remarks:
							charges.message ||
							(charges.charges_available
								? `Charges ₹${totalCharges}; refund ₹${charges.total?.refund_amount ?? 0}`
								: "Charges unavailable; cancel still allowed"),
						penalityAmount: String(totalCharges),
						totalBookingAmount: String(totalPaid),
						status: {
							ResultCode: "1",
							Error: "",
							SequenceID: restBookingId,
						},
						_airiqRest: true,
						charges,
					});
				} catch (err) {
					if (err instanceof AiriqRestApiError && err.code === 3211) {
						return brandedFlightJson(
							{
								error: err.message,
								code: 3211,
								hint: "Use cancelType VOID for same-day voidable bookings",
								traceId: err.traceId,
							},
							{ status: 409 },
						);
					}
					throw err;
				}
			}

			const cancelled = await cancelBookingRest({
				booking_id: restBookingId,
				type,
				reason: remarks?.trim() || undefined,
				passengers,
			});
			const state = String(cancelled.state || cancelled.status || "").toUpperCase();
			const payload = {
				cancelStatus:
					state === "COMPLETED" || state === "SUCCESS"
						? "SUCCESS"
						: state === "IN_PROGRESS" || state === "PENDING"
							? "PENDING"
							: state || "SUCCESS",
				remarks: cancelled.message || cancelled.state || "",
				penalityAmount: String(cancelled.total_charges ?? ""),
				totalBookingAmount: String(cancelled.refund_amount ?? ""),
				status: {
					ResultCode:
						state === "REJECTED" || state === "FAILED" ? "0" : "1",
					Error: "",
					SequenceID: cancelled.amendment_id || restBookingId,
				},
				_airiqRest: true,
				cancellation: cancelled,
			};

			if (payload.cancelStatus === "PENDING") {
				return brandedFlightJson(payload, { status: 202 });
			}
			if (payload.status.ResultCode === "0") {
				return brandedFlightJson(
					{ error: payload.remarks || "Cancellation failed", ...payload },
					{ status: 400 },
				);
			}
			return brandedFlightJson(payload, { status: 200 });
		}

		if (!airIqPNR || typeof airIqPNR !== "string" || !airIqPNR.trim()) {
			return brandedFlightJson(
				{ error: "airIqPNR is required" },
				{ status: 400 },
			);
		}

		const agentId = process.env.AIRIQ_AGENT_ID;
		const userName = process.env.AIRIQ_USERNAME;
		if (!agentId || !userName) {
			return brandedFlightJson(
				{ error: "Missing AIRiQ credentials" },
				{ status: 500 },
			);
		}

		const cancelRequest: AiriqCancellationRequest = {
			AgentInfo: {
				AgentId: agentId,
				UserName: userName,
				AppType: "API",
				Version: 2.0,
			},
			OnlineInfo: {
				Flag: normalizedFlag,
				AirIqPNR: airIqPNR.trim(),
				...(remarks && remarks.trim()
					? { Remarks: remarks.trim() }
					: {}),
			},
		};

		const response: AiriqCancellationResponse = await cancelOrPenalty(
			cancelRequest,
		);

		const cancelStatus = (response.CancelStatus || "").toUpperCase();
		const resultCode = response.Status?.ResultCode;

		if (cancelStatus === "FAILED" || resultCode === "0") {
			return brandedFlightJson(
				{
					error:
						response.Status?.Error ||
						response.Remarks ||
						"Cancellation request failed",
					resultCode,
					sequenceID: response.Status?.SequenceID,
					cancelStatus: response.CancelStatus,
				},
				{ status: 400 },
			);
		}

		if (
			cancelStatus === "PENDING" ||
			resultCode === "-1" ||
			resultCode === "-2"
		) {
			return brandedFlightJson(
				{
					cancelStatus: response.CancelStatus,
					remarks: response.Remarks,
					penalityAmount: response.PenalityAmount,
					totalBookingAmount: response.TotalBookingAmount,
					status: response.Status,
				},
				{ status: 202 },
			);
		}

		return brandedFlightJson(
			{
				cancelStatus: response.CancelStatus,
				remarks: response.Remarks,
				penalityAmount: response.PenalityAmount,
				totalBookingAmount: response.TotalBookingAmount,
				status: response.Status,
			},
			{ status: 200 },
		);
	} catch (err) {
		const message =
			err instanceof Error
				? err.message
				: "Cancellation request failed. Please try again.";
		const traceId =
			err instanceof AiriqRestApiError ? err.traceId : undefined;
		console.error("AIRiQ Cancellation API Error:", err);
		return brandedFlightJson(
			{ error: message, traceId },
			{ status: err instanceof AiriqRestApiError ? err.status || 500 : 500 },
		);
	}
}
