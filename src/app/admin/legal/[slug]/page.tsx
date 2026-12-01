"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/toast";

export default function AdminLegalPageEditor() {
	const params = useParams();
	const router = useRouter();
	const slug = Array.isArray(params.slug) ? params.slug[0] : (params.slug as string);
	const [title, setTitle] = useState("");
	const [lastUpdated, setLastUpdated] = useState("");
	const [contentHtml, setContentHtml] = useState("");
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		if (!slug) return;
		(async () => {
			try {
				const res = await fetch(`/api/cms/pages?slug=${encodeURIComponent(slug)}`);
				if (!res.ok) throw new Error("not found");
				const data = await res.json();
				setTitle(data.title || "");
				setLastUpdated(data.lastUpdated || "");
				setContentHtml(data.contentHtml || "");
			} catch {
				toast.error("Failed to load page");
				router.push("/admin/legal");
			} finally {
				setLoading(false);
			}
		})();
	}, [slug, router]);

	const save = async () => {
		setSaving(true);
		try {
			const res = await fetch("/api/cms/pages", {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ slug, title, lastUpdated, contentHtml }),
			});
			if (!res.ok) throw new Error("save failed");
			toast.success("Page saved");
		} catch {
			toast.error("Failed to save page");
		} finally {
			setSaving(false);
		}
	};

	if (loading) return <p>Loading...</p>;

	return (
		<div className="space-y-4 max-w-4xl">
			<Button variant="outline" onClick={() => router.push("/admin/legal")}>
				Back
			</Button>
			<h1 className="text-2xl font-bold">Edit {title}</h1>
			<div className="space-y-2">
				<Label>Title</Label>
				<Input value={title} onChange={(e) => setTitle(e.target.value)} />
			</div>
			<div className="space-y-2">
				<Label>Last updated label</Label>
				<Input value={lastUpdated} onChange={(e) => setLastUpdated(e.target.value)} />
			</div>
			<div className="space-y-2">
				<Label>Content (HTML)</Label>
				<Textarea
					className="min-h-[420px] font-mono text-sm"
					value={contentHtml}
					onChange={(e) => setContentHtml(e.target.value)}
				/>
			</div>
			<Button onClick={save} disabled={saving}>
				{saving ? "Saving..." : "Save page"}
			</Button>
		</div>
	);
}
