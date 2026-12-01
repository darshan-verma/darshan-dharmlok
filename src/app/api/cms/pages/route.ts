import { NextResponse } from "next/server";
import { getCmsPage, listCmsPages, CMS_PAGE_SLUGS } from "@/lib/cms";
import { requireAdmin } from "@/lib/admin-auth";
import prisma from "@/lib/prisma";
import { revalidateLegalAndFooter } from "@/lib/revalidate-site";

export async function GET(req: Request) {
	const { searchParams } = new URL(req.url);
	const slug = searchParams.get("slug");
	if (slug) {
		const page = await getCmsPage(slug);
		if (!page) return NextResponse.json({ error: "Not found" }, { status: 404 });
		return NextResponse.json(page);
	}
	const { error } = await requireAdmin();
	if (error) return error;
	return NextResponse.json({ pages: await listCmsPages() });
}

export async function PUT(req: Request) {
	const { error } = await requireAdmin();
	if (error) return error;
	const body = await req.json();
	const slug = typeof body.slug === "string" ? body.slug : "";
	if (!CMS_PAGE_SLUGS.includes(slug)) {
		return NextResponse.json({ error: "Unknown page slug" }, { status: 400 });
	}
	const updated = await prisma.cmsPage.update({
		where: { slug },
		data: {
			title: typeof body.title === "string" ? body.title.trim() : undefined,
			lastUpdated:
				typeof body.lastUpdated === "string" ? body.lastUpdated.trim() : undefined,
			contentHtml:
				typeof body.contentHtml === "string" ? body.contentHtml : undefined,
		},
	});
	revalidateLegalAndFooter();
	return NextResponse.json({
		slug: updated.slug,
		title: updated.title,
		lastUpdated: updated.lastUpdated,
		contentHtml: updated.contentHtml,
	});
}
