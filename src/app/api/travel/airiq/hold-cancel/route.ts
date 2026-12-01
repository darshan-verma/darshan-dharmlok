import { NextRequest } from "next/server";
import { brandedFlightJson } from "@/lib/brandedFlightApiResponse";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { holdCancel } from "@/lib/airiqClient";
import type {
	AiriqHoldCancelRequest,
	AiriqHoldCancelResponse,
} from "@/types/airiq";
import { isAiriqRestEnabled } from "@/services/airiqRestAuth";
import {
	looksLikeAiriqRestBookingId,
	releaseHoldRest,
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
				{ status: 400 }
			);
		}

		const { airIqPNR, airlinePNR, booking_id, apiVersion } = body as {
			airIqPNR?: string;
			airlinePNR?: string;
			booking_id?: string;
			apiVersion?: string;
		};

		const trimmedAirIqPNR =
			typeof airIqPNR === "string" ? airIqPNR.trim() : "";
		const trimmedAirlinePNR =
			typeof airlinePNR === "string" ? airlinePNR.trim() : "";
		const restBookingId =
			(typeof booking_id === "string" && booking_id.trim()) ||
			trimmedAirIqPNR;

		// REST bookings store booking_id as airIqPNR; release via /flights/booking/release
		if (
			isAiriqRestEnabled() &&
			(apiVersion === "rest" ||
				Boolean(booking_id?.trim()) ||
				looksLikeAiriqRestBookingId(restBookingId))
		) {
			if (!restBookingId) {
				return brandedFlightJson(
					{ error: "booking_id / airIqPNR is required" },
					{ status: 400 },
				);
			}
			const released = await releaseHoldRest({ booking_id: restBookingId });
			const status = (released.status || "").toUpperCase();
			const payload = {
				cancelStatus:
					status === "PNR_RELEASED" || status === "SUCCESS"
						? "SUCCESS"
						: status,
				remarks: released.status,
				status: {
					ResultCode:
						status === "PNR_RELEASED" || status === "SUCCESS"
							? "1"
							: "0",
					Error: "",
					SequenceID: released.booking_id,
				},
				_airiqRest: true,
				booking: released,
			};
			if (status === "PNR_RELEASED" || status === "SUCCESS") {
				return brandedFlightJson(payload, { status: 200 });
			}
			return brandedFlightJson(payload, { status: 202 });
		}

		if (!trimmedAirIqPNR) {
			return brandedFlightJson(
				{ error: "airIqPNR is required" },
				{ status: 400 }
			);
		}
		if (!trimmedAirlinePNR) {
			return brandedFlightJson(
				{ error: "airlinePNR is required" },
				{ status: 400 }
			);
		}

		const agentId = process.env.AIRIQ_AGENT_ID;
		const userName = process.env.AIRIQ_USERNAME;
		if (!agentId || !userName) {
			return brandedFlightJson(
				{ error: "Missing AIRiQ credentials" },
				{ status: 500 }
			);
		}

		const holdCancelRequest: AiriqHoldCancelRequest = {
			AgentInfo: {
				AgentId: agentId,
				UserName: userName,
				AppType: "API",
				Version: 2.0,
			},
			AirIqPNR: trimmedAirIqPNR,
			AirlinePNR: trimmedAirlinePNR,
		};

		const response: AiriqHoldCancelResponse = await holdCancel(
			holdCancelRequest
		);

		const cancelStatus = (response.CancelStatus || "").toUpperCase();
		const resultCode = response.Status?.ResultCode ?? "";

		const payload = {
			cancelStatus: response.CancelStatus,
			remarks: response.Remarks,
			status: response.Status,
		};

		// Success: CancelStatus SUCCESS or ResultCode "1"
		if (cancelStatus === "SUCCESS" || resultCode === "1") {
			return brandedFlightJson(payload, { status: 200 });
		}

		// Pending / failure: CancelStatus PENDING or ResultCode "0" – return 202 so UI can show message
		if (cancelStatus === "PENDING" || resultCode === "0") {
			return brandedFlightJson(payload, { status: 202 });
		}

		// Other/error
		return brandedFlightJson(
			{
				error:
					response.Status?.Error ||
					response.Remarks ||
					"Hold cancel request failed",
				...payload,
			},
			{ status: 400 }
		);
	} catch (err) {
		const message =
			err instanceof Error
				? err.message
				: "Hold cancel request failed. Please try again.";
		console.error("AIRiQ Hold Cancel API Error:", err);
		return brandedFlightJson({ error: message }, { status: 500 });
	}
}
