import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-auth";
import { getFooterSettings } from "@/lib/cms";
import { FOOTER_SETTINGS_KEY, type FooterLink } from "@/lib/footer-defaults";
import { revalidateLegalAndFooter } from "@/lib/revalidate-site";

function parseLinks(value: unknown): FooterLink[] | undefined {
	if (!Array.isArray(value)) return undefined;
	return value
		.map((item) => {
			if (!item || typeof item !== "object") return null;
			const row = item as { label?: unknown; href?: unknown };
			if (typeof row.label !== "string" || typeof row.href !== "string") return null;
			if (!row.label.trim()) return null;
			return { label: row.label.trim(), href: row.href.trim() || "#" };
		})
		.filter((item): item is FooterLink => item !== null);
}

export async function GET() {
	const footer = await getFooterSettings();
	return NextResponse.json(footer);
}

export async function PUT(req: Request) {
	const { error } = await requireAdmin();
	if (error) return error;
	const body = await req.json();
	await getFooterSettings();
	const data: Record<string, unknown> = {};
	if (typeof body.description === "string") data.description = body.description;
	if (typeof body.followersText === "string") data.followersText = body.followersText;
	if (typeof body.copyright === "string") data.copyright = body.copyright;
	if (typeof body.registerOffice === "string") data.registerOffice = body.registerOffice;
	if (typeof body.corporateOffice === "string") data.corporateOffice = body.corporateOffice;
	if (Array.isArray(body.emails)) {
		data.emails = body.emails.filter((v: unknown) => typeof v === "string" && v.trim());
	}
	if (Array.isArray(body.phones)) {
		data.phones = body.phones.filter((v: unknown) => typeof v === "string" && v.trim());
	}
	if (typeof body.facebookUrl === "string") data.facebookUrl = body.facebookUrl;
	if (typeof body.twitterUrl === "string") data.twitterUrl = body.twitterUrl;
	if (typeof body.youtubeUrl === "string") data.youtubeUrl = body.youtubeUrl;
	if (typeof body.instagramUrl === "string") data.instagramUrl = body.instagramUrl;
	const quickLinks = parseLinks(body.quickLinks);
	const recentPosts = parseLinks(body.recentPosts);
	const legalLinks = parseLinks(body.legalLinks);
	if (quickLinks) data.quickLinks = quickLinks;
	if (recentPosts) data.recentPosts = recentPosts;
	if (legalLinks) data.legalLinks = legalLinks;

	await prisma.footerSettings.update({
		where: { key: FOOTER_SETTINGS_KEY },
		data,
	});
	revalidateLegalAndFooter();
	return NextResponse.json(await getFooterSettings());
}
