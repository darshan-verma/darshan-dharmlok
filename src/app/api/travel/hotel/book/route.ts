/**
 * POST /api/travel/hotel/book
 * TBO HotelBE Book after PreBook. On timeout / unclear response the booking is kept
 * as PENDING_CONFIRMATION and reconciled via GetBookingDetail (see booking-detail route).
 */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import {
	buildHotelRoomsDetails,
	mapTboBookingStatus,
	tboHotelBook,
	TboTimeoutError,
} from "@/lib/tboHotelBooking";
import {
	validateTboGuests,
	type TboGuestInput,
	type TboValidationInfo,
} from "@/lib/tboGuestValidation";

const TBO_SESSION_MS = 40 * 60 * 1000;

interface PreBookSnapshot {
	HotelResult?: Array<{
		Rooms?: Array<{
			NetAmount?: number | string;
			TotalFare?: number;
			TotalTax?: number;
			CancelPolicies?: unknown[];
		}>;
		RateConditions?: string[];
	}>;
	ValidationInfo?: TboValidationInfo;
}

function validateGuestPayload(body: Record<string, unknown>): string | null {
	if (
		!Array.isArray(body.roomTravellerInfo) ||
		body.roomTravellerInfo.length === 0
	) {
		return "roomTravellerInfo is required";
	}
	for (let i = 0; i < body.roomTravellerInfo.length; i++) {
		const room = body.roomTravellerInfo[i] as Record<string, unknown>;
		if (
			!Array.isArray(room?.travellerInfo) ||
			(room.travellerInfo as unknown[]).length === 0
		) {
			return `roomTravellerInfo[${i}].travellerInfo is required`;
		}
	}
	const di = body.deliveryInfo as Record<string, unknown> | undefined;
	if (!di?.emails || !Array.isArray(di.emails) || !di.emails[0]) {
		return "deliveryInfo.emails is required";
	}
	if (!di?.contacts || !Array.isArray(di.contacts) || !di.contacts[0]) {
		return "deliveryInfo.contacts is required";
	}
	if (!body.bookingCode || typeof body.bookingCode !== "string") {
		return "bookingCode is required";
	}
	return null;
}

function explainTboBookError(message: string): string {
	const msg = message.trim();
	if (/pan/i.test(msg)) {
		return `${msg}. Use a real personal PAN for each adult: the 4th character must be P, and the 5th character must be the first letter of that guest's last name. A sample PAN is rejected.`;
	}
	return msg || "Booking failed at supplier. No amount has been charged.";
}

function netAmountFromPreBook(pre: PreBookSnapshot | null): number | null {
	const room = pre?.HotelResult?.[0]?.Rooms?.[0];
	if (!room) return null;
	if (room.NetAmount != null && room.NetAmount !== "") {
		return Number(room.NetAmount);
	}
	const fare = Number(room.TotalFare ?? 0);
	return fare > 0 ? fare : null;
}

export async function POST(request: NextRequest) {
	try {
		const session = await getServerSession(authOptions);
		if (!session?.user?.id) {
			return NextResponse.json(
				{ success: false, error: "Please sign in to complete your booking" },
				{ status: 401 },
			);
		}

		const body = (await request.json()) as Record<string, unknown>;
		const validationError = validateGuestPayload(body);
		if (validationError) {
			return NextResponse.json(
				{ success: false, error: validationError },
				{ status: 400 },
			);
		}

		const meta = (body.hotelMeta || {}) as Record<string, unknown>;
		const preBook = (meta.preBookSnapshot as PreBookSnapshot) ?? null;

		const sessionStartedAt = Number(meta.sessionStartedAt);
		if (sessionStartedAt && Date.now() - sessionStartedAt > TBO_SESSION_MS) {
			return NextResponse.json(
				{
					success: false,
					code: "SESSION_EXPIRED",
					error:
						"Your search session has expired (40 minutes). Please search again to get fresh prices.",
				},
				{ status: 409 },
			);
		}

		const rooms = body.roomTravellerInfo as { travellerInfo: TboGuestInput[] }[];
		const guestErrors = validateTboGuests(rooms, preBook?.ValidationInfo);
		if (guestErrors.length > 0) {
			return NextResponse.json(
				{ success: false, error: guestErrors.join("; "), errors: guestErrors },
				{ status: 400 },
			);
		}

		const netAmount = netAmountFromPreBook(preBook);
		if (!netAmount) {
			return NextResponse.json(
				{
					success: false,
					error: "PreBook price is missing. Please select the room again.",
				},
				{ status: 400 },
			);
		}

		const di = body.deliveryInfo as {
			emails: string[];
			contacts: string[];
			code?: string[];
		};
		const clientReference = `DLH${Date.now().toString(36).toUpperCase()}${Math.random()
			.toString(36)
			.slice(2, 6)
			.toUpperCase()}`;

		const record = await prisma.hotelBooking.create({
			data: {
				userId: session.user.id,
				source: "TBO",
				tripjackBookingId: null,
				hotelName: (meta.hotelName as string) || "Hotel",
				hotelCode: (meta.hotelCode as string) || "",
				checkIn: new Date(
					(meta.checkIn as string) || new Date().toISOString(),
				),
				checkOut: new Date(
					(meta.checkOut as string) || new Date().toISOString(),
				),
				rooms: (meta.rooms as number) || rooms.length,
				adults: (meta.adults as number) || 1,
				children: (meta.children as number) || 0,
				totalAmount: (meta.totalAmount as number) || netAmount,
				currency: (meta.currency as string) || "INR",
				status: "BOOKING_IN_PROGRESS",
				guestDetails: body.roomTravellerInfo as object,
				deliveryInfo: body.deliveryInfo as object,
				cancellationPolicy:
					(preBook?.HotelResult?.[0]?.Rooms?.[0]?.CancelPolicies as object) ??
					undefined,
				optionSnapshot: {
					bookingCode: body.bookingCode as string,
					clientReference,
					netAmount,
					roomName: (meta.roomName as string) || null,
					rateConditions: preBook?.HotelResult?.[0]?.RateConditions ?? [],
					tboPreBook: (preBook as object) ?? null,
				},
			},
		});

		const snapshotBase = record.optionSnapshot as Record<string, unknown>;
		const bookAttemptAt = new Date().toISOString();

		try {
			const { request: bookRequest, result } = await tboHotelBook({
				bookingCode: body.bookingCode as string,
				netAmount,
				clientReference,
				guestNationality: (meta.guestNationality as string) || "IN",
				hotelRoomsDetails: buildHotelRoomsDetails(rooms, {
					email: di.emails[0],
					phone: di.contacts[0],
				}),
				isPackageFare: Boolean(preBook?.ValidationInfo?.PackageFare),
			});

			const ok =
				result.ResponseStatus === 1 &&
				["confirmed", "vouchered"].includes(
					(result.HotelBookingStatus || "").toLowerCase(),
				);
			const errMsg = result.Error?.ErrorMessage || "";
			const hardFail =
				!ok &&
				(result.IsPriceChanged === true ||
					(result.Error?.ErrorCode ?? 0) !== 0 ||
					(result.HotelBookingStatus || "").toLowerCase() === "failed");

			const status = ok
				? "CONFIRMED"
				: hardFail
					? "FAILED"
					: mapTboBookingStatus(result.HotelBookingStatus) === "PENDING"
						? "PENDING_CONFIRMATION"
						: mapTboBookingStatus(result.HotelBookingStatus);

			await prisma.hotelBooking.update({
				where: { id: record.id },
				data: {
					status,
					optionSnapshot: {
						...snapshotBase,
						bookAttemptAt,
						bookRequest,
						bookResult: result as object,
						tboBookingId: result.BookingId ?? null,
						confirmationNo: result.ConfirmationNo ?? null,
						bookingRefNo: result.BookingRefNo ?? null,
						traceId: result.TraceId ?? null,
						invoiceNumber: result.InvoiceNumber ?? null,
						errorMessage: errMsg || null,
					},
				},
			});

			if (status === "FAILED") {
				return NextResponse.json(
					{
						success: false,
						bookingId: record.id,
						error: result.IsPriceChanged
							? "The room price has changed. Please search again and re-select the room."
							: explainTboBookError(errMsg),
					},
					{ status: 400 },
				);
			}

			return NextResponse.json({
				success: true,
				bookingId: record.id,
				bookingStatus: status,
				confirmationNo: result.ConfirmationNo ?? null,
				status: { success: true },
			});
		} catch (bookErr) {
			const timedOut = bookErr instanceof TboTimeoutError;
			console.error("TBO hotel Book error:", bookErr);
			await prisma.hotelBooking.update({
				where: { id: record.id },
				data: {
					status: "PENDING_CONFIRMATION",
					optionSnapshot: {
						...snapshotBase,
						bookAttemptAt,
						bookTimedOut: timedOut,
						errorMessage:
							bookErr instanceof Error ? bookErr.message : String(bookErr),
					},
				},
			});
			return NextResponse.json({
				success: true,
				bookingId: record.id,
				bookingStatus: "PENDING_CONFIRMATION",
				status: { success: true },
			});
		}
	} catch (error) {
		console.error("TBO hotel book error:", error);
		return NextResponse.json(
			{
				success: false,
				error:
					error instanceof Error ? error.message : "Failed to book hotel",
			},
			{ status: 500 },
		);
	}
}
