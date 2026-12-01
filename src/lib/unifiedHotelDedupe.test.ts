import { describe, expect, it } from "vitest";
import type { HotelResult } from "@/types/hotelApi";
import {
	dedupeHotelResultsByNameAndCity,
	normalizeHotelDedupeKey,
} from "./unifiedHotelDedupe";

function room(fare: number, tax = 0): HotelResult["Rooms"][0] {
	return {
		Name: ["Std"],
		BookingCode: "x",
		Inclusion: "",
		DayRates: [],
		TotalFare: fare,
		TotalTax: tax,
		RoomID: ["1"],
		RoomPromotion: [],
		CancelPolicies: [],
		MealType: "Room_Only",
		IsRefundable: true,
		Supplements: [],
		WithTransfers: false,
	};
}

function hotel(
	partial: Partial<HotelResult> & Pick<HotelResult, "HotelCode">,
): HotelResult {
	const { HotelCode, ...rest } = partial;
	return {
		HotelCode,
		Currency: "INR",
		Rooms: partial.Rooms ?? [room(100)],
		...rest,
	};
}

describe("normalizeHotelDedupeKey", () => {
	it("normalizes punctuation and case", () => {
		expect(normalizeHotelDedupeKey("Pride Plaza!!!", "New Delhi")).toBe(
			"pride plaza|new delhi",
		);
	});
});

describe("dedupeHotelResultsByNameAndCity", () => {
	it("keeps the TBO listing visible and records TripJack as a parallel supplier", () => {
		const tbo = hotel({
			HotelCode: "T1",
			source: "TBO",
			HotelName: "Same Hotel",
			CityName: "Delhi",
			Rooms: [room(5000)],
		});
		const tj = hotel({
			HotelCode: "J1",
			source: "TRIPJACK",
			HotelName: "Same Hotel",
			CityName: "Delhi",
			Rooms: [room(4000)],
		});
		const out = dedupeHotelResultsByNameAndCity([tbo, tj]);
		expect(out).toHaveLength(1);
		expect(out[0].HotelCode).toBe("T1");
		expect(out[0].parallelSuppliers).toEqual([
			{ source: "TRIPJACK", hotelCode: "J1" },
		]);
	});

	it("never merges two TBO hotels or nameless listings", () => {
		const a = hotel({ HotelCode: "T1", source: "TBO", HotelName: "Same", CityName: "Dubai" });
		const b = hotel({ HotelCode: "T2", source: "TBO", HotelName: "Same", CityName: "Dubai" });
		const c = hotel({ HotelCode: "T3", source: "TBO" });
		const d = hotel({ HotelCode: "J1", source: "TRIPJACK" });
		const out = dedupeHotelResultsByNameAndCity([a, b, c, d]);
		expect(out.map((h) => h.HotelCode)).toEqual(["T1", "T2", "T3", "J1"]);
	});
});
