"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/toast";
import type { FooterLink, FooterSettingsPayload } from "@/lib/footer-defaults";
import { FOOTER_DEFAULTS } from "@/lib/footer-defaults";

function LinksEditor({
	label,
	links,
	onChange,
}: {
	label: string;
	links: FooterLink[];
	onChange: (links: FooterLink[]) => void;
}) {
	return (
		<div className="space-y-2">
			<Label>{label}</Label>
			{links.map((link, idx) => (
				<div key={`${label}-${idx}`} className="grid grid-cols-1 md:grid-cols-2 gap-2">
					<Input
						placeholder="Label"
						value={link.label}
						onChange={(e) =>
							onChange(
								links.map((item, i) =>
									i === idx ? { ...item, label: e.target.value } : item,
								),
							)
						}
					/>
					<Input
						placeholder="/path"
						value={link.href}
						onChange={(e) =>
							onChange(
								links.map((item, i) =>
									i === idx ? { ...item, href: e.target.value } : item,
								),
							)
						}
					/>
				</div>
			))}
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => onChange([...links, { label: "", href: "" }])}
			>
				Add link
			</Button>
		</div>
	);
}

export default function AdminFooterPage() {
	const [footer, setFooter] = useState<FooterSettingsPayload>(FOOTER_DEFAULTS);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		(async () => {
			try {
				const res = await fetch("/api/cms/footer");
				if (!res.ok) throw new Error("load failed");
				setFooter(await res.json());
			} catch {
				toast.error("Failed to load footer");
			} finally {
				setLoading(false);
			}
		})();
	}, []);

	const save = async () => {
		setSaving(true);
		try {
			const res = await fetch("/api/cms/footer", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(footer),
			});
			if (!res.ok) throw new Error("save failed");
			setFooter(await res.json());
			toast.success("Footer saved");
		} catch {
			toast.error("Failed to save footer");
		} finally {
			setSaving(false);
		}
	};

	if (loading) return <p>Loading...</p>;

	return (
		<div className="space-y-6 max-w-4xl">
			<h1 className="text-2xl font-bold">Footer</h1>
			<div className="space-y-2">
				<Label>Description</Label>
				<Textarea
					value={footer.description}
					onChange={(e) => setFooter({ ...footer, description: e.target.value })}
				/>
			</div>
			<div className="grid md:grid-cols-2 gap-4">
				<div className="space-y-2">
					<Label>Register office</Label>
					<Textarea
						value={footer.registerOffice}
						onChange={(e) => setFooter({ ...footer, registerOffice: e.target.value })}
					/>
				</div>
				<div className="space-y-2">
					<Label>Corporate office</Label>
					<Textarea
						value={footer.corporateOffice}
						onChange={(e) => setFooter({ ...footer, corporateOffice: e.target.value })}
					/>
				</div>
			</div>
			<div className="grid md:grid-cols-2 gap-4">
				<div className="space-y-2">
					<Label>Emails (one per line)</Label>
					<Textarea
						value={footer.emails.join("\n")}
						onChange={(e) =>
							setFooter({
								...footer,
								emails: e.target.value.split("\n").map((v) => v.trim()).filter(Boolean),
							})
						}
					/>
				</div>
				<div className="space-y-2">
					<Label>Phones (one per line)</Label>
					<Textarea
						value={footer.phones.join("\n")}
						onChange={(e) =>
							setFooter({
								...footer,
								phones: e.target.value.split("\n").map((v) => v.trim()).filter(Boolean),
							})
						}
					/>
				</div>
			</div>
			<div className="grid md:grid-cols-2 gap-4">
				<div className="space-y-2">
					<Label>Facebook URL</Label>
					<Input
						value={footer.facebookUrl}
						onChange={(e) => setFooter({ ...footer, facebookUrl: e.target.value })}
					/>
				</div>
				<div className="space-y-2">
					<Label>Twitter URL</Label>
					<Input
						value={footer.twitterUrl}
						onChange={(e) => setFooter({ ...footer, twitterUrl: e.target.value })}
					/>
				</div>
				<div className="space-y-2">
					<Label>YouTube URL</Label>
					<Input
						value={footer.youtubeUrl}
						onChange={(e) => setFooter({ ...footer, youtubeUrl: e.target.value })}
					/>
				</div>
				<div className="space-y-2">
					<Label>Instagram URL</Label>
					<Input
						value={footer.instagramUrl}
						onChange={(e) => setFooter({ ...footer, instagramUrl: e.target.value })}
					/>
				</div>
			</div>
			<div className="space-y-2">
				<Label>Copyright</Label>
				<Input
					value={footer.copyright}
					onChange={(e) => setFooter({ ...footer, copyright: e.target.value })}
				/>
			</div>
			<LinksEditor
				label="Quick links"
				links={footer.quickLinks}
				onChange={(quickLinks) => setFooter({ ...footer, quickLinks })}
			/>
			<LinksEditor
				label="Recent posts"
				links={footer.recentPosts}
				onChange={(recentPosts) => setFooter({ ...footer, recentPosts })}
			/>
			<LinksEditor
				label="Legal links"
				links={footer.legalLinks}
				onChange={(legalLinks) => setFooter({ ...footer, legalLinks })}
			/>
			<Button onClick={save} disabled={saving}>
				{saving ? "Saving..." : "Save footer"}
			</Button>
		</div>
	);
}
