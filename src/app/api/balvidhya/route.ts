import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import {
	BalVidhya,
	BalVidhyaTrendingStatus,
	BalVidhyaType,
	BalVidhyaCategory,
	BalVidhyaStatus,
	Prisma,
} from "@prisma/client";
import {
	applyReligiousCategoryFilter,
	mapWithReligiousCategories,
	normalizeReligiousCategories,
} from "@/lib/religious-categories";
import {
	finalizeTranslations,
	getTranslation,
	parseLangParam,
	type ContentLang,
	type LocaleTranslations,
} from "@/lib/content-lang";
import { TRANSLATABLE_FIELDS } from "@/lib/localize-document";

const BALVIDHYA_FIELDS = TRANSLATABLE_FIELDS.balVidhya;

const getImpressions = (item: BalVidhya): number => {
	if ("impressions" in item && typeof item.impressions === "number") {
		return item.impressions;
	}
	return 0;
};

// Helper to map Prisma BalVidhya to frontend expected structure
const mapBalVidhyaForFrontend = (
	item: BalVidhya,
	locale: ContentLang = "en"
) => {
	const withReligious = mapWithReligiousCategories({
		category: item.category,
		religiousCategories: item.religiousCategories,
	});
	const doc = item as BalVidhya & {
		translations?: unknown;
		translationStatus?: string;
	};
	return {
		...item,
		religiousCategories: withReligious.religiousCategories,
		id: item.id,
		trending:
			item.trendingStatus === BalVidhyaTrendingStatus.Trending ||
			item.trendingStatus === BalVidhyaTrendingStatus.HighlyTrending ||
			item.trendingStatus === BalVidhyaTrendingStatus.Featured,
		dateAdded: item.createdAt, // Frontend uses dateAdded
		// Localized fields with fallback to root
		name: getTranslation(doc, locale, "name") || item.name,
		description:
			getTranslation(doc, locale, "description") || item.description || "",
		type: item.type,
		category: item.category ?? BalVidhyaCategory.Other,
		status: item.status,
		thumbnailUrl: item.thumbnailUrl ?? "",
		impressions: getImpressions(item),
		translations: doc.translations ?? {},
		translationStatus: doc.translationStatus ?? "none",
		createdAt: item.createdAt,
		updatedAt: item.updatedAt,
	};
};

// GET: Get all BalVidhya items with pagination
export async function GET(req: NextRequest) {
	const { searchParams } = new URL(req.url);
	const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
	const limit = Math.min(
		100,
		Math.max(1, parseInt(searchParams.get("limit") || "12", 10) || 12)
	);
	const religiousCategory = searchParams.get("religiousCategory");
	const search = searchParams.get("search")?.trim();
	const type = searchParams.get("type")?.trim();
	const category = searchParams.get("category")?.trim();
	const status = searchParams.get("status")?.trim();
	const trending = searchParams.get("trending")?.trim();
	const lang = parseLangParam(searchParams.get("lang")) ?? "en";
	const skip = (page - 1) * limit;

	try {
		const whereBase: Record<string, unknown> = {};

		if (search) {
			whereBase.OR = [
				{ name: { contains: search, mode: "insensitive" as const } },
				{ description: { contains: search, mode: "insensitive" as const } },
			];
		}

		if (type && Object.values(BalVidhyaType).includes(type as BalVidhyaType)) {
			whereBase.type = type as BalVidhyaType;
		}

		if (
			category &&
			Object.values(BalVidhyaCategory).includes(category as BalVidhyaCategory)
		) {
			whereBase.category = category as BalVidhyaCategory;
		}

		if (
			status &&
			Object.values(BalVidhyaStatus).includes(status as BalVidhyaStatus)
		) {
			whereBase.status = status as BalVidhyaStatus;
		}

		if (trending === "trending") {
			whereBase.trendingStatus = {
				in: [
					BalVidhyaTrendingStatus.Trending,
					BalVidhyaTrendingStatus.HighlyTrending,
					BalVidhyaTrendingStatus.Featured,
				],
			};
		} else if (trending === "notTrending") {
			whereBase.trendingStatus = BalVidhyaTrendingStatus.NotTrending;
		}

		const where = applyReligiousCategoryFilter(whereBase, religiousCategory);
		const items = await prisma.balVidhya.findMany({
			where,
			skip,
			take: limit,
			orderBy: {
				createdAt: "desc",
			},
		});
		const totalItems = await prisma.balVidhya.count({ where });
		const totalPages = Math.max(1, Math.ceil(totalItems / limit));

		const mappedItems = items.map((item) =>
			mapBalVidhyaForFrontend(item, lang)
		);

		return NextResponse.json({
			content: mappedItems,
			total: totalItems, // Frontend expects 'total'
			pagination: {
				totalPages,
				currentPage: page,
				limit: limit,
				pageSize: mappedItems.length,
			},
		});
	} catch (error) {
		console.error("Error fetching BalVidhya items:", error);
		return NextResponse.json(
			{ error: "Error fetching items" },
			{ status: 500 }
		);
	}
}

// POST: Create a new BalVidhya item
export async function POST(req: NextRequest) {
	try {
		const body = await req.json();

		// Validate required fields (basic example)
		if (!body.name || !body.type || !body.category || !body.status) {
			return NextResponse.json(
				{ error: "Missing required fields: name, type, category, status" },
				{ status: 400 }
			);
		}

		// Map frontend 'trending' (boolean) to Prisma 'trendingStatus' (enum)
		let trendingStatus: BalVidhyaTrendingStatus =
			BalVidhyaTrendingStatus.NotTrending;
		if (typeof body.trending === "boolean") {
			trendingStatus = body.trending
				? BalVidhyaTrendingStatus.Trending
				: BalVidhyaTrendingStatus.NotTrending;
		}

		const religiousCategories = normalizeReligiousCategories(
			body.religiousCategories
		);

		const locale =
			parseLangParam(
				typeof body.locale === "string" ? body.locale : null
			) ?? "en";
		const incomingTranslations = (body.translations ?? {}) as LocaleTranslations;
		const { translations, translationStatus } = finalizeTranslations(
			{
				en: {
					...(incomingTranslations.en ?? {}),
					...(locale === "en"
						? {
								name: body.name,
								description: body.description ?? "",
							}
						: {}),
				},
				hi:
					locale === "hi"
						? {
								...(incomingTranslations.hi ?? {}),
								name: body.name,
								description: body.description ?? "",
							}
						: incomingTranslations.hi ?? null,
			},
			BALVIDHYA_FIELDS
		);
		const englishName =
			(translations.en?.name as string | undefined)?.trim() ||
			(body.name as string);
		const englishDescription =
			(translations.en?.description as string | undefined) ??
			(body.description as string | undefined);

		const newItemData = {
			name: englishName,
			description: englishDescription,
			type: body.type as BalVidhyaType,
			category: body.category as BalVidhyaCategory | undefined,
			religiousCategories,
			status: body.status as BalVidhyaStatus,
			trendingStatus: trendingStatus,
			thumbnailUrl: body.thumbnailUrl as string | undefined,
			videoUrl: body.videoUrl as string | undefined,
			bookFile: body.bookFile as string | undefined,
			videoFile: body.videoFile as string | undefined,
			translations: translations as Prisma.InputJsonValue,
			translationStatus,
			approved: true,
		};

		// Type check for enums before creation
		if (!Object.values(BalVidhyaType).includes(newItemData.type)) {
			return NextResponse.json(
				{ error: `Invalid type value: ${newItemData.type}` },
				{ status: 400 }
			);
		}
		if (
			newItemData.category &&
			!Object.values(BalVidhyaCategory).includes(newItemData.category)
		) {
			return NextResponse.json(
				{ error: `Invalid category value: ${newItemData.category}` },
				{ status: 400 }
			);
		}
		if (!Object.values(BalVidhyaStatus).includes(newItemData.status)) {
			return NextResponse.json(
				{ error: `Invalid status value: ${newItemData.status}` },
				{ status: 400 }
			);
		}

		const newItem = await prisma.balVidhya.create({
			data: newItemData,
		});

		return NextResponse.json(mapBalVidhyaForFrontend(newItem, locale), {
			status: 201,
		});
	} catch (error: unknown) {
		console.error("Error creating BalVidhya item:", error);

		if (
			typeof error === "object" &&
			error !== null &&
			"code" in error &&
			(error as { code?: string }).code === "P2002"
		) {
			// Prisma unique constraint violation
			return NextResponse.json(
				{ error: "A record with this identifier already exists." },
				{ status: 409 }
			);
		}
		if (
			typeof error === "object" &&
			error !== null &&
			"name" in error &&
			(error as { name?: string }).name === "PrismaClientValidationError"
		) {
			return NextResponse.json(
				{
					error: "Invalid data provided. Please check field values.",
					details: (error as { message?: string }).message,
				},
				{ status: 400 }
			);
		}
		return NextResponse.json(
			{
				error: "Error creating item",
				details:
					typeof error === "object" && error !== null && "message" in error
						? (error as { message?: string }).message
						: String(error),
			},
			{ status: 500 }
		);
	}
}
