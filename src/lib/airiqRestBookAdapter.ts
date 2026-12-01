/**
 * Build AirIQ REST book request from portal passenger/contact/SSR payloads,
 * and adapt booking replies to the legacy _meta shape.
 */

import type {
	AiriqRestBookRequest,
	AiriqRestBookPax,
	AiriqRestPaxType,
	AiriqRestBookingDetails,
	AiriqRestRepriceResponse,
} from "@/types/airiqRest";

interface IncomingPassenger {
	Title: string;
	FirstName: string;
	LastName: string;
	DateOfBirth: string;
	Gender: number | string;
	PaxType: number | string;
	PassportNo?: string;
	PassportExpiry?: string;
	PassportIssuedDate?: string;
	PassportIssueDate?: string;
	PassportCountryCode?: string;
	PassportIssueCountryCode?: string;
	Nationality?: string;
	ContactNo?: string;
	Email?: string;
	FFAirlineCode?: string;
	FFNumber?: string;
	DocumentType?: string;
	DocumentId?: string;
	IsLeadPax?: boolean;
}

interface ContactInfo {
	countryCode?: string;
	contactNumber?: string;
	emailId?: string;
}

interface GSTInfoInput {
	gstNumber?: string;
	gstCompanyName?: string;
	gstAddress?: string;
	gstEmailId?: string;
	gstMobileNumber?: string;
}

interface SSRSelection {
	baggage?: Record<string, { Id: string; Price?: number; label?: string; journey_index?: number } | null>;
	meals?: Record<string, { Id: string; Price?: number; label?: string; journey_index?: number; segment_index?: number } | null>;
	seats?: Record<string, { SeatID: string; Price?: number; label?: string; desc?: string; journey_index?: number; segment_index?: number } | null>;
	otherServices?: Record<string, { Id: string; Price?: number; label?: string; journey_index?: number; segment_index?: number } | null>;
}

function toYmd(dateStr: string): string | undefined {
	if (!dateStr) return undefined;
	if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
	if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) {
		const [dd, mm, yyyy] = dateStr.split("/");
		return `${yyyy}-${mm}-${dd}`;
	}
	const d = new Date(dateStr);
	if (Number.isNaN(d.getTime())) return undefined;
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

function mapGender(gender: number | string): "male" | "female" {
	if (typeof gender === "string") {
		const g = gender.toLowerCase();
		if (g === "female" || g === "f" || g === "2") return "female";
		return "male";
	}
	return gender === 2 ? "female" : "male";
}

function mapPaxType(paxType: number | string): AiriqRestPaxType {
	if (typeof paxType === "string") {
		const u = paxType.toUpperCase();
		if (u === "CHD" || u === "CHILD" || u === "2") return "CHILD";
		if (u === "INF" || u === "INFANT" || u === "3") return "INFANT";
		return "ADULT";
	}
	if (paxType === 2) return "CHILD";
	if (paxType === 3) return "INFANT";
	return "ADULT";
}

function normalizeTitle(
	title: string,
	paxType: AiriqRestPaxType,
	gender: "male" | "female",
): string {
	const t = (title || "").trim();
	if (paxType === "ADULT") {
		const allowed = ["Mr", "Mrs", "Ms", "Miss", "Dr"];
		if (allowed.includes(t)) return t;
		return gender === "female" ? "Ms" : "Mr";
	}
	const allowed = ["Mstr", "Miss", "Ms"];
	if (allowed.includes(t)) return t;
	if (t === "Master") return "Mstr";
	return gender === "female" ? "Miss" : "Mstr";
}

function normalizePhone(contact?: ContactInfo, passengers?: IncomingPassenger[]): string {
	const raw =
		contact?.contactNumber?.replace(/\D/g, "") ||
		passengers?.find((p) => p.ContactNo)?.ContactNo?.replace(/\D/g, "") ||
		"";
	const cc = (contact?.countryCode || "91").replace(/\D/g, "");
	if (raw.length === 10 && /^[6-9]/.test(raw)) return raw;
	if (raw.startsWith("91") && raw.length === 12) return raw.slice(2);
	if (raw.length >= 10) return raw;
	if (cc && raw) return `${cc}${raw}`.replace(/^0+/, "");
	return raw;
}

function paxSortKey(p: IncomingPassenger): number {
	const t = mapPaxType(p.PaxType);
	if (t === "ADULT") return 0;
	if (t === "CHILD") return 1;
	return 2;
}

function ancillaryPriceSum(ssrData?: SSRSelection): number {
	if (!ssrData) return 0;
	let sum = 0;
	const add = (rec?: Record<string, { Price?: number } | null>) => {
		if (!rec) return;
		for (const v of Object.values(rec)) {
			if (v?.Price) sum += Number(v.Price) || 0;
		}
	};
	add(ssrData.baggage as Record<string, { Price?: number } | null>);
	add(ssrData.meals as Record<string, { Price?: number } | null>);
	add(ssrData.seats as Record<string, { Price?: number } | null>);
	add(ssrData.otherServices as Record<string, { Price?: number } | null>);
	return sum;
}

function attachAncillariesForPax(
	paxIndex: number,
	ssrData?: SSRSelection,
): AiriqRestBookPax["ancillaries"] | undefined {
	if (!ssrData) return undefined;
	const key = String(paxIndex);
	const anc: NonNullable<AiriqRestBookPax["ancillaries"]> = {};

	const seat = ssrData.seats?.[key];
	if (seat?.SeatID) {
		anc.seat = [
			{
				code: seat.SeatID,
				label: seat.desc || seat.label,
				journey_index: seat.journey_index ?? 0,
				segment_index: seat.segment_index ?? 0,
			},
		];
	}
	const bag = ssrData.baggage?.[key];
	if (bag?.Id) {
		anc.baggage = [
			{
				code: bag.Id,
				label: bag.label,
				journey_index: bag.journey_index ?? 0,
			},
		];
	}
	const meal = ssrData.meals?.[key];
	if (meal?.Id) {
		anc.meal = [
			{
				code: meal.Id,
				label: meal.label,
				journey_index: meal.journey_index ?? 0,
				segment_index: meal.segment_index ?? 0,
			},
		];
	}
	const other = ssrData.otherServices?.[key];
	if (other?.Id) {
		anc.other = [
			{
				code: other.Id,
				label: other.label,
				journey_index: other.journey_index ?? 0,
				segment_index: other.segment_index,
			},
		];
	}

	if (!anc.seat && !anc.baggage && !anc.meal && !anc.other) return undefined;
	return anc;
}

export function buildAiriqRestBookRequest(opts: {
	reprice: AiriqRestRepriceResponse;
	passengers: IncomingPassenger[];
	contactInfo?: ContactInfo;
	gstInfo?: GSTInfoInput;
	ssrData?: SSRSelection;
	preferHold?: boolean;
}): AiriqRestBookRequest {
	const { reprice, passengers, contactInfo, gstInfo, ssrData, preferHold } =
		opts;
	const reqs = reprice.booking_requirements;
	const sorted = [...passengers].sort((a, b) => paxSortKey(a) - paxSortKey(b));

	const pax_details: AiriqRestBookPax[] = sorted.map((p, index) => {
		const pax_type = mapPaxType(p.PaxType);
		const gender = mapGender(p.Gender);
		const title = normalizeTitle(p.Title, pax_type, gender);
		const dob = toYmd(p.DateOfBirth);

		// Docs: always send dob for children/infants; adults when dob_applicable.adt
		const needsDob =
			pax_type !== "ADULT" || Boolean(reqs?.dob_applicable?.adt);

		const entry: AiriqRestBookPax = {
			first_name: p.FirstName.trim(),
			last_name: p.LastName.trim(),
			pax_type,
			title,
			gender,
		};

		if (needsDob && dob) entry.dob = dob;
		else if (dob) entry.dob = dob;

		if (reqs?.passport_mandatory || p.PassportNo) {
			const nationality =
				p.Nationality?.trim()?.toUpperCase()?.slice(0, 2) ||
				p.PassportCountryCode?.trim()?.toUpperCase()?.slice(0, 2) ||
				"IN";
			const issueCountry =
				p.PassportIssueCountryCode?.trim()?.toUpperCase()?.slice(0, 2) ||
				p.PassportCountryCode?.trim()?.toUpperCase()?.slice(0, 2) ||
				nationality;
			entry.passport_details = {
				passport_number: (p.PassportNo || "").trim(),
				passport_expiry_date: toYmd(p.PassportExpiry || "") || "",
				nationality,
				passport_issue_country: issueCountry,
			};
			const issueDate = toYmd(
				p.PassportIssueDate || p.PassportIssuedDate || "",
			);
			if (issueDate || reqs?.passport_issue_date_mandatory) {
				entry.passport_details.passport_issue_date = issueDate || "";
			}
		}

		if (reqs?.document_details && p.DocumentId?.trim()) {
			entry.document_details = {
				document_type: (p.DocumentType || "STUDENTID").trim().toUpperCase(),
				document_id: p.DocumentId.trim().slice(0, 50),
			};
		}

		if (pax_type === "ADULT" && p.FFAirlineCode && p.FFNumber) {
			const code = p.FFAirlineCode.toUpperCase();
			if (
				!reqs?.frequent_flyer_airlines?.length ||
				reqs.frequent_flyer_airlines.some(
					(c) => c.toUpperCase() === code,
				)
			) {
				entry.frequent_flyer = { [code]: p.FFNumber.replace(/[^A-Za-z0-9]/g, "") };
			}
		}

		const anc = attachAncillariesForPax(index, ssrData);
		if (anc) entry.ancillaries = anc;

		return entry;
	});

	const email =
		contactInfo?.emailId?.trim() ||
		sorted.find((p) => p.Email)?.Email?.trim() ||
		"";
	const phone = normalizePhone(contactInfo, sorted);

	const netFare = Number(reprice.price?.total?.net_fare ?? 0);
	const agreed_total = Math.round((netFare + ancillaryPriceSum(ssrData)) * 100) / 100;

	const is_hold = Boolean(preferHold && reqs?.is_hold);

	const body: AiriqRestBookRequest = {
		itinerary_id: reprice.itinerary_id,
		is_hold,
		pax_details,
		contact_details: { email, phone },
		agreed_total,
	};

	if (reqs?.is_gst_applicable && gstInfo?.gstNumber) {
		body.gst_details = {
			name: gstInfo.gstCompanyName || "",
			number: gstInfo.gstNumber,
			address: gstInfo.gstAddress || "",
			email: gstInfo.gstEmailId || email,
			mobile: (gstInfo.gstMobileNumber || phone).replace(/\D/g, "").slice(-10),
		};
	}

	return body;
}

export function extractPnrsFromRestBooking(details: AiriqRestBookingDetails): {
	airIqPNR: string;
	airlinePNR: string;
	ticketNumbers: string[];
} {
	const airIqPNR = details.booking_id || "";
	let airlinePNR = "";
	const ticketNumbers: string[] = [];

	for (const journey of details.journeys || []) {
		for (const pax of journey.passengers || []) {
			if (!airlinePNR && (pax.airline_pnr || pax.pnr)) {
				airlinePNR = pax.airline_pnr || pax.pnr || "";
			}
			if (pax.ticket_number) ticketNumbers.push(pax.ticket_number);
		}
	}

	return { airIqPNR, airlinePNR: airlinePNR || airIqPNR, ticketNumbers };
}

export function adaptRestBookingToLegacyMeta(
	details: AiriqRestBookingDetails,
	opts?: { isHold?: boolean; allowHold?: boolean },
) {
	const status = (details.status || "").toUpperCase();
	const pnrs = extractPnrsFromRestBooking(details);
	const isSuccess = status === "SUCCESS" || status === "ONHOLD";
	const isPending =
		status === "PENDING" || status === "HOLDPENDING";
	const isBlockPNR = status === "ONHOLD" || Boolean(opts?.isHold);

	return {
		...details,
		Status: {
			Error: isSuccess || isPending ? "" : details.status || "FAILED",
			ResultCode: isSuccess ? "1" : isPending ? "2" : "0",
			SequenceID: details.booking_id,
		},
		TrackId: details.booking_id,
		_meta: {
			isSuccess,
			isPending,
			isBlockPNR,
			allowBlockPNR: Boolean(opts?.allowHold),
			preferBlockPNR: Boolean(opts?.isHold),
			postAncillarySupported: false,
			fareMasking: false,
			pnrs: {
				airIqPNR: pnrs.airIqPNR,
				airlinePNR: pnrs.airlinePNR,
			},
			bookingTrackId: details.booking_id,
			itinerary_id: details.itinerary_id,
			status: details.status,
			amount: details.amount,
			pay_till: details.pay_till,
			ticketNumbers: pnrs.ticketNumbers,
			apiVersion: "rest" as const,
		},
	};
}
