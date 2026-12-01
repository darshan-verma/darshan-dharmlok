/**
 * GET /api/travel/hotel/booking-detail?id=<hotelBooking id>
 * Returns the TBO hotel booking.
 * GetBookingDetail is called only for PENDING_CONFIRMATION (Book timeout /
 * unclear response), and only after 120s from the Book attempt — never on a
 * successful Book where ConfirmationNo / BookingId are already known.
 */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import {
	changeRequestStatusLabel,
	mapTboBookingStatus,
	tboGetBookingDetail,
	tboGetChangeRequestStatus,
} from "@/lib/tboHotelBooking";

const DETAIL_WAIT_MS = 120_000;

type Snapshot = Record<string, unknown>;

function leadGuest(guestDetails: unknown): { firstName?: string; lastName?: string } {
	const rooms = guestDetails as
		| { travellerInfo?: { pt?: string; fN?: string; lN?: string }[] }[]
		| null;
	const lead =
		rooms?.[0]?.travellerInfo?.find((t) => t.pt === "ADULT") ||
		rooms?.[0]?.travellerInfo?.[0];
	return { firstName: lead?.fN, lastName: lead?.lN };
}

export async function GET(request: NextRequest) {
	try {
		const session = await getServerSession(authOptions);
		if (!session?.user?.id) {
			return NextResponse.json(
				{ success: false, error: "Please sign in" },
				{ status: 401 },
			);
		}
		const id = request.nextUrl.searchParams.get("id") || "";
		if (!/^[a-f0-9]{24}$/i.test(id)) {
			return NextResponse.json(
				{ success: false, error: "Invalid booking id" },
				{ status: 400 },
			);
		}

		let booking = await prisma.hotelBooking.findUnique({ where: { id } });
		if (!booking || booking.source !== "TBO") {
			return NextResponse.json(
				{ success: false, error: "Booking not found" },
				{ status: 404 },
			);
		}
		const isAdmin =
			(session.user as { userType?: string }).userType === "ADMIN";
		if (booking.userId !== session.user.id && !isAdmin) {
			return NextResponse.json(
				{ success: false, error: "Booking not found" },
				{ status: 404 },
			);
		}

		const snap = (booking.optionSnapshot || {}) as Snapshot;
		let waitSeconds = 0;
		let detailError: string | null = null;

		const bookAttemptAt = snap.bookAttemptAt
			? new Date(String(snap.bookAttemptAt)).getTime()
			: booking.createdAt.getTime();
		const sinceBook = Date.now() - bookAttemptAt;

		const hasIds = Boolean(snap.tboBookingId || snap.confirmationNo || snap.traceId);
		const needsReconcile = booking.status === "PENDING_CONFIRMATION";
		const shouldFetchDetail =
			needsReconcile && hasIds && sinceBook >= DETAIL_WAIT_MS;

		if (needsReconcile && sinceBook < DETAIL_WAIT_MS) {
			waitSeconds = Math.ceil((DETAIL_WAIT_MS - sinceBook) / 1000);
		}

		if (shouldFetchDetail) {
			try {
				const lead = leadGuest(booking.guestDetails);
				const { result } = await tboGetBookingDetail({
					bookingId: (snap.tboBookingId as number) || null,
					confirmationNo: (snap.confirmationNo as string) || null,
					traceId: snap.tboBookingId ? null : (snap.traceId as string) || null,
					firstName: lead.firstName,
					lastName: lead.lastName,
				});
				if (result.ResponseStatus === 1) {
					let nextStatus = mapTboBookingStatus(result.HotelBookingStatus);
					if (
						nextStatus === "CONFIRMED" &&
						booking.status === "CANCELLATION_REQUESTED"
					) {
						nextStatus = "CANCELLATION_REQUESTED";
					}
					booking = await prisma.hotelBooking.update({
						where: { id },
						data: {
							status:
								nextStatus === "PENDING" ? booking.status : nextStatus,
							optionSnapshot: {
								...snap,
								tboBookingId: result.BookingId ?? snap.tboBookingId ?? null,
								confirmationNo:
									result.ConfirmationNo ?? snap.confirmationNo ?? null,
								bookingRefNo: result.BookingRefNo ?? snap.bookingRefNo ?? null,
								tboReferenceNo: result.TBOReferenceNo ?? null,
								lastDetailAt: new Date().toISOString(),
								lastDetailStatus: result.HotelBookingStatus ?? null,
							},
						},
					});
				} else {
					detailError = result.Error?.ErrorMessage || null;
				}
			} catch (e) {
				detailError = e instanceof Error ? e.message : "GetBookingDetail failed";
			}
		}

		const snapNow = (booking.optionSnapshot || {}) as Snapshot;
		if (booking.status === "CANCELLATION_REQUESTED" && snapNow.changeRequestId) {
			try {
				const { result } = await tboGetChangeRequestStatus(
					Number(snapNow.changeRequestId),
				);
				if (result.ResponseStatus === 1) {
					const label = changeRequestStatusLabel(result.ChangeRequestStatus);
					booking = await prisma.hotelBooking.update({
						where: { id },
						data: {
							status: label === "PROCESSED" ? "CANCELLED" : booking.status,
							optionSnapshot: {
								...snapNow,
								changeRequestStatus: label,
								refundedAmount:
									result.RefundedAmount ?? snapNow.refundedAmount ?? null,
								cancellationCharge:
									result.CancellationCharge ??
									snapNow.cancellationCharge ??
									null,
							},
						},
					});
				}
			} catch (e) {
				console.warn("GetChangeRequestStatus failed:", e);
			}
		}

		const s = (booking.optionSnapshot || {}) as Snapshot;
		return NextResponse.json({
			success: true,
			waitSeconds,
			detailError,
			booking: {
				id: booking.id,
				status: booking.status,
				hotelName: booking.hotelName,
				hotelCode: booking.hotelCode,
				checkIn: booking.checkIn,
				checkOut: booking.checkOut,
				rooms: booking.rooms,
				adults: booking.adults,
				children: booking.children,
				totalAmount: booking.totalAmount,
				currency: booking.currency,
				guestDetails: booking.guestDetails,
				deliveryInfo: booking.deliveryInfo,
				cancellationPolicy: booking.cancellationPolicy,
				createdAt: booking.createdAt,
				roomName: s.roomName ?? null,
				rateConditions: s.rateConditions ?? [],
				clientReference: s.clientReference ?? null,
				confirmationNo: s.confirmationNo ?? null,
				bookingRefNo: s.bookingRefNo ?? null,
				tboBookingId: s.tboBookingId ?? null,
				tboReferenceNo: s.tboReferenceNo ?? null,
				invoiceNumber: s.invoiceNumber ?? null,
				errorMessage: s.errorMessage ?? null,
				changeRequestId: s.changeRequestId ?? null,
				changeRequestStatus: s.changeRequestStatus ?? null,
				refundedAmount: s.refundedAmount ?? null,
				cancellationCharge: s.cancellationCharge ?? null,
			},
		});
	} catch (error) {
		console.error("TBO booking-detail error:", error);
		return NextResponse.json(
			{
				success: false,
				error:
					error instanceof Error ? error.message : "Failed to load booking",
			},
			{ status: 500 },
		);
	}
}
