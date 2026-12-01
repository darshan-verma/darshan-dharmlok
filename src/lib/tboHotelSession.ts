/** Client helpers for the TBO hotel flow: 40-min search session, child ages, RSP pricing. */

export const TBO_SESSION_MS = 40 * 60 * 1000;
const SESSION_KEY = "tbo_hotel_search_started_at";
/** Rooms already returned by city/hotel Search — reused on details to avoid a second Search. */
const ROOMS_FROM_SEARCH_KEY = "tbo_hotel_rooms_from_search";

export type StashedTboSearchRooms = {
	hotelCode: string;
	checkIn: string;
	checkOut: string;
	rooms: number;
	adults: number;
	children: number;
	paxLayout?: string;
	hotelRooms: unknown[];
	stashedAt: number;
};

export function stashTboSearchRooms(payload: Omit<StashedTboSearchRooms, "stashedAt">) {
	if (typeof window === "undefined") return;
	try {
		sessionStorage.setItem(
			ROOMS_FROM_SEARCH_KEY,
			JSON.stringify({ ...payload, stashedAt: Date.now() }),
		);
	} catch {
		/* private mode / quota */
	}
}

/** Returns stashed rooms when they match the details page stay (does not clear). */
export function takeTboSearchRooms(match: {
	hotelCode: string;
	checkIn: string;
	checkOut: string;
	rooms: number;
	adults: number;
	children: number;
}): StashedTboSearchRooms | null {
	if (typeof window === "undefined") return null;
	try {
		const raw = sessionStorage.getItem(ROOMS_FROM_SEARCH_KEY);
		if (!raw) return null;
		const data = JSON.parse(raw) as StashedTboSearchRooms;
		if (
			!data ||
			String(data.hotelCode) !== String(match.hotelCode) ||
			data.checkIn !== match.checkIn ||
			data.checkOut !== match.checkOut ||
			Number(data.rooms) !== Number(match.rooms) ||
			Number(data.adults) !== Number(match.adults) ||
			Number(data.children) !== Number(match.children) ||
			!Array.isArray(data.hotelRooms) ||
			data.hotelRooms.length === 0 ||
			Date.now() - Number(data.stashedAt || 0) > TBO_SESSION_MS
		) {
			return null;
		}
		return data;
	} catch {
		return null;
	}
}

export function clearTboSearchRooms() {
	if (typeof window === "undefined") return;
	try {
		sessionStorage.removeItem(ROOMS_FROM_SEARCH_KEY);
	} catch {
		/* private mode */
	}
}

export function markTboSearchStarted(at = Date.now()) {
	if (typeof window === "undefined") return;
	try {
		sessionStorage.setItem(SESSION_KEY, String(at));
	} catch {
		/* private mode */
	}
}

export function getTboSearchStartedAt(): number | null {
	if (typeof window === "undefined") return null;
	try {
		const v = Number(sessionStorage.getItem(SESSION_KEY));
		return Number.isFinite(v) && v > 0 ? v : null;
	} catch {
		return null;
	}
}

/**
 * TBO policy dates are UTC ("dd-MM-yyyy HH:mm:ss"). Returns e.g.
 * "15 Oct 2026, 00:00 UTC (15 Oct 2026, 05:30 IST)"; unparseable input is returned as-is + " UTC".
 */
export function formatTboUtcDate(value: string | null | undefined): string {
	if (!value) return "";
	const m = String(value)
		.trim()
		.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
	const iso = m
		? Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))
		: Date.parse(/Z|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`);
	if (!Number.isFinite(iso)) return `${value} UTC`;
	const fmt = (tz: string) =>
		new Date(iso).toLocaleString("en-GB", {
			timeZone: tz,
			day: "2-digit",
			month: "short",
			year: "numeric",
			hour: "2-digit",
			minute: "2-digit",
			hour12: false,
		});
	return `${fmt("UTC")} UTC (${fmt("Asia/Kolkata")} IST)`;
}

/** Multi-room options carry one name per room; show all of them. */
export function tboRoomNames(names: string[] | string | null | undefined): string {
	const list = (Array.isArray(names) ? names : names ? [names] : [])
		.map((n) => String(n).trim())
		.filter(Boolean);
	if (list.length <= 1) return list[0] ?? "";
	return list.map((n, i) => `Room ${i + 1}: ${n}`).join(" | ");
}

/** "5,8,12" → [5,8,12]; missing/invalid entries fall back to `fallback`. */
export function parseChildAges(
	param: string | null | undefined,
	count: number,
	fallback = 5,
): number[] {
	const parsed = (param || "")
		.split(",")
		.map((s) => parseInt(s, 10))
		.filter((n) => Number.isInteger(n) && n >= 1 && n <= 17);
	return Array.from({ length: count }, (_, i) => parsed[i] ?? fallback);
}

export type RoomOccupancy = {
	adults: number;
	children: number;
	childrenAges: number[];
};

export const MAX_SEARCH_ROOMS = 6;
export const MAX_ADULTS_PER_ROOM = 8;
export const MAX_CHILDREN_PER_ROOM = 4;

/** URL form of a room-wise layout: rooms joined by "|", each "adults" or "adults-age.age". */
export function encodePaxLayout(
	rooms: { adults: number; childrenAges: number[] }[],
): string {
	return rooms
		.map((r) =>
			r.childrenAges.length ? `${r.adults}-${r.childrenAges.join(".")}` : `${r.adults}`,
		)
		.join("|");
}

/** Parses `encodePaxLayout` output; null when malformed or outside TBO limits. */
export function decodePaxLayout(value: string | null | undefined): RoomOccupancy[] | null {
	if (!value) return null;
	const parts = value.split("|");
	if (parts.length < 1 || parts.length > MAX_SEARCH_ROOMS) return null;
	const rooms: RoomOccupancy[] = [];
	for (const part of parts) {
		const [a, ages = ""] = part.split("-");
		const adults = parseInt(a, 10);
		if (!Number.isInteger(adults) || adults < 1 || adults > MAX_ADULTS_PER_ROOM) return null;
		const childrenAges = ages ? ages.split(".").map((s) => parseInt(s, 10)) : [];
		if (
			childrenAges.length > MAX_CHILDREN_PER_ROOM ||
			childrenAges.some((n) => !Number.isInteger(n) || n < 1 || n > 17)
		) {
			return null;
		}
		rooms.push({ adults, children: childrenAges.length, childrenAges });
	}
	return rooms;
}

/** Room-wise layout from legacy room{i}Adults / room{i}Children / room{i}ChildrenAges params. */
export function paxLayoutFromRoomParams(
	get: (key: string) => string | null,
	roomCount: number,
): string | null {
	if (get("room0Adults") === null) return null;
	const rooms = Array.from({ length: Math.max(1, roomCount) }, (_, i) => {
		const adults = parseInt(get(`room${i}Adults`) || "1", 10) || 1;
		const children = parseInt(get(`room${i}Children`) || "0", 10) || 0;
		return { adults, childrenAges: parseChildAges(get(`room${i}ChildrenAges`), children) };
	});
	const layout = encodePaxLayout(rooms);
	return decodePaxLayout(layout) ? layout : null;
}

/**
 * Per-room occupancy. Uses the room-wise `paxLayout` when it is valid and matches the totals;
 * otherwise splits totals evenly across rooms.
 */
export function buildRoomsWithAges(
	roomCount: number,
	adultCount: number,
	childAges: number[],
	paxLayout?: string | null,
): RoomOccupancy[] {
	const layout = decodePaxLayout(paxLayout);
	if (
		layout &&
		layout.length === Math.max(1, roomCount) &&
		layout.reduce((s, r) => s + r.adults, 0) === Math.max(1, adultCount) &&
		layout.reduce((s, r) => s + r.children, 0) === childAges.length
	) {
		return layout;
	}
	const r = Math.max(1, roomCount);
	const a = Math.max(1, adultCount);
	const c = childAges.length;
	const perRoomAdults = Math.floor(a / r);
	const extraAdults = a % r;
	const perRoomChildren = Math.floor(c / r);
	const extraChildren = c % r;
	let cursor = 0;
	return Array.from({ length: r }, (_, i) => {
		const children = perRoomChildren + (i < extraChildren ? 1 : 0);
		const ages = childAges.slice(cursor, cursor + children);
		cursor += children;
		return {
			adults: Math.max(1, perRoomAdults + (i < extraAdults ? 1 : 0)),
			children,
			childrenAges: ages,
		};
	});
}

/**
 * TBO TotalFare is tax-inclusive (TotalTax is a component of it).
 * B2C selling price must not be below TBO's RecommendedSellingRate (RSP).
 */
export function tboSellingPrice(room: {
	TotalFare?: number;
	TotalTax?: number;
	RecommendedSellingRate?: string | number | null;
}): { price: number; rsp: number | null; raisedToRsp: boolean } {
	const base = Number(room.TotalFare ?? 0);
	const rspNum = Number(room.RecommendedSellingRate);
	const rsp = Number.isFinite(rspNum) && rspNum > 0 ? rspNum : null;
	if (rsp && rsp > base) return { price: rsp, rsp, raisedToRsp: true };
	return { price: base, rsp, raisedToRsp: false };
}

/** Customer price for a room from either supplier (TripJack rooms carry tax separately). */
export function hotelRoomPrice(
	room: {
		TotalFare?: number;
		TotalTax?: number;
		RecommendedSellingRate?: string | number | null;
	},
	source?: string | null,
): number {
	if (source === "TRIPJACK") {
		return Number(room.TotalFare ?? 0) + Number(room.TotalTax ?? 0);
	}
	return tboSellingPrice(room).price;
}

export interface TboSupplement {
	Index?: number;
	Type?: string;
	Description?: string;
	Price?: number;
	Currency?: string;
}

export function flattenSupplements(s: unknown): TboSupplement[] {
	if (!Array.isArray(s)) return [];
	return (s as unknown[]).flat(2).filter(
		(x): x is TboSupplement => !!x && typeof x === "object",
	);
}
