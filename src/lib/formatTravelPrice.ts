/**
 * Whole-rupee display for travel (flights, hotels, cabs): exact integer amount,
 * Indian digit grouping, no decimals, no abbreviated figures (K/L/Cr).
 */
export function formatTravelPriceInr(
	amount: number | string | null | undefined,
): string {
	if (amount === null || amount === undefined || amount === "") {
		return "0";
	}
	const raw =
		typeof amount === "string"
			? Number.parseFloat(amount.replace(/,/g, "").replace(/^\s*₹\s?/u, ""))
			: Number(amount);
	if (!Number.isFinite(raw)) {
		return "0";
	}
	const rupees = Math.round(raw);
	return rupees.toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

/** "2 Nights · 1 Room · 2 Adults, 1 Child" — what a TBO TotalFare covers. */
export function stayCoverageLabel(
	nights: number,
	rooms: number,
	adults: number,
	children = 0,
): string {
	const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
	const guests = [
		plural(adults, "Adult", "Adults"),
		...(children > 0 ? [plural(children, "Child", "Children")] : []),
	].join(", ");
	return `${plural(nights, "Night", "Nights")} · ${plural(rooms, "Room", "Rooms")} · ${guests}`;
}

/** Exact supplier fare (paise preserved) with Indian digit grouping, e.g. 12,345.67. */
export function formatExactFareInr(
	amount: number | string | null | undefined,
): string {
	const raw =
		typeof amount === "string"
			? Number.parseFloat(amount.replace(/,/g, "").replace(/^\s*₹\s?/u, ""))
			: Number(amount ?? 0);
	if (!Number.isFinite(raw)) return "0.00";
	return raw.toLocaleString("en-IN", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	});
}
