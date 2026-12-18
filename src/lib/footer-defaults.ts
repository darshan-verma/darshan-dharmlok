import { DHARMLOK_TRAVEL_URL } from "@/lib/dharmlokTravel";

export type FooterLink = { label: string; href: string };

export type FooterSettingsPayload = {
	description: string;
	followersText: string;
	copyright: string;
	registerOffice: string;
	corporateOffice: string;
	emails: string[];
	phones: string[];
	facebookUrl: string;
	twitterUrl: string;
	youtubeUrl: string;
	instagramUrl: string;
	quickLinks: FooterLink[];
	recentPosts: FooterLink[];
	legalLinks: FooterLink[];
};

export const FOOTER_SETTINGS_KEY = "default";

export const FOOTER_DEFAULTS: FooterSettingsPayload = {
	description:
		"Dharmlok is your trusted platform for authentic spiritual services, pilgrimage planning, and connecting with verified spiritual guides across India.",
	followersText: "followers",
	copyright: "Copyright © 2025-26 Dharmlok. All Right Reserved.",
	registerOffice: "12/9, GF, MALVIYA NAGAR, Jaipur, Jaipur, Rajasthan, 302017",
	corporateOffice:
		"Plot no 1, Swastik CHS, Divya Dhristhi Buliding, Gulmohar Road, Opps Mithibai college gate no 1, N S road no 1, Ville Parle west, Mumbai 400056",
	emails: ["Info@dharmlok.com", "support@dharmlok.com"],
	phones: ["+91 9594113335-36-37"],
	facebookUrl: "https://www.facebook.com/dharmlokofficial/",
	twitterUrl: "https://x.com/Dharmlok_org",
	youtubeUrl: "https://www.youtube.com/@dharmlok_official",
	instagramUrl: "https://www.instagram.com/dharmlok_org/",
	quickLinks: [
		{ label: "Pooja Services", href: "/book-pooja" },
		{ label: "Spiritual Guides", href: "/kathavachak" },
		{ label: "Temples & Dharamshalas", href: "/temple" },
		{ label: "Dharmlok Travels", href: DHARMLOK_TRAVEL_URL },
		{ label: "E-Shop", href: "/e-shop" },
	],
	recentPosts: [
		{ label: "Complete Guide to Char Dham Yatra", href: "/blogs" },
		{ label: "Understanding Pooja Rituals: Beginner's Guide", href: "/blogs" },
		{ label: "Top 10 Sacred Temples in India", href: "/blogs" },
	],
	legalLinks: [
		{ label: "Privacy Policy", href: "/privacy-policy" },
		{ label: "Terms & Conditions", href: "/terms-and-conditions" },
		{ label: "Refund & Cancellation", href: "/refund-and-cancellation" },
		{ label: "Shipping & Delivery", href: "/shipping-and-delivery" },
		{ label: "Delete Account", href: "/delete-account" },
		{ label: "Community Guidelines", href: "/community-guidelines" },
		{ label: "Cookie Policy", href: "/cookie-policy" },
		{ label: "Content Disclaimer", href: "/content-disclaimer" },
		{ label: "Grievance Redressal", href: "/grievance-redressal" },
		{ label: "Know More", href: "/know-more" },
	],
};
