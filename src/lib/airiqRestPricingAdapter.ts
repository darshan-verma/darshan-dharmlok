/**
 * Adapt AirIQ REST reprice → legacy AiriqPricingResponse shape for the portal UI.
 */

import type { AiriqPricingResponse } from "@/types/airiq";
import type {
	AiriqRestRepriceResponse,
	AiriqRestOriginalData,
} from "@/types/airiqRest";
import { decodeAiriqRestResultIndex } from "@/lib/airiqRestResultIndex";
import type { FlightResult } from "@/types/tbo";

export function isAiriqRestOriginal(
	data: unknown,
): data is AiriqRestOriginalData {
	return Boolean(
		data &&
			typeof data === "object" &&
			(data as AiriqRestOriginalData).apiVersion === "rest" &&
			(data as AiriqRestOriginalData).optionid &&
			(data as AiriqRestOriginalData).price_id,
	);
}

export function collectRepriceItemsFromFlights(
	flight: FlightResult,
	returnFlight?: FlightResult | null,
): Array<{ optionid: string; price_id: string }> {
	const items: Array<{ optionid: string; price_id: string }> = [];

	const pushFrom = (f: FlightResult | null | undefined) => {
		if (!f) return;
		const original = f._airiqOriginal as AiriqRestOriginalData | undefined;
		if (isAiriqRestOriginal(original)) {
			items.push({
				optionid: original.optionid,
				price_id: original.price_id,
			});
			return;
		}
		const decoded = decodeAiriqRestResultIndex(f.ResultIndex || "");
		if (decoded) items.push(decoded);
	};

	pushFrom(flight);
	const returnMode = (flight as FlightResult & { _airiqReturnMode?: string })
		._airiqReturnMode;
	if (returnMode === "paired") {
		pushFrom(returnFlight);
	}

	// Deduplicate while preserving order
	const seen = new Set<string>();
	return items.filter((it) => {
		const key = `${it.optionid}|${it.price_id}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

function baggageText(bag?: { kg?: number; pieces?: number }): string {
	if (!bag) return "";
	const parts: string[] = [];
	if (bag.pieces != null) parts.push(`${bag.pieces} PC`);
	if (bag.kg != null) parts.push(`${bag.kg} Kg`);
	return parts.join(" / ");
}

/**
 * Build a pricing response the existing AiriqBookingClient / SSR components can read.
 * Embeds the full REST reprice under `_airiqRestReprice`.
 */
export function adaptRepriceToLegacyPricing(
	reprice: AiriqRestRepriceResponse,
): AiriqPricingResponse & {
	_airiqRest: true;
	_airiqRestReprice: AiriqRestRepriceResponse;
} {
	const total = reprice.price?.total;
	const adult = reprice.price?.adult;
	const child = reprice.price?.child;
	const infant = reprice.price?.infant;
	const reqs = reprice.booking_requirements;

	const flights = (reprice.results || []).flatMap((result) =>
		(result.segments || []).map((seg) => {
			const fare = result.fare;
			return {
				FlightID: seg.segment_id || `${seg.from}_${seg.to}_${seg.airline_code}_${seg.flight_number}`,
				FlightNumber: seg.flight_number,
				Origin: seg.from,
				Destination: seg.to,
				DepartureDateTime: seg.departure_time,
				ArrivalDateTime: seg.arrival_time,
				DepartureTerminal: seg.departure_terminal || "",
				ArrivalTerminal: seg.arrival_terminal || "",
				AirlineDescription: seg.airline_code,
				AirlineName: seg.airline_name || seg.airline_code,
				Class: fare?.adult?.booking_class || "",
				Cabin: fare?.adult?.cabin_class || "",
				FareBasisCode: fare?.adult?.fare_basis || "",
				Baggage: baggageText(fare?.adult?.baggage?.checkin),
				CabinBaggage: baggageText(fare?.adult?.baggage?.hand),
				AllowBlockPNR: Boolean(reqs?.is_hold),
				journey_index: seg.journey_index,
				segment_index: seg.segment_index,
				is_lcc: seg.is_lcc,
			};
		}),
	);

	const fareDescriptions: Array<Record<string, unknown>> = [];
	if (adult) {
		fareDescriptions.push({
			Paxtype: "ADT",
			BaseAmount: String(adult.base_fare ?? 0),
			GrossAmount: String(adult.total_fare ?? 0),
			NetAmount: String(adult.net_fare ?? 0),
			TotalTaxAmount: String(
				Math.max(0, (adult.total_fare || 0) - (adult.base_fare || 0)),
			),
			PaxCount: adult.pax_count,
		});
	}
	if (child) {
		fareDescriptions.push({
			Paxtype: "CHD",
			BaseAmount: String(child.base_fare ?? 0),
			GrossAmount: String(child.total_fare ?? 0),
			NetAmount: String(child.net_fare ?? 0),
			TotalTaxAmount: String(
				Math.max(0, (child.total_fare || 0) - (child.base_fare || 0)),
			),
			PaxCount: child.pax_count,
		});
	}
	if (infant) {
		fareDescriptions.push({
			Paxtype: "INF",
			BaseAmount: String(infant.base_fare ?? 0),
			GrossAmount: String(infant.total_fare ?? 0),
			NetAmount: String(infant.net_fare ?? 0),
			TotalTaxAmount: String(
				Math.max(0, (infant.total_fare || 0) - (infant.base_fare || 0)),
			),
			PaxCount: infant.pax_count,
		});
	}

	const fareAlert = (reprice.messages || []).find((m) => m.type === "FARE_ALERT");

	const priceInfo = {
		Trackid: reprice.itinerary_id,
		AdultCount: adult?.pax_count,
		ChildCount: child?.pax_count || 0,
		InfantCount: infant?.pax_count || 0,
		TotalPax: total?.pax_count,
		CabinClass: reprice.results?.[0]?.fare?.adult?.cabin_class,
		BaseAmount: total?.base_fare,
		TaxAmount: Math.max(0, (total?.total_fare || 0) - (total?.base_fare || 0)),
		GrossAmount: total?.total_fare,
		NetAmount: total?.net_fare,
		AllowBlockPNR: Boolean(reqs?.is_hold),
		AvailabilityResponse: [
			{
				Token: reprice.itinerary_id,
				AllowBlockPNR: Boolean(reqs?.is_hold),
				Flights: flights,
				Fares: [
					{
						AllowBlockPNR: Boolean(reqs?.is_hold),
						Faredescription: fareDescriptions,
						Currency: "INR",
					},
				],
				Meal: [],
				Bagg: [],
				OtherService: [],
			},
		],
		FlightDetails: flights,
		MandatoryBookingDetails: {
			PassportRequired: Boolean(reqs?.passport_mandatory),
			DateOfBirthRequired: Boolean(
				reqs?.dob_applicable?.adt ||
					reqs?.dob_applicable?.chd ||
					reqs?.dob_applicable?.inf,
			),
			FrequentFlyerRequired: false,
		},
		valid_till: reprice.valid_till,
		fare_alert: fareAlert || null,
		booking_requirements: reqs,
	};

	return {
		_airiqRest: true,
		_airiqRestReprice: reprice,
		ResponseStatus: {
			Error: "",
			ResultCode: "1",
			SequenceID: reprice.itinerary_id,
		},
		PriceItenaryInfo: [
			priceInfo as NonNullable<AiriqPricingResponse["PriceItenaryInfo"]>[number],
		],
	};
}
