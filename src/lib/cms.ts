import prisma from "@/lib/prisma";
import { LEGAL_PAGE_DEFAULTS } from "@/lib/legal-page-defaults";
import {
	FOOTER_DEFAULTS,
	FOOTER_SETTINGS_KEY,
	type FooterLink,
	type FooterSettingsPayload,
} from "@/lib/footer-defaults";

const EXTRA_LEGAL_PAGES = [
	{
		slug: "community-guidelines",
		title: "Community Guidelines",
		lastUpdated: "August 18, 2026",
		contentHtml: `<h1>Community Guidelines</h1>
<p class="lead">Our community is a space for respectful sharing and discussion around spirituality and tradition. These guidelines help keep the experience safe and meaningful for everyone.</p>
<h2>Be Respectful</h2>
<p>Treat others with respect. You may disagree with beliefs or opinions, but personal attacks, harassment, or demeaning language are not allowed. Respect diverse traditions and practices.</p>
<h2>No Hate or Harm</h2>
<p>Content that promotes hatred, violence, or discrimination based on religion, caste, gender, ethnicity, or any other protected characteristic is prohibited. Do not threaten or encourage harm to others.</p>
<h2>Authenticity</h2>
<p>Share content that is genuinely yours or that you have the right to share. Do not impersonate others or misrepresent your identity or credentials.</p>
<h2>No Spam or Misuse</h2>
<p>Do not use the community for unsolicited advertising, repetitive posting, or manipulation (e.g., fake engagement). Use features as intended.</p>
<h2>Moderation</h2>
<p>We may remove content or take action against accounts that violate these guidelines. We reserve the right to moderate at our discretion to maintain a safe and positive environment.</p>
<h2>Consequences</h2>
<p>Violations may result in a warning, temporary restriction, or permanent suspension of your account or access to community features, depending on severity and context.</p>
<h2>Reporting</h2>
<p>If you see content or behavior that violates these guidelines, please report it through the in-app reporting option or contact us via our <a href="/know-more">Contact Us</a> page.</p>`,
	},
	{
		slug: "delete-account",
		title: "Delete Account",
		lastUpdated: "August 18, 2026",
		contentHtml: `<h1>Delete Account</h1>
<p class="lead">You may request permanent deletion of your Dharmlok account and associated personal data at any time. This page explains how to do so and what to expect.</p>
<h2>How to Request Deletion</h2>
<p>You can request account deletion in either of the following ways:</p>
<ul>
<li><strong>From your account:</strong> Log in and go to Dashboard → Settings (or Profile). Look for the "Delete account" or "Account data" section and follow the instructions to submit a deletion request.</li>
<li><strong>By contacting us:</strong> Send a clear request to delete your account to our support team via the <a href="/know-more">Contact Us</a> page. Include the email address associated with your account so we can verify your identity.</li>
</ul>
<h2>What Gets Removed</h2>
<p>Once your request is processed, we will permanently delete your account profile, contact information, and other personal data we hold that is linked to your account. Content you have posted (e.g., in the Community) may be anonymized or removed in accordance with our systems and policies.</p>
<h2>Data We May Retain</h2>
<p>We may retain certain information where required by law (e.g., for tax, legal, or regulatory compliance) or for legitimate business purposes such as resolving disputes or enforcing our agreements. Such data will be kept only as long as necessary.</p>
<h2>Timeline</h2>
<p>We aim to process deletion requests within a reasonable period (e.g., 30 days) after verifying your identity. You will receive a confirmation once the process is complete.</p>`,
	},
];

export const CMS_PAGE_DEFAULTS = [...LEGAL_PAGE_DEFAULTS, ...EXTRA_LEGAL_PAGES];

export const CMS_PAGE_SLUGS = CMS_PAGE_DEFAULTS.map((p) => p.slug);

export type CmsPagePayload = {
	slug: string;
	title: string;
	lastUpdated: string | null;
	contentHtml: string;
	updatedAt?: string;
};

function parseLinks(value: unknown, fallback: FooterLink[]): FooterLink[] {
	if (!Array.isArray(value)) return fallback;
	const links = value
		.map((item) => {
			if (!item || typeof item !== "object") return null;
			const row = item as { label?: unknown; href?: unknown };
			if (typeof row.label !== "string" || typeof row.href !== "string") {
				return null;
			}
			return { label: row.label, href: row.href };
		})
		.filter((item): item is FooterLink => item !== null);
	return links.length ? links : fallback;
}

export async function ensureCmsPagesSeeded() {
	const existing = await prisma.cmsPage.findMany({ select: { slug: true } });
	const have = new Set(existing.map((p) => p.slug));
	const missing = CMS_PAGE_DEFAULTS.filter((p) => !have.has(p.slug));
	if (missing.length === 0) return;
	await prisma.$transaction(
		missing.map((page) =>
			prisma.cmsPage.create({
				data: {
					slug: page.slug,
					title: page.title,
					lastUpdated: page.lastUpdated,
					contentHtml: page.contentHtml,
				},
			}),
		),
	);
}

export async function getCmsPage(slug: string): Promise<CmsPagePayload | null> {
	await ensureCmsPagesSeeded();
	const page = await prisma.cmsPage.findUnique({ where: { slug } });
	if (!page) return null;
	return {
		slug: page.slug,
		title: page.title,
		lastUpdated: page.lastUpdated,
		contentHtml: page.contentHtml,
		updatedAt: page.updatedAt.toISOString(),
	};
}

export async function listCmsPages() {
	await ensureCmsPagesSeeded();
	const pages = await prisma.cmsPage.findMany({ orderBy: { title: "asc" } });
	return pages.map((page) => ({
		slug: page.slug,
		title: page.title,
		lastUpdated: page.lastUpdated,
		updatedAt: page.updatedAt.toISOString(),
	}));
}

function mapFooter(row: {
	description: string;
	followersText: string | null;
	copyright: string;
	registerOffice: string;
	corporateOffice: string;
	emails: string[];
	phones: string[];
	facebookUrl: string | null;
	twitterUrl: string | null;
	youtubeUrl: string | null;
	instagramUrl: string | null;
	quickLinks: unknown;
	recentPosts: unknown;
	legalLinks: unknown;
}): FooterSettingsPayload {
	return {
		description: row.description || FOOTER_DEFAULTS.description,
		followersText: row.followersText || FOOTER_DEFAULTS.followersText,
		copyright: row.copyright || FOOTER_DEFAULTS.copyright,
		registerOffice: row.registerOffice || FOOTER_DEFAULTS.registerOffice,
		corporateOffice: row.corporateOffice || FOOTER_DEFAULTS.corporateOffice,
		emails: row.emails.length ? row.emails : FOOTER_DEFAULTS.emails,
		phones: row.phones.length ? row.phones : FOOTER_DEFAULTS.phones,
		facebookUrl: row.facebookUrl || FOOTER_DEFAULTS.facebookUrl,
		twitterUrl: row.twitterUrl || FOOTER_DEFAULTS.twitterUrl,
		youtubeUrl: row.youtubeUrl || FOOTER_DEFAULTS.youtubeUrl,
		instagramUrl: row.instagramUrl || FOOTER_DEFAULTS.instagramUrl,
		quickLinks: parseLinks(row.quickLinks, FOOTER_DEFAULTS.quickLinks),
		recentPosts: parseLinks(row.recentPosts, FOOTER_DEFAULTS.recentPosts),
		legalLinks: parseLinks(row.legalLinks, FOOTER_DEFAULTS.legalLinks),
	};
}

export async function getFooterSettings(): Promise<FooterSettingsPayload> {
	let row = await prisma.footerSettings.findUnique({
		where: { key: FOOTER_SETTINGS_KEY },
	});
	if (!row) {
		row = await prisma.footerSettings.create({
			data: {
				key: FOOTER_SETTINGS_KEY,
				...FOOTER_DEFAULTS,
				quickLinks: FOOTER_DEFAULTS.quickLinks,
				recentPosts: FOOTER_DEFAULTS.recentPosts,
				legalLinks: FOOTER_DEFAULTS.legalLinks,
			},
		});
	}
	return mapFooter(row);
}
