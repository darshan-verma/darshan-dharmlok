"use client";

import { useEffect, useState } from "react";
import { toast } from "@/lib/toast";

export type RequestRow = {
	id: string;
	status: string;
	createdAt: string;
	[key: string]: unknown;
};

const STATUS_OPTIONS = ["new", "pending", "in_progress", "confirmed", "closed", "cancelled"];

export function AdminRequestsTable({
	title,
	endpoint,
	columns,
}: {
	title: string;
	endpoint: string;
	columns: { key: string; label: string }[];
}) {
	const [rows, setRows] = useState<RequestRow[]>([]);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			setLoading(true);
			try {
				const res = await fetch(endpoint, { credentials: "include" });
				if (!res.ok) {
					toast.error(res.status === 401 ? "Admin sign-in required" : "Failed to load");
					return;
				}
				const data = await res.json();
				const list =
					data.enquiries || data.orders || data.requests || data.rows || [];
				if (!cancelled) setRows(list);
			} catch {
				toast.error("Failed to load");
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [endpoint]);

	const updateStatus = async (id: string, status: string) => {
		try {
			const res = await fetch(endpoint, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ id, status }),
			});
			if (!res.ok) throw new Error("update failed");
			setRows((prev) => prev.map((row) => (row.id === id ? { ...row, status } : row)));
			toast.success("Status updated");
		} catch {
			toast.error("Could not update status");
		}
	};

	return (
		<div className="space-y-4">
			<h1 className="text-2xl font-bold">{title}</h1>
			{loading ? (
				<p className="text-muted-foreground">Loading...</p>
			) : rows.length === 0 ? (
				<p className="text-muted-foreground">No records yet.</p>
			) : (
				<div className="overflow-x-auto rounded-lg border">
					<table className="w-full text-sm">
						<thead className="bg-muted/50 text-left">
							<tr>
								{columns.map((col) => (
									<th key={col.key} className="px-3 py-2 font-medium">
										{col.label}
									</th>
								))}
								<th className="px-3 py-2 font-medium">Status</th>
								<th className="px-3 py-2 font-medium">Received</th>
							</tr>
						</thead>
						<tbody>
							{rows.map((row) => (
								<tr key={row.id} className="border-t align-top">
									{columns.map((col) => (
										<td key={col.key} className="px-3 py-2 max-w-[16rem] whitespace-pre-wrap">
											{String(row[col.key] ?? "")}
										</td>
									))}
									<td className="px-3 py-2">
										<select
											className="border rounded px-2 py-1 bg-background"
											value={String(row.status || "new")}
											onChange={(e) => updateStatus(row.id, e.target.value)}
										>
											{STATUS_OPTIONS.map((status) => (
												<option key={status} value={status}>
													{status}
												</option>
											))}
										</select>
									</td>
									<td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
										{row.createdAt ? new Date(String(row.createdAt)).toLocaleString() : ""}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
