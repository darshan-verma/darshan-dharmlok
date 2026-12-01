"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "@/lib/toast";

type CmsPageListItem = {
	slug: string;
	title: string;
	lastUpdated: string | null;
	updatedAt: string;
};

export default function AdminLegalPagesPage() {
	const [pages, setPages] = useState<CmsPageListItem[]>([]);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		(async () => {
			try {
				const res = await fetch("/api/cms/pages");
				if (!res.ok) throw new Error("load failed");
				const data = await res.json();
				setPages(data.pages || []);
			} catch {
				toast.error("Failed to load legal pages");
			} finally {
				setLoading(false);
			}
		})();
	}, []);

	return (
		<div className="space-y-4">
			<h1 className="text-2xl font-bold">Legal & Policy Pages</h1>
			<p className="text-muted-foreground">
				Edit the legal section pages shown in the footer. Changes appear on the
				public site immediately.
			</p>
			{loading ? (
				<p>Loading...</p>
			) : (
				<div className="rounded-lg border divide-y">
					{pages.map((page) => (
						<Link
							key={page.slug}
							href={`/admin/legal/${page.slug}`}
							className="flex items-center justify-between px-4 py-3 hover:bg-muted/40"
						>
							<div>
								<div className="font-medium">{page.title}</div>
								<div className="text-xs text-muted-foreground">/{page.slug}</div>
							</div>
							<div className="text-xs text-muted-foreground">
								{page.lastUpdated || new Date(page.updatedAt).toLocaleDateString()}
							</div>
						</Link>
					))}
				</div>
			)}
		</div>
	);
}
