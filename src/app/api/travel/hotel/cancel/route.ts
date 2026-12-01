/**
 * POST /api/travel/hotel/cancel  { id: <hotelBooking id> }
 * Full cancellation of a confirmed TBO hotel booking via SendChangeRequest (RequestType 4).
 */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import {
	changeRequestStatusLabel,
	tboCancelBooking,
} from "@/lib/tboHotelBooking";

export async function POST(request: NextRequest) {
	try {
		const session = await getServerSession(authOptions);
		if (!session?.user?.id) {
			return NextResponse.json(
				{ success: false, error: "Please sign in" },
				{ status: 401 },
			);
		}
		const { id, remarks } = (await request.json()) as {
			id?: string;
			remarks?: string;
		};
		if (!id || !/^[a-f0-9]{24}$/i.test(id)) {
			return NextResponse.json(
				{ success: false, error: "Invalid booking id" },
				{ status: 400 },
			);
		}

		const booking = await prisma.hotelBooking.findUnique({ where: { id } });
		const isAdmin =
			(session.user as { userType?: string }).userType === "ADMIN";
		if (
			!booking ||
			booking.source !== "TBO" ||
			(booking.userId !== session.user.id && !isAdmin)
		) {
			return NextResponse.json(
				{ success: false, error: "Booking not found" },
				{ status: 404 },
			);
		}
		if (booking.status !== "CONFIRMED") {
			return NextResponse.json(
				{
					success: false,
					error: `Only confirmed bookings can be cancelled (current status: ${booking.status})`,
				},
				{ status: 400 },
			);
		}

		const snap = (booking.optionSnapshot || {}) as Record<string, unknown>;
		if (!snap.tboBookingId) {
			return NextResponse.json(
				{ success: false, error: "Supplier booking id missing; contact support" },
				{ status: 400 },
			);
		}

		const { request: cancelRequest, result } = await tboCancelBooking({
			bookingId: Number(snap.tboBookingId),
			confirmationNo: (snap.confirmationNo as string) || null,
			remarks: remarks?.slice(0, 200),
		});

		if (result.ResponseStatus !== 1) {
			return NextResponse.json(
				{
					success: false,
					error:
						result.Error?.ErrorMessage || "Cancellation request was rejected",
				},
				{ status: 400 },
			);
		}

		const label = changeRequestStatusLabel(result.ChangeRequestStatus);
		const status = label === "PROCESSED" ? "CANCELLED" : "CANCELLATION_REQUESTED";
		await prisma.hotelBooking.update({
			where: { id },
			data: {
				status,
				optionSnapshot: {
					...snap,
					cancelRequest,
					cancelResult: result as object,
					changeRequestId: result.ChangeRequestId ?? null,
					changeRequestStatus: label,
					refundedAmount: result.RefundedAmount ?? null,
					cancellationCharge: result.CancellationCharge ?? null,
					cancelRequestedAt: new Date().toISOString(),
				},
			},
		});

		return NextResponse.json({
			success: true,
			status,
			changeRequestId: result.ChangeRequestId ?? null,
			changeRequestStatus: label,
		});
	} catch (error) {
		console.error("TBO hotel cancel error:", error);
		return NextResponse.json(
			{
				success: false,
				error: error instanceof Error ? error.message : "Cancellation failed",
			},
			{ status: 500 },
		);
	}
}
