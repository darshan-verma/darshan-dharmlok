"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CheckCircle, Clock, Loader2, XCircle } from "lucide-react";
import { formatExactFareInr } from "@/lib/formatTravelPrice";
import { formatHotelDisplayDate } from "@/lib/hotelGuestUtils";
import { formatTboUtcDate } from "@/lib/tboHotelSession";

interface TboBookingView {
	id: string;
	status: string;
	hotelName: string;
	checkIn: string;
	checkOut: string;
	rooms: number;
	adults: number;
	children: number;
	totalAmount: number;
	currency: string;
	roomName?: string | null;
	guestDetails?: {
		travellerInfo: { ti: string; pt: string; fN: string; lN: string; age?: number }[];
	}[];
	deliveryInfo?: { emails?: string[]; contacts?: string[]; code?: string[] };
	cancellationPolicy?: {
		FromDate: string;
		ChargeType: string;
		CancellationCharge: number;
	}[];
	rateConditions?: string[];
	clientReference?: string | null;
	confirmationNo?: string | null;
	bookingRefNo?: string | null;
	tboBookingId?: number | null;
	tboReferenceNo?: string | null;
	invoiceNumber?: string | null;
	errorMessage?: string | null;
	changeRequestId?: number | null;
	changeRequestStatus?: string | null;
	refundedAmount?: number | null;
	cancellationCharge?: number | null;
}

const POLL_MS = 10_000;
const MAX_POLL_MS = 5 * 60_000;

const STATUS_STYLE: Record<string, { label: string; className: string }> = {
	CONFIRMED: { label: "Confirmed", className: "bg-green-100 text-green-800" },
	PENDING_CONFIRMATION: {
		label: "Awaiting confirmation",
		className: "bg-amber-100 text-amber-800",
	},
	BOOKING_IN_PROGRESS: {
		label: "Booking in progress",
		className: "bg-amber-100 text-amber-800",
	},
	CANCELLATION_REQUESTED: {
		label: "Cancellation requested",
		className: "bg-orange-100 text-orange-800",
	},
	CANCELLED: { label: "Cancelled", className: "bg-gray-200 text-gray-800" },
	FAILED: { label: "Failed", className: "bg-red-100 text-red-800" },
};

export default function TboHotelBookingStatus({ bookingId }: { bookingId: string }) {
	const router = useRouter();
	const [booking, setBooking] = useState<TboBookingView | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [waitSeconds, setWaitSeconds] = useState(0);
	const [cancelling, setCancelling] = useState(false);
	const [cancelMsg, setCancelMsg] = useState<string | null>(null);
	const startRef = useRef(Date.now());
	const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

	const load = useCallback(async () => {
		try {
			const res = await fetch(
				`/api/travel/hotel/booking-detail?id=${encodeURIComponent(bookingId)}`,
				{ cache: "no-store" },
			);
			const json = await res.json();
			if (!res.ok || !json.success) {
				setError(json.error || "Could not load booking");
				return null;
			}
			setBooking(json.booking);
			setWaitSeconds(json.waitSeconds || 0);
			setError(null);
			return {
				...(json.booking as TboBookingView),
				waitSeconds: Number(json.waitSeconds) || 0,
			};
		} catch (e) {
			setError(e instanceof Error ? e.message : "Network error");
			return null;
		}
	}, [bookingId]);

	useEffect(() => {
		let cancelled = false;
		const tick = async () => {
			const b = await load();
			if (cancelled) return;
			const pending =
				b &&
				(b.waitSeconds > 0 ||
					["PENDING_CONFIRMATION", "BOOKING_IN_PROGRESS", "CANCELLATION_REQUESTED"].includes(
						b.status,
					));
			if (pending && Date.now() - startRef.current < MAX_POLL_MS) {
				timerRef.current = setTimeout(
					tick,
					b.waitSeconds > 0 ? Math.min(POLL_MS, b.waitSeconds * 1000 + 1000) : POLL_MS,
				);
			}
		};
		void tick();
		return () => {
			cancelled = true;
			if (timerRef.current) clearTimeout(timerRef.current);
		};
	}, [load]);

	const handleCancel = async () => {
		if (!booking) return;
		if (
			!window.confirm(
				"Cancel this hotel booking? Cancellation charges may apply as per the policy shown.",
			)
		) {
			return;
		}
		setCancelling(true);
		setCancelMsg(null);
		try {
			const res = await fetch("/api/travel/hotel/cancel", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ id: booking.id }),
			});
			const json = await res.json();
			if (!res.ok || !json.success) {
				setCancelMsg(json.error || "Cancellation failed");
			} else {
				setCancelMsg(
					json.status === "CANCELLED"
						? "Your booking has been cancelled."
						: `Cancellation requested (request #${json.changeRequestId}). Status: ${json.changeRequestStatus}.`,
				);
				startRef.current = Date.now();
				await load();
			}
		} catch (e) {
			setCancelMsg(e instanceof Error ? e.message : "Cancellation failed");
		} finally {
			setCancelling(false);
		}
	};

	if (error && !booking) {
		return (
			<div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
				<Card className="max-w-md w-full">
					<CardContent className="p-6 text-center space-y-4">
						<XCircle className="w-12 h-12 text-red-500 mx-auto" />
						<p className="text-red-600">{error}</p>
						<Button onClick={() => router.push("/travel-portal/hotel-search")}>
							Search hotels
						</Button>
					</CardContent>
				</Card>
			</div>
		);
	}

	if (!booking) {
		return (
			<div className="min-h-screen bg-gray-50 flex items-center justify-center">
				<Loader2 className="w-8 h-8 animate-spin text-blue-600" />
			</div>
		);
	}

	const style = STATUS_STYLE[booking.status] || {
		label: booking.status,
		className: "bg-gray-100 text-gray-800",
	};
	const isPending = ["PENDING_CONFIRMATION", "BOOKING_IN_PROGRESS"].includes(
		booking.status,
	);

	return (
		<div className="min-h-screen bg-gray-50 py-8 px-4">
			<div className="max-w-3xl mx-auto space-y-6">
				<Card>
					<CardContent className="p-6 text-center space-y-3">
						{booking.status === "CONFIRMED" && (
							<CheckCircle className="w-14 h-14 text-green-600 mx-auto" />
						)}
						{isPending && <Clock className="w-14 h-14 text-amber-500 mx-auto" />}
						{(booking.status === "FAILED" || booking.status === "CANCELLED") && (
							<XCircle className="w-14 h-14 text-gray-500 mx-auto" />
						)}
						<h1 className="text-2xl font-bold text-gray-900">{booking.hotelName}</h1>
						<span
							className={`inline-block rounded-full px-3 py-1 text-sm font-medium ${style.className}`}
						>
							{style.label}
						</span>
						{isPending && (
							<p className="text-sm text-gray-600">
								We are confirming your booking with the hotel.
								{waitSeconds > 0
									? ` Checking status in about ${waitSeconds}s…`
									: " Refreshing status…"}
							</p>
						)}
						{booking.status === "FAILED" && booking.errorMessage && (
							<p className="text-sm text-red-600">{booking.errorMessage}</p>
						)}
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Booking details</CardTitle>
					</CardHeader>
					<CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
						<Detail label="Confirmation no." value={booking.confirmationNo} />
						<Detail label="Booking ref no." value={booking.bookingRefNo} />
						<Detail
							label="Supplier booking id"
							value={booking.tboBookingId ? String(booking.tboBookingId) : null}
						/>
						<Detail label="TBO reference" value={booking.tboReferenceNo} />
						<Detail label="Invoice no." value={booking.invoiceNumber} />
						<Detail label="Dharmlok reference" value={booking.clientReference} />
						<Detail label="Check-in" value={formatHotelDisplayDate(booking.checkIn)} />
						<Detail label="Check-out" value={formatHotelDisplayDate(booking.checkOut)} />
						<Detail label="Room" value={booking.roomName} />
						<Detail
							label="Occupancy"
							value={`${booking.rooms} room(s), ${booking.adults} adult(s)${
								booking.children ? `, ${booking.children} child(ren)` : ""
							}`}
						/>
						<Detail
							label="Total amount"
							value={`₹${formatExactFareInr(booking.totalAmount)}`}
						/>
						<Detail label="Payment" value="Agency limit (UAT)" />
					</CardContent>
				</Card>

				{booking.guestDetails && booking.guestDetails.length > 0 && (
					<Card>
						<CardHeader>
							<CardTitle>Guests</CardTitle>
						</CardHeader>
						<CardContent className="space-y-3 text-sm">
							{booking.guestDetails.map((room, ri) => (
								<div key={ri}>
									<p className="font-medium text-gray-800">Room {ri + 1}</p>
									<ul className="ml-4 list-disc text-gray-700">
										{room.travellerInfo.map((g, gi) => (
											<li key={gi}>
												{g.ti} {g.fN} {g.lN}
												{g.pt === "CHILD" && ` (child${g.age != null ? `, ${g.age} yrs` : ""})`}
											</li>
										))}
									</ul>
								</div>
							))}
							{booking.deliveryInfo?.emails?.[0] && (
								<p className="text-gray-600">
									Contact: {booking.deliveryInfo.emails[0]}
									{booking.deliveryInfo.contacts?.[0] &&
										` · ${booking.deliveryInfo.code?.[0] || ""} ${booking.deliveryInfo.contacts[0]}`}
								</p>
							)}
						</CardContent>
					</Card>
				)}

				{booking.cancellationPolicy && booking.cancellationPolicy.length > 0 && (
					<Card>
						<CardHeader>
							<CardTitle>Cancellation policy</CardTitle>
						</CardHeader>
						<CardContent>
							<ul className="list-disc list-inside text-sm text-gray-700 space-y-1">
								{booking.cancellationPolicy.map((cp, i) => (
									<li key={i}>
										From {formatTboUtcDate(cp.FromDate)}:{" "}
										{cp.ChargeType === "Percentage"
											? `${cp.CancellationCharge}% of booking amount`
											: `₹${formatExactFareInr(Number(cp.CancellationCharge))}`}
									</li>
								))}
							</ul>
						</CardContent>
					</Card>
				)}

				{(booking.status === "CANCELLATION_REQUESTED" ||
					booking.status === "CANCELLED") && (
					<Alert>
						<AlertDescription className="text-sm">
							Cancellation {booking.status === "CANCELLED" ? "processed" : "requested"}
							{booking.changeRequestId ? ` (request #${booking.changeRequestId})` : ""}
							{booking.changeRequestStatus ? ` — ${booking.changeRequestStatus}` : ""}.
							{booking.cancellationCharge != null &&
								` Cancellation charge: ₹${formatExactFareInr(booking.cancellationCharge)}.`}
							{booking.refundedAmount != null &&
								` Refund: ₹${formatExactFareInr(booking.refundedAmount)}.`}
						</AlertDescription>
					</Alert>
				)}

				{cancelMsg && (
					<Alert>
						<AlertDescription className="text-sm">{cancelMsg}</AlertDescription>
					</Alert>
				)}

				<div className="flex flex-col sm:flex-row gap-3">
					{booking.status === "CONFIRMED" && (
						<Button
							variant="destructive"
							className="flex-1"
							disabled={cancelling}
							onClick={handleCancel}
						>
							{cancelling ? "Cancelling…" : "Cancel booking"}
						</Button>
					)}
					<Button
						variant="outline"
						className="flex-1"
						onClick={() => load()}
					>
						Refresh status
					</Button>
					<Button
						className="flex-1"
						onClick={() => router.push("/travel-portal/hotel-search?tboOnly=1")}
					>
						Search more hotels
					</Button>
				</div>
			</div>
		</div>
	);
}

function Detail({ label, value }: { label: string; value?: string | null }) {
	return (
		<div>
			<p className="text-xs text-gray-500">{label}</p>
			<p className="font-medium text-gray-900">{value || "—"}</p>
		</div>
	);
}
