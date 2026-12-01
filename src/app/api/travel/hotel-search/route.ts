/**
 * API Route: /api/travel/hotel-search
 * Unified search endpoint for countries, cities, and hotels
 * Searches from local database for instant autocomplete results
 */

import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { resolveCityInventory } from "@/lib/resolveCityInventory";

export async function GET(request: NextRequest) {
	try {
		const searchParams = request.nextUrl.searchParams;
		const query = searchParams.get("q");
		const limit = parseInt(searchParams.get("limit") || "10");
		const type = searchParams.get("type"); // Optional filter: 'country' | 'city' | 'hotel'

		if (!query || query.trim().length === 0) {
			return NextResponse.json(
				{ error: "Search query is required" },
				{ status: 400 },
			);
		}

		// Normalize the search text: lowercase, trim, and replace multiple spaces with single space
		const searchText = query.toLowerCase().trim().replace(/\s+/g, " ");

		console.log(
			`Searching for: "${searchText}" with type filter: ${type || "all"}`,
		);

		// Build search filter - split search into words and search each
		const searchWords = searchText.split(" ").filter((word) => word.length > 0);

		type WhereClause = {
			AND: Array<{ searchText: { contains: string } }>;
			type?: string;
		};
		const whereClause: WhereClause = {
			AND: searchWords.map((word) => ({
				searchText: {
					contains: word,
				},
			})),
		};

		// Apply type filter if provided
		if (type && ["country", "city", "hotel"].includes(type)) {
			whereClause.type = type;
		}

		// Search the index - get more results initially to allow for proper sorting
		const select = {
			id: true,
			type: true,
			displayName: true,
			countryCode: true,
			cityCode: true,
			hotelCode: true,
			priority: true,
			searchText: true,
		} as const;
		const [placeResults, hotelResults] = await Promise.all([
			whereClause.type && whereClause.type === "hotel"
				? Promise.resolve([])
				: prisma.tboSearchIndex.findMany({
						where: {
							...whereClause,
							type: whereClause.type ?? { in: ["city", "country"] },
						},
						take: limit * 10,
						select,
					}),
			whereClause.type && whereClause.type !== "hotel"
				? Promise.resolve([])
				: prisma.tboSearchIndex.findMany({
						where: { ...whereClause, type: "hotel" },
						take: Math.max(limit * 8, 40),
						select,
					}),
		]);
		let allResults = [...placeResults, ...hotelResults];

		// Fallback: if the search index has no hotel hits, query TboHotel directly
		// so hotel-wise autocomplete still works while the index is incomplete.
		const wantsHotels = !whereClause.type || whereClause.type === "hotel";
		if (wantsHotels && hotelResults.length === 0 && searchWords.length > 0) {
			const hotelRows = await prisma.tboHotel.findMany({
				where: {
					AND: searchWords.map((word) => ({
						hotelName: { contains: word, mode: "insensitive" as const },
					})),
				},
				take: Math.max(limit * 5, 25),
				select: {
					id: true,
					hotelCode: true,
					hotelName: true,
					cityCode: true,
					cityName: true,
					countryCode: true,
					countryName: true,
				},
			});
			allResults = [
				...allResults,
				...hotelRows.map((h) => ({
					id: String(h.id),
					type: "hotel",
					displayName: h.cityName
						? `${h.hotelName}, ${h.cityName}`
						: h.hotelName,
					countryCode: h.countryCode,
					cityCode: h.cityCode,
					hotelCode: h.hotelCode,
					priority: 3,
					searchText:
						`${h.hotelName} ${h.cityName || ""} ${h.countryName || ""}`.toLowerCase(),
				})),
			];
		}

		console.log(`Found ${allResults.length} initial results`);

		const looksLikeHotelQuery =
			searchWords.length >= 2 ||
			/\b(hotel|resort|inn|palace|suites?|palace|villa|apart|marriott|hilton|hyatt|novotel|radisson|atlantis|oberoi|taj)\b/i.test(
				searchText,
			);

		// Smart sorting: prioritize exact/close matches; prefer hotels for property-like queries
		const sortedResults = allResults.sort((a, b) => {
			const aName = a.displayName.toLowerCase();
			const bName = b.displayName.toLowerCase();

			const aExactName = aName.split(",")[0].trim() === searchText;
			const bExactName = bName.split(",")[0].trim() === searchText;
			if (aExactName && !bExactName) return -1;
			if (!aExactName && bExactName) return 1;

			const aStartsWith = aName.startsWith(searchText);
			const bStartsWith = bName.startsWith(searchText);
			if (aStartsWith && !bStartsWith) return -1;
			if (!aStartsWith && bStartsWith) return 1;

			const aExactWord = new RegExp(`\\b${searchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(aName);
			const bExactWord = new RegExp(`\\b${searchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(bName);
			if (aExactWord && !bExactWord) return -1;
			if (!aExactWord && bExactWord) return 1;

			if (a.type !== b.type) {
				const typeOrder = looksLikeHotelQuery
					? { hotel: 0, city: 1, country: 2 }
					: { country: 0, city: 1, hotel: 2 };
				return (
					typeOrder[a.type as keyof typeof typeOrder] -
					typeOrder[b.type as keyof typeof typeOrder]
				);
			}

			return aName.localeCompare(bName);
		});

		const results = sortedResults.slice(0, limit);
		console.log(`Returning ${results.length} results after smart sorting`);

		const formattedResults = results.map((result) => ({
			id: result.id,
			type: result.type,
			name: result.displayName,
			countryCode: result.countryCode,
			cityCode: result.cityCode || undefined,
			hotelCode: result.hotelCode || undefined,
		}));

		return NextResponse.json({
			success: true,
			query: query,
			count: formattedResults.length,
			results: formattedResults,
		});
	} catch (error) {
		console.error("Error searching hotels:", error);
		return NextResponse.json(
			{
				error: "Failed to search",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 500 },
		);
	}
}

/**
 * Get details for a specific selection (country, city, or hotel)
 */
export async function POST(request: NextRequest) {
	try {
		const body = await request.json();
		const { type, code } = body;

		if (!type || !code) {
			return NextResponse.json(
				{ error: "Type and code are required" },
				{ status: 400 },
			);
		}

		let result;

		switch (type) {
			case "country":
				result = await prisma.tboCountry.findUnique({
					where: { countryCode: code },
				});

				// Get cities for this country
				if (result) {
					const cities = await prisma.tboCity.findMany({
						where: { countryCode: code },
						take: 10,
						orderBy: { cityName: "asc" },
					});
					(result as { cities?: unknown }).cities = cities;
				}
				break;

			case "city": {
				const inv = await resolveCityInventory(code);
				if (!inv) {
					result = null;
					break;
				}
				const cityRow = await prisma.tboCity.findUnique({
					where: { cityCode: inv.cityCode },
				});
				console.log(
					`📊 City inventory ${inv.cityCode}: ${inv.hotels.length} TBO hotels, ${inv.tripjackHids.length} TripJack hids`,
				);
				if (cityRow) {
					result = {
						...cityRow,
						country: inv.country,
						hotels: inv.hotels,
						tripjackHids: inv.tripjackHids,
					};
				} else {
					result = {
						cityCode: inv.cityCode,
						cityName: inv.cityName,
						countryCode: inv.countryCode,
						countryName: inv.countryName,
						country: inv.country,
						hotels: inv.hotels,
						tripjackHids: inv.tripjackHids,
					};
				}
				break;
			}

			case "hotel":
				result = await prisma.tboHotel.findUnique({
					where: { hotelCode: code },
				});

				// Get country and city for this hotel
				if (result) {
					const hotel = result as {
						countryCode: string;
						cityCode: string;
						country?: unknown;
						city?: unknown;
					};
					const country = await prisma.tboCountry.findUnique({
						where: { countryCode: hotel.countryCode },
					});
					const city = await prisma.tboCity.findUnique({
						where: { cityCode: hotel.cityCode },
					});
					hotel.country = country;
					hotel.city = city;
				}
				break;

			default:
				return NextResponse.json(
					{ error: "Invalid type. Must be country, city, or hotel" },
					{ status: 400 },
				);
		}

		if (!result) {
			return NextResponse.json(
				{ error: `${type} not found with code: ${code}` },
				{ status: 404 },
			);
		}

		return NextResponse.json({
			success: true,
			type,
			data: result,
		});
	} catch (error) {
		console.error("Error fetching details:", error);
		return NextResponse.json(
			{
				error: "Failed to fetch details",
				details: error instanceof Error ? error.message : "Unknown error",
			},
			{ status: 500 },
		);
	}
}
