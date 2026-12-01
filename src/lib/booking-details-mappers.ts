/**
 * Maps TBO and AiriQ booking-details API responses to a normalized shape
 * so the confirmation UI can render both providers identically.
 */

import type { TboGetBookingDetailsFlightItinerary } from "@/types/tbo";
import type { TripjackBookingDetailResponse } from "@/types/tripjackFlight";
import { legsFromTripjackReviewTripInfos } from "@/lib/tripjackFlightBooking";
import type {
	NormalizedBookingDetails,
	NormalizedBookingSegment,
	NormalizedBookingPassenger,
	NormalizedBookingFare,
} from "@/types/booking-details";

/** Map TBO GetBookingDetails FlightItinerary to normalized booking details. */
export function tboItineraryToNormalized(
	itinerary: TboGetBookingDetailsFlightItinerary | null | undefined
): NormalizedBookingDetails | null {
	if (!itinerary) return null;

	const segments: NormalizedBookingSegment[] = [];
	if (itinerary.Segments && Array.isArray(itinerary.Segments)) {
		for (const seg of itinerary.Segments) {
			const origin = seg.Origin && typeof seg.Origin === "object" && "Airport" in seg.Origin
				? (seg.Origin as { Airport?: { AirportCode?: string; CityName?: string } }).Airport
				: null;
			const dest = seg.Destination && typeof seg.Destination === "object" && "Airport" in seg.Destination
				? (seg.Destination as { Airport?: { AirportCode?: string; CityName?: string } }).Airport
				: null;
			const depTime = seg.Origin && typeof seg.Origin === "object" && "DepTime" in seg.Origin
				? (seg.Origin as { DepTime?: string }).DepTime
				: undefined;
			const arrTime = seg.Destination && typeof seg.Destination === "object" && "ArrTime" in seg.Destination
				? (seg.Destination as { ArrTime?: string }).ArrTime
				: undefined;
			segments.push({
				originCode: origin?.AirportCode ?? "",
				originCity: origin?.CityName,
				destCode: dest?.AirportCode ?? "",
				destCity: dest?.CityName,
				airlineName: seg.Airline?.AirlineName,
				airlineCode: seg.Airline?.AirlineCode,
				flightNumber: seg.Airline?.FlightNumber,
				depTime,
				arrTime,
			});
		}
	}

	const passengers: NormalizedBookingPassenger[] = [];
	if (itinerary.Passenger && Array.isArray(itinerary.Passenger)) {
		for (const p of itinerary.Passenger) {
			passengers.push({
				title: p.Title ?? undefined,
				firstName: p.FirstName ?? undefined,
				lastName: p.LastName ?? undefined,
			});
		}
	}

	let fare: NormalizedBookingFare | undefined;
	if (itinerary.Fare) {
		const amount = itinerary.Fare.OfferedFare ?? itinerary.Fare.PublishedFare;
		fare = {
			currency: itinerary.Fare.Currency,
			amount: amount != null ? Number(amount) : undefined,
		};
	}

	const status =
		itinerary.TicketStatus != null
			? String(itinerary.TicketStatus)
			: itinerary.Status != null
				? String(itinerary.Status)
				: undefined;

	return {
		pnr: itinerary.PNR ?? undefined,
		bookingId: itinerary.BookingId != null ? String(itinerary.BookingId) : undefined,
		invoiceNo: itinerary.InvoiceNo ?? undefined,
		invoiceCreatedOn:
			itinerary.InvoiceCreatedOn != null ? String(itinerary.InvoiceCreatedOn) : undefined,
		status,
		segments: segments.length > 0 ? segments : undefined,
		passengers: passengers.length > 0 ? passengers : undefined,
		fare,
	};
}

/**
 * Map AiriQ RetrieveBooking Retrieveresponse to normalized booking details.
 * Retrieveresponse shape is not fully typed; we extract whatever is present.
 */
export function airiqRetrieveResponseToNormalized(
	response: unknown
): NormalizedBookingDetails | null {
	if (response == null) return null;
	const r = response as Record<string, unknown>;

	// AirIQ REST booking details shape (booking_id + journeys[] or retrieveresponse.Journeys[])
	const restJourneys = Array.isArray(r.journeys)
		? r.journeys
		: Array.isArray(r.Journeys)
			? r.Journeys
			: null;
	if (restJourneys && restJourneys.length > 0) {
		const bookingId =
			typeof r.booking_id === "string"
				? r.booking_id
				: typeof r.AirIqPNR === "string"
					? r.AirIqPNR
					: undefined;
		const status =
			typeof r.status === "string"
				? r.status
				: typeof r.Status === "string"
					? r.Status
					: undefined;
		const segments: NormalizedBookingSegment[] = [];
		const passengers: NormalizedBookingPassenger[] = [];
		let firstPnr =
			typeof r.AirlinePNR === "string" ? r.AirlinePNR : undefined;
		const seenPax = new Set<string>();

		for (const j of restJourneys) {
			const journey = j as Record<string, unknown>;
			if (Array.isArray(journey.segments)) {
				for (const s of journey.segments) {
					const seg = s as Record<string, unknown>;
					segments.push({
						originCode: String(seg.from ?? ""),
						destCode: String(seg.to ?? ""),
						airlineCode:
							typeof seg.airline_code === "string"
								? seg.airline_code
								: undefined,
						airlineName:
							typeof seg.airline_name === "string"
								? seg.airline_name
								: undefined,
						flightNumber:
							typeof seg.flight_number === "string"
								? seg.flight_number
								: undefined,
						depTime:
							typeof seg.departure_time === "string"
								? seg.departure_time
								: undefined,
						arrTime:
							typeof seg.arrival_time === "string"
								? seg.arrival_time
								: undefined,
					});
				}
			}
			if (Array.isArray(journey.passengers)) {
				for (const p of journey.passengers) {
					const pax = p as Record<string, unknown>;
					const paxPnr =
						typeof pax.airline_pnr === "string"
							? pax.airline_pnr
							: typeof pax.pnr === "string"
								? pax.pnr
								: undefined;
					if (!firstPnr && paxPnr) firstPnr = paxPnr;
					const key = `${pax.passenger_index ?? ""}:${pax.first_name ?? ""}:${pax.last_name ?? ""}`;
					if (seenPax.has(key)) continue;
					seenPax.add(key);
					passengers.push({
						title:
							typeof pax.title === "string" ? pax.title : undefined,
						firstName:
							typeof pax.first_name === "string"
								? pax.first_name
								: undefined,
						lastName:
							typeof pax.last_name === "string"
								? pax.last_name
								: undefined,
						paxType:
							typeof pax.pax_type === "string"
								? pax.pax_type
								: undefined,
						pnr: paxPnr,
						ticketNumber:
							typeof pax.ticket_number === "string"
								? pax.ticket_number
								: undefined,
					});
				}
			}
		}

		const amount =
			typeof r.amount === "number"
				? r.amount
				: typeof r.Amount === "number"
					? r.Amount
					: typeof (r.price as Record<string, unknown> | undefined)
								?.total_fare === "number"
						? ((r.price as Record<string, unknown>).total_fare as number)
						: undefined;

		return {
			pnr: firstPnr || bookingId,
			bookingId,
			status,
			segments: segments.length > 0 ? segments : undefined,
			passengers: passengers.length > 0 ? passengers : undefined,
			fare: amount != null ? { currency: "INR", amount } : undefined,
		};
	}

	const pnr =
		typeof r.PNR === "string"
			? r.PNR
			: typeof r.AirlinePNR === "string"
				? r.AirlinePNR
				: typeof r.AirIqPNR === "string"
					? r.AirIqPNR
					: undefined;

	const bookingId =
		typeof r.BookingId === "number"
			? String(r.BookingId)
			: typeof r.BookingId === "string"
				? r.BookingId
				: typeof r.AirIqPNR === "string"
					? r.AirIqPNR
					: undefined;

	const invoiceNo = typeof r.InvoiceNo === "string" ? r.InvoiceNo : undefined;
	const invoiceCreatedOn =
		r.InvoiceCreatedOn != null ? String(r.InvoiceCreatedOn) : undefined;
	const status = typeof r.Status === "string" ? r.Status : undefined;

	const segments: NormalizedBookingSegment[] = [];
	const segList = Array.isArray(r.Segments) ? r.Segments : r.ItineraryFlightList;
	if (Array.isArray(segList)) {
		for (const s of segList) {
			const seg = s as Record<string, unknown>;
			const origin = seg.Origin as Record<string, unknown> | undefined;
			const dest = seg.Destination as Record<string, unknown> | undefined;
			const getAirport = (o: Record<string, unknown> | undefined): { code?: string; city?: string } => {
				if (!o) return {};
				const ap = o.Airport as Record<string, unknown> | undefined;
				const obj = (ap && typeof ap === "object" ? ap : o) as Record<string, unknown>;
				return {
					code: typeof obj.AirportCode === "string" ? obj.AirportCode : undefined,
					city: typeof obj.CityName === "string" ? obj.CityName : undefined,
				};
			};
			const oAir = getAirport(origin);
			const dAir = getAirport(dest);
			const depTime = origin && typeof origin.DepTime === "string" ? origin.DepTime : undefined;
			const arrTime = dest && typeof dest.ArrTime === "string" ? dest.ArrTime : undefined;
			const air = seg.Airline as Record<string, unknown> | undefined;
			segments.push({
				originCode: oAir.code ?? (typeof seg.Origin === "string" ? seg.Origin : "") ?? "",
				originCity: oAir.city,
				destCode: dAir.code ?? (typeof seg.Destination === "string" ? seg.Destination : "") ?? "",
				destCity: dAir.city,
				airlineName: air && typeof air.AirlineName === "string" ? air.AirlineName : undefined,
				airlineCode: air && typeof air.AirlineCode === "string" ? air.AirlineCode : undefined,
				flightNumber: air && typeof air.FlightNumber === "string" ? air.FlightNumber : undefined,
				depTime,
				arrTime,
			});
		}
	}

	const passengers: NormalizedBookingPassenger[] = [];
	const paxList = Array.isArray(r.Passenger) ? r.Passenger : r.Passengers;
	if (Array.isArray(paxList)) {
		for (const p of paxList) {
			const px = p as Record<string, unknown>;
			passengers.push({
				title: typeof px.Title === "string" ? px.Title : undefined,
				firstName: typeof px.FirstName === "string" ? px.FirstName : undefined,
				lastName: typeof px.LastName === "string" ? px.LastName : undefined,
			});
		}
	}

	let fare: NormalizedBookingFare | undefined;
	const fareObj = r.Fare as Record<string, unknown> | undefined;
	if (fareObj && typeof fareObj === "object") {
		const amount =
			fareObj.OfferedFare ?? fareObj.PublishedFare ?? fareObj.GrossAmount ?? fareObj.TotalAmount;
		fare = {
			currency: typeof fareObj.Currency === "string" ? fareObj.Currency : undefined,
			amount: amount != null ? Number(amount) : undefined,
		};
	}

	// If we have at least PNR or bookingId, return normalized (even if minimal)
	if (pnr || bookingId || segments.length > 0 || passengers.length > 0 || fare) {
		return {
			pnr,
			bookingId,
			invoiceNo,
			invoiceCreatedOn,
			status,
			segments: segments.length > 0 ? segments : undefined,
			passengers: passengers.length > 0 ? passengers : undefined,
			fare,
		};
	}
	// Minimal success: just PNR/ref from request if API returned success but no body
	if (pnr || bookingId) return { pnr, bookingId, status };
	return null;
}

export function tripjackBookingDetailToNormalized(
	response: TripjackBookingDetailResponse | null | undefined,
): NormalizedBookingDetails | null {
	if (!response) return null;
	const air = response.itemInfos?.AIR;

	const allSegs: NormalizedBookingSegment[] = [];
	// Booking-details API returns `tripInfos` as TripInfo[]; search/review may use ONWARD/RETURN/COMBO.
	const legs = legsFromTripjackReviewTripInfos(air?.tripInfos);
	for (const trip of legs) {
		for (const seg of trip.sI ?? []) {
			allSegs.push({
				originCode: seg.da?.code || "",
				originCity: seg.da?.city,
				destCode: seg.aa?.code || "",
				destCity: seg.aa?.city,
				airlineName: seg.fD?.aI?.name,
				airlineCode: seg.fD?.aI?.code,
				flightNumber: seg.fD?.fN,
				depTime: seg.dt,
				arrTime: seg.at,
			});
		}
	}

	const travellerSource = air?.travellerInfos ?? response.travellerInfos ?? [];
	const passengers: NormalizedBookingPassenger[] = travellerSource.map((t) => {
		const pnr = t.pnrDetails
			? Object.values(t.pnrDetails).find((v) => typeof v === "string" && v.trim())
			: undefined;
		const ticketNumber = t.ticketNumberDetails
			? Object.values(t.ticketNumberDetails).find(
					(v) => typeof v === "string" && v.trim(),
				)
			: undefined;
		return {
			title: t.ti,
			firstName: t.fN,
			lastName: t.lN,
			paxType: t.pt,
			pnr: typeof pnr === "string" ? pnr : undefined,
			ticketNumber: typeof ticketNumber === "string" ? ticketNumber : undefined,
		};
	});

	const firstPnr = passengers.find((p) => p.pnr)?.pnr;

	const fc = air?.totalPriceInfo?.totalFareDetail?.fc;
	let fare: NormalizedBookingFare | undefined;
	if (fc && (fc.TF != null || fc.BF != null || fc.TAF != null)) {
		fare = {
			currency: "INR",
			amount: fc.TF,
			baseFare: fc.BF,
			taxAndFees: fc.TAF,
		};
	}
	return {
		pnr: firstPnr,
		gdsPnr: response.gdsPnr,
		bookingId: response.order?.bookingId,
		bookingCreatedOn: response.order?.createdOn,
		orderAmount: response.order?.amount,
		status: response.order?.status,
		statusMap: response.statusMap,
		segments: allSegs.length ? allSegs : undefined,
		passengers: passengers.length ? passengers : undefined,
		fare,
	};
}
