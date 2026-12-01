import { NextRequest } from "next/server";
import { brandedFlightJson } from "@/lib/brandedFlightApiResponse";
import { getBookingDetails } from "@/lib/airiqClient";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isAiriqRestEnabled } from "@/services/airiqRestAuth";
import {
	getBookingDetailsRest,
	looksLikeAiriqRestBookingId,
	AiriqRestApiError,
} from "@/lib/airiqRestClient";
import { adaptRestBookingToLegacyMeta } from "@/lib/airiqRestBookAdapter";

/**
 * GET /api/travel/airiq/booking
 * Retrieve booking details. REST when booking_id / AIO* PNR; else legacy RetrieveBooking.
 * Query params: airIqPNR | airlinePNR | crsPNR | booking_id (at least one required)
 */
export async function GET(req: NextRequest) {
	try {
		const session = await getServerSession(authOptions);
		if (!session?.user) {
			return brandedFlightJson({ error: "Unauthorized" }, { status: 401 });
		}

		const { searchParams } = new URL(req.url);
		const airIqPNR = searchParams.get("airIqPNR") ?? undefined;
		const airlinePNR = searchParams.get("airlinePNR") ?? undefined;
		const crsPNR = searchParams.get("crsPNR") ?? undefined;
		const bookingIdParam = searchParams.get("booking_id") ?? undefined;
		const apiVersion = searchParams.get("apiVersion") ?? undefined;

		if (!airIqPNR && !airlinePNR && !crsPNR && !bookingIdParam) {
			return brandedFlightJson(
				{
					error:
						"Missing identifier: provide airIqPNR, airlinePNR, crsPNR, or booking_id",
				},
				{ status: 400 },
			);
		}

		const restBookingId = (bookingIdParam || airIqPNR || "").trim();
		const useRest =
			isAiriqRestEnabled() &&
			(apiVersion === "rest" ||
				Boolean(bookingIdParam) ||
				looksLikeAiriqRestBookingId(restBookingId));

		if (useRest && restBookingId) {
			const details = await getBookingDetailsRest({
				booking_id: restBookingId,
			});
			const adapted = adaptRestBookingToLegacyMeta(details);
			return brandedFlightJson({
				...adapted,
				retrieveresponse: {
					AirIqPNR: details.booking_id,
					AirlinePNR:
						adapted._meta.pnrs.airlinePNR || details.booking_id,
					Status: details.status,
					Amount: details.amount,
					PayTill: details.pay_till,
					Journeys: details.journeys,
				},
				status: {
					ResultCode: adapted._meta.isSuccess ? "1" : "0",
					Error: adapted.Status?.Error || "",
					SequenceID: details.booking_id,
				},
				_airiqRest: true,
				booking: details,
			});
		}

		const agentId = process.env.AIRIQ_AGENT_ID;
		const userName = process.env.AIRIQ_USERNAME;
		if (!agentId || !userName) {
			return brandedFlightJson(
				{ error: "Missing AIRiQ credentials" },
				{ status: 500 },
			);
		}

		const item: Array<{
			AirIqPNR?: string;
			AirlinePNR?: string;
			CRSPNR?: string;
		}> = [{}];
		if (airIqPNR) item[0].AirIqPNR = airIqPNR;
		if (airlinePNR) item[0].AirlinePNR = airlinePNR;
		if (crsPNR) item[0].CRSPNR = crsPNR;

		const response = await getBookingDetails({
			AgentInfo: {
				AgentId: agentId,
				UserName: userName,
				AppType: "API",
				Version: 2.0,
			},
			Item: item,
		});

		const resultCode = response.Status?.ResultCode ?? "";
		if (resultCode === "1") {
			return brandedFlightJson({
				retrieveresponse: response.Retrieveresponse,
				status: response.Status,
			});
		}

		const errorMessage = response.Status?.Error ?? "Retrieve booking failed";
		const status = resultCode === "0" ? 400 : resultCode === "-1" ? 422 : 400;
		return brandedFlightJson(
			{
				error: errorMessage,
				resultCode: response.Status?.ResultCode,
				sequenceID: response.Status?.SequenceID,
			},
			{ status },
		);
	} catch (err) {
		const message = err instanceof Error ? err.message : "Get booking failed";
		const traceId =
			err instanceof AiriqRestApiError ? err.traceId : undefined;
		console.error("Get booking error:", err);
		return brandedFlightJson(
			{ error: message, traceId },
			{ status: err instanceof AiriqRestApiError ? err.status || 500 : 500 },
		);
	}
}
