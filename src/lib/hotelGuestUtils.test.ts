import { describe, expect, it } from "vitest";
import {
	parseStarRating,
	resolveHotelStarRating,
} from "@/lib/hotelGuestUtils";

describe("parseStarRating", () => {
	it("parses TBO word and numeric hotel class", () => {
		expect(parseStarRating("FiveStar")).toBe(5);
		expect(parseStarRating("FourStar")).toBe(4);
		expect(parseStarRating("3")).toBe(3);
		expect(parseStarRating(4)).toBe(4);
		expect(parseStarRating("5 Star")).toBe(5);
	});

	it("rejects fractional guest / review scores", () => {
		expect(parseStarRating(4.2)).toBeUndefined();
		expect(parseStarRating("4.5")).toBeUndefined();
		expect(parseStarRating(8.5)).toBeUndefined();
		expect(parseStarRating(0)).toBeUndefined();
	});
});

describe("resolveHotelStarRating", () => {
	it("prefers HotelRating / StarRating property fields", () => {
		expect(
			resolveHotelStarRating(
				{ HotelRating: "FourStar", StarRating: 3 },
				{ StarRating: "TwoStar" },
			),
		).toBe(4);
		expect(
			resolveHotelStarRating({ StarRating: "FiveStar" }, { StarRating: 2 }),
		).toBe(5);
		expect(resolveHotelStarRating(null, { StarRating: "ThreeStar" })).toBe(3);
	});
});
