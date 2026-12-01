import { NextRequest } from "next/server";
import { brandedFlightJson } from "@/lib/brandedFlightApiResponse";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
	confirmHoldRest,
	pollBookingDetailsRest,
	validateHoldRest,
	AiriqRestApiError,
} from "@/lib/airiqRestClient";
import { adaptRestBookingToLegacyMeta } from "@/lib/airiqRestBookAdapter";
import { isAiriqRestEnabled } from "@/services/airiqRestAuth";

/**
 * POST /api/travel/airiq/hold-confirm
 * Validate then confirm an AirIQ REST hold (wallet charge + ticket).
 */
export async function POST(req: NextRequest) {
	try {
		const session = await getServerSession(authOptions);
		if (!session?.user) {
			return brandedFlightJson({ error: "Unauthorized" }, { status: 401 });
		}

		if (!isAiriqRestEnabled()) {
			return brandedFlightJson(
				{ error: "AirIQ REST API is not configured" },
				{ status: 400 },
			);
		}

		const body = await req.json().catch(() => null);
		if (!body || typeof body !== "object") {
			return brandedFlightJson({ error: "Invalid JSON body" }, { status: 400 });
		}

		const bookingId = String(
			(body as { booking_id?: string; airIqPNR?: string }).booking_id ||
				(body as { airIqPNR?: string }).airIqPNR ||
				"",
		).trim();

		if (!bookingId) {
			return brandedFlightJson(
				{ error: "booking_id (or airIqPNR) is required" },
				{ status: 400 },
			);
		}

		try {
			await validateHoldRest({ booking_id: bookingId });
		} catch (err) {
			if (!(err instanceof AiriqRestApiError && err.status === 409)) {
				throw err;
			}
			// 409 on validate: still try confirm (docs allow confirm without fresh validate)
			console.warn(
				"[AirIQ REST] validate-hold:",
				err.message,
				err.traceId,
			);
		}

		let booking;
		try {
			booking = await confirmHoldRest({ booking_id: bookingId });
		} catch (err) {
			if (
				err instanceof AiriqRestApiError &&
				(err.status >= 500 || err.status === 0)
			) {
				booking = await pollBookingDetailsRest(
					{ booking_id: bookingId },
					{ maxAttempts: 8, intervalMs: 8_000 },
				);
			} else {
				throw err;
			}
		}

		const status = (booking.status || "").toUpperCase();
		if (status === "PENDING" || status === "HOLDPENDING") {
			booking = await pollBookingDetailsRest(
				{ booking_id: booking.booking_id || bookingId },
				{ maxAttempts: 12, intervalMs: 5_000 },
			);
		}

		const adapted = adaptRestBookingToLegacyMeta(booking, {
			isHold: false,
			allowHold: false,
		});

		return brandedFlightJson(adapted);
	} catch (err) {
		const message =
			err instanceof Error ? err.message : "Hold confirm failed";
		const traceId =
			err instanceof AiriqRestApiError ? err.traceId : undefined;
		console.error("AirIQ REST hold-confirm error:", message, traceId);
		return brandedFlightJson(
			{ error: message, traceId, code: err instanceof AiriqRestApiError ? err.code : undefined },
			{ status: err instanceof AiriqRestApiError ? err.status || 500 : 500 },
		);
	}
}
