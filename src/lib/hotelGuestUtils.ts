/** Distribute adults/children across rooms for guest forms. */
export function buildRoomGuestConfig(
	roomCount: number,
	adultCount: number,
	childCount: number,
): { adults: number; children: number }[] {
	const roomParam = Math.max(1, roomCount);
	const adultParam = Math.max(1, adultCount);
	const childParam = Math.max(0, childCount);
	const perRoom = Math.floor(adultParam / roomParam);
	const extraAdults = adultParam % roomParam;
	const perRoomChild = Math.floor(childParam / roomParam);
	const extraChildren = childParam % roomParam;
	return Array.from({ length: roomParam }, (_, i) => ({
		adults: perRoom + (i < extraAdults ? 1 : 0),
		children: perRoomChild + (i < extraChildren ? 1 : 0),
	}));
}

export function formatHotelDisplayDate(dateStr: string | null | undefined): string {
	if (!dateStr?.trim()) return "—";
	const normalized = dateStr.trim();
	const d = new Date(
		/^\d{4}-\d{2}-\d{2}$/.test(normalized)
			? `${normalized}T12:00:00`
			: normalized,
	);
	if (Number.isNaN(d.getTime())) return normalized;
	return d.toLocaleDateString("en-IN", {
		weekday: "short",
		day: "numeric",
		month: "short",
		year: "numeric",
	});
}

const STAR_WORDS: Record<string, number> = {
	one: 1,
	two: 2,
	three: 3,
	four: 4,
	five: 5,
};

/**
 * Parse official hotel star class (1–5 property rating).
 * Rejects decimal guest/review scores (e.g. 4.2, 8.5) so they are not treated as star class.
 * Accepts TBO forms: 4, "4", "FourStar", "5 Star".
 */
export function parseStarRating(value: unknown): number | undefined {
	if (value == null || value === "") return undefined;

	if (typeof value === "number") {
		if (!Number.isFinite(value) || value < 1 || value > 5) return undefined;
		// Guest scores are often fractional; hotel class is whole stars.
		if (Math.abs(value - Math.round(value)) > 0.01) return undefined;
		return Math.round(value);
	}

	const raw = String(value).trim();
	if (!raw) return undefined;

	const normalized = raw.toLowerCase().replace(/[_-]+/g, " ").trim();
	const wordKey = normalized.replace(/\s*stars?.*$/, "").trim();
	if (STAR_WORDS[wordKey]) return STAR_WORDS[wordKey];

	const exact = normalized.match(/^([1-5])(?:\s*stars?)?$/);
	if (exact) return Number(exact[1]);

	return undefined;
}

/** Prefer property-class fields from details / listing; never guest review scores. */
export function resolveHotelStarRating(
	details?: {
		HotelRating?: string | number | null;
		StarRating?: string | number | null;
		star_rating?: string | number | null;
	} | null,
	hotel?: {
		StarRating?: string | number | null;
		HotelRating?: string | number | null;
	} | null,
): number | undefined {
	return (
		parseStarRating(details?.HotelRating) ??
		parseStarRating(details?.StarRating) ??
		parseStarRating(details?.star_rating) ??
		parseStarRating(hotel?.HotelRating) ??
		parseStarRating(hotel?.StarRating)
	);
}
