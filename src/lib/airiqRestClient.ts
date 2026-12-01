/**
 * AirIQ Flight API REST client (api-test.airiqtech.com).
 */

import {
	getAiriqRestToken,
	clearAiriqRestTokenCache,
	getAiriqRestBaseUrl,
} from "@/services/airiqRestAuth";
import type {
	AiriqRestSearchRequest,
	AiriqRestSearchResponse,
	AiriqRestRepriceRequest,
	AiriqRestRepriceResponse,
	AiriqRestBookRequest,
	AiriqRestBookingDetails,
	AiriqRestAncillariesResponse,
	AiriqRestSeatMapResponse,
	AiriqRestErrorBody,
} from "@/types/airiqRest";

export class AiriqRestApiError extends Error {
	status: number;
	code?: number;
	traceId?: string;
	body?: AiriqRestErrorBody;

	constructor(
		message: string,
		opts: {
			status: number;
			code?: number;
			traceId?: string;
			body?: AiriqRestErrorBody;
		},
	) {
		super(message);
		this.name = "AiriqRestApiError";
		this.status = opts.status;
		this.code = opts.code;
		this.traceId = opts.traceId;
		this.body = opts.body;
	}
}

const DEFAULT_TIMEOUT_MS = Math.max(
	15_000,
	parseInt(process.env.AIRIQ_REQUEST_TIMEOUT_MS || "60000", 10) || 60_000,
);

const SEARCH_TIMEOUT_MS = Math.max(
	DEFAULT_TIMEOUT_MS,
	parseInt(process.env.AIRIQ_SEARCH_TIMEOUT_MS || "90000", 10) || 90_000,
);

const BOOK_TIMEOUT_MS = Math.max(
	DEFAULT_TIMEOUT_MS,
	parseInt(process.env.AIRIQ_BOOK_TIMEOUT_MS || "120000", 10) || 120_000,
);

interface RestRequestConfig {
	path: string;
	body?: unknown;
	timeoutMs?: number;
	acceptGzip?: boolean;
}

async function airiqRestRequest<T>(
	config: RestRequestConfig,
	isRetry = false,
): Promise<T> {
	const {
		path,
		body,
		timeoutMs = DEFAULT_TIMEOUT_MS,
		acceptGzip = false,
	} = config;
	const baseUrl = getAiriqRestBaseUrl();
	const token = await getAiriqRestToken();
	const url = path.startsWith("http") ? path : `${baseUrl}${path}`;

	const controller = new AbortController();
	const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

	const headers: Record<string, string> = {
		"Content-Type": "application/json",
		Authorization: `Bearer ${token}`,
	};
	if (acceptGzip) {
		headers["Accept-Encoding"] = "gzip";
	}

	let response: Response;
	try {
		response = await fetch(url, {
			method: "POST",
			headers,
			body: body !== undefined ? JSON.stringify(body) : undefined,
			signal: controller.signal,
		});
	} finally {
		clearTimeout(timeoutId);
	}

	const text = await response.text();
	let data: unknown = null;
	if (text) {
		try {
			data = JSON.parse(text);
		} catch {
			if (!response.ok) {
				throw new AiriqRestApiError(
					`AirIQ ${path} failed: ${response.status} - ${text.slice(0, 500)}`,
					{ status: response.status },
				);
			}
			throw new Error(`AirIQ ${path}: invalid JSON response`);
		}
	}

	if (!response.ok) {
		const errBody = (data || {}) as AiriqRestErrorBody;
		const msg =
			errBody.message ||
			`AirIQ ${path} failed: ${response.status} ${response.statusText}`;

		if (
			!isRetry &&
			response.status === 401 &&
			(errBody.code === 9001 || /token|auth/i.test(msg))
		) {
			console.log("[AirIQ REST] 401 — clearing token and retrying once");
			await clearAiriqRestTokenCache();
			return airiqRestRequest<T>(config, true);
		}

		console.error(`[AirIQ REST] ${path} error:`, {
			status: response.status,
			code: errBody.code,
			message: msg,
			traceId: errBody.traceId,
			errors: errBody.errors,
		});

		throw new AiriqRestApiError(msg, {
			status: response.status,
			code: errBody.code,
			traceId: errBody.traceId,
			body: errBody,
		});
	}

	return data as T;
}

export async function searchFlightsRest(
	params: AiriqRestSearchRequest,
): Promise<AiriqRestSearchResponse> {
	return airiqRestRequest<AiriqRestSearchResponse>({
		path: "/flights/search",
		body: params,
		timeoutMs: SEARCH_TIMEOUT_MS,
		acceptGzip: true,
	});
}

export async function repriceFlightsRest(
	params: AiriqRestRepriceRequest,
): Promise<AiriqRestRepriceResponse> {
	return airiqRestRequest<AiriqRestRepriceResponse>({
		path: "/flights/reprice",
		body: params,
		timeoutMs: DEFAULT_TIMEOUT_MS,
	});
}

export async function getAncillariesRest(
	itineraryId: string,
): Promise<AiriqRestAncillariesResponse> {
	return airiqRestRequest<AiriqRestAncillariesResponse>({
		path: "/flights/ancillaries",
		body: { itinerary_id: itineraryId },
		timeoutMs: DEFAULT_TIMEOUT_MS,
	});
}

export async function getSeatMapRest(
	itineraryId: string,
): Promise<AiriqRestSeatMapResponse> {
	return airiqRestRequest<AiriqRestSeatMapResponse>({
		path: "/flights/seat-map",
		body: { itinerary_id: itineraryId },
		timeoutMs: Math.max(
			5_000,
			parseInt(process.env.AIRIQ_SEAT_MAP_TIMEOUT_MS || "30000", 10) || 30_000,
		),
	});
}

export async function bookFlightRest(
	params: AiriqRestBookRequest,
): Promise<AiriqRestBookingDetails> {
	return airiqRestRequest<AiriqRestBookingDetails>({
		path: "/flights/book",
		body: params,
		timeoutMs: BOOK_TIMEOUT_MS,
	});
}

export async function getBookingDetailsRest(params: {
	booking_id?: string;
	itinerary_id?: string;
}): Promise<AiriqRestBookingDetails> {
	return airiqRestRequest<AiriqRestBookingDetails>({
		path: "/flights/booking/details",
		body: params,
		timeoutMs: DEFAULT_TIMEOUT_MS,
	});
}

export async function validateHoldRest(params: {
	booking_id: string;
}): Promise<{
	booking_id: string;
	status: string;
	pay_till?: string;
	validated_at?: string;
	valid_until?: string;
	expires_in?: number;
}> {
	return airiqRestRequest({
		path: "/flights/booking/validate-hold",
		body: params,
		timeoutMs: DEFAULT_TIMEOUT_MS,
	});
}

export async function confirmHoldRest(params: {
	booking_id: string;
}): Promise<AiriqRestBookingDetails> {
	return airiqRestRequest<AiriqRestBookingDetails>({
		path: "/flights/booking/confirm-hold",
		body: { booking_id: params.booking_id },
		timeoutMs: BOOK_TIMEOUT_MS,
	});
}

export async function releaseHoldRest(params: {
	booking_id: string;
}): Promise<AiriqRestBookingDetails> {
	return airiqRestRequest<AiriqRestBookingDetails>({
		path: "/flights/booking/release",
		body: params,
		timeoutMs: DEFAULT_TIMEOUT_MS,
	});
}

export async function getCancellationChargesRest(params: {
	booking_id: string;
	type?: "CANCELLATION" | "VOID" | "NO_SHOW";
	passengers?: Array<{
		passenger_index: number;
		first_name: string;
		last_name: string;
		journey_indexes: number[];
	}>;
}): Promise<{
	booking_id: string;
	charges_available: boolean;
	message?: string;
	trip_type?: string;
	passengers?: Array<{
		passenger_index: number;
		first_name?: string;
		last_name?: string;
		pax_type?: string;
		total_paid?: number;
		total_charges?: number;
		refund_amount?: number;
	}>;
	total?: {
		total_paid?: number;
		total_charges?: number;
		refund_amount?: number;
	};
	expires_in?: number;
	expires_at?: string;
}> {
	return airiqRestRequest({
		path: "/flights/booking/cancellation/charges",
		body: params,
		timeoutMs: DEFAULT_TIMEOUT_MS,
	});
}

export async function cancelBookingRest(params: {
	booking_id: string;
	type?: "CANCELLATION" | "VOID" | "NO_SHOW";
	reason?: string;
	passengers?: Array<{
		passenger_index: number;
		first_name: string;
		last_name: string;
		journey_indexes: number[];
	}>;
}): Promise<{
	booking_id: string;
	amendment_id?: string;
	state?: string;
	status?: string;
	total_charges?: number;
	refund_amount?: number;
	message?: string;
	[key: string]: unknown;
}> {
	return airiqRestRequest({
		path: "/flights/booking/cancel",
		body: params,
		timeoutMs: BOOK_TIMEOUT_MS,
	});
}

export async function getBookingModificationsRest(params: {
	booking_id: string;
}): Promise<{
	booking_id: string;
	modifications?: Array<Record<string, unknown>>;
	[key: string]: unknown;
}> {
	return airiqRestRequest({
		path: "/flights/booking/modifications",
		body: params,
		timeoutMs: DEFAULT_TIMEOUT_MS,
	});
}

export async function getBookingAncillariesRest(params: {
	booking_id: string;
}): Promise<AiriqRestAncillariesResponse> {
	return airiqRestRequest<AiriqRestAncillariesResponse>({
		path: "/flights/booking/ancillaries",
		body: params,
		timeoutMs: DEFAULT_TIMEOUT_MS,
	});
}

export async function getBookingSeatMapRest(params: {
	booking_id: string;
}): Promise<AiriqRestSeatMapResponse> {
	return airiqRestRequest<AiriqRestSeatMapResponse>({
		path: "/flights/booking/seat-map",
		body: params,
		timeoutMs: Math.max(
			5_000,
			parseInt(process.env.AIRIQ_SEAT_MAP_TIMEOUT_MS || "30000", 10) || 30_000,
		),
	});
}

export async function confirmBookingAncillariesRest(params: {
	booking_id: string;
	agreed_total: number;
	passengers: Array<{
		passenger_index: number;
		first_name: string;
		last_name: string;
		ancillaries?: AiriqRestBookRequest["pax_details"][0]["ancillaries"];
	}>;
}): Promise<{
	booking_id: string;
	amendment_id?: string;
	state?: string;
	[key: string]: unknown;
}> {
	return airiqRestRequest({
		path: "/flights/booking/ancillaries/confirm",
		body: params,
		timeoutMs: BOOK_TIMEOUT_MS,
	});
}

export async function reissueSearchRest(params: {
	booking_id: string;
	journey_index: number;
	date: string;
	passengers?: Array<{
		passenger_index: number;
		first_name: string;
		last_name: string;
	}>;
}): Promise<Record<string, unknown>> {
	return airiqRestRequest({
		path: "/flights/booking/reissue/search",
		body: params,
		timeoutMs: SEARCH_TIMEOUT_MS,
		acceptGzip: true,
	});
}

export async function reissuePriceRest(params: {
	booking_id: string;
	items: Array<{ optionid: string; price_id: string }>;
	ancillaries?: unknown;
}): Promise<Record<string, unknown>> {
	return airiqRestRequest({
		path: "/flights/booking/reissue/price",
		body: params,
		timeoutMs: DEFAULT_TIMEOUT_MS,
	});
}

export async function reissueConfirmRest(params: {
	booking_id: string;
	agreed_total: number;
}): Promise<Record<string, unknown>> {
	return airiqRestRequest({
		path: "/flights/booking/reissue/confirm",
		body: params,
		timeoutMs: BOOK_TIMEOUT_MS,
	});
}

export async function reissueRequestRest(params: {
	booking_id: string;
	items?: Array<{ optionid: string; price_id: string }>;
	remarks?: string;
}): Promise<Record<string, unknown>> {
	return airiqRestRequest({
		path: "/flights/booking/reissue/request",
		body: params,
		timeoutMs: DEFAULT_TIMEOUT_MS,
	});
}

export async function getAccountBalanceRest(): Promise<{
	balance?: number;
	available?: number;
	credit_limit?: number;
	currency?: string;
	locked?: boolean;
	[key: string]: unknown;
}> {
	return airiqRestRequest({
		path: "/account/balance",
		body: {},
		timeoutMs: 15_000,
	});
}

/** Detect AirIQ REST booking ids (e.g. AIOR658573). */
export function looksLikeAiriqRestBookingId(id: string | undefined | null): boolean {
	return Boolean(id && /^AIO[A-Z0-9]/i.test(id.trim()));
}

/** Poll booking details until SUCCESS / FAILED / ONHOLD / ABORTED or timeout. */
export async function pollBookingDetailsRest(
	params: { booking_id?: string; itinerary_id?: string },
	opts?: { maxAttempts?: number; intervalMs?: number },
): Promise<AiriqRestBookingDetails> {
	const maxAttempts = opts?.maxAttempts ?? 12;
	const intervalMs = opts?.intervalMs ?? 5_000;
	let last: AiriqRestBookingDetails | null = null;

	for (let i = 0; i < maxAttempts; i++) {
		if (i > 0) {
			await new Promise((r) => setTimeout(r, intervalMs));
		}
		try {
			last = await getBookingDetailsRest(params);
		} catch (err) {
			if (
				err instanceof AiriqRestApiError &&
				err.status === 404 &&
				i < maxAttempts - 1
			) {
				continue;
			}
			throw err;
		}
		const status = (last.status || "").toUpperCase();
		if (
			status === "SUCCESS" ||
			status === "FAILED" ||
			status === "ABORTED" ||
			status === "ONHOLD" ||
			status === "PNR_RELEASED"
		) {
			return last;
		}
		// PENDING / HOLDPENDING — keep polling
	}

	if (!last) {
		throw new Error("AirIQ booking details: no response while polling");
	}
	return last;
}
