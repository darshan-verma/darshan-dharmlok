"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import {
	MapPin,
	Mail,
	Phone,
	Facebook,
	Twitter,
	Youtube,
	Instagram,
} from "lucide-react";
import { useTranslation } from "@/components/providers/LanguageProvider";
import {
	FOOTER_DEFAULTS,
	type FooterSettingsPayload,
} from "@/lib/footer-defaults";

export default function Footer() {
	const { t } = useTranslation();
	const [footer, setFooter] = useState<FooterSettingsPayload>(FOOTER_DEFAULTS);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const res = await fetch("/api/cms/footer");
				if (!res.ok) return;
				const data = (await res.json()) as FooterSettingsPayload;
				if (!cancelled) setFooter(data);
			} catch {
				// keep defaults
			}
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	const social = [
		{ href: footer.facebookUrl, Icon: Facebook },
		{ href: footer.twitterUrl, Icon: Twitter },
		{ href: footer.youtubeUrl, Icon: Youtube },
		{ href: footer.instagramUrl, Icon: Instagram },
	];

	return (
		<footer className="bg-[#f5f5f0]/80 backdrop-blur-sm text-gray-900">
			<div className="container mx-auto px-4 py-16">
				<div className="grid md:grid-cols-2 lg:grid-cols-5 gap-12 mb-12">
					<div className="space-y-6">
						<div className="flex items-center gap-2">
							<Image
								src="/dharmlok-logo.svg"
								alt="Dharmlok Logo"
								width={80}
								height={80}
								className="object-contain"
							/>
						</div>
						<p className="text-gray-600 leading-relaxed">{footer.description}</p>
						<div>
							<p className="text-gray-600 mb-3">
								{footer.followersText || t("footer.followers")}
							</p>
							<div className="flex gap-3">
								{social.map(({ href, Icon }) => (
									<a
										key={Icon.displayName || Icon.name}
										href={href || "#"}
										target={href ? "_blank" : undefined}
										rel={href ? "noreferrer" : undefined}
										className="w-10 h-10 bg-white/80 backdrop-blur-sm hover:bg-orange-500 rounded-full flex items-center justify-center transition-colors text-gray-700 hover:text-white shadow-sm"
									>
										<Icon className="w-5 h-5" />
									</a>
								))}
							</div>
						</div>
					</div>

					<div>
						<h3 className="text-xl font-bold mb-6 relative pb-3 text-gray-900">
							{t("footer.quickLinks")}
							<div className="absolute bottom-0 left-0 w-12 h-1 bg-orange-500" />
						</h3>
						<ul className="space-y-3">
							{footer.quickLinks.map((link) => (
								<li key={`${link.href}-${link.label}`}>
									<Link
										href={link.href || "#"}
										className="text-gray-600 hover:text-orange-500 transition-colors flex items-center gap-2 group"
									>
										<span className="w-2 h-2 bg-orange-500 rounded-full group-hover:scale-150 transition-transform" />
										{link.label}
									</Link>
								</li>
							))}
						</ul>
					</div>

					<div>
						<h3 className="text-xl font-bold mb-6 relative pb-3 text-gray-900">
							{t("footer.recentPosts")}
							<div className="absolute bottom-0 left-0 w-12 h-1 bg-orange-500" />
						</h3>
						<ul className="space-y-4">
							{footer.recentPosts.map((post, index) => (
								<li key={`${post.href}-${index}`} className="flex gap-3 group">
									<div className="w-16 h-16 bg-orange-100 backdrop-blur-sm rounded-lg flex-shrink-0 flex items-center justify-center shadow-sm">
										<div className="w-2 h-2 bg-orange-500 rounded-full" />
									</div>
									<Link
										href={post.href || "#"}
										className="text-gray-600 hover:text-orange-500 transition-colors text-sm leading-relaxed"
									>
										{post.label}
									</Link>
								</li>
							))}
						</ul>
					</div>

					<div>
						<h3 className="text-xl font-bold mb-6 relative pb-3 text-gray-900">
							{t("footer.contactInfo")}
							<div className="absolute bottom-0 left-0 w-12 h-1 bg-orange-500" />
						</h3>
						<ul className="space-y-4">
							<li className="flex items-start gap-3">
								<MapPin className="w-5 h-5 text-orange-500 mt-1 flex-shrink-0" />
								<div className="text-gray-600">
									<div className="font-medium text-gray-800 mb-1">Register Office</div>
									<div>{footer.registerOffice}</div>
								</div>
							</li>
							<li className="flex items-start gap-3">
								<MapPin className="w-5 h-5 text-orange-500 mt-1 flex-shrink-0" />
								<div className="text-gray-600">
									<div className="font-medium text-gray-800 mb-1">Corporate Office</div>
									<div>{footer.corporateOffice}</div>
								</div>
							</li>
							<li className="flex items-start gap-3">
								<Mail className="w-5 h-5 text-orange-500 mt-1 flex-shrink-0" />
								<div className="text-gray-600">
									{footer.emails.map((email) => (
										<a
											key={email}
											href={`mailto:${email}`}
											className="hover:text-orange-500 transition-colors block"
										>
											{email}
										</a>
									))}
								</div>
							</li>
							<li className="flex items-start gap-3">
								<Phone className="w-5 h-5 text-orange-500 mt-1 flex-shrink-0" />
								<div className="text-gray-600">
									{footer.phones.map((phone) => (
										<div key={phone}>{phone}</div>
									))}
								</div>
							</li>
						</ul>
					</div>

					<div>
						<h3 className="text-xl font-bold mb-6 relative pb-3 text-gray-900">
							{t("footer.legal")}
							<div className="absolute bottom-0 left-0 w-12 h-1 bg-orange-500" />
						</h3>
						<ul className="space-y-3">
							{footer.legalLinks.map((link) => (
								<li key={`${link.href}-${link.label}`}>
									<Link
										href={link.href}
										className="text-gray-600 hover:text-orange-500 transition-colors flex items-center gap-2 group"
									>
										<span className="w-2 h-2 bg-orange-500 rounded-full group-hover:scale-150 transition-transform" />
										{link.label}
									</Link>
								</li>
							))}
						</ul>
					</div>
				</div>

				<div className="border-t border-gray-300 pt-8 text-center text-gray-600">
					<p>{footer.copyright}</p>
				</div>
			</div>
		</footer>
	);
}
