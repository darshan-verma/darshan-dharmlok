/**
 * TBO HotelBE (Book / GetBookingDetail / SendChangeRequest) — server only.
 * Mirrors the request shapes certified in scripts/tbo-hotel-uat-client.mjs.
 */
import type { TboGuestInput } from "@/lib/tboGuestValidation";

const HOTEL_BE_BASE = (
	process.env.TBO_HOTEL_BE_API_URL ||
	"https://HotelBE.tektravels.com/hotelservice.svc/rest"
).replace(/\/$/, "");

const AUTH_BASE = (
	process.env.TBO_HOTEL_AUTH_API_URL ||
	"http://Sharedapi.tektravels.com/SharedData.svc/rest"
).replace(/\/$/, "");

function hotelCreds() {
	const username =
		process.env.TBO_HOTEL_USER_ID || process.env.TEKTRAVELS_USER_ID || "";
	const password =
		process.env.TBO_HOTEL_PASSWORD || process.env.TEKTRAVELS_PASSWORD || "";
	if (!username || !password) {
		throw new Error("TBO hotel credentials are not configured");
	}
	return { username, password };
}

export function tboEndUserIp(): string {
	return process.env.TBO_HOTEL_END_USER_IP || "192.168.1.1";
}

function basicAuthHeader() {
	const { username, password } = hotelCreds();
	return "Basic " + Buffer.from(`${username}:${password}`).toString("base64");
}

let cachedToken: { token: string; day: string } | null = null;

/** TokenId is valid for the calendar day (00:00–23:59). */
export async function getTboHotelToken(forceRefresh = false): Promise<string> {
	const day = new Date().toISOString().slice(0, 10);
	if (!forceRefresh && cachedToken?.day === day) return cachedToken.token;

	const { username, password } = hotelCreds();
	const res = await fetch(`${AUTH_BASE}/Authenticate`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			ClientId: process.env.TBO_HOTEL_CLIENT_ID || "ApiIntegrationNew",
			UserName: username,
			Password: password,
			EndUserIp: tboEndUserIp(),
		}),
	});
	const json = (await res.json().catch(() => ({}))) as {
		Status?: number;
		TokenId?: string;
		Error?: { ErrorMessage?: string };
	};
	if (json.Status !== 1 || !json.TokenId) {
		throw new Error(
			`TBO Authenticate failed: ${json.Error?.ErrorMessage || res.status}`,
		);
	}
	cachedToken = { token: json.TokenId, day };
	return json.TokenId;
}

export class TboTimeoutError extends Error {
	constructor(endpoint: string) {
		super(`TBO ${endpoint} timed out`);
		this.name = "TboTimeoutError";
	}
}

async function hotelBeCall<T = Record<string, unknown>>(
	endpoint: string,
	body: Record<string, unknown>,
	timeoutMs = 120_000,
): Promise<T> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const res = await fetch(`${HOTEL_BE_BASE}/${endpoint}`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Authorization: basicAuthHeader(),
			},
			body: JSON.stringify(body),
			signal: controller.signal,
		});
		const text = await res.text();
		console.log(
			`🏨 TBO HotelBE ${endpoint} → HTTP ${res.status}: ${text.slice(0, 600)}`,
		);
		try {
			return JSON.parse(text) as T;
		} catch {
			throw new Error(
				`TBO ${endpoint} returned invalid JSON (HTTP ${res.status})`,
			);
		}
	} catch (e) {
		if (e instanceof Error && e.name === "AbortError") {
			throw new TboTimeoutError(endpoint);
		}
		throw e;
	} finally {
		clearTimeout(timer);
	}
}

function redactToken(body: Record<string, unknown>) {
	return { ...body, TokenId: "[redacted]" };
}

export function buildHotelRoomsDetails(
	rooms: { travellerInfo: TboGuestInput[] }[],
	contact: { email: string; phone: string },
) {
	return rooms.map((room) => {
		const leadIdx = room.travellerInfo.findIndex((t) => t.pt === "ADULT");
		const lead = leadIdx >= 0 ? room.travellerInfo[leadIdx] : undefined;
		const leadPan = lead?.pan?.trim().toUpperCase() || "";
		return {
			HotelPassenger: room.travellerInfo.map((t, i) => {
				const isLead = i === leadIdx;
				const ownPan = t.pan?.trim().toUpperCase() || "";
				// TBO returns "PAN is mandatory" unless every passenger carries a PAN,
				// even when PreBook says PanCountRequired = 1.
				const pan = ownPan || leadPan;
				const pax: Record<string, unknown> = {
					Title: t.ti,
					FirstName: t.fN.trim(),
					LastName: t.lN.trim(),
					PaxType: t.pt === "CHILD" ? 2 : 1,
					LeadPassenger: isLead,
				};
				if (t.pt === "CHILD") {
					pax.Age = Number(t.age);
					if (lead && leadPan) {
						pax.GuardianDetails = {
							Title: lead.ti,
							FirstName: lead.fN.trim(),
							LastName: lead.lN.trim(),
							PAN: leadPan,
						};
					}
				}
				if (isLead) {
					pax.Email = contact.email;
					pax.Phoneno = contact.phone;
				}
				if (pan) pax.PAN = pan;
				if (t.pNum) pax.PassportNo = t.pNum.trim().toUpperCase();
				return pax;
			}),
		};
	});
}

export interface TboBookResult {
	ResponseStatus?: number;
	Status?: number;
	HotelBookingStatus?: string;
	ConfirmationNo?: string;
	BookingRefNo?: string;
	BookingId?: number;
	TraceId?: string;
	InvoiceNumber?: string;
	IsPriceChanged?: boolean;
	Error?: { ErrorCode?: number; ErrorMessage?: string };
}

export async function tboHotelBook(params: {
	bookingCode: string;
	netAmount: number;
	clientReference: string;
	guestNationality?: string;
	hotelRoomsDetails: ReturnType<typeof buildHotelRoomsDetails>;
	isPackageFare?: boolean;
}) {
	const tokenId = await getTboHotelToken();
	const request: Record<string, unknown> = {
		EndUserIp: tboEndUserIp(),
		TokenId: tokenId,
		BookingCode: params.bookingCode,
		GuestNationality: params.guestNationality || "IN",
		IsVoucherBooking: true,
		NetAmount: Number(params.netAmount),
		RequestedBookingMode: 5,
		ClientReference: params.clientReference,
		HotelRoomsDetails: params.hotelRoomsDetails,
	};
	if (params.isPackageFare) request.IsPackageFare = true;

	const response = await hotelBeCall<{ BookResult?: TboBookResult }>(
		"book/",
		request,
		180_000,
	);
	return { request: redactToken(request), result: response.BookResult || {} };
}

export interface TboBookingDetailResult {
	ResponseStatus?: number;
	HotelBookingStatus?: string;
	ConfirmationNo?: string;
	BookingRefNo?: string;
	BookingId?: number;
	TBOReferenceNo?: string;
	TraceId?: string;
	InvoiceNo?: string;
	HotelName?: string;
	CheckInDate?: string;
	CheckOutDate?: string;
	Error?: { ErrorCode?: number; ErrorMessage?: string };
	[key: string]: unknown;
}

export async function tboGetBookingDetail(params: {
	bookingId?: number | null;
	confirmationNo?: string | null;
	traceId?: string | null;
	firstName?: string;
	lastName?: string;
}) {
	const tokenId = await getTboHotelToken();
	const request: Record<string, unknown> = {
		EndUserIp: tboEndUserIp(),
		TokenId: tokenId,
	};
	if (params.bookingId) request.BookingId = Number(params.bookingId);
	if (params.confirmationNo) {
		request.ConfirmationNo = params.confirmationNo;
		if (params.firstName) request.FirstName = params.firstName;
		if (params.lastName) request.LastName = params.lastName;
	}
	if (params.traceId) request.TraceId = params.traceId;

	const response = await hotelBeCall<{
		GetBookingDetailResult?: TboBookingDetailResult;
	}>("Getbookingdetail", request, 60_000);
	return {
		request: redactToken(request),
		result: response.GetBookingDetailResult || {},
	};
}

export interface TboChangeRequestResult {
	ResponseStatus?: number;
	ChangeRequestId?: number;
	ChangeRequestStatus?: number;
	RefundedAmount?: number;
	CancellationCharge?: number;
	TraceId?: string;
	Error?: { ErrorCode?: number; ErrorMessage?: string };
}

/** RequestType 4 = full cancellation. */
export async function tboCancelBooking(params: {
	bookingId: number;
	confirmationNo?: string | null;
	remarks?: string;
}) {
	const tokenId = await getTboHotelToken();
	const request: Record<string, unknown> = {
		EndUserIp: tboEndUserIp(),
		TokenId: tokenId,
		RequestType: 4,
		Remarks: params.remarks || "Cancelled by customer via Dharmlok portal",
		BookingId: Number(params.bookingId),
	};
	if (params.confirmationNo) request.ConfirmationNo = params.confirmationNo;
	const response = await hotelBeCall<{
		HotelChangeRequestResult?: TboChangeRequestResult;
	}>("SendChangeRequest", request, 120_000);
	return {
		request: redactToken(request),
		result: response.HotelChangeRequestResult || {},
	};
}

export async function tboGetChangeRequestStatus(changeRequestId: number) {
	const tokenId = await getTboHotelToken();
	const request: Record<string, unknown> = {
		EndUserIp: tboEndUserIp(),
		TokenId: tokenId,
		ChangeRequestId: Number(changeRequestId),
	};
	const response = await hotelBeCall<{
		HotelChangeRequestStatusResult?: TboChangeRequestResult;
	}>("GetChangeRequestStatus", request, 60_000);
	return {
		request: redactToken(request),
		result: response.HotelChangeRequestStatusResult || {},
	};
}

/** ChangeRequestStatus: 0 NotSet, 1 Pending, 2 InProgress, 3 Processed, 4 Rejected. */
export function changeRequestStatusLabel(code?: number): string {
	switch (code) {
		case 1:
			return "PENDING";
		case 2:
			return "IN_PROGRESS";
		case 3:
			return "PROCESSED";
		case 4:
			return "REJECTED";
		default:
			return "UNKNOWN";
	}
}

export function mapTboBookingStatus(s?: string): string {
	const v = (s || "").toLowerCase();
	if (v === "confirmed" || v === "vouchered") return "CONFIRMED";
	if (v.includes("cancel")) return "CANCELLED";
	if (v === "failed") return "FAILED";
	return "PENDING";
}
