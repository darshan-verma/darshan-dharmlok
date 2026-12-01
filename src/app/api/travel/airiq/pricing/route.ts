import { NextRequest } from "next/server";
import { brandedFlightJson } from "@/lib/brandedFlightApiResponse";
import { getPricing } from "@/lib/airiqClient";
import {
	buildPricingItineraryInfo,
	isInternationalRoute,
} from "@/lib/airiqBookPayload";
import {
	mapFlightDetailsForPricing,
	resolveAiriqTripBookContext,
} from "@/lib/airiqTripContext";
import { isAiriqRestEnabled } from "@/services/airiqRestAuth";
import { getAncillariesRest, repriceFlightsRest } from "@/lib/airiqRestClient";
import {
	adaptRepriceToLegacyPricing,
	collectRepriceItemsFromFlights,
	isAiriqRestOriginal,
} from "@/lib/airiqRestPricingAdapter";
import { normalizeAncillariesResponse } from "@/lib/airiqRestNormalize";
import type { FlightResult } from "@/types/tbo";
import type { AiriqRestOriginalData } from "@/types/airiqRest";

type AiriqOriginalData = {
	Trackid?: string;
	FlightDetails?: Array<{
		FlightID: string;
		FlightNumber: string;
		Origin: string;
		Destination: string;
		DepartureDateTime: string;
		ArrivalDateTime: string;
		ItinRef?: string | number;
		ReferenceToken?: string;
		FareId?: string;
		Class?: string;
		FareBasisCode?: string;
		Cabin?: string;
	}>;
	Fares?: Array<{
		Faredescription?: Array<{
			Paxtype?: string;
			BaseAmount?: string;
			GrossAmount?: string;
			NetAmount?: string;
		}>;
	}>;
};

function fareFallbackFromTbo(flight: {
	Fare?: { BaseFare?: number; PublishedFare?: number; OfferedFare?: number };
}) {
	const fare = flight.Fare;
	if (!fare) return undefined;
	const gross =
		fare.PublishedFare ?? fare.OfferedFare ?? fare.BaseFare ?? undefined;
	const base = fare.BaseFare ?? gross;
	if (gross == null || gross <= 0) return undefined;
	return { baseAmount: base, grossAmount: gross };
}

export async function POST(req: NextRequest) {
	try {
		const body = await req.json();
		const {
			traceId,
			resultIndex,
			flight,
			returnFlight,
			adultCount,
			childCount,
			infantCount,
			searchJourneyType,
		} = body;

		if (!traceId || !resultIndex || !flight) {
			return brandedFlightJson(
				{ error: "Missing required parameters" },
				{ status: 400 },
			);
		}

		const flightResult = flight as FlightResult;
		const returnFlightResult = returnFlight as FlightResult | null | undefined;
		const originalData = flightResult._airiqOriginal as
			| AiriqOriginalData
			| AiriqRestOriginalData
			| undefined;

		const useRest =
			isAiriqRestEnabled() &&
			(isAiriqRestOriginal(originalData) ||
				Boolean(
					originalData &&
						"optionid" in originalData &&
						"price_id" in originalData,
				));

		if (useRest) {
			const items = collectRepriceItemsFromFlights(
				flightResult,
				returnFlightResult,
			);
			if (!items.length) {
				return brandedFlightJson(
					{
						error:
							"Missing AirIQ optionid/price_id. Please search again.",
					},
					{ status: 400 },
				);
			}

			console.log("🚀 AirIQ REST Reprice:", {
				items,
				search_id:
					isAiriqRestOriginal(originalData) ? originalData.search_id : traceId,
			});

			const reprice = await repriceFlightsRest({ items, detail: "journey" });
			const adapted = adaptRepriceToLegacyPricing(reprice);

			if (reprice.messages?.length) {
				console.log("ℹ️ AirIQ reprice messages:", reprice.messages);
			}

			// Prefetch ancillaries into AvailabilityResponse Meal/Bagg for the book UI
			try {
				const ancRaw = await getAncillariesRest(reprice.itinerary_id);
				const anc = normalizeAncillariesResponse(ancRaw);
				const avail = adapted.PriceItenaryInfo?.[0]?.AvailabilityResponse?.[0];
				if (avail) {
					avail.Meal = anc.meals.map((m, i) => ({
						MealID: m.code,
						Code: m.code,
						Description: m.label || m.desc || m.code,
						Amount: String(m.price ?? 0),
						Origin: "",
						Destination: "",
						SegRef: String(m.segment_index ?? 0),
						Itinref: String(m.journey_index ?? 0),
						journey_index: m.journey_index,
						segment_index: m.segment_index ?? 0,
						_index: i,
					}));
					avail.Bagg = anc.baggage.map((b, i) => ({
						BaggageID: b.code,
						Code: b.code,
						Description: b.label || b.desc || b.code,
						Amount: String(b.price ?? 0),
						Origin: "",
						Destination: "",
						SegRef: String(b.segment_index ?? 0),
						Itinref: String(b.journey_index ?? 0),
						BaggageText: b.label || b.desc || b.code,
						journey_index: b.journey_index,
						segment_index: b.segment_index,
						_index: i,
					}));
					avail.OtherService = anc.other.map((o) => ({
						OtherID: o.code,
						SSRCode: o.code,
						Description: o.label || o.desc || o.code,
						Amount: String(o.price ?? 0),
						SSRType: "OTHER",
						Origin: "",
						Destination: "",
						SegRef: String(o.segment_index ?? 0),
						Itinref: String(o.journey_index ?? 0),
						journey_index: o.journey_index,
						segment_index: o.segment_index,
					}));
				}
				(
					adapted as typeof adapted & {
						_airiqRestAncillaries?: typeof anc;
					}
				)._airiqRestAncillaries = anc;
			} catch (ancErr) {
				console.warn(
					"AirIQ REST ancillaries prefetch skipped:",
					ancErr instanceof Error ? ancErr.message : ancErr,
				);
			}

			return brandedFlightJson(adapted);
		}

		const agentId = process.env.AIRIQ_AGENT_ID;
		const userName = process.env.AIRIQ_USERNAME;

		if (!agentId || !userName) {
			return brandedFlightJson(
				{ error: "Missing AIRiQ credentials" },
				{ status: 500 },
			);
		}

		const legacyOriginal = originalData as AiriqOriginalData | undefined;
		if (!legacyOriginal?.FlightDetails?.length) {
			return brandedFlightJson(
				{ error: "Missing original AIRiQ flight data. Please search again." },
				{ status: 400 },
			);
		}

		const tripCtx = resolveAiriqTripBookContext({
			flight: flightResult,
			returnFlight: returnFlightResult,
			searchJourneyType:
				typeof searchJourneyType === "string" ? searchJourneyType : undefined,
		});

		const { tripType, returnMode } = tripCtx;
		const airiqTrackid = legacyOriginal.Trackid || traceId;
		const onwardDetails = mapFlightDetailsForPricing(
			legacyOriginal.FlightDetails,
		);

		const returnOriginal = returnFlightResult?._airiqOriginal as
			| AiriqOriginalData
			| undefined;

		const paxCounts = {
			adults: adultCount || 1,
			children: childCount || 0,
			infants: infantCount || 0,
		};

		const itineraryInfo = buildPricingItineraryInfo(
			{
				onward: {
					flightDetails: onwardDetails,
					fares: legacyOriginal.Fares,
					fallback: fareFallbackFromTbo(flightResult),
				},
				return:
					returnMode === "paired" && returnOriginal?.FlightDetails
						? {
								flightDetails: mapFlightDetailsForPricing(
									returnOriginal.FlightDetails,
								),
								fares: returnOriginal.Fares,
								fallback: returnFlightResult
									? fareFallbackFromTbo(returnFlightResult)
									: undefined,
							}
						: null,
			},
			paxCounts,
			{ tripType, returnMode },
		);

		const baseOrigin = onwardDetails[0]?.Origin || "";
		const onwardLast = onwardDetails[onwardDetails.length - 1];
		const returnLast =
			returnOriginal?.FlightDetails?.[
				returnOriginal.FlightDetails.length - 1
			];
		const baseDestination =
			returnMode === "combined" || tripType === "O" || tripType === "Y"
				? onwardLast?.Destination || ""
				: returnLast?.Destination || onwardLast?.Destination || "";

		const airportCodes = [
			baseOrigin,
			baseDestination,
			...onwardDetails.map((s) => s.Destination),
			...(returnOriginal?.FlightDetails || []).flatMap((s) => [
				s.Origin,
				s.Destination,
			]),
		].filter(Boolean);

		const pricingRequest = {
			AgentInfo: {
				AgentId: agentId,
				UserName: userName,
				AppType: "API",
				Version: 2.0,
			},
			SegmentInfo: {
				BaseOrigin: baseOrigin,
				BaseDestination: baseDestination,
				TripType: tripType,
				AdultCount: String(paxCounts.adults),
				ChildCount: String(paxCounts.children),
				InfantCount: String(paxCounts.infants),
			},
			Trackid: airiqTrackid,
			ItineraryInfo: itineraryInfo,
		};

		console.log("🚀 AIRiQ Pricing Request:", {
			tripType,
			returnMode,
			isInternational: isInternationalRoute(airportCodes),
			itineraryCount: itineraryInfo.length,
			amounts: itineraryInfo.map((itin) => ({
				base: itin.BaseAmount,
				gross: itin.GrossAmount,
				segments: itin.FlightDetails.length,
			})),
		});

		const pricingResponse = await getPricing(pricingRequest);

		if (pricingResponse.ResponseStatus?.ResultCode !== "1") {
			throw new Error(
				pricingResponse.ResponseStatus?.Error || "Pricing request failed",
			);
		}

		return brandedFlightJson(pricingResponse);
	} catch (error) {
		console.error("AIRiQ Pricing API Error:", error);
		const errorMessage =
			error instanceof Error ? error.message : "Unknown error occurred";
		return brandedFlightJson({ error: errorMessage }, { status: 500 });
	}
}
