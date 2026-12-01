import PolicyPageLayout from "@/components/legal/PolicyPageLayout";
import { CMS_PAGE_DEFAULTS, getCmsPage } from "@/lib/cms";
import { sanitizeHtml } from "@/lib/rich-content";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function CmsLegalPage({ slug }: { slug: string }) {
	const fallback = CMS_PAGE_DEFAULTS.find((page) => page.slug === slug);
	const page = (await getCmsPage(slug)) ?? fallback;
	if (!page) {
		return (
			<PolicyPageLayout title="Page not found">
				<p>This policy page is not available yet.</p>
			</PolicyPageLayout>
		);
	}

	return (
		<PolicyPageLayout title={page.title} lastUpdated={page.lastUpdated || undefined}>
			<div
				className="legal-html"
				dangerouslySetInnerHTML={{ __html: sanitizeHtml(page.contentHtml) }}
			/>
		</PolicyPageLayout>
	);
}
