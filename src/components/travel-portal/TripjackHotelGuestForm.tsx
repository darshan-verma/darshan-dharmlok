"use client";

import React, { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import HotelGuestTripSummary from "@/components/travel-portal/HotelGuestTripSummary";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Users, Mail, Phone, AlertCircle } from "lucide-react";
import { formatExactFareInr, formatTravelPriceInr } from "@/lib/formatTravelPrice";
import { cn } from "@/lib/utils";
import {
	nameLimits,
	TBO_CHILD_TITLES,
	TBO_TITLES,
	validateTboGuests,
	type TboValidationInfo,
} from "@/lib/tboGuestValidation";

/** Consistent field spacing — avoids cramped labels/placeholders in guest forms */
const GUEST_FIELD = "flex flex-col gap-2";
const GUEST_LABEL = "text-sm font-medium text-gray-700";
const GUEST_INPUT = cn(
	"h-10 w-full min-w-0 rounded-md border border-input bg-white px-3.5 py-2 text-sm shadow-xs",
	"placeholder:text-muted-foreground",
);
const GUEST_SELECT = "h-10 w-full px-3.5";

interface TravellerFormData {
	ti: string;
	pt: "ADULT" | "CHILD";
	fN: string;
	lN: string;
	pan?: string;
	pNum?: string;
	age?: number;
}

interface RoomTravellerData {
	travellerInfo: TravellerFormData[];
}

interface DeliveryData {
	emails: string[];
	contacts: string[];
	code: string[];
}

interface RoomConfig {
	adults: number;
	children: number;
	childrenAges?: number[];
}

interface TripjackHotelGuestFormProps {
	rooms: RoomConfig[];
	checkIn?: string | null;
	checkOut?: string | null;
	roomsCount?: number;
	adultsCount?: number;
	childrenCount?: number;
	panRequired: boolean;
	passportRequired: boolean;
	totalAmount: number;
	currency: string;
	showHoldBooking?: boolean;
	submitLabel?: string;
	/** TBO: Mr/Ms/Mrs titles, PreBook ValidationInfo name rules, child ages on payload */
	tboMode?: boolean;
	tboValidationInfo?: TboValidationInfo | null;
	submitDisabled?: boolean;
	onSubmit: (data: {
		roomTravellerInfo: RoomTravellerData[];
		deliveryInfo: DeliveryData;
		isHoldBooking: boolean;
	}) => void;
	isSubmitting: boolean;
}

const ADULT_TITLES = ["Mr", "Mrs", "Ms", "Miss"];
const CHILD_TITLES = ["Master", "Miss"];
const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

function leadAdultIndex(travellers: TravellerFormData[]): number {
	return travellers.findIndex((t) => t.pt === "ADULT");
}

function roomPaxLabel(travellers: { pt: string; age?: number }[]): string {
	const adults = travellers.filter((t) => t.pt === "ADULT").length;
	const kids = travellers.filter((t) => t.pt === "CHILD");
	const ages = kids.map((k) => k.age).filter((a): a is number => a != null);
	return `${adults} Adult${adults !== 1 ? "s" : ""}${
		kids.length
			? `, ${kids.length} Child${kids.length !== 1 ? "ren" : ""}${
					ages.length ? ` (${ages.join(", ")} yrs)` : ""
				}`
			: ""
	}`;
}

export default function TripjackHotelGuestForm({
	rooms,
	checkIn = null,
	checkOut = null,
	roomsCount,
	adultsCount,
	childrenCount,
	panRequired,
	passportRequired,
	totalAmount,
	currency,
	showHoldBooking = true,
	submitLabel,
	tboMode = false,
	tboValidationInfo = null,
	submitDisabled = false,
	onSubmit,
	isSubmitting,
}: TripjackHotelGuestFormProps) {
	const adultTitles: readonly string[] = tboMode ? TBO_TITLES : ADULT_TITLES;
	const childTitles: readonly string[] = tboMode ? TBO_CHILD_TITLES : CHILD_TITLES;
	const nameMax = tboMode ? nameLimits(tboValidationInfo).max : undefined;
	const { data: session } = useSession();
	const [roomTravellers, setRoomTravellers] = useState<RoomTravellerData[]>([]);
	const [email, setEmail] = useState("");
	const [phone, setPhone] = useState("");
	const [dialCode, setDialCode] = useState("+91");
	const [errors, setErrors] = useState<string[]>([]);
	const errorsRef = useRef<HTMLDivElement>(null);
	const [isHoldBooking, setIsHoldBooking] = useState(false);

	const totalAdults = adultsCount ?? rooms.reduce((s, r) => s + r.adults, 0);
	const totalChildren =
		childrenCount ?? rooms.reduce((s, r) => s + r.children, 0);
	const totalRooms = roomsCount ?? rooms.length;

	useEffect(() => {
		const sessionEmail = session?.user?.email?.trim();
		if (sessionEmail && !email) {
			setEmail(sessionEmail);
		}
	}, [session?.user?.email, email]);

	// Initialize form state from room config
	useEffect(() => {
		const initial = rooms.map((room) => {
			const travellers: TravellerFormData[] = [];
			for (let i = 0; i < room.adults; i++) {
				travellers.push({ ti: "Mr", pt: "ADULT", fN: "", lN: "" });
			}
			for (let i = 0; i < room.children; i++) {
				travellers.push({
					ti: tboMode ? "Mr" : "Master",
					pt: "CHILD",
					fN: "",
					lN: "",
					...(room.childrenAges?.[i] != null && { age: room.childrenAges[i] }),
				});
			}
			return { travellerInfo: travellers };
		});
		setRoomTravellers(initial);
	}, [rooms, tboMode]);

	const updateTraveller = (
		roomIdx: number,
		travIdx: number,
		field: keyof TravellerFormData,
		value: string,
	) => {
		setRoomTravellers((prev) => {
			const updated = prev.map((room, ri) => {
				if (ri !== roomIdx) return room;
				return {
					travellerInfo: room.travellerInfo.map((t, ti) => {
						if (ti !== travIdx) return t;
						return { ...t, [field]: value };
					}),
				};
			});
			return updated;
		});
	};

	const validate = (): string[] => {
		const errs: string[] = [];
		if (tboMode) {
			const roomsForCheck = roomTravellers.map((room) => {
				const leadPan = room.travellerInfo.find(
					(t) => t.pt === "ADULT" && t.pan?.trim(),
				)?.pan;
				return {
					travellerInfo: room.travellerInfo.map((t) =>
						t.pt === "ADULT" && !t.pan?.trim() && leadPan
							? { ...t, pan: leadPan }
							: t,
					),
				};
			});
			errs.push(...validateTboGuests(roomsForCheck, tboValidationInfo));
			if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
				errs.push("A valid email address is required");
			}
			if (!phone.trim() || !/^\d{10}$/.test(phone.trim())) {
				errs.push("A valid 10-digit phone number is required");
			}
			return errs;
		}

		// Validate travellers
		const leadNames = new Set<string>();
		for (let ri = 0; ri < roomTravellers.length; ri++) {
			const room = roomTravellers[ri];
			for (let ti = 0; ti < room.travellerInfo.length; ti++) {
				const t = room.travellerInfo[ti];
				if (!t.fN.trim())
					errs.push(`Room ${ri + 1}, Guest ${ti + 1}: First name is required`);
				if (!t.lN.trim())
					errs.push(`Room ${ri + 1}, Guest ${ti + 1}: Last name is required`);
				const leadIdx = leadAdultIndex(room.travellerInfo);
				if (
					panRequired &&
					ti === leadIdx &&
					t.pt === "ADULT" &&
					!t.pan?.trim()
				) {
					errs.push(
						`Room ${ri + 1}: Lead guest PAN is required for this hotel`,
					);
				}
				if (
					panRequired &&
					ti === leadIdx &&
					t.pt === "ADULT" &&
					t.pan?.trim() &&
					!PAN_REGEX.test(t.pan.trim().toUpperCase())
				) {
					errs.push(
						`Room ${ri + 1}: Enter a valid PAN (e.g. ABCDE1234F) for the lead guest`,
					);
				}
				if (passportRequired && !t.pNum?.trim()) {
					errs.push(
						`Room ${ri + 1}, Guest ${ti + 1}: Passport number is required`,
					);
				}
			}

			// Lead pax (first adult) name must be unique across rooms
			if (room.travellerInfo.length > 0) {
				const lead = room.travellerInfo[0];
				const leadKey = `${lead.fN.trim().toLowerCase()}_${lead.lN.trim().toLowerCase()}`;
				if (leadKey !== "_" && leadNames.has(leadKey)) {
					errs.push(
						`Room ${ri + 1}: Lead guest name must be unique across rooms`,
					);
				}
				leadNames.add(leadKey);
			}
		}

		// Validate delivery info
		if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
			errs.push("A valid email address is required");
		}
		if (!phone.trim() || !/^\d{7,15}$/.test(phone.trim())) {
			errs.push("A valid phone number is required (7-15 digits)");
		}

		return errs;
	};

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		const validationErrors = validate();
		setErrors(validationErrors);

		if (validationErrors.length > 0) {
			requestAnimationFrame(() =>
				errorsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }),
			);
			return;
		}

		const roomTravellerInfo = roomTravellers.map((room) => ({
			travellerInfo: room.travellerInfo.map((t) => {
				const lead = room.travellerInfo.find(
					(g) => g.pt === "ADULT" && g.pan?.trim(),
				);
				const base: TravellerFormData = {
					ti: t.ti,
					pt: t.pt,
					fN: t.fN.trim(),
					lN: t.lN.trim(),
				};
				if (panRequired && t.pt === "ADULT") {
					const pan = (t.pan?.trim() || lead?.pan || "").toUpperCase();
					if (pan) base.pan = pan;
				}
				if (passportRequired && t.pNum?.trim()) {
					base.pNum = t.pNum.trim().toUpperCase();
				}
				if (t.pt === "CHILD" && t.age != null) base.age = t.age;
				return base;
			}),
		}));

		onSubmit({
			roomTravellerInfo,
			deliveryInfo: {
				emails: [email.trim()],
				contacts: [phone.trim()],
				code: [dialCode],
			},
			isHoldBooking,
		});
	};

	return (
		<form onSubmit={handleSubmit} className="space-y-6">
			<HotelGuestTripSummary
				checkIn={checkIn}
				checkOut={checkOut}
				rooms={totalRooms}
				adults={totalAdults}
				childCount={totalChildren}
				roomBreakdown={roomTravellers.map((r) => roomPaxLabel(r.travellerInfo))}
			/>

			{tboMode && (
				<p className="text-xs text-gray-600 rounded-md border bg-gray-50 px-3 py-2">
					Enter names exactly as on a government ID. Letters only
					{tboValidationInfo?.SpaceAllowed ? "" : ", no spaces"}
					{tboValidationInfo?.SpecialCharAllowed ? "" : ", no special characters"}
					; {nameLimits(tboValidationInfo).min}–{nameLimits(tboValidationInfo).max}{" "}
					characters per name.
					{tboValidationInfo?.SamePaxNameAllowed
						? ""
						: " Each guest must have a unique name."}
				</p>
			)}

			{/* Guest Details per Room */}
			{roomTravellers.map((room, roomIdx) => (
				<Card key={roomIdx}>
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-lg">
							<Users className="w-5 h-5" />
							Room {roomIdx + 1} — Guest Details
							<span className="text-sm font-normal text-gray-500">
								({roomPaxLabel(room.travellerInfo)})
							</span>
						</CardTitle>
					</CardHeader>
					<CardContent className="space-y-6">
						{room.travellerInfo.map((traveller, travIdx) => {
							const titles =
								traveller.pt === "CHILD" ? childTitles : adultTitles;
							return (
								<div
									key={travIdx}
									className="border rounded-lg p-4 space-y-4 bg-gray-50"
								>
									<p className="text-sm font-medium text-gray-700">
										{traveller.pt === "ADULT" ? "Adult" : "Child"}{" "}
										{
											room.travellerInfo
												.slice(0, travIdx + 1)
												.filter((x) => x.pt === traveller.pt).length
										}
										{travIdx === 0 && traveller.pt === "ADULT" && (
											<span className="text-blue-600 ml-1">(Lead Guest)</span>
										)}
										{traveller.pt === "CHILD" && traveller.age != null && (
											<span className="text-gray-500 ml-1">
												(age {traveller.age})
											</span>
										)}
									</p>
									<div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
										<div className={GUEST_FIELD}>
											<Label className={GUEST_LABEL}>Title</Label>
											<Select
												value={traveller.ti}
												onValueChange={(v) =>
													updateTraveller(roomIdx, travIdx, "ti", v)
												}
											>
												<SelectTrigger className={GUEST_SELECT}>
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{titles.map((t) => (
														<SelectItem key={t} value={t}>
															{t}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</div>
										<div className={GUEST_FIELD}>
											<Label className={GUEST_LABEL}>First Name</Label>
											<Input
												className={GUEST_INPUT}
												value={traveller.fN}
												onChange={(e) =>
													updateTraveller(
														roomIdx,
														travIdx,
														"fN",
														e.target.value,
													)
												}
												placeholder="First name"
												maxLength={nameMax}
												required
											/>
										</div>
										<div className={GUEST_FIELD}>
											<Label className={GUEST_LABEL}>Last Name</Label>
											<Input
												className={GUEST_INPUT}
												value={traveller.lN}
												onChange={(e) =>
													updateTraveller(
														roomIdx,
														travIdx,
														"lN",
														e.target.value,
													)
												}
												placeholder="Last name"
												maxLength={nameMax}
												required
											/>
										</div>
									</div>

									{panRequired && traveller.pt === "ADULT" && (
										<div className={cn(GUEST_FIELD, "max-w-sm")}>
											<Label className={GUEST_LABEL}>
												PAN Number
												{travIdx === leadAdultIndex(room.travellerInfo)
													? " (lead guest)"
													: ""}
											</Label>
											<Input
												className={GUEST_INPUT}
												value={traveller.pan || ""}
												onChange={(e) =>
													updateTraveller(
														roomIdx,
														travIdx,
														"pan",
														e.target.value
															.toUpperCase()
															.replace(/[^A-Z0-9]/g, ""),
													)
												}
												placeholder="ABCPT1234F"
												maxLength={10}
												autoComplete="off"
												required={
													travIdx === leadAdultIndex(room.travellerInfo)
												}
												aria-label={`PAN of adult ${
													room.travellerInfo
														.slice(0, travIdx + 1)
														.filter((x) => x.pt === "ADULT").length
												} in room ${roomIdx + 1}`}
											/>
											<p className="text-xs text-gray-500">
												Personal PAN of this guest. The 4th character must be P,
												and the 5th character must be the first letter of the
												last name. A sample PAN is rejected.
											</p>
										</div>
									)}

									{/* Conditional Passport */}
									{passportRequired && (
										<div className={cn(GUEST_FIELD, "max-w-sm")}>
											<Label className={GUEST_LABEL}>Passport Number</Label>
											<Input
												className={GUEST_INPUT}
												value={traveller.pNum || ""}
												onChange={(e) =>
													updateTraveller(
														roomIdx,
														travIdx,
														"pNum",
														e.target.value.toUpperCase(),
													)
												}
												placeholder="Passport number"
											/>
										</div>
									)}
								</div>
							);
						})}
					</CardContent>
				</Card>
			))}

			{/* Contact / Delivery Info */}
			<Card>
				<CardHeader>
					<CardTitle className="flex items-center gap-2 text-lg">
						<Mail className="w-5 h-5" />
						Contact Information
					</CardTitle>
				</CardHeader>
				<CardContent className="space-y-4">
					<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
						<div className={GUEST_FIELD}>
							<Label className={GUEST_LABEL}>Email Address</Label>
							<Input
								type="email"
								className={GUEST_INPUT}
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								placeholder="[email protected]"
								required
							/>
						</div>
						<div className={GUEST_FIELD}>
							<Label className={GUEST_LABEL}>Phone Number</Label>
							<div className="flex gap-2 items-center">
								<Select value={dialCode} onValueChange={(v) => setDialCode(v)}>
									<SelectTrigger className="h-10 w-[5.25rem] shrink-0 px-2.5">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="+91">+91</SelectItem>
										<SelectItem value="+1">+1</SelectItem>
										<SelectItem value="+44">+44</SelectItem>
										<SelectItem value="+971">+971</SelectItem>
										<SelectItem value="+61">+61</SelectItem>
										<SelectItem value="+65">+65</SelectItem>
									</SelectContent>
								</Select>
								<Input
									type="tel"
									className={cn(GUEST_INPUT, "flex-1 min-w-0")}
									value={phone}
									onChange={(e) =>
										setPhone(e.target.value.replace(/\D/g, ""))
									}
									placeholder="Phone number"
									required
								/>
							</div>
						</div>
					</div>
				</CardContent>
			</Card>

			{showHoldBooking && (
			<Card>
				<CardContent className="p-6">
					<div className="flex items-center justify-between">
						<div>
							<p className="font-medium text-gray-900">Booking Type</p>
							<p className="text-sm text-gray-500">
								{isHoldBooking
									? "Hold the room without payment. Confirm before the deadline."
									: "Instant booking — room is confirmed immediately with payment."}
							</p>
						</div>
						<div className="flex gap-2">
							<Button
								type="button"
								variant={!isHoldBooking ? "default" : "outline"}
								size="sm"
								onClick={() => setIsHoldBooking(false)}
							>
								Instant Book
							</Button>
							<Button
								type="button"
								variant={isHoldBooking ? "default" : "outline"}
								size="sm"
								onClick={() => setIsHoldBooking(true)}
							>
								Hold Room
							</Button>
						</div>
					</div>
				</CardContent>
			</Card>
			)}

			{/* Validation Errors */}
			{errors.length > 0 && (
				<Alert variant="destructive" ref={errorsRef}>
					<AlertCircle className="h-4 w-4" />
					<AlertDescription>
						<ul className="list-disc list-inside space-y-1">
							{errors.map((err, i) => (
								<li key={i} className="text-sm">
									{err}
								</li>
							))}
						</ul>
					</AlertDescription>
				</Alert>
			)}

			{/* Submit */}
			<div className="flex items-center justify-between">
				<div>
					<p className="text-sm text-gray-600">Total Amount</p>
					<p className="text-2xl font-bold text-blue-600">
						{currency === "INR"
							? `₹${tboMode ? formatExactFareInr(totalAmount) : formatTravelPriceInr(totalAmount)}`
							: `${currency} ${Math.round(totalAmount).toLocaleString("en-US", { maximumFractionDigits: 0 })}`}
					</p>
				</div>
				<Button
					type="submit"
					size="lg"
					className="bg-blue-600 hover:bg-blue-700 px-8"
					disabled={isSubmitting || submitDisabled}
				>
					<Phone className="w-4 h-4 mr-2" />
					{isSubmitting
						? "Processing..."
						: submitLabel ||
							(isHoldBooking && showHoldBooking ? "Hold Room" : "Book Now")}
				</Button>
			</div>
		</form>
	);
}
