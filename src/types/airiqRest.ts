/**
 * AirIQ Flight API (REST) — types for api-test.airiqtech.com / live.
 * Source: docs/airiq-flight-api-integration.md
 */

export interface AiriqRestTokenResponse {
	token: string;
	token_type: string;
	expires_in: number;
	expires_at: string;
}

export interface AiriqRestSearchSegment {
	from: string;
	to: string;
	date: string; // YYYY-MM-DD
}

export interface AiriqRestSearchRequest {
	segments: AiriqRestSearchSegment[];
	adult: number;
	child?: number;
	infant?: number;
	cabin_class?: number; // 1 economy, 2 premium, 3 business, 4 first; 0/absent = all
	fare_types?: number[];
	direct_flight?: boolean;
	preferred_airlines?: string[];
	detail?: "journey" | "segment";
	include_fare_rules?: boolean;
	max_fares_per_option?: number;
}

export interface AiriqRestBaggageAllowance {
	kg?: number;
	pieces?: number;
}

export interface AiriqRestFareBlock {
	base_fare: number;
	yq?: number;
	yr?: number;
	airline_gst?: number;
	booking_fee?: number;
	other_taxes?: number;
	commission?: number;
	tds?: number;
	net_commission?: number;
	total_fare: number;
	net_fare: number;
	pax_count: number;
}

export interface AiriqRestPaxFareAttrs {
	fare_ref?: string;
	refundable_type?: "REFUNDABLE" | "PARTIALLY_REFUNDABLE" | "NON_REFUNDABLE" | string;
	cabin_class?: string;
	booking_class?: string;
	fare_basis?: string;
	baggage?: {
		hand?: AiriqRestBaggageAllowance;
		checkin?: AiriqRestBaggageAllowance;
	};
	fare: AiriqRestFareBlock;
}

export interface AiriqRestFareOption {
	price_id: string;
	fare_rules?: Record<string, string>;
	has_meal?: boolean;
	has_free_seat?: boolean;
	adult?: AiriqRestPaxFareAttrs;
	child?: AiriqRestPaxFareAttrs;
	infant?: AiriqRestPaxFareAttrs;
	varies_by_segment?: boolean;
}

export interface AiriqRestFlightSegment {
	segment_index: number;
	journey_index: number;
	segment_id?: string;
	from: string;
	to: string;
	airline_code: string;
	airline_name?: string;
	operating_airline_code?: string;
	operating_airline_name?: string;
	is_lcc?: boolean;
	aircraft_type?: string;
	flight_number: string;
	departure_time: string;
	departure_terminal?: string;
	arrival_time: string;
	arrival_terminal?: string;
	duration: number;
	stops?: number;
	connecting_time?: number;
	next_day?: number;
}

export interface AiriqRestSearchOption {
	optionid: string;
	segments: AiriqRestFlightSegment[];
	fare_options: AiriqRestFareOption[];
}

export interface AiriqRestSearchResultGroup {
	journey_indexes: number[];
	options: AiriqRestSearchOption[];
}

export interface AiriqRestFareRuleBand {
	allowed: boolean;
	from?: { value: number; unit: "HOURS" | "DAYS" | string };
	to?: { value: number; unit: "HOURS" | "DAYS" | string };
	amount?: number;
	percent?: number;
	text?: string;
}

export interface AiriqRestFareRule {
	cancellation?: AiriqRestFareRuleBand[];
	date_change?: AiriqRestFareRuleBand[];
}

export interface AiriqRestSearchResponse {
	search_id: string;
	status: string;
	valid_till: string;
	fare_rules?: Record<string, AiriqRestFareRule>;
	results: AiriqRestSearchResultGroup[];
}

export interface AiriqRestRepriceItem {
	optionid: string;
	price_id: string;
}

export interface AiriqRestRepriceRequest {
	items: AiriqRestRepriceItem[];
	detail?: "journey" | "segment";
}

export interface AiriqRestBookingRequirements {
	is_gst_applicable: boolean;
	is_gst_mandatory: boolean;
	pan_applicable: boolean;
	passport_mandatory: boolean;
	passport_issue_date_mandatory?: boolean;
	dob_applicable: { adt: boolean; chd: boolean; inf: boolean };
	is_hold: boolean;
	seat_applicable: boolean;
	firstname_length: number;
	lastname_length: number;
	firstname_min_length: number;
	lastname_min_length: number;
	seat_mandatory: boolean;
	meal_mandatory: boolean;
	baggage_mandatory: boolean;
	document_details: boolean;
	frequent_flyer_airlines: string[];
}

export interface AiriqRestRepriceResult {
	journey_indexes: number[];
	optionid: string;
	segments: AiriqRestFlightSegment[];
	fare: AiriqRestFareOption & {
		price_id: string;
		adult?: AiriqRestPaxFareAttrs;
		child?: AiriqRestPaxFareAttrs;
		infant?: AiriqRestPaxFareAttrs;
	};
}

export interface AiriqRestRepriceResponse {
	itinerary_id: string;
	valid_till: string;
	fare_rules?: Record<string, AiriqRestFareRule>;
	results: AiriqRestRepriceResult[];
	booking_requirements: AiriqRestBookingRequirements;
	price: {
		adult?: AiriqRestFareBlock;
		child?: AiriqRestFareBlock;
		infant?: AiriqRestFareBlock;
		total: AiriqRestFareBlock;
	};
	messages?: Array<{
		type: string;
		optionid?: string;
		message?: string;
		old_value?: number;
		new_value?: number;
	}>;
}

/** Flat ancillary item after normalize (code + journey/segment indexes). */
export interface AiriqRestAncillaryItem {
	code: string;
	label?: string;
	desc?: string;
	price: number;
	journey_index: number;
	segment_index?: number;
}

/** Nested group as returned by POST /flights/ancillaries. */
export interface AiriqRestAncillaryGroup {
	journey_index: number;
	segment_index?: number;
	items: Array<{
		code: string;
		label?: string;
		desc?: string;
		price: number;
	}>;
}

export interface AiriqRestAncillariesResponse {
	itinerary_id: string;
	segments?: unknown[];
	/** Per-journey groups with items[] (API shape). */
	baggage?: AiriqRestAncillaryGroup[] | AiriqRestAncillaryItem[];
	/** API key is `meal` (singular). */
	meal?: AiriqRestAncillaryGroup[];
	/** Alias some adapters may set after flatten. */
	meals?: AiriqRestAncillaryItem[];
	meals_grouped?: AiriqRestAncillaryGroup[];
	baggage_grouped?: AiriqRestAncillaryGroup[];
	other_grouped?: AiriqRestAncillaryGroup[];
	other?: AiriqRestAncillaryGroup[] | AiriqRestAncillaryItem[];
	errors?: Array<string | { message?: string }>;
}

export interface AiriqRestSeat {
	code: string;
	desc?: string;
	amount: number;
	available?: boolean;
	is_available?: boolean;
	infant?: boolean;
	exit_row?: boolean;
	journey_index: number;
	segment_index: number;
	window?: boolean;
	aisle?: boolean;
	middle?: boolean;
	leg_room?: boolean;
	row?: number;
	column?: number;
}

/** One flight block from POST /flights/seat-map. */
export interface AiriqRestSeatMapBlock {
	journey_index: number;
	segment_index: number;
	aircraft_type?: string;
	total_seats?: number;
	seats: Array<{
		code: string;
		desc?: string;
		amount: number;
		tax?: number;
		is_available?: boolean;
		infant?: boolean;
		exit_row?: boolean;
		window?: boolean;
		aisle?: boolean;
		middle?: boolean;
		leg_room?: boolean;
		row?: number;
		column?: number;
	}>;
}

export interface AiriqRestSeatMapResponse {
	itinerary_id: string;
	segments?: unknown[];
	/** Nested blocks per flight (API shape), or flat list after normalize. */
	seats?: AiriqRestSeatMapBlock[] | AiriqRestSeat[];
	errors?: Array<string | { message?: string }>;
}

export type AiriqRestPaxType = "ADULT" | "CHILD" | "INFANT";

export interface AiriqRestBookPax {
	first_name: string;
	last_name: string;
	pax_type: AiriqRestPaxType;
	title: string;
	gender: "male" | "female";
	dob?: string;
	passport_details?: {
		passport_number: string;
		passport_issue_date?: string;
		passport_expiry_date: string;
		passport_issue_country?: string;
		nationality: string;
	};
	document_details?: {
		document_type: string;
		document_id: string;
	};
	frequent_flyer?: Record<string, string>;
	ancillaries?: {
		seat?: Array<{
			code: string;
			label?: string;
			journey_index: number;
			segment_index: number;
		}>;
		baggage?: Array<{
			code: string;
			label?: string;
			journey_index: number;
		}>;
		meal?: Array<{
			code: string;
			label?: string;
			journey_index: number;
			segment_index: number;
		}>;
		other?: Array<{
			code: string;
			label?: string;
			journey_index: number;
			segment_index?: number;
		}>;
	};
}

export interface AiriqRestBookRequest {
	itinerary_id: string;
	is_hold: boolean;
	gst_details?: {
		name: string;
		number: string;
		address: string;
		email: string;
		mobile: string;
	};
	pax_details: AiriqRestBookPax[];
	contact_details: {
		email: string;
		phone: string;
	};
	agreed_total: number;
}

export interface AiriqRestBookingPassenger {
	passenger_index: number;
	first_name: string;
	last_name: string;
	pax_type: AiriqRestPaxType | string;
	title?: string;
	gender?: string;
	dob?: string;
	status?: string;
	pnr?: string;
	airline_pnr?: string;
	ticket_number?: string;
	fare?: AiriqRestFareBlock;
	fare_ref?: string;
	refundable_type?: string;
	cabin_class?: string;
	booking_class?: string;
	fare_basis?: string;
	baggage?: {
		hand?: AiriqRestBaggageAllowance;
		checkin?: AiriqRestBaggageAllowance;
	};
	frequent_flyer?: Record<string, string>;
}

export interface AiriqRestBookingJourney {
	journey_index: number;
	segments: AiriqRestFlightSegment[];
	passengers: AiriqRestBookingPassenger[];
}

export interface AiriqRestBookingDetails {
	booking_id: string;
	itinerary_id: string;
	status: string;
	amount?: number;
	pay_till?: string;
	payment_status?: string;
	created_at?: string;
	route_type?: string;
	journeys?: AiriqRestBookingJourney[];
	price?: AiriqRestFareBlock;
	gst_details?: unknown;
}

export interface AiriqRestErrorBody {
	code?: number;
	message?: string;
	errors?: Array<{
		field?: string;
		rule?: string;
		message?: string;
		params?: Record<string, unknown>;
	}>;
	traceId?: string;
}

/** Stored on FlightResult._airiqOriginal for the REST path */
export interface AiriqRestOriginalData {
	apiVersion: "rest";
	search_id: string;
	valid_till?: string;
	optionid: string;
	price_id: string;
	journey_indexes: number[];
	segments: AiriqRestFlightSegment[];
	fare_option: AiriqRestFareOption;
	fare_rules?: Record<string, AiriqRestFareRule>;
	/** Legacy alias used by helpers that still look for Trackid */
	Trackid?: string;
}
