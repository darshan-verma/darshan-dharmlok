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

// GET: Get a specific BalVidhya item by id
export async function GET(req: NextRequest) {
	try {
		const url = new URL(req.url);
		const pathnameParts = url.pathname.split("/");
		const id = pathnameParts[pathnameParts.length - 1];
		const locale = parseLangParam(url.searchParams.get("lang")) ?? "en";

		if (!id || !/^[0-9a-fA-F]{24}$/.test(id)) {
			return NextResponse.json({ error: "Invalid ID format" }, { status: 400 });
		}

		const item = await prisma.balVidhya.findUnique({
			where: { id },
		});

		if (!item) {
			return NextResponse.json({ error: "Content not found" }, { status: 404 });
		}

		return NextResponse.json(mapBalVidhyaForFrontend(item, locale));
	} catch (error) {
		console.error("Error fetching BalVidhya item:", error);
		return NextResponse.json({ error: "Failed to fetch item." }, { status: 500 });
	}
}

// PUT: Update a specific BalVidhya item
export async function PUT(req: NextRequest) {
	try {
		const url = new URL(req.url);
		const pathnameParts = url.pathname.split("/");
		const id = pathnameParts[pathnameParts.length - 1];

		if (!id || !/^[0-9a-fA-F]{24}$/.test(id)) {
			return NextResponse.json({ error: "Invalid ID format" }, { status: 400 });
		}
		const body = await req.json();
		const updateData: Record<string, unknown> = {};
		const locale =
			parseLangParam(
				typeof body.locale === "string" ? body.locale : null
			) ?? "en";

		// Map fields from body to updateData, ensuring type safety and handling optionals
		if (body.type !== undefined) {
			if (!Object.values(BalVidhyaType).includes(body.type)) {
				return NextResponse.json(
					{ error: `Invalid type value: ${body.type}` },
					{ status: 400 }
				);
			}
			updateData.type = body.type;
		}
		if (body.category !== undefined) {
			if (!Object.values(BalVidhyaCategory).includes(body.category)) {
				return NextResponse.json(
					{ error: `Invalid category value: ${body.category}` },
					{ status: 400 }
				);
			}
			updateData.category = body.category;
		}
		if (body.religiousCategories !== undefined) {
			updateData.religiousCategories = normalizeReligiousCategories(
				body.religiousCategories
			);
		}
		if (body.status !== undefined) {
			if (!Object.values(BalVidhyaStatus).includes(body.status)) {
				return NextResponse.json(
					{ error: `Invalid status value: ${body.status}` },
					{ status: 400 }
				);
			}
			updateData.status = body.status;
		}
		if (body.thumbnailUrl !== undefined)
			updateData.thumbnailUrl =
				body.thumbnailUrl === "" ? null : body.thumbnailUrl;
		if (body.videoUrl !== undefined)
			updateData.videoUrl = body.videoUrl === "" ? null : body.videoUrl;
		if (body.bookFile !== undefined)
			updateData.bookFile = body.bookFile === "" ? null : body.bookFile;
		if (body.videoFile !== undefined)
			updateData.videoFile = body.videoFile === "" ? null : body.videoFile;

		// Map frontend 'trending' (boolean) to Prisma 'trendingStatus' (enum)
		if (typeof body.trending === "boolean") {
			updateData.trendingStatus = body.trending
				? BalVidhyaTrendingStatus.Trending
				: BalVidhyaTrendingStatus.NotTrending;
		}

		if (body.approved !== undefined && typeof body.approved === "boolean") {
			updateData.approved = body.approved;
		}

		// Ensure item exists before update
		const existingItem = await prisma.balVidhya.findUnique({
			where: { id },
		});
		if (!existingItem) {
			return NextResponse.json({ error: "Content not found" }, { status: 404 });
		}

		if (
			body.name !== undefined ||
			body.description !== undefined ||
			body.translations !== undefined ||
			body.locale !== undefined
		) {
			const existingDoc = existingItem as BalVidhya & {
				translations?: unknown;
			};
			const existingTranslations = (existingDoc.translations ??
				{}) as LocaleTranslations;
			const incomingTranslations = (body.translations ??
				existingTranslations) as LocaleTranslations;
			const nextName =
				body.name !== undefined ? body.name : existingItem.name;
			const nextDescription =
				body.description !== undefined
					? body.description
					: existingItem.description ?? "";

			const { translations, translationStatus } = finalizeTranslations(
				{
					en: {
						...(incomingTranslations.en ?? {}),
						...(locale === "en"
							? { name: nextName, description: nextDescription }
							: {}),
					},
					hi:
						locale === "hi"
							? {
									...(incomingTranslations.hi ?? {}),
									name: nextName,
									description: nextDescription,
								}
							: incomingTranslations.hi ?? null,
				},
				BALVIDHYA_FIELDS
			);

			updateData.translations = translations as Prisma.InputJsonValue;
			updateData.translationStatus = translationStatus;
			updateData.name =
				(translations.en?.name as string | undefined)?.trim() ||
				existingItem.name;
			updateData.description =
				(translations.en?.description as string | undefined) ??
				existingItem.description;
		}

		if (Object.keys(updateData).length === 0) {
			return NextResponse.json(
				{ error: "No update data provided" },
				{ status: 400 }
			);
		}

		const updatedItem = await prisma.balVidhya.update({
			where: { id },
			data: updateData,
		});

		return NextResponse.json(mapBalVidhyaForFrontend(updatedItem, locale));
	} catch (error) {
		console.error("Error updating BalVidhya item:", error);
		// @ts-expect-error: error may not be typed
		if (error.name === "PrismaClientValidationError") {
			return NextResponse.json(
				{
					error: "Invalid data provided for update.",
					details: (error as Error).message,
				},
				{ status: 400 }
			);
		}
		// @ts-expect-error: error may not be typed
		if (error.code === "P2025") {
			// Record to update not found
			return NextResponse.json(
				{ error: "Content not found for update" },
				{ status: 404 }
			);
		}
		return NextResponse.json(
			{ error: "Failed to update item.", details: (error as Error).message },
			{ status: 500 }
		);
	}
}

// DELETE: Delete a specific BalVidhya item
export async function DELETE(req: NextRequest) {
	try {
		const url = new URL(req.url);
		const pathnameParts = url.pathname.split("/");
		const id = pathnameParts[pathnameParts.length - 1];

		if (!id || !/^[0-9a-fA-F]{24}$/.test(id)) {
			return NextResponse.json({ error: "Invalid ID format" }, { status: 400 });
		}

		// Ensure item exists before delete
		const existingItem = await prisma.balVidhya.findUnique({
			where: { id },
		});
		if (!existingItem) {
			return NextResponse.json({ error: "Content not found" }, { status: 404 });
		}

		await prisma.balVidhya.delete({
			where: { id },
		});

		return NextResponse.json({
			success: true,
			message: "Content deleted successfully",
		});
	} catch (error) {
		console.error("Error deleting BalVidhya item:", error);
		// @ts-expect-error: error may not be typed
		if (error.code === "P2025") {
			// Record to delete not found
			return NextResponse.json(
				{ error: "Content not found for deletion" },
				{ status: 404 }
			);
		}
		return NextResponse.json(
			{ error: "Failed to delete item.", details: (error as Error).message },
			{ status: 500 }
		);
	}
}
