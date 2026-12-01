import { describe, expect, it } from "vitest";
import { buildHotelRoomsDetails } from "./tboHotelBooking";
import { personalPanError, validateTboGuests } from "./tboGuestValidation";

const panRules = { PanMandatory: true, SamePaxNameAllowed: true };

describe("TBO hotel PAN", () => {
	it("rejects a company PAN and a PAN that does not match the surname", () => {
		expect(personalPanError("ABCCB1234D", "Test")).toMatch(/personal PAN/);
		expect(personalPanError("ABCPB1234D", "Test")).toMatch(/5th character must be T/);
		expect(personalPanError("ABCPT1234F", "Test")).toBeNull();
	});

	it("requires a matching personal PAN for every adult", () => {
		const errs = validateTboGuests(
			[
				{
					travellerInfo: [
						{ ti: "Mr", pt: "ADULT", fN: "Him", lN: "Test", pan: "ABCPB1234D" },
						{ ti: "Mrs", pt: "ADULT", fN: "Himi", lN: "Test" },
						{ ti: "Mr", pt: "CHILD", fN: "Deek", lN: "Test", age: 3 },
					],
				},
			],
			panRules,
		);
		expect(errs.some((e) => e.includes("Adult 1") && e.includes("5th"))).toBe(true);
		expect(errs.some((e) => e.includes("Adult 2") && e.includes("PAN is required"))).toBe(
			true,
		);
	});

	it("stamps the lead PAN on every passenger, including the child", () => {
		const rooms = buildHotelRoomsDetails(
			[
				{
					travellerInfo: [
						{ ti: "Mr", pt: "ADULT", fN: "Him", lN: "Test", pan: "ABCPT1234F" },
						{ ti: "Mrs", pt: "ADULT", fN: "Himi", lN: "Test" },
						{ ti: "Mr", pt: "CHILD", fN: "Deek", lN: "Test", age: 3 },
					],
				},
			],
			{ email: "tbo.uat@dharmlok.com", phone: "3456765456" },
		);
		const pax = rooms[0].HotelPassenger as Array<Record<string, unknown>>;
		expect(pax.map((p) => p.PAN)).toEqual(["ABCPT1234F", "ABCPT1234F", "ABCPT1234F"]);
		expect(pax[2].GuardianDetails).toMatchObject({ PAN: "ABCPT1234F", FirstName: "Him" });
	});
});
