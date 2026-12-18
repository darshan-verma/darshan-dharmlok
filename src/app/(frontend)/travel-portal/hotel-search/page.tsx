"use client";

import React, { useState, useEffect, Suspense, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import HotelSearchForm, {
	HotelSearchData,
} from "@/components/travel-portal/HotelSearchForm";
import HotelFilters, {
	FilterState,
} from "@/components/travel-portal/HotelFilters";
import HotelCard from "@/components/travel-portal/HotelCard";
import MinimalHotelSearch from "@/components/travel-portal/MinimalHotelSearch";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { AlertCircle, Loader2, Timer } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { HotelSearchResponse, HotelResult } from "@/types/hotelApi";
import type { TripjackNationalityInfo } from "@/types/tripjack";
import type { UnifiedHotelSearchResponse } from "@/types/unifiedHotel";
import {
	TRIPJACK_DEFAULT_NATIONALITY_COUNTRY_ID,
	getTripjackGuestNationalityCountryId,
	setTripjackGuestNationalityCountryId,
} from "@/lib/tripjackHotelGuestNationality";
import { dedupeHotelResultsByNameAndCity } from "@/lib/unifiedHotelDedupe";
import {
	hotelCache,
	lastSearch,
	generateCacheKey,
	HOTEL_CACHE_EXPIRY,
} from "@/lib/searchCache";
import { useSearchSession } from "@/hooks/useSearchSession";
import { resolveHotelStarRating } from "@/lib/hotelGuestUtils";
import {
	buildRoomsWithAges,
	hotelRoomPrice,
	getTboSearchStartedAt,
	markTboSearchStarted,
	paxLayoutFromRoomParams,
	parseChildAges,
	clearTboSearchRooms,
	stashTboSearchRooms,
	TBO_SESSION_MS,
} from "@/lib/tboHotelSession";

/** Faster first paint: never block UI on image APIs */
const INITIAL_HOTEL_DISPLAY = 25;
const HOTEL_SCROLL_CHUNK = 25;
const BACKGROUND_IMAGE_CHUNK = 25;
const BACKGROUND_IMAGE_PACE_MS = 300;
/** Above-the-fold image static-detail/detail calls; rest deferred */
const IMAGE_PREFETCH_FIRST_WAVE = 8;
const IMAGE_PREFETCH_SECOND_WAVE_DELAY_MS = 1000;
const SKELETON_INITIAL_ROWS = 8;
const SKELETON_TRIPJACK_PENDING_ROWS = 2;
/** Slider upper bound; at this value the price filter has no upper limit. */
const PRICE_SLIDER_MAX = 50000;

function minRoomPrice(hotel: HotelResult): number {
	return hotel.Rooms.reduce(
		(min, room) => Math.min(min, hotelRoomPrice(room, hotel.source)),
		Infinity,
	);
}

function normalizeMealToken(value: string | undefined | null): string {
	return String(value || "")
		.toLowerCase()
		.replace(/[\s_-]+/g, "");
}

function roomMatchesMealFilters(
	roomMealType: string | undefined,
	selected: string[],
): boolean {
	const room = normalizeMealToken(roomMealType);
	if (!room) return false;
	return selected.some((sel) => {
		const token = normalizeMealToken(sel);
		if (!token) return false;
		return room === token || room.includes(token) || token.includes(room);
	});
}

type HotelDetailsLookup = Record<
	string,
	{
		HotelName?: string;
		CityName?: string;
		CountryName?: string;
		HotelRating?: string | number;
		StarRating?: string | number;
	}
>;

/** Same grouping, filter, and sort as the results useEffect — used for image prefetch ordering. */
function computeFilteredHotelResults(
	raw: HotelResult[],
	filters: FilterState,
	sortBy: string,
	specificHotelCode: string | null,
	detailsByCode: HotelDetailsLookup = {},
): HotelResult[] {
	let results = [...raw];
	if (specificHotelCode) {
		results = results.filter(
			(hotel) => String(hotel.HotelCode) === specificHotelCode,
		);
	}

	const hotelMap = new Map<string, HotelResult>();
	results.forEach((hotel) => {
		const hotelCode = String(hotel.HotelCode);
		if (!hotelMap.has(hotelCode)) {
			hotelMap.set(hotelCode, {
				...hotel,
				Rooms: [...(hotel.Rooms || [])],
			});
		} else {
			const existing = hotelMap.get(hotelCode)!;
			existing.Rooms = [...existing.Rooms, ...hotel.Rooms];
		}
	});

	let grouped = Array.from(hotelMap.values());
	const query = filters.searchQuery?.trim().toLowerCase() || "";

	grouped = grouped.filter((hotel) => {
		const hotelPrice = minRoomPrice(hotel);
		if (
			!Number.isFinite(hotelPrice) ||
			hotelPrice < filters.priceRange[0] ||
			(filters.priceRange[1] < PRICE_SLIDER_MAX &&
				hotelPrice > filters.priceRange[1])
		) {
			return false;
		}
		if (filters.refundable) {
			const hasRefundableRoom = hotel.Rooms.some((room) => room.IsRefundable);
			if (!hasRefundableRoom) return false;
		}
		if (filters.mealTypes.length > 0) {
			const hasMealType = hotel.Rooms.some((room) =>
				roomMatchesMealFilters(room.MealType, filters.mealTypes),
			);
			if (!hasMealType) return false;
		}
		if (filters.starRatings.length > 0) {
			const details = detailsByCode[String(hotel.HotelCode)];
			const rating = resolveHotelStarRating(details, hotel);
			if (rating == null || !filters.starRatings.includes(rating)) {
				return false;
			}
		}
		if (query) {
			const details = detailsByCode[String(hotel.HotelCode)];
			const haystack = [
				hotel.HotelName,
				hotel.CityName,
				hotel.CountryName,
				details?.HotelName,
				details?.CityName,
				details?.CountryName,
				hotel.HotelCode,
			]
				.filter(Boolean)
				.join(" ")
				.toLowerCase();
			if (!haystack.includes(query)) return false;
		}
		return true;
	});

	grouped.sort((a, b) => {
		const priceA = minRoomPrice(a);
		const priceB = minRoomPrice(b);
		switch (sortBy) {
			case "price-low":
				return priceA - priceB;
			case "price-high":
				return priceB - priceA;
			default:
				return 0;
		}
	});

	return grouped;
}

function chunkArray<T>(arr: T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < arr.length; i += size) {
		out.push(arr.slice(i, i + size));
	}
	return out;
}

const HOTEL_UI_SNAPSHOT_KEY = "hotelSearchUiSnapshot.v1";
const RETURN_FROM_DETAILS_KEY = "hotelSearchReturnFromDetails";
const HOTEL_HYDRATION_SNAPSHOT_KEY = "hotelSearchHydration.v1";
const SNAPSHOT_VERSION = 1;

type HotelUiSnapshot = {
	version: number;
	cacheKey: string;
	scrollY: number;
	displayCount: number;
	sortBy: string;
	filters: FilterState;
	specificHotelCode: string | null;
	savedAt: number;
};

type HotelHydrationSnapshot = {
	version: number;
	cacheKey: string;
	savedAt: number;
	hotelImageMap: Record<string, string>;
	hotelDetailsMap: Record<
		string,
		{
			HotelName?: string;
			CityName?: string;
			CountryName?: string;
			HotelRating?: string | number;
			StarRating?: string | number;
			Images?: string | string[];
		}
	>;
};

function HotelSearchContent() {
	const searchParams = useSearchParams();
	const router = useRouter();

	const [searchResults, setSearchResults] =
		useState<HotelSearchResponse | null>(null);
	const [filteredResults, setFilteredResults] = useState<HotelResult[]>([]);
	const [isLoading, setIsLoading] = useState(false);
	/** TBO shown; TripJack listing still in flight */
	const [isTripjackPending, setIsTripjackPending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [sortBy, setSortBy] = useState<string>("price-low");
	/** Same correlationId for all TripJack listing batches; passed through to details → pricing → review */
	const [tripjackListingCorrelationId, setTripjackListingCorrelationId] =
		useState<string | null>(null);
	/** TripJack `nationality` field = `countryId` from nationality-info */
	const [tjNationalityCountryId, setTjNationalityCountryId] = useState(
		TRIPJACK_DEFAULT_NATIONALITY_COUNTRY_ID,
	);
	const [nationalitySelectOptions, setNationalitySelectOptions] = useState<
		{ id: string; label: string }[]
	>([]);
	// Store hotel details fetched from HotelDetails API
	const [hotelDetailsMap, setHotelDetailsMap] = useState<
		Record<
			string,
			{
				HotelName?: string;
				CityName?: string;
				CountryName?: string;
				HotelRating?: string | number;
				StarRating?: string | number;
				Images?: string | string[];
			}
		>
	>({});
	const [loadingDetails, setLoadingDetails] = useState<Set<string>>(new Set());
	const [hotelImageMap, setHotelImageMap] = useState<Record<string, string>>({});
	const hotelCardImageCacheRef = useRef<Map<string, string>>(new Map());
	/** First successful card URL per hotel; prevents src swapping (flicker) as details/map update */
	const stableCardImageUrlRef = useRef<Map<string, string>>(new Map());
	const [displayCount, setDisplayCount] = useState(INITIAL_HOTEL_DISPLAY);
	const sentinelRef = useRef<HTMLDivElement | null>(null);
	const hasLoadedCacheRef = React.useRef(false);
	const currentCacheKeyRef = useRef<string | null>(null);
	const restoreScrollYRef = useRef<number | null>(null);
	const hasRestoredScrollRef = useRef(false);
	const restoreDisplayCountRef = useRef<number | null>(null);
	const isRestoringSnapshotRef = useRef(false);

	// Optional TBO-only listing via ?tboOnly=1 (default: TBO + TripJack).
	const isTboOnlyMode = searchParams.get("tboOnly") === "1";
	const {
		isExpired,
		isWarning,
		formattedTime,
		startSession,
		clearSession,
		isActive: sessionActive,
	} = useSearchSession(isTboOnlyMode ? TBO_SESSION_MS : undefined);

	useEffect(() => {
		setTjNationalityCountryId(getTripjackGuestNationalityCountryId());
	}, []);

	useEffect(() => {
		let cancelled = false;
		void (async () => {
			try {
				const r = await fetch("/api/travel/tripjack-hotel/nationalities");
				const j = (await r.json()) as {
					nationalityInfos?: TripjackNationalityInfo[];
				};
				if (!r.ok || !Array.isArray(j.nationalityInfos) || cancelled) return;
				const opts = j.nationalityInfos.map((n) => ({
					id: n.countryId,
					label: n.countryName || n.name,
				}));
				opts.sort((a, b) => a.label.localeCompare(b.label));
				setNationalitySelectOptions(opts);
			} catch {
				/* ignore */
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	// Scroll state for sticky header
	const [showMinimalHeader, setShowMinimalHeader] = useState(false);
	const searchFormRef = useRef<HTMLDivElement>(null);

	// Filter state
	const [filters, setFilters] = useState<FilterState>({
		priceRange: [0, PRICE_SLIDER_MAX],
		starRatings: [],
		mealTypes: [],
		refundable: false,
		searchQuery: "",
	});

	// Search parameters from URL
	const [specificHotelCode, setSpecificHotelCode] = useState<string | null>(
		searchParams.get("hotelCode"),
	);
	const tboOnly = isTboOnlyMode;

	const [searchData, setSearchData] = useState<HotelSearchData | null>(() => {
		const location = searchParams.get("location");
		const locationCode = searchParams.get("locationCode");
		const checkIn = searchParams.get("checkIn");
		const checkOut = searchParams.get("checkOut");
		// Support both URL schemas:
		// - New: rooms/adults/children
		// - Legacy: noOfRooms + room{n}Adults + room{n}Children
		const roomsParam = searchParams.get("rooms") ?? searchParams.get("noOfRooms");
		const adultsParam = searchParams.get("adults");
		const childrenParam = searchParams.get("children");

		if (location && checkIn && checkOut) {
			const roomsCount = parseInt(roomsParam || "1");
			const isFiniteRooms = Number.isFinite(roomsCount) && roomsCount > 0;
			const safeRooms = isFiniteRooms ? roomsCount : 1;

			// If totals aren't present, derive totals from per-room params (room0Adults, room0Children, ...)
			let derivedAdults = 0;
			let derivedChildren = 0;
			const derivedChildAges: string[] = [];
			for (let i = 0; i < safeRooms; i++) {
				const a = parseInt(searchParams.get(`room${i}Adults`) || "0");
				const c = parseInt(searchParams.get(`room${i}Children`) || "0");
				derivedAdults += Number.isFinite(a) ? a : 0;
				derivedChildren += Number.isFinite(c) ? c : 0;
				const ages = searchParams.get(`room${i}ChildrenAges`);
				if (ages) derivedChildAges.push(ages);
			}

			const adultsTotal =
				adultsParam !== null
					? parseInt(adultsParam || "2")
					: derivedAdults > 0
						? derivedAdults
						: 2;
			const childrenTotal =
				childrenParam !== null
					? parseInt(childrenParam || "0")
					: derivedChildren > 0
						? derivedChildren
						: 0;

			return {
				location,
				cityCode: locationCode || undefined,
				hotelCode: searchParams.get("hotelCode") || undefined,
				checkIn: new Date(checkIn),
				checkOut: new Date(checkOut),
				rooms: safeRooms,
				adults: Number.isFinite(adultsTotal) && adultsTotal > 0 ? adultsTotal : 1,
				children:
					Number.isFinite(childrenTotal) && childrenTotal >= 0 ? childrenTotal : 0,
				childAges: parseChildAges(
					searchParams.get("childAges") ??
						(derivedChildAges.length ? derivedChildAges.join(",") : null),
					Number.isFinite(childrenTotal) && childrenTotal >= 0 ? childrenTotal : 0,
				),
				paxLayout:
					searchParams.get("pax") ??
					paxLayoutFromRoomParams((k) => searchParams.get(k), safeRooms) ??
					undefined,
			};
		}
		return null;
	});
	const stayNights =
		searchData?.checkIn && searchData?.checkOut
			? Math.max(
					1,
					Math.round(
						(new Date(searchData.checkOut).getTime() -
							new Date(searchData.checkIn).getTime()) /
							86_400_000,
					),
				)
			: 1;

	// Scroll detection for sticky minimal header
	useEffect(() => {
		const handleScroll = () => {
			if (searchFormRef.current) {
				const rect = searchFormRef.current.getBoundingClientRect();
				// Show minimal header when search form is scrolled past (top is above viewport)
				setShowMinimalHeader(rect.top < -50);
			}
		};

		window.addEventListener("scroll", handleScroll, { passive: true });
		handleScroll(); // Initial check

		return () => window.removeEventListener("scroll", handleScroll);
	}, []);

	// Handler to scroll back to search form
	const scrollToSearch = () => {
		searchFormRef.current?.scrollIntoView({
			behavior: "smooth",
			block: "start",
		});
	};

	// Helper function to format dates
	const formatDate = (date: Date | string) => {
		const d = typeof date === "string" ? new Date(date) : date;
		const year = d.getFullYear();
		const month = String(d.getMonth() + 1).padStart(2, "0");
		const day = String(d.getDate()).padStart(2, "0");
		return `${year}-${month}-${day}`;
	};

	const normalizeImageUrl = (value: unknown): string | undefined => {
		if (typeof value !== "string") return undefined;
		const trimmed = value.trim();
		if (!trimmed) return undefined;
		if (trimmed.startsWith("//")) return `https:${trimmed}`;
		if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
			return trimmed;
		}
		// TripJack static-detail rewrites supplier URLs to same-origin signed proxy paths
		if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
			return trimmed;
		}
		return undefined;
	};

	const pickImageFromUnknown = (value: unknown): string | undefined => {
		const normalizedDirect = normalizeImageUrl(value);
		if (normalizedDirect) return normalizedDirect;
		if (!value || typeof value !== "object") return undefined;

		const record = value as Record<string, unknown>;
		for (const key of ["href", "url", "link", "image", "img", "thumbnail"]) {
			const normalized = normalizeImageUrl(record[key]);
			if (normalized) return normalized;
		}

		const links = record.links;
		if (links && typeof links === "object" && !Array.isArray(links)) {
			const linkValues = Object.values(links as Record<string, unknown>);
			for (const item of linkValues) {
				const fromLink = pickImageFromUnknown(item);
				if (fromLink) return fromLink;
			}
		}

		for (const key of ["images", "photos", "imageUrls"]) {
			const list = record[key];
			if (!Array.isArray(list)) continue;
			for (const item of list) {
				const fromItem = pickImageFromUnknown(item);
				if (fromItem) return fromItem;
			}
		}

		return undefined;
	};

	const loadUiSnapshot = (): HotelUiSnapshot | null => {
		try {
			const raw = localStorage.getItem(HOTEL_UI_SNAPSHOT_KEY);
			if (!raw) return null;
			const parsed = JSON.parse(raw) as HotelUiSnapshot;
			const isStale = Date.now() - parsed.savedAt >= HOTEL_CACHE_EXPIRY;
			if (
				parsed.version !== SNAPSHOT_VERSION ||
				!parsed.cacheKey ||
				isStale ||
				typeof parsed.displayCount !== "number"
			) {
				localStorage.removeItem(HOTEL_UI_SNAPSHOT_KEY);
				return null;
			}
			return parsed;
		} catch {
			localStorage.removeItem(HOTEL_UI_SNAPSHOT_KEY);
			return null;
		}
	};

	const loadHydrationSnapshot = (
		expectedCacheKey: string,
	): HotelHydrationSnapshot | null => {
		try {
			const raw = localStorage.getItem(HOTEL_HYDRATION_SNAPSHOT_KEY);
			if (!raw) return null;
			const parsed = JSON.parse(raw) as HotelHydrationSnapshot;
			const isStale = Date.now() - parsed.savedAt >= HOTEL_CACHE_EXPIRY;
			if (
				parsed.version !== SNAPSHOT_VERSION ||
				parsed.cacheKey !== expectedCacheKey ||
				isStale
			) {
				localStorage.removeItem(HOTEL_HYDRATION_SNAPSHOT_KEY);
				return null;
			}
			return parsed;
		} catch {
			localStorage.removeItem(HOTEL_HYDRATION_SNAPSHOT_KEY);
			return null;
		}
	};

	const persistUiSnapshot = (scrollYOverride?: number) => {
		const cacheKey = currentCacheKeyRef.current;
		if (!cacheKey) return;
		try {
			const snapshot: HotelUiSnapshot = {
				version: SNAPSHOT_VERSION,
				cacheKey,
				scrollY:
					typeof scrollYOverride === "number"
						? scrollYOverride
						: window.scrollY || 0,
				displayCount: Math.max(INITIAL_HOTEL_DISPLAY, displayCount),
				sortBy,
				filters,
				specificHotelCode,
				savedAt: Date.now(),
			};
			localStorage.setItem(HOTEL_UI_SNAPSHOT_KEY, JSON.stringify(snapshot));
		} catch {
			// no-op
		}
	};

	// Perform search
	const performSearch = async (data: HotelSearchData, forceRefresh = false) => {
		setIsLoading(true);
		setIsTripjackPending(false);
		setError(null);
		clearSession();
		setTripjackListingCorrelationId(null);
		stableCardImageUrlRef.current.clear();

		try {
			// Generate cache key
			const cacheKey = await generateCacheKey({
				cityCode: data.cityCode,
				hotelCode: data.hotelCode,
				checkIn: formatDate(data.checkIn),
				checkOut: formatDate(data.checkOut),
				rooms: data.rooms,
				adults: data.adults,
				children: data.children,
				childAges: (data.childAges || []).join(","),
				paxLayout: data.paxLayout,
			});
			currentCacheKeyRef.current = cacheKey;

			// Check cache (unless forced refresh)
			if (!forceRefresh) {
				const cached = hotelCache.get(cacheKey);
				if (cached) {
					stableCardImageUrlRef.current.clear();
					const results = cached.results as HotelSearchResponse | null;
					setSearchResults(results);
					const hotelResults =
						results?.HotelResult || (Array.isArray(results) ? results : []);
					setFilteredResults(Array.isArray(hotelResults) ? hotelResults : []);
					if (Array.isArray(hotelResults) && hotelResults.length > 0) {
						// Image fetch is handled by the filteredResults useEffect
					}
					setIsLoading(false);
					setError(null);
					// Intentionally skip hotel static detail prefetch on cached results.
					startSession(getTboSearchStartedAt() ?? undefined);
					return;
				}
			}
			clearTboSearchRooms();
			console.log(
				"🔍 Starting hotel search for:",
				data.location,
				"with cityCode:",
				data.cityCode,
			);

			if (!data.cityCode) {
				console.log("❌ No cityCode provided");
				setError("Please select a city from the suggestions");
				setIsLoading(false);
				return;
			}

			// Prepare room config for unified server search
			const paxRooms = buildRoomsWithAges(
				data.rooms,
				data.adults,
				parseChildAges((data.childAges || []).join(","), data.children),
				data.paxLayout,
			).map((r) => ({
				Adults: r.adults,
				Children: r.children,
				ChildrenAges: r.childrenAges,
			}));

			const roomsPayload = paxRooms.map((room) => ({
				adults: room.Adults,
				...(room.Children > 0 && {
					children: room.Children,
					childAge: room.ChildrenAges.filter((a) => typeof a === "number"),
				}),
			}));

			const unifiedBase = {
				cityCode: data.cityCode,
				checkIn: formatDate(data.checkIn),
				checkOut: formatDate(data.checkOut),
				rooms: roomsPayload,
				nationality: tjNationalityCountryId,
				guestNationality: "IN",
				dedupe: false,
				...(data.hotelCode
					? { hotelCodes: [String(data.hotelCode)] }
					: {}),
			};

			const postUnified = async (mode: "tbo" | "tripjack") => {
				const res = await fetch("/api/travel/unified-hotel-search", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ ...unifiedBase, mode }),
				});
				const json = (await res.json()) as UnifiedHotelSearchResponse;
				if (!res.ok) {
					console.warn(
						"unified-hotel-search HTTP",
						res.status,
						json.error ?? json,
					);
					return {
						success: false,
						mode,
						hotels: [] as HotelResult[],
						errors: json.errors ?? {},
						...(json.tripjackCorrelationId
							? { tripjackCorrelationId: json.tripjackCorrelationId }
							: {}),
					} satisfies UnifiedHotelSearchResponse;
				}
				return json;
			};

			const cachePayload = {
				timestamp: Date.now(),
				searchData: {
					location: data.location,
					cityCode: data.cityCode,
					checkIn: formatDate(data.checkIn),
					checkOut: formatDate(data.checkOut),
					rooms: data.rooms,
					adults: data.adults,
					children: data.children,
				},
			};

			const applyMergedResults = (mergedResults: HotelResult[]) => {
				const syntheticResponse: HotelSearchResponse = {
					Status: { Code: 1, Description: "Successful" },
					HotelResult: mergedResults,
				};
				const visibleList = computeFilteredHotelResults(
					mergedResults,
					filters,
					sortBy,
					specificHotelCode,
					hotelDetailsMap,
				);
				setSearchResults(syntheticResponse);
				setFilteredResults(visibleList);
				setError(null);
				startSession();
				markTboSearchStarted();
				hotelCache.set(cacheKey, {
					results: syntheticResponse,
					...cachePayload,
				});
				lastSearch.save("hotel", {
					location: data.location,
					cityCode: data.cityCode,
					checkIn: formatDate(data.checkIn),
					checkOut: formatDate(data.checkOut),
					rooms: data.rooms,
					adults: data.adults,
					children: data.children,
				});
				persistUiSnapshot(0);
				scheduleProgressiveHotelCardImages(visibleList);
			};

			let tboRes: UnifiedHotelSearchResponse;
			try {
				tboRes = await postUnified("tbo");
			} catch (err) {
				console.error("❌ TBO unified search error:", err);
				tboRes = {
					success: false,
					mode: "tbo",
					hotels: [],
					errors: {},
				};
			}
			if (tboRes.errors?.tbo) {
				console.warn("TBO supplier note:", tboRes.errors.tbo);
			}
			const tboResults = tboRes.hotels ?? [];

			if (tboResults.length > 0) {
				console.log(
					`📊 TBO first: ${tboResults.length} hotels — showing now; TripJack loading in background`,
				);
				if (tboOnly) {
					setIsTripjackPending(false);
					applyMergedResults([...tboResults]);
				} else {
				setIsTripjackPending(true);
				applyMergedResults([...tboResults]);

				void postUnified("tripjack")
					.then((tjRes) => {
						setIsTripjackPending(false);
						if (tjRes.errors?.tripjack) {
							console.warn("TripJack supplier note:", tjRes.errors.tripjack);
						}
						const tripjackResults = tjRes.hotels ?? [];
						if (tjRes.tripjackCorrelationId) {
							setTripjackListingCorrelationId(tjRes.tripjackCorrelationId);
						}
						const mergedResults = dedupeHotelResultsByNameAndCity([
							...tboResults,
							...tripjackResults,
						]);
						console.log(
							`📊 Merged: TBO ${tboResults.length} + TripJack ${tripjackResults.length} hotels (deduped to ${mergedResults.length})`,
						);
						applyMergedResults(mergedResults);
					})
					.catch((err) => {
						setIsTripjackPending(false);
						console.error("❌ TripJack search error:", err);
					});
				}
			} else if (tboOnly) {
				setIsTripjackPending(false);
				setError(
					"No TBO hotels available for the selected dates and criteria. Please try different dates or adjust your search.",
				);
			} else {
				let tjRes: UnifiedHotelSearchResponse;
				try {
					tjRes = await postUnified("tripjack");
				} catch (err) {
					console.error("❌ TripJack unified search error:", err);
					tjRes = {
						success: false,
						mode: "tripjack",
						hotels: [],
						errors: {},
					};
				}
				setIsTripjackPending(false);
				if (tjRes.errors?.tripjack) {
					console.warn("TripJack supplier note:", tjRes.errors.tripjack);
				}
				const tripjackResults = tjRes.hotels ?? [];
				if (tjRes.tripjackCorrelationId) {
					setTripjackListingCorrelationId(tjRes.tripjackCorrelationId);
				}
				console.log(`📊 TBO empty; TripJack: ${tripjackResults.length} hotels`);

				if (tripjackResults.length === 0) {
					setError(
						"No hotels available for the selected dates and criteria. Please try different dates or adjust your search.",
					);
				} else {
					applyMergedResults(tripjackResults);
				}
			}
		} catch (err) {
			console.error("❌ Search error:", err);
			setError(
				err instanceof Error
					? err.message
					: "An error occurred while searching",
			);
		} finally {
			setIsLoading(false);
		}
	};

	// Fetch hotel details in batches
	const fetchHotelDetailsBatch = async (hotels: HotelResult[]) => {
		// Get unique hotel codes (convert to strings for consistency)
		const uniqueHotelCodes = Array.from(
			new Set(hotels.map((h) => String(h.HotelCode))),
		);

		// Filter out hotels we already have details for
		const hotelCodesToFetch = uniqueHotelCodes.filter(
			(code) => !hotelDetailsMap[code] && !loadingDetails.has(code),
		);

		if (hotelCodesToFetch.length === 0) {
			console.log("✅ All hotel details already cached");
			return;
		}

		console.log(
			`🔄 Fetching hotel details for ${hotelCodesToFetch.length} hotels...`,
		);

		// Build a map of hotelCode → source for quick lookup
		const sourceMap = new Map<string, "TBO" | "TRIPJACK">();
		hotels.forEach((h) => {
			sourceMap.set(String(h.HotelCode), h.source ?? "TBO");
		});

		const batchSize = 5;

		for (let i = 0; i < hotelCodesToFetch.length; i += batchSize) {
			const batch = hotelCodesToFetch.slice(i, i + batchSize);

			setLoadingDetails((prev) => {
				const newSet = new Set(prev);
				batch.forEach((code) => newSet.add(code));
				return newSet;
			});

			const detailsPromises = batch.map(async (hotelCode) => {
				const source = sourceMap.get(hotelCode) ?? "TBO";
				let timeoutId: NodeJS.Timeout | null = null;
				try {
					const controller = new AbortController();
					timeoutId = setTimeout(() => controller.abort(), 15000);

					if (source === "TRIPJACK") {
						// ── TripJack static detail ──────────────────────────────────
						const response = await fetch(
							`/api/travel/tripjack-hotel/static-detail`,
							{
								method: "POST",
								headers: { "Content-Type": "application/json" },
								body: JSON.stringify({ hid: hotelCode }),
								signal: controller.signal,
							},
						);
						if (timeoutId) clearTimeout(timeoutId);
						if (!response.ok) throw new Error(`HTTP ${response.status}`);
						const result = await response.json();
						if (result.success && result.data) {
							const d = result.data;
							// Normalize to the same shape used by hotelDetailsMap
							const images: string[] = [];
							if (Array.isArray(d.images)) {
								for (const img of d.images) {
									const links =
										img && typeof img === "object" && "links" in img
											? (img.links as Record<string, unknown>)
											: {};
									const preferredOrder = [
										"xl",
										"l",
										"xxl",
										"original",
										"default",
										"m",
										"s",
										"thumbnail",
									];
									let href: string | undefined;
									for (const key of preferredOrder) {
										const candidate = links?.[key];
										const picked = pickImageFromUnknown(candidate);
										if (picked) {
											href = picked;
											break;
										}
									}
									if (!href) {
										const fallback = pickImageFromUnknown(img);
										if (fallback) href = fallback;
									}
									if (href) images.push(href);
								}
							}
							return {
								success: true,
								hotelCode,
								details: {
									HotelName: d.name,
									CityName: d.locale?.address?.city,
									CountryName: d.locale?.address?.countryname,
									// TripJack star_rating = official property class
									HotelRating: d.star_rating,
									StarRating: d.star_rating,
									Images: images,
								},
							};
						}
						throw new Error(result.error || "No data");
					} else {
						// ── TBO static detail ───────────────────────────────────────
						const response = await fetch(
							`/api/travel/hotel/details?hotelCode=${hotelCode}&language=EN&isRoomDetailRequired=false`,
							{ signal: controller.signal },
						);
						if (timeoutId) clearTimeout(timeoutId);
						if (!response.ok)
							throw new Error(
								`HTTP ${response.status}: ${response.statusText}`,
							);
						const result = await response.json();
						if (result.success && result.data?.HotelDetails) {
							let hotelDetails = result.data.HotelDetails;
							if (Array.isArray(hotelDetails) && hotelDetails.length > 0) {
								hotelDetails = hotelDetails[0];
							}
							// TBO HotelDetails uses StarRating for property class; normalize HotelRating too.
							const starClass =
								hotelDetails?.HotelRating ?? hotelDetails?.StarRating;
							return {
								success: true,
								hotelCode: String(hotelCode),
								details: {
									...hotelDetails,
									HotelRating: starClass,
									StarRating: hotelDetails?.StarRating ?? starClass,
								},
							};
						}
						throw new Error(result.error || "No hotel details in response");
					}
				} catch (error) {
					if (timeoutId) clearTimeout(timeoutId);
					const errorMessage =
						error instanceof Error ? error.message : String(error);
					console.warn(
						`⚠️ Failed to fetch details for hotel ${hotelCode}:`,
						errorMessage,
					);
					return {
						success: false,
						hotelCode: String(hotelCode),
						error: errorMessage,
					};
				}
			});

			const detailsResults = await Promise.allSettled(detailsPromises);

			let successCount = 0;
			let failureCount = 0;

			setHotelDetailsMap((prev) => {
				const newMap = { ...prev };
				detailsResults.forEach((result) => {
					if (result.status === "fulfilled" && result.value.success) {
						const { hotelCode, details } = result.value;
						newMap[hotelCode] = details;
						successCount++;
					} else {
						failureCount++;
					}
				});
				return newMap;
			});

			console.log(
				`✅ Batch ${Math.floor(i / batchSize) + 1}: ${successCount} succeeded, ${failureCount} failed`,
			);

			setLoadingDetails((prev) => {
				const newSet = new Set(prev);
				batch.forEach((code) => newSet.delete(code));
				return newSet;
			});

			if (i + batchSize < hotelCodesToFetch.length) {
				await new Promise((resolve) => setTimeout(resolve, 500));
			}
		}

		console.log(
			`✅ Hotel details fetching completed for ${hotelCodesToFetch.length} hotels`,
		);
	};

	// Lightweight image prefetch for hotel search cards (both TBO + TripJack).
	// Accumulates all results and performs a single setHotelImageMap call per pass
	// to minimise re-renders. Uses a ref cache to avoid duplicate provider calls.
	const fetchHotelCardImagesBatch = async (
		hotels: HotelResult[],
		options?: { maxTargets?: number },
	) => {
		type CodeEntry = { code: string; source: "TBO" | "TRIPJACK" };

		const maxTargets = options?.maxTargets ?? 80;
		const seen = new Set<string>();
		const targets: CodeEntry[] = [];

		for (const h of hotels) {
			const code = String(h.HotelCode);
			if (seen.has(code)) continue;
			seen.add(code);
			if (hotelCardImageCacheRef.current.has(code)) continue;
			if (h.HotelImage && normalizeImageUrl(h.HotelImage)) continue;
			if (hotelDetailsMap[code]?.Images) continue;
			targets.push({ code, source: h.source ?? "TBO" });
		}

		const capped = targets.slice(0, maxTargets);
		if (capped.length === 0) return;

		const fetchImageForHotel = async (
			entry: CodeEntry,
		): Promise<{ code: string; image: string | undefined }> => {
			try {
				if (entry.source === "TRIPJACK") {
					const res = await fetch(
						"/api/travel/tripjack-hotel/static-detail",
						{
							method: "POST",
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ hid: entry.code }),
						},
					);
					if (!res.ok) return { code: entry.code, image: undefined };
					const json = await res.json();
					if (!json?.success || !json?.data)
						return { code: entry.code, image: undefined };
					const d = json.data as { images?: unknown[] };
					if (Array.isArray(d.images)) {
						for (const img of d.images) {
							const found = pickImageFromUnknown(img);
							if (found) return { code: entry.code, image: found };
						}
					}
					return { code: entry.code, image: undefined };
				}

				const res = await fetch(
					`/api/travel/hotel/details?hotelCode=${encodeURIComponent(entry.code)}&language=EN&isRoomDetailRequired=false`,
				);
				if (!res.ok) return { code: entry.code, image: undefined };
				const json = await res.json();
				if (!json?.success) return { code: entry.code, image: undefined };
				let details = json.data?.HotelDetails;
				if (Array.isArray(details) && details.length > 0) details = details[0];
				if (!details) return { code: entry.code, image: undefined };
				const imgs = details.Images;
				if (typeof imgs === "string") {
					try {
						const parsed = JSON.parse(imgs);
						if (Array.isArray(parsed) && parsed.length > 0) {
							const url = normalizeImageUrl(parsed[0]);
							if (url) return { code: entry.code, image: url };
						}
					} catch {
						const url = normalizeImageUrl(imgs);
						if (url) return { code: entry.code, image: url };
					}
				} else if (Array.isArray(imgs) && imgs.length > 0) {
					const url = normalizeImageUrl(imgs[0]);
					if (url) return { code: entry.code, image: url };
				}
				return { code: entry.code, image: undefined };
			} catch {
				return { code: entry.code, image: undefined };
			}
		};

		const batchSize = 5;
		const accumulated: Record<string, string> = {};
		const failedEntries: CodeEntry[] = [];

		for (let i = 0; i < capped.length; i += batchSize) {
			const batch = capped.slice(i, i + batchSize);
			const results = await Promise.allSettled(
				batch.map((e) => fetchImageForHotel(e)),
			);

			for (let j = 0; j < results.length; j++) {
				const r = results[j];
				if (r.status === "fulfilled" && r.value.image) {
					accumulated[r.value.code] = r.value.image;
				} else {
					failedEntries.push(batch[j]);
				}
			}
		}

		if (Object.keys(accumulated).length > 0) {
			for (const [k, v] of Object.entries(accumulated)) {
				hotelCardImageCacheRef.current.set(k, v);
			}
			setHotelImageMap((prev) => ({ ...prev, ...accumulated }));
		}

		if (failedEntries.length > 0) {
			const retryAccumulated: Record<string, string> = {};
			const retryTargets = failedEntries.filter(
				(e) =>
					!accumulated[e.code] &&
					!hotelCardImageCacheRef.current.has(e.code),
			);
			for (let i = 0; i < retryTargets.length; i += batchSize) {
				const batch = retryTargets.slice(i, i + batchSize);
				const results = await Promise.allSettled(
					batch.map((e) => fetchImageForHotel(e)),
				);
				for (const r of results) {
					if (r.status === "fulfilled" && r.value.image) {
						retryAccumulated[r.value.code] = r.value.image;
					}
				}
			}
			if (Object.keys(retryAccumulated).length > 0) {
				for (const [k, v] of Object.entries(retryAccumulated)) {
					hotelCardImageCacheRef.current.set(k, v);
				}
				setHotelImageMap((prev) => ({ ...prev, ...retryAccumulated }));
			}
		}
	};

	/** Never block UI: small first wave of static image APIs, then rest after a delay, then paced remainder. */
	const scheduleProgressiveHotelCardImages = (visibleList: HotelResult[]) => {
		const top25 = visibleList.slice(0, INITIAL_HOTEL_DISPLAY);
		void fetchHotelCardImagesBatch(
			top25.slice(0, IMAGE_PREFETCH_FIRST_WAVE),
			{ maxTargets: IMAGE_PREFETCH_FIRST_WAVE },
		);
		window.setTimeout(() => {
			const secondWave = top25.slice(IMAGE_PREFETCH_FIRST_WAVE);
			if (secondWave.length === 0) return;
			void fetchHotelCardImagesBatch(secondWave, {
				maxTargets: secondWave.length,
			});
		}, IMAGE_PREFETCH_SECOND_WAVE_DELAY_MS);

		const remainder = visibleList.slice(INITIAL_HOTEL_DISPLAY);
		if (remainder.length === 0) return;
		void (async () => {
			for (const chunk of chunkArray(remainder, BACKGROUND_IMAGE_CHUNK)) {
				void fetchHotelCardImagesBatch(chunk, { maxTargets: chunk.length });
				await new Promise((r) => setTimeout(r, BACKGROUND_IMAGE_PACE_MS));
			}
		})();
	};

	// Initial search on mount if URL params exist OR load from cache on back navigation
	useEffect(() => {
		console.log("🔄 useEffect triggered, searchData:", searchData);
		if (hasLoadedCacheRef.current) return;
		hasLoadedCacheRef.current = true;

		const bootstrap = async () => {
			let effectiveSearchData = searchData;
			if (!effectiveSearchData) {
				const lastSearchParams = lastSearch.get("hotel") as {
					location?: string;
					cityCode?: string;
					checkIn?: string;
					checkOut?: string;
					rooms?: number;
					adults?: number;
					children?: number;
				} | null;
				if (lastSearchParams) {
					effectiveSearchData = {
						location: lastSearchParams.location || "",
						cityCode: lastSearchParams.cityCode || "",
						checkIn: lastSearchParams.checkIn
							? new Date(lastSearchParams.checkIn)
							: new Date(),
						checkOut: lastSearchParams.checkOut
							? new Date(lastSearchParams.checkOut)
							: new Date(),
						rooms: lastSearchParams.rooms || 1,
						adults: lastSearchParams.adults || 1,
						children: lastSearchParams.children || 0,
					};
					setSearchData(effectiveSearchData);
				}
			}
			if (!effectiveSearchData) return;

			const cacheKey = await generateCacheKey({
				cityCode: effectiveSearchData.cityCode,
				checkIn: formatDate(effectiveSearchData.checkIn),
				checkOut: formatDate(effectiveSearchData.checkOut),
				rooms: effectiveSearchData.rooms,
				adults: effectiveSearchData.adults,
				children: effectiveSearchData.children,
				childAges: (effectiveSearchData.childAges || []).join(","),
				paxLayout: effectiveSearchData.paxLayout,
			});
			currentCacheKeyRef.current = cacheKey;

			// Cached results are reused only when returning from hotel details; any other
			// page load sends a fresh Search to the suppliers.
			let returningFromDetails = false;
			try {
				returningFromDetails =
					sessionStorage.getItem(RETURN_FROM_DETAILS_KEY) === cacheKey;
				sessionStorage.removeItem(RETURN_FROM_DETAILS_KEY);
			} catch {
				// no-op
			}
			const cached = returningFromDetails ? hotelCache.get(cacheKey) : null;
			const uiSnapshot = returningFromDetails ? loadUiSnapshot() : null;
			if (uiSnapshot && uiSnapshot.cacheKey === cacheKey) {
				isRestoringSnapshotRef.current = true;
				setSortBy(uiSnapshot.sortBy);
				setFilters({
					priceRange: uiSnapshot.filters.priceRange ?? [0, PRICE_SLIDER_MAX],
					starRatings: uiSnapshot.filters.starRatings ?? [],
					mealTypes: uiSnapshot.filters.mealTypes ?? [],
					refundable: Boolean(uiSnapshot.filters.refundable),
					searchQuery: uiSnapshot.filters.searchQuery ?? "",
				});
				setSpecificHotelCode(uiSnapshot.specificHotelCode);
				setDisplayCount(Math.max(INITIAL_HOTEL_DISPLAY, uiSnapshot.displayCount));
				restoreDisplayCountRef.current = Math.max(
					INITIAL_HOTEL_DISPLAY,
					uiSnapshot.displayCount,
				);
				restoreScrollYRef.current = Math.max(0, uiSnapshot.scrollY || 0);
			}
			const hydrationSnapshot = loadHydrationSnapshot(cacheKey);
			if (hydrationSnapshot) {
				setHotelImageMap(hydrationSnapshot.hotelImageMap || {});
				setHotelDetailsMap(hydrationSnapshot.hotelDetailsMap || {});
			}

			if (cached) {
				stableCardImageUrlRef.current.clear();
				const results = cached.results as HotelSearchResponse | null;
				setSearchResults(results);
				const hotelResults =
					results?.HotelResult || (Array.isArray(results) ? results : []);
				setFilteredResults(Array.isArray(hotelResults) ? hotelResults : []);
				setError(null);
				startSession(getTboSearchStartedAt() ?? undefined);
				return;
			}

			await performSearch(effectiveSearchData, true);
		};
		void bootstrap();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Handle new search
	const handleSearch = async (data: HotelSearchData) => {
		console.log("🔍 handleSearch called with:", data);
		setSearchData(data);
		isRestoringSnapshotRef.current = false;
		hasRestoredScrollRef.current = false;
		restoreScrollYRef.current = null;
		restoreDisplayCountRef.current = null;
		setDisplayCount(INITIAL_HOTEL_DISPLAY);

		setSpecificHotelCode(data.hotelCode ? String(data.hotelCode) : null);

		// Clear cache for this specific search to force fresh results
		const cacheKey = await generateCacheKey({
			cityCode: data.cityCode,
			hotelCode: data.hotelCode,
			checkIn: formatDate(data.checkIn),
			checkOut: formatDate(data.checkOut),
			rooms: data.rooms,
			adults: data.adults,
			children: data.children,
			childAges: (data.childAges || []).join(","),
			paxLayout: data.paxLayout,
		});

		// Clear this specific cache entry to force fresh search
		hotelCache.clearKey(cacheKey);

		// Update URL
		const params = new URLSearchParams({
			location: data.location,
			checkIn: data.checkIn.toISOString().split("T")[0],
			checkOut: data.checkOut.toISOString().split("T")[0],
			rooms: data.rooms.toString(),
			adults: data.adults.toString(),
			children: data.children.toString(),
		});
		if (data.childAges?.length) params.set("childAges", data.childAges.join(","));
		if (data.paxLayout) params.set("pax", data.paxLayout);
		if (data.cityCode) params.set("locationCode", data.cityCode);
		if (data.hotelCode) params.set("hotelCode", String(data.hotelCode));
		if (tboOnly) {
			params.set("tboOnly", "1");
			params.set("uat", "1");
		}

		router.push(`/travel-portal/hotel-search?${params.toString()}`);
		performSearch(data, true); // Force refresh
	};

	// Apply filters and sorting - group hotels by hotel code
	useEffect(() => {
		if (!searchResults?.HotelResult) return;

		if (specificHotelCode) {
			const pre = [...searchResults.HotelResult].filter(
				(hotel) => String(hotel.HotelCode) === specificHotelCode,
			);
			console.log(
				`🎯 Filtering for specific hotel: ${specificHotelCode}, found ${pre.length} rows`,
			);
		}

		setFilteredResults(
			computeFilteredHotelResults(
				searchResults.HotelResult,
				filters,
				sortBy,
				specificHotelCode,
				hotelDetailsMap,
			),
		);
	}, [searchResults, filters, sortBy, specificHotelCode, hotelDetailsMap]);

	// Keep in-memory image cache aligned with persisted / hydrated map
	useEffect(() => {
		for (const [k, v] of Object.entries(hotelImageMap)) {
			if (typeof v === "string" && v) hotelCardImageCacheRef.current.set(k, v);
		}
	}, [hotelImageMap]);

	// Fetch images for current visible hotels
	useEffect(() => {
		if (filteredResults.length > 0) {
			const targetCount = Math.max(
				INITIAL_HOTEL_DISPLAY,
				restoreDisplayCountRef.current ?? displayCount,
			);
			void fetchHotelCardImagesBatch(filteredResults.slice(0, targetCount), {
				maxTargets: targetCount,
			});
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [filteredResults]);

	// Fetch images for newly visible hotels when user scrolls
	const prevDisplayCountRef = useRef(INITIAL_HOTEL_DISPLAY);
	useEffect(() => {
		const prev = prevDisplayCountRef.current;
		prevDisplayCountRef.current = displayCount;
		if (displayCount > prev && filteredResults.length > prev) {
			void fetchHotelCardImagesBatch(
				filteredResults.slice(prev, displayCount),
				{ maxTargets: displayCount - prev },
			);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [displayCount]);

	useEffect(() => {
		if (!restoreScrollYRef.current || hasRestoredScrollRef.current) return;
		if (filteredResults.length === 0) return;
		const firstPass = requestAnimationFrame(() => {
			const secondPass = requestAnimationFrame(() => {
				window.scrollTo({ top: restoreScrollYRef.current || 0, behavior: "auto" });
				hasRestoredScrollRef.current = true;
				isRestoringSnapshotRef.current = false;
			});
			return () => cancelAnimationFrame(secondPass);
		});
		return () => cancelAnimationFrame(firstPass);
	}, [filteredResults.length, displayCount]);

	useEffect(() => {
		const cacheKey = currentCacheKeyRef.current;
		if (!cacheKey) return;
		const payload: HotelHydrationSnapshot = {
			version: SNAPSHOT_VERSION,
			cacheKey,
			savedAt: Date.now(),
			hotelImageMap,
			hotelDetailsMap,
		};
		try {
			localStorage.setItem(HOTEL_HYDRATION_SNAPSHOT_KEY, JSON.stringify(payload));
		} catch {
			// no-op
		}
	}, [hotelImageMap, hotelDetailsMap]);

	useEffect(() => {
		const onScroll = () => {
			if (isRestoringSnapshotRef.current) return;
			persistUiSnapshot();
		};
		let timeoutId: ReturnType<typeof setTimeout> | null = null;
		const throttled = () => {
			if (timeoutId) return;
			timeoutId = setTimeout(() => {
				onScroll();
				timeoutId = null;
			}, 250);
		};
		window.addEventListener("scroll", throttled, { passive: true });
		return () => {
			window.removeEventListener("scroll", throttled);
			if (timeoutId) clearTimeout(timeoutId);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (isRestoringSnapshotRef.current) return;
		persistUiSnapshot();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [displayCount, filters, sortBy, specificHotelCode]);

	// IntersectionObserver for infinite scroll sentinel
	useEffect(() => {
		const sentinel = sentinelRef.current;
		if (!sentinel) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries[0]?.isIntersecting) {
					setDisplayCount((prev) => prev + HOTEL_SCROLL_CHUNK);
				}
			},
			{ rootMargin: "200px" },
		);
		observer.observe(sentinel);
		return () => observer.disconnect();
	}, [filteredResults.length, displayCount]);

	const stashRoomsForDetails = (hotelCode: string) => {
		if (!searchData) return;
		const hotel = filteredResults.find(
			(h) => String(h.HotelCode) === String(hotelCode),
		);
		if (!hotel?.Rooms?.length || hotel.source === "TRIPJACK") return;
		stashTboSearchRooms({
			hotelCode: String(hotel.HotelCode),
			checkIn: searchData.checkIn.toISOString().split("T")[0],
			checkOut: searchData.checkOut.toISOString().split("T")[0],
			rooms: searchData.rooms,
			adults: searchData.adults,
			children: searchData.children,
			paxLayout: searchData.paxLayout,
			hotelRooms: hotel.Rooms,
		});
	};

	// Handle booking - navigate to hotel details page with search params
	const handleBook = (hotelCode: string) => {
		if (!searchData) return;
		if (isExpired) {
			alert(
				"Your search session has expired. Prices and availability may have changed — searching again.",
			);
			void performSearch(searchData, true);
			return;
		}
		persistUiSnapshot();

		// Find the hotel to check its source
		const hotel = filteredResults.find(
			(h) => String(h.HotelCode) === String(hotelCode),
		);
		if (hotel) {
			// Fetch details only on explicit user action (Book Now).
			// Do not block navigation; hotel details page still performs its own fetch.
			void fetchHotelDetailsBatch([hotel]);
		}
		stashRoomsForDetails(hotelCode);

		const params = new URLSearchParams({
			hotelCode: hotelCode,
			checkIn: searchData.checkIn.toISOString().split("T")[0],
			checkOut: searchData.checkOut.toISOString().split("T")[0],
			rooms: searchData.rooms.toString(),
			adults: searchData.adults.toString(),
			children: searchData.children.toString(),
			...(searchData.childAges?.length && {
				childAges: searchData.childAges.join(","),
			}),
			...(searchData.paxLayout && { pax: searchData.paxLayout }),
			location: searchData.location,
			...(hotel?.source === "TRIPJACK" && { source: "TRIPJACK" }),
			...(hotel?.source === "TRIPJACK" &&
				tripjackListingCorrelationId && {
					correlationId: tripjackListingCorrelationId,
				}),
			...(hotel?.HotelName && { hotelName: hotel.HotelName }),
			...(hotel?.StarRating && { rating: String(hotel.StarRating) }),
			...(tboOnly && { tboOnly: "1", uat: "1" }),
		});

		router.push(`/travel-portal/hotel-details?${params.toString()}`);
	};

	// Handle view details
	const handleViewDetails = (hotelCode: string) => {
		persistUiSnapshot();
		try {
			if (currentCacheKeyRef.current) {
				sessionStorage.setItem(RETURN_FROM_DETAILS_KEY, currentCacheKeyRef.current);
			}
		} catch {
			// no-op
		}
		const hotel = filteredResults.find(
			(h) => String(h.HotelCode) === String(hotelCode),
		);
		stashRoomsForDetails(hotelCode);
		const params = new URLSearchParams({ hotelCode });
		if (searchData) {
			params.set("checkIn", searchData.checkIn.toISOString().split("T")[0]);
			params.set("checkOut", searchData.checkOut.toISOString().split("T")[0]);
			params.set("rooms", String(searchData.rooms));
			params.set("adults", String(searchData.adults));
			params.set("children", String(searchData.children));
			if (searchData.childAges?.length) {
				params.set("childAges", searchData.childAges.join(","));
			}
			if (searchData.paxLayout) params.set("pax", searchData.paxLayout);
			params.set("location", searchData.location);
		}
		if (hotel?.source === "TRIPJACK") params.set("source", "TRIPJACK");
		if (hotel?.source === "TRIPJACK" && tripjackListingCorrelationId) {
			params.set("correlationId", tripjackListingCorrelationId);
		}
		if (hotel?.HotelName) params.set("hotelName", hotel.HotelName);
		if (hotel?.StarRating) params.set("rating", String(hotel.StarRating));
		if (tboOnly) {
			params.set("tboOnly", "1");
			params.set("uat", "1");
		}
		router.push(`/travel-portal/hotel-details?${params.toString()}`);
	};

	return (
		<div className="min-h-screen bg-gray-50 relative">
			{/* Minimal Sticky Header - appears when scrolling, below navbar */}
			<div
				className={`fixed top-20 left-0 right-0 z-50 transition-all duration-300 ease-in-out ${
					showMinimalHeader && searchData
						? "translate-y-0 opacity-100"
						: "-translate-y-full opacity-0 pointer-events-none"
				}`}
			>
				<MinimalHotelSearch
					location={searchData?.location || ""}
					checkInDate={searchData?.checkIn}
					checkOutDate={searchData?.checkOut}
					rooms={searchData?.rooms || 1}
					adults={searchData?.adults || 2}
					childrenCount={searchData?.children || 0}
					onModifySearch={scrollToSearch}
				/>
			</div>

			{/* Search Form - Scrolls away naturally */}
			<div ref={searchFormRef} className="bg-white border-b shadow-sm">
				<div className="container mx-auto px-4 py-4">
					<HotelSearchForm
						initialValues={searchData || undefined}
						onSearch={handleSearch}
					/>
					{!tboOnly && (
					<div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-gray-100 bg-gray-50/80 px-3 py-2">
						<span className="text-sm text-gray-600 shrink-0">
							Guest nationality (TripJack rates)
						</span>
						<Select
							value={tjNationalityCountryId}
							onValueChange={(v) => {
								setTjNationalityCountryId(v);
								setTripjackGuestNationalityCountryId(v);
							}}
						>
							<SelectTrigger className="w-[min(100%,280px)] h-9 bg-white">
								<SelectValue placeholder="Select nationality" />
							</SelectTrigger>
							<SelectContent className="max-h-[min(60vh,320px)]">
								{nationalitySelectOptions.length === 0 ? (
									<SelectItem value={TRIPJACK_DEFAULT_NATIONALITY_COUNTRY_ID}>
										India (default)
									</SelectItem>
								) : (
									nationalitySelectOptions.map((o) => (
										<SelectItem key={o.id} value={o.id}>
											{o.label}
										</SelectItem>
									))
								)}
							</SelectContent>
						</Select>
					</div>
					)}
				</div>
			</div>

			<div className="container mx-auto px-4 py-6">
				<div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
					{/* Filters Sidebar */}
					<aside className="lg:col-span-1">
						<div
							className={`transition-all duration-300 ${
								showMinimalHeader
									? "lg:sticky lg:top-[168px]"
									: "lg:sticky lg:top-6"
							}`}
							style={{
								maxHeight: showMinimalHeader
									? "calc(100vh - 176px)"
									: "calc(100vh - 32px)",
								overflowY: "auto",
							}}
						>
							<HotelFilters
								filters={filters}
								onFilterChange={setFilters}
								priceRange={{ min: 0, max: PRICE_SLIDER_MAX }}
							/>
						</div>
					</aside>

					{/* Results Section */}
					<main className="lg:col-span-3">
						{/* Session expired banner */}
						{isExpired && searchResults && (
							<Alert variant="destructive" className="mb-4">
								<Timer className="h-4 w-4" />
								<AlertDescription>
									Your search session has expired. Prices and availability may
									have changed.{" "}
									<button
										onClick={() =>
											searchData && performSearch(searchData, true)
										}
										className="underline font-semibold"
									>
										Search again
									</button>
								</AlertDescription>
							</Alert>
						)}

						{/* Sort and Count */}
						<div className="flex justify-between items-center mb-4">
							<div className="flex items-center gap-3">
								{!isLoading && filteredResults.length > 0 && (
									<p className="text-gray-700">
										<span className="font-bold">{filteredResults.length}</span>{" "}
										properties found
										<span className="text-sm text-gray-500">
											{" "}
											(showing{" "}
											{Math.min(displayCount, filteredResults.length)}
											{displayCount < filteredResults.length &&
												" — scroll or use Show more"}
											)
										</span>
									</p>
								)}
								{sessionActive &&
									!isExpired &&
									!isLoading &&
									filteredResults.length > 0 && (
										<span
											className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full ${
												isWarning
													? "bg-amber-100 text-amber-700"
													: "bg-gray-100 text-gray-500"
											}`}
											title="Search session expires in this time. Re-search for fresh results."
										>
											<Timer className="w-3 h-3" />
											{formattedTime}
										</span>
									)}
							</div>
							<div className="flex items-center gap-2">
								<span className="text-sm text-gray-600">Sort by:</span>
								<Select value={sortBy} onValueChange={setSortBy}>
									<SelectTrigger className="w-48">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="price-low">
											Price (Low to High)
										</SelectItem>
										<SelectItem value="price-high">
											Price (High to Low)
										</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>

						{/* Loading: skeletons + spinner — never blocks on images after TBO returns */}
						{isLoading && (
							<div className="space-y-4">
								{Array.from({ length: SKELETON_INITIAL_ROWS }, (_, i) => (
									<div key={i} className="bg-white rounded-lg p-6 shadow-sm">
										<Skeleton className="h-48 w-full rounded-md" />
										<div className="mt-4 space-y-2">
											<Skeleton className="h-5 w-2/3" />
											<Skeleton className="h-4 w-1/2" />
										</div>
									</div>
								))}
								<div className="flex items-center justify-center py-6">
									<Loader2 className="w-8 h-8 animate-spin text-blue-600" />
									<span className="ml-2 text-gray-600">
										Searching hotels...
									</span>
								</div>
							</div>
						)}

						{isTripjackPending && !isLoading && (
							<div className="flex items-center gap-2 text-sm text-gray-600 mb-3 px-1">
								<Loader2 className="h-4 w-4 shrink-0 animate-spin text-orange-500" />
								<span>Loading more properties (TripJack)…</span>
							</div>
						)}

						{/* Error State */}
						{error && (
							<Alert variant="destructive">
								<AlertCircle className="h-4 w-4" />
								<AlertDescription>{error}</AlertDescription>
							</Alert>
						)}

						{/* No Results */}
						{!isLoading &&
							!error &&
							filteredResults.length === 0 &&
							searchData && (
								<div className="text-center py-12">
									<p className="text-gray-600 text-lg">
										No hotels found matching your criteria.
									</p>
									<p className="text-gray-500 mt-2">
										Try adjusting your filters or search for a different
										location.
									</p>
								</div>
							)}

						{/* No Search Yet */}
						{!isLoading && !error && !searchData && (
							<div className="text-center py-12">
								<p className="text-gray-600 text-lg">
									Start your search to find amazing hotels!
								</p>
							</div>
						)}

						{/* Results */}
						<div className="space-y-4">
							{filteredResults.slice(0, displayCount).map((hotel) => {
								// Ensure hotel code is used as string key for consistency
								const hotelCodeKey = String(hotel.HotelCode);
								const hotelDetails = hotelDetailsMap[hotelCodeKey];
								const isDetailsLoading =
									loadingDetails.has(hotelCodeKey);

								// Calculate price range from all rooms
								const prices = hotel.Rooms.map((room) =>
									hotelRoomPrice(room, hotel.source),
								);
								const minPrice = Math.min(...prices);
								const maxPrice = Math.max(...prices);
								const hasMultiplePrices = minPrice !== maxPrice;

								// Get the cheapest room for display
								const cheapestRoom = hotel.Rooms.reduce((cheapest, room) => {
									const roomPrice = hotelRoomPrice(room, hotel.source);
									const cheapestPrice = hotelRoomPrice(cheapest, hotel.source);
									return roomPrice < cheapestPrice ? room : cheapest;
								}, hotel.Rooms[0]);

								// Thumbnail: prefer prefetch map → listing (no flicker) → details fallback.
								// Parse details for gallery count and last-resort URL only.
								let detailsThumb: string | undefined;
								let imageCount = 0;

								if (hotelDetails?.Images) {
									try {
										const imagesValue = hotelDetails.Images;

										if (typeof imagesValue === "string") {
											try {
												const parsed = JSON.parse(imagesValue);
												if (Array.isArray(parsed)) {
													if (parsed.length > 0) {
														detailsThumb = pickImageFromUnknown(parsed[0]);
														imageCount = parsed.length;
													}
												} else {
													const imageArray = imagesValue
														.split(",")
														.map((img: string) => img.trim())
														.filter(Boolean);
													if (imageArray.length > 0) {
														detailsThumb = normalizeImageUrl(imageArray[0]);
														imageCount = imageArray.length;
													} else if (imagesValue.startsWith("http")) {
														detailsThumb = normalizeImageUrl(imagesValue);
														imageCount = 1;
													}
												}
											} catch {
												const imageArray = imagesValue
													.split(",")
													.map((img: string) => img.trim())
													.filter(Boolean);
												if (imageArray.length > 0) {
													detailsThumb = normalizeImageUrl(imageArray[0]);
													imageCount = imageArray.length;
												} else if (imagesValue.startsWith("http")) {
													detailsThumb = normalizeImageUrl(imagesValue);
													imageCount = 1;
												}
											}
										} else if (
											Array.isArray(imagesValue) &&
											imagesValue.length > 0
										) {
											detailsThumb = pickImageFromUnknown(imagesValue[0]);
											imageCount = imagesValue.length;
										}
									} catch (e) {
										console.error(
											`Error parsing images for hotel ${hotelCodeKey}:`,
											e,
										);
										const imagesValue = hotelDetails.Images;
										if (
											typeof imagesValue === "string" &&
											imagesValue.startsWith("http")
										) {
											detailsThumb = normalizeImageUrl(imagesValue);
											imageCount = 1;
										}
									}
								}

								const fromMap = normalizeImageUrl(hotelImageMap[hotelCodeKey]);
								const fromListing = normalizeImageUrl(hotel.HotelImage);
								const fromDetails = detailsThumb;
								const candidate = fromMap || fromListing || fromDetails;

								const locked = stableCardImageUrlRef.current.get(hotelCodeKey);
								let hotelImage: string | undefined;
								if (locked) {
									hotelImage = locked;
								} else if (candidate) {
									stableCardImageUrlRef.current.set(hotelCodeKey, candidate);
									hotelImage = candidate;
								}

								// Get hotel name - prefer details map, then direct search result field, then fallback
								const hotelName = hotelDetails?.HotelName
									? hotelDetails.HotelName
									: hotel.HotelName
										? hotel.HotelName
										: isDetailsLoading
											? `Hotel ${hotel.HotelCode} (Loading...)`
											: `Hotel ${hotel.HotelCode}`;

								const starRating = resolveHotelStarRating(
									hotelDetails,
									hotel,
								);

								const location = hotelDetails
									? `${hotelDetails.CityName || hotel.CityName || ""}, ${hotelDetails.CountryName || hotel.CountryName || ""}`.trim()
									: hotel.CityName
										? `${hotel.CityName}, ${hotel.CountryName || ""}`.trim()
										: searchData?.location || "Location details loading...";

								return (
									<HotelCard
										key={hotel.HotelCode}
										hotelCode={hotel.HotelCode}
										hotelName={hotelName}
										location={location}
										starRating={starRating}
										room={cheapestRoom}
										hotelImage={hotelImage}
										propertyPhotosCount={
											imageCount > 1 ? imageCount : undefined
										}
										isDetailsLoading={isDetailsLoading}
										onBookClick={handleBook}
										onViewDetails={handleViewDetails}
										nights={stayNights}
										roomsRequested={searchData?.rooms}
										adults={searchData?.adults}
										childCount={searchData?.children}
										priceRange={
											hasMultiplePrices
												? { min: minPrice, max: maxPrice }
												: undefined
										}
										roomCount={hotel.Rooms.length}
										source={hotel.source}
									/>
								);
							})}
							{isTripjackPending &&
								!isLoading &&
								Array.from({ length: SKELETON_TRIPJACK_PENDING_ROWS }, (_, i) => (
									<div
										key={`tj-pending-${i}`}
										className="bg-white rounded-lg p-6 shadow-sm"
									>
										<Skeleton className="h-48 w-full rounded-md" />
										<div className="mt-4 space-y-2">
											<Skeleton className="h-5 w-2/3" />
											<Skeleton className="h-4 w-1/2" />
										</div>
									</div>
								))}

							{displayCount < filteredResults.length && (
								<div
									ref={sentinelRef}
									className="flex flex-col items-center gap-3 py-6"
								>
									<Loader2 className="h-6 w-6 animate-spin text-orange-500" />
									<Button
										variant="outline"
										onClick={() =>
											setDisplayCount((prev) => prev + HOTEL_SCROLL_CHUNK)
										}
									>
										Show more ({filteredResults.length - displayCount} remaining)
									</Button>
								</div>
							)}
						</div>
					</main>
				</div>
			</div>
		</div>
	);
}

export default function HotelSearchPage() {
	return (
		<Suspense
			fallback={
				<div className="min-h-screen bg-gray-50">
					<div className="container mx-auto px-4 py-6">
						<div className="bg-white border-b sticky top-[8.5rem] z-10 shadow-sm">
							<div className="container mx-auto px-4 py-4">
								<Skeleton className="h-32 w-full" />
							</div>
						</div>
						<div className="space-y-4 mt-6">
							{[1, 2, 3].map((i) => (
								<div key={i} className="bg-white rounded-lg p-6">
									<Skeleton className="h-48 w-full" />
								</div>
							))}
						</div>
					</div>
				</div>
			}
		>
			<HotelSearchContent />
		</Suspense>
	);
}
