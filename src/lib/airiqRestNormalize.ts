/**
 * Flatten AirIQ REST ancillaries / seat-map nested shapes into item lists
 * the portal adapters expect.
 */

import type {
	AiriqRestAncillariesResponse,
	AiriqRestAncillaryItem,
	AiriqRestAncillaryGroup,
	AiriqRestSeat,
	AiriqRestSeatMapBlock,
	AiriqRestSeatMapResponse,
} from "@/types/airiqRest";

function isGroupList(
	list: unknown,
): list is AiriqRestAncillaryGroup[] {
	return (
		Array.isArray(list) &&
		list.length > 0 &&
		typeof list[0] === "object" &&
		list[0] !== null &&
		"items" in list[0]
	);
}

function flattenAncillaryGroups(
	groups: AiriqRestAncillaryGroup[] | undefined,
): AiriqRestAncillaryItem[] {
	if (!groups?.length) return [];
	const out: AiriqRestAncillaryItem[] = [];
	for (const group of groups) {
		for (const item of group.items || []) {
			out.push({
				code: item.code,
				label: item.label,
				desc: item.desc,
				price: item.price,
				journey_index: group.journey_index,
				segment_index: group.segment_index,
			});
		}
	}
	return out;
}

function asFlatItems(
	list: AiriqRestAncillaryGroup[] | AiriqRestAncillaryItem[] | undefined,
): AiriqRestAncillaryItem[] {
	if (!list?.length) return [];
	if (isGroupList(list)) return flattenAncillaryGroups(list);
	return (list as AiriqRestAncillaryItem[]).filter(
		(item) => item && typeof item.code === "string",
	);
}

/** Normalize raw ancillaries reply (meal vs meals; nested items). */
export function normalizeAncillariesResponse(
	raw: AiriqRestAncillariesResponse,
): {
	itinerary_id: string;
	baggage: AiriqRestAncillaryItem[];
	meals: AiriqRestAncillaryItem[];
	other: AiriqRestAncillaryItem[];
	errors?: string[];
} {
	const mealSource =
		raw.meal || raw.meals_grouped || (raw.meals as unknown as AiriqRestAncillaryGroup[] | undefined);

	const baggage = asFlatItems(
		raw.baggage_grouped || (raw.baggage as AiriqRestAncillaryGroup[] | AiriqRestAncillaryItem[] | undefined),
	);
	const meals = isGroupList(mealSource)
		? flattenAncillaryGroups(mealSource)
		: asFlatItems(mealSource as AiriqRestAncillaryItem[] | undefined);
	const other = asFlatItems(
		raw.other_grouped || (raw.other as AiriqRestAncillaryGroup[] | AiriqRestAncillaryItem[] | undefined),
	);

	const errors = Array.isArray(raw.errors)
		? raw.errors.map((e) =>
				typeof e === "string" ? e : e?.message || String(e),
			)
		: undefined;

	return {
		itinerary_id: raw.itinerary_id,
		baggage,
		meals,
		other,
		errors,
	};
}

function isSeatBlockList(
	list: unknown,
): list is AiriqRestSeatMapBlock[] {
	return (
		Array.isArray(list) &&
		list.length > 0 &&
		typeof list[0] === "object" &&
		list[0] !== null &&
		"seats" in list[0] &&
		Array.isArray((list[0] as AiriqRestSeatMapBlock).seats)
	);
}

/** Flatten nested seats[].seats[] into a flat list with journey/segment indexes. */
export function flattenSeatMap(
	seatMap: AiriqRestSeatMapResponse,
): AiriqRestSeat[] {
	const blocks = seatMap.seats;
	if (!blocks?.length) return [];

	if (!isSeatBlockList(blocks)) {
		return (blocks as AiriqRestSeat[]).map((s) => ({
			...s,
			available: s.available ?? s.is_available !== false,
		}));
	}

	const out: AiriqRestSeat[] = [];
	for (const block of blocks) {
		for (const seat of block.seats || []) {
			out.push({
				code: seat.code,
				desc: seat.desc,
				amount: seat.amount ?? 0,
				available: seat.is_available !== false,
				is_available: seat.is_available,
				infant: seat.infant,
				exit_row: seat.exit_row,
				journey_index: block.journey_index,
				segment_index: block.segment_index,
				window: seat.window,
				aisle: seat.aisle,
				middle: seat.middle,
				leg_room: seat.leg_room,
				row: seat.row,
				column: seat.column,
			});
		}
	}
	return out;
}
