import { NextRequest } from "next/server";
import { brandedFlightJson } from "@/lib/brandedFlightApiResponse";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { rescheduleAvail } from "@/lib/airiqClient";
import type {
	AiriqRescheduleAvailRequest,
	AiriqRescheduleAvailResponse,
} from "@/types/airiq";
import { isAiriqRestEnabled } from "@/services/airiqRestAuth";
import {
	looksLikeAiriqRestBookingId,
	reissueSearchRest,
	AiriqRestApiError,
} from "@/lib/airiqRestClient";

function yyyymmddToIso(date: string): string {
	const s = date.trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
	if (/^\d{8}$/.test(s)) {
		return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
	}
	return s;
}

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

		const {
			tripType,
			availInfo,
			airIqPNR,
			remarks,
			booking_id,
			journey_index,
			passengers,
		} = body as {
			tripType?: string;
			availInfo?: Array<{
				departureStation?: string;
				arrivalStation?: string;
				flightDate?: string;
			}>;
			airIqPNR?: string;
			remarks?: string;
			booking_id?: string;
			journey_index?: number;
			passengers?: Array<{
				passenger_index: number;
				first_name: string;
				last_name: string;
			}>;
		};

		const restBookingId = (booking_id || airIqPNR || "").trim();
		if (
			isAiriqRestEnabled() &&
			restBookingId &&
			looksLikeAiriqRestBookingId(restBookingId)
		) {
			const first = availInfo?.[0];
			const date = first?.flightDate
				? yyyymmddToIso(first.flightDate)
				: undefined;
			if (!date) {
				return brandedFlightJson(
					{
						error:
							"flightDate is required for REST reissue search (YYYYMMDD or YYYY-MM-DD)",
					},
					{ status: 400 },
				);
			}
			const search = await reissueSearchRest({
				booking_id: restBookingId,
				journey_index:
					typeof journey_index === "number" ? journey_index : 0,
				date,
				passengers,
			});
			return brandedFlightJson({
				_airiqRest: true,
				trackId: (search as { search_id?: string }).search_id || restBookingId,
				reissue: search,
				itineraryFlightList:
					(search as { journeys?: unknown }).journeys || null,
				status: { ResultCode: "1", Error: "", SequenceID: restBookingId },
			});
		}

		if (!tripType || typeof tripType !== "string" || !tripType.trim()) {
			return brandedFlightJson(
				{ error: "tripType is required" },
				{ status: 400 }
			);
		}

		if (!Array.isArray(availInfo) || availInfo.length === 0) {
			return brandedFlightJson(
				{ error: "availInfo must be a non-empty array with departureStation, arrivalStation, flightDate (YYYYMMDD)" },
				{ status: 400 }
			);
		}

		for (let i = 0; i < availInfo.length; i++) {
			const a = availInfo[i];
			if (!a?.departureStation?.trim() || !a?.arrivalStation?.trim() || !a?.flightDate?.trim()) {
				return brandedFlightJson(
					{ error: `availInfo[${i}] must include departureStation, arrivalStation, and flightDate (YYYYMMDD)` },
					{ status: 400 }
				);
			}
		}

		if (!airIqPNR || typeof airIqPNR !== "string" || !airIqPNR.trim()) {
			return brandedFlightJson(
				{ error: "airIqPNR is required" },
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

		const requestBody: AiriqRescheduleAvailRequest = {
			TripType: tripType.trim(),
			AgentInfo: {
				AgentId: agentId,
				UserName: userName,
				AppType: "API",
				Version: 2.0,
			},
			AvailInfo: availInfo.map((a) => ({
				DepartureStation: (a.departureStation ?? "").trim(),
				ArrivalStation: (a.arrivalStation ?? "").trim(),
				FlightDate: (a.flightDate ?? "").trim(),
			})),
			AirIqPNR: airIqPNR.trim(),
			...(remarks != null && String(remarks).trim()
				? { Remarks: String(remarks).trim() }
				: {}),
		};

		const response: AiriqRescheduleAvailResponse = await rescheduleAvail(
			requestBody
		);

		const resultCode = response.Status?.ResultCode ?? "";

		if (resultCode === "1") {
			return brandedFlightJson({
				trackId: response.Trackid,
				itineraryFlightList: response.ItineraryFlightList,
				status: response.Status,
			});
		}

		const errorMessage =
			response.Status?.Error ?? "Unable to get reschedule availability.";

		if (resultCode === "0") {
			return brandedFlightJson(
				{
					error: errorMessage,
					resultCode: response.Status?.ResultCode,
					sequenceID: response.Status?.SequenceID,
				},
				{ status: 400 }
			);
		}

		if (resultCode === "-1") {
			return brandedFlightJson(
				{
					error: errorMessage,
					resultCode: response.Status?.ResultCode,
					sequenceID: response.Status?.SequenceID,
				},
				{ status: 422 }
			);
		}

		// resultCode "-2" = pending
		return brandedFlightJson(
			{
				message: errorMessage,
				resultCode: response.Status?.ResultCode,
				sequenceID: response.Status?.SequenceID,
				trackId: null,
				itineraryFlightList: null,
				status: response.Status,
			},
			{ status: 202 }
		);
	} catch (err) {
		const message =
			err instanceof Error
				? err.message
				: "Reschedule availability request failed. Please try again.";
		const traceId =
			err instanceof AiriqRestApiError ? err.traceId : undefined;
		console.error("AIRiQ RescheduleAvail API Error:", err);
		return brandedFlightJson(
			{ error: message, traceId },
			{ status: err instanceof AiriqRestApiError ? err.status || 500 : 500 },
		);
	}
}
