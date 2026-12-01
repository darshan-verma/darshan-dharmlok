import type { HotelResult } from "@/types/hotelApi";
import { hotelRoomPrice } from "@/lib/tboHotelSession";

export function normalizeHotelDedupeKey(name: string, city: string): string {
	const n = (name || "")
		.toLowerCase()
		.replace(/[^a-z0-9\s]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	const c = (city || "")
		.toLowerCase()
		.replace(/[^a-z0-9\s]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return `${n}|${c}`;
}

export function minRoomPriceForHotel(hotel: HotelResult): number {
	return hotel.Rooms.reduce(
		(min, room) => Math.min(min, hotelRoomPrice(room, hotel.source)),
		Infinity,
	);
}

/**
 * Hide TripJack listings that duplicate a TBO hotel (same normalized name + city) and
 * attach them to the TBO card as parallelSuppliers. TBO listings are never dropped or
 * merged with each other, so every hotel in the TBO Search response stays visible.
 */
export function dedupeHotelResultsByNameAndCity(
	hotels: HotelResult[],
): HotelResult[] {
	const tboByKey = new Map<string, HotelResult>();
	for (const h of hotels) {
		if ((h.source ?? "TBO") !== "TBO" || !h.HotelName?.trim()) continue;
		const key = normalizeHotelDedupeKey(h.HotelName, h.CityName ?? "");
		if (!tboByKey.has(key)) tboByKey.set(key, h);
	}

	const parallel = new Map<HotelResult, NonNullable<HotelResult["parallelSuppliers"]>>();
	const out: HotelResult[] = [];
	for (const h of hotels) {
		const isTbo = (h.source ?? "TBO") === "TBO";
		const match =
			!isTbo && h.HotelName?.trim()
				? tboByKey.get(normalizeHotelDedupeKey(h.HotelName, h.CityName ?? ""))
				: undefined;
		if (!match) {
			out.push(h);
			continue;
		}
		const list = parallel.get(match) ?? [];
		list.push({ source: h.source ?? "TRIPJACK", hotelCode: String(h.HotelCode) });
		parallel.set(match, list);
	}
	return out.map((h) =>
		parallel.has(h) ? { ...h, parallelSuppliers: parallel.get(h) } : h,
	);
}
