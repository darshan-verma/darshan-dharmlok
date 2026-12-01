/**
 * Convert AirIQ REST search replies into the TBO-shaped FlightResult the portal uses.
 */

import type { FlightSearchResponse, FlightSegment } from "@/types/tbo";
import type {
	AiriqRestSearchRequest,
	AiriqRestSearchResponse,
	AiriqRestSearchOption,
	AiriqRestFareOption,
	AiriqRestFlightSegment,
	AiriqRestOriginalData,
	AiriqRestFareBlock,
} from "@/types/airiqRest";
import { encodeAiriqRestResultIndex } from "@/lib/airiqRestResultIndex";

function formatBaggage(
	bag?: { kg?: number; pieces?: number },
): string {
	if (!bag) return "";
	const parts: string[] = [];
	if (bag.pieces != null) parts.push(`${bag.pieces} PC`);
	if (bag.kg != null) parts.push(`${bag.kg} Kg`);
	return parts.join(" / ");
}

function sumFareBlocks(
	fare: AiriqRestFareOption,
): { base: number; tax: number; total: number; net: number; yq: number; commission: number; tds: number; bookingFee: number } {
	const blocks: AiriqRestFareBlock[] = [];
	if (fare.adult?.fare) blocks.push(fare.adult.fare);
	if (fare.child?.fare) blocks.push(fare.child.fare);
	if (fare.infant?.fare) blocks.push(fare.infant.fare);

	let base = 0;
	let total = 0;
	let net = 0;
	let yq = 0;
	let commission = 0;
	let tds = 0;
	let bookingFee = 0;
	for (const b of blocks) {
		base += b.base_fare || 0;
		total += b.total_fare || 0;
		net += b.net_fare || 0;
		yq += b.yq || 0;
		commission += b.commission || 0;
		tds += b.tds || 0;
		bookingFee += b.booking_fee || 0;
	}
	const tax = Math.max(0, total - base);
	return { base, tax, total, net, yq, commission, tds, bookingFee };
}

function toIsoLocal(localTime: string): string {
	// API times are local airport time without zone; keep as parseable ISO-like
	if (!localTime) return new Date().toISOString();
	if (localTime.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(localTime)) {
		return new Date(localTime).toISOString();
	}
	const d = new Date(localTime);
	if (!Number.isNaN(d.getTime())) return d.toISOString();
	return `${localTime}.000Z`;
}

function mapSegments(
	segments: AiriqRestFlightSegment[],
	fare: AiriqRestFareOption,
): Array<Record<string, unknown>> {
	const adult = fare.adult;
	return segments.map((seg) => ({
		Airline: {
			AirlineCode: seg.airline_code,
			AirlineName: seg.airline_name || seg.airline_code,
			FlightNumber: seg.flight_number,
			FareClass: adult?.booking_class || "",
			...(seg.operating_airline_code
				? { OperatingCarrier: seg.operating_airline_code }
				: {}),
		},
		Origin: {
			Airport: {
				AirportCode: seg.from,
				AirportName: seg.from,
				Terminal: seg.departure_terminal || "",
				CityCode: seg.from,
				CityName: seg.from,
				CountryCode: "IN",
				CountryName: "India",
			},
			DepTime: toIsoLocal(seg.departure_time),
		},
		Destination: {
			Airport: {
				AirportCode: seg.to,
				AirportName: seg.to,
				Terminal: seg.arrival_terminal || "",
				CityCode: seg.to,
				CityName: seg.to,
				CountryCode: "IN",
				CountryName: "India",
			},
			ArrTime: toIsoLocal(seg.arrival_time),
		},
		Duration: seg.duration || 0,
		GroundTime: seg.connecting_time || 0,
		Mile: 0,
		StopOver: (seg.stops || 0) > 0,
		FlightStatus: "",
		StopPoint: "",
		Craft: seg.aircraft_type || "",
		Remark: "",
		IsETicketEligible: true,
		Baggage: formatBaggage(adult?.baggage?.checkin),
		CabinBaggage: formatBaggage(adult?.baggage?.hand),
	}));
}

function groupSegmentsByJourney(
	segments: AiriqRestFlightSegment[],
): AiriqRestFlightSegment[][] {
	const byJourney = new Map<number, AiriqRestFlightSegment[]>();
	for (const seg of segments) {
		const j = seg.journey_index ?? 0;
		if (!byJourney.has(j)) byJourney.set(j, []);
		byJourney.get(j)!.push(seg);
	}
	const indexes = [...byJourney.keys()].sort((a, b) => a - b);
	return indexes.map((i) =>
		(byJourney.get(i) || []).sort(
			(a, b) => (a.segment_index || 0) - (b.segment_index || 0),
		),
	);
}

function convertOptionFare(
	option: AiriqRestSearchOption,
	fare: AiriqRestFareOption,
	search: AiriqRestSearchResponse,
	meta?: {
		tripType?: "O" | "R" | "Y";
		returnMode?: "oneway" | "paired" | "combined";
		journeyIndexes: number[];
	},
): Record<string, unknown> | null {
	if (!option.segments?.length) return null;

	const amounts = sumFareBlocks(fare);
	const refundable =
		fare.adult?.refundable_type &&
		fare.adult.refundable_type !== "NON_REFUNDABLE";

	const journeyGroups = groupSegmentsByJourney(option.segments);
	const tboSegmentGroups = journeyGroups.map((group) =>
		mapSegments(group, fare),
	);

	const first = option.segments[0];
	const original: AiriqRestOriginalData = {
		apiVersion: "rest",
		search_id: search.search_id,
		valid_till: search.valid_till,
		optionid: option.optionid,
		price_id: fare.price_id,
		journey_indexes: meta?.journeyIndexes || [0],
		segments: option.segments,
		fare_option: fare,
		fare_rules: search.fare_rules,
		Trackid: search.search_id,
	};

	return {
		ResultIndex: encodeAiriqRestResultIndex(option.optionid, fare.price_id),
		Source: 2,
		ApiSource: "AIRiQ",
		...(meta?.tripType ? { _airiqTripType: meta.tripType } : {}),
		...(meta?.returnMode ? { _airiqReturnMode: meta.returnMode } : {}),
		IsLCC: Boolean(first.is_lcc),
		IsRefundable: Boolean(refundable),
		IsUpsellAllowed: (option.fare_options?.length || 0) > 1,
		AirlineCode: first.airline_code,
		ValidatingAirlineCode: first.airline_code,
		AirlineRemark: fare.adult?.fare_ref || "",
		ResultFareType: fare.adult?.fare_ref || fare.adult?.cabin_class || "",
		Segments: tboSegmentGroups,
		_airiqOriginal: original,
		_airiqSeatMapAvailable: Boolean(fare.has_free_seat || fare.has_meal),
		Fare: {
			Currency: "INR",
			BaseFare: amounts.base,
			Tax: amounts.tax,
			TaxBreakup: [],
			YQTax: amounts.yq,
			AdditionalTxnFeeOfrd: 0,
			AdditionalTxnFeePub: 0,
			PGCharge: 0,
			OtherCharges: 0,
			ChargeBU: [],
			Discount: 0,
			PublishedFare: amounts.total,
			CommissionEarned: amounts.commission,
			PLBEarned: 0,
			IncentiveEarned: 0,
			OfferedFare: amounts.total,
			TdsOnCommission: amounts.tds,
			TdsOnPLB: 0,
			TdsOnIncentive: 0,
			ServiceFee: amounts.bookingFee,
			TotalBaggageCharges: 0,
			TotalMealCharges: 0,
			TotalSeatCharges: 0,
			TotalSpecialServiceCharges: 0,
			NetPayable: amounts.net,
		},
		FareBreakdown: [],
	};
}

/**
 * Map REST search groups into TBO Results arrays.
 * Split return ([0] and [1]) → Results[0], Results[1].
 * Combined ([0,1]) or one-way → Results[0].
 */
export function convertAiriqRestToTboFormat(
	search: AiriqRestSearchResponse,
	journeyType?: string,
): FlightSearchResponse {
	const empty: FlightSearchResponse = {
		Response: {
			TraceId: search.search_id || "",
			Results: [[]],
			Origin: "",
			Destination: "",
			FlightCabinClass: 1,
		},
	};

	if (!search.results?.length) return empty;

	const isRoundtrip = journeyType === "2" || journeyType === "5";
	const isSpecialReturn = journeyType === "5";

	const group0 = search.results.find(
		(g) =>
			g.journey_indexes?.length === 1 && g.journey_indexes[0] === 0,
	);
	const group1 = search.results.find(
		(g) =>
			g.journey_indexes?.length === 1 && g.journey_indexes[0] === 1,
	);
	const combined = search.results.find(
		(g) =>
			Array.isArray(g.journey_indexes) &&
			g.journey_indexes.includes(0) &&
			g.journey_indexes.includes(1),
	);

	const expandGroup = (
		group: (typeof search.results)[0] | undefined,
		meta: {
			tripType?: "O" | "R" | "Y";
			returnMode?: "oneway" | "paired" | "combined";
			journeyIndexes: number[];
		},
	): Array<Record<string, unknown>> => {
		if (!group?.options?.length) return [];
		const out: Array<Record<string, unknown>> = [];
		for (const option of group.options) {
			for (const fare of option.fare_options || []) {
				const flight = convertOptionFare(option, fare, search, meta);
				if (flight) out.push(flight);
			}
		}
		return out;
	};

	if (isRoundtrip && group0 && group1) {
		const outbound = expandGroup(group0, {
			tripType: isSpecialReturn ? "Y" : "R",
			returnMode: "paired",
			journeyIndexes: [0],
		});
		const ret = expandGroup(group1, {
			tripType: isSpecialReturn ? "Y" : "R",
			returnMode: "paired",
			journeyIndexes: [1],
		});
		return {
			Response: {
				TraceId: search.search_id,
				Results: [
					outbound as unknown as FlightSearchResponse["Response"]["Results"][0],
					ret as unknown as FlightSearchResponse["Response"]["Results"][0],
				],
				Origin: "",
				Destination: "",
				FlightCabinClass: 1,
			},
		};
	}

	if (isRoundtrip && combined) {
		const flights = expandGroup(combined, {
			tripType: isSpecialReturn ? "Y" : "R",
			returnMode: "combined",
			journeyIndexes: combined.journey_indexes,
		});
		return {
			Response: {
				TraceId: search.search_id,
				Results: [
					flights as unknown as FlightSearchResponse["Response"]["Results"][0],
				],
				Origin: "",
				Destination: "",
				FlightCabinClass: 1,
			},
		};
	}

	// One-way / multi-city / fallback: flatten all groups into Results[0]
	const all: Array<Record<string, unknown>> = [];
	for (const group of search.results) {
		all.push(
			...expandGroup(group, {
				tripType: journeyType === "3" ? "O" : "O",
				returnMode: "oneway",
				journeyIndexes: group.journey_indexes || [0],
			}),
		);
	}

	return {
		Response: {
			TraceId: search.search_id,
			Results: [
				all as unknown as FlightSearchResponse["Response"]["Results"][0],
			],
			Origin: "",
			Destination: "",
			FlightCabinClass: 1,
		},
	};
}

export function airiqRestRawHasFlights(
	raw: AiriqRestSearchResponse | null | undefined,
	journeyType: string,
): boolean {
	if (!raw?.results?.length) return false;
	const hasOptions = (g: { options?: AiriqRestSearchOption[] }) =>
		(g.options || []).some((o) => (o.fare_options || []).length > 0);

	if (journeyType === "2" || journeyType === "5") {
		const g0 = raw.results.find(
			(g) => g.journey_indexes?.length === 1 && g.journey_indexes[0] === 0,
		);
		const g1 = raw.results.find(
			(g) => g.journey_indexes?.length === 1 && g.journey_indexes[0] === 1,
		);
		const combined = raw.results.find(
			(g) =>
				g.journey_indexes?.includes(0) && g.journey_indexes?.includes(1),
		);
		if (combined && hasOptions(combined)) return true;
		return Boolean(g0 && g1 && hasOptions(g0) && hasOptions(g1));
	}

	return raw.results.some(hasOptions);
}

/** TBO FlightCabinClass: 2=Econ, 3=PremEcon, 4=Business, 6=First → REST 1–4 */
function mapCabinClass(tboCabin?: string): number | undefined {
	switch (tboCabin) {
		case "2":
			return 1;
		case "3":
			return 2;
		case "4":
		case "5":
			return 3;
		case "6":
			return 4;
		default:
			return undefined;
	}
}

function toYmd(preferredDepartureTime: string): string {
	const d = new Date(preferredDepartureTime);
	if (Number.isNaN(d.getTime())) {
		// already YYYY-MM-DD or YYYYMMDD
		const s = preferredDepartureTime.replace(/T.*/, "");
		if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
		if (/^\d{8}$/.test(s)) {
			return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
		}
		throw new Error(`Invalid departure date: ${preferredDepartureTime}`);
	}
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

export function convertTboToAiriqRestParams(
	tboParams: Record<string, unknown>,
): AiriqRestSearchRequest {
	const segments = (tboParams.Segments as FlightSegment[]) || [];
	if (!segments.length) {
		throw new Error("AirIQ REST search requires at least one segment");
	}

	const preferred = tboParams.PreferredAirlines as string[] | null | undefined;
	const cabin = mapCabinClass(segments[0]?.FlightCabinClass);

	const req: AiriqRestSearchRequest = {
		segments: segments.map((s) => ({
			from: s.Origin,
			to: s.Destination,
			date: toYmd(s.PreferredDepartureTime),
		})),
		adult: Math.max(1, parseInt(String(tboParams.AdultCount || "1"), 10) || 1),
		child: parseInt(String(tboParams.ChildCount || "0"), 10) || 0,
		infant: parseInt(String(tboParams.InfantCount || "0"), 10) || 0,
		direct_flight:
			tboParams.DirectFlight === true || tboParams.DirectFlight === "true",
		detail: "journey",
		include_fare_rules: true,
		fare_types: [1],
	};

	if (cabin) req.cabin_class = cabin;
	if (preferred?.length) {
		req.preferred_airlines = preferred.filter(Boolean);
	}

	return req;
}
