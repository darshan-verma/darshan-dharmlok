"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import BalvidhyaTable, {
	Balvidhya,
	type BalvidhyaListFilters,
} from "../components/balvidhya/BalvidhyaTable";
import BalvidhyaForm, {
	BalvidhyaSubmitData,
} from "../components/balvidhya/BalvidhyaForm";
import Pagination from "../components/Pagination/Pagination";
import { usePagination } from "../hooks/usePagination";
import { resolveReligiousCategories } from "@/lib/religious-categories";

interface BalvidhyaData {
	id: string;
	name?: string;
	description?: string;
	type?: string;
	category?: string;
	religiousCategories?: string[];
	status?: string;
	trending?: boolean;
	thumbnailUrl?: string;
	dateAdded?: string | Date;
	createdAt?: string | Date;
	updatedAt?: string | Date;
}

interface ApiErrorResponse {
	details?: Record<string, unknown> | string[];
	message?: string;
}

const DEFAULT_FILTERS: BalvidhyaListFilters = {
	search: "",
	religiousFilter: "all",
	typeFilter: "all",
	categoryFilter: "all",
	statusFilter: "all",
	trendingFilter: "all",
};

export default function BalvidhyaPage() {
	const router = useRouter();
	const [pagination, handlePageChange, updatePagination] = usePagination(1, 12);
	const [balvidhyas, setBalvidhyas] = useState<Balvidhya[]>([]);
	const [loading, setLoading] = useState(true);
	const [isFormOpen, setIsFormOpen] = useState(false);
	const [currentBalvidhya, setCurrentBalvidhya] =
		useState<Partial<Balvidhya> | null>(null);
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
	const [balvidhyaToDelete, setBalvidhyaToDelete] = useState<{
		id: string;
		name: string;
	} | null>(null);
	const [filters, setFilters] = useState<BalvidhyaListFilters>(DEFAULT_FILTERS);
	const [debouncedSearch, setDebouncedSearch] = useState("");

	useEffect(() => {
		const timer = window.setTimeout(() => {
			setDebouncedSearch(filters.search.trim());
		}, 300);
		return () => window.clearTimeout(timer);
	}, [filters.search]);

	useEffect(() => {
		if (pagination.currentPage !== 1) {
			handlePageChange(1);
		}
		// Reset page when server-side search term changes
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [debouncedSearch]);

	const handleFiltersChange = useCallback(
		(next: Partial<BalvidhyaListFilters>) => {
			setFilters((prev) => ({ ...prev, ...next }));
			// Reset to first page whenever filters change
			if (pagination.currentPage !== 1) {
				handlePageChange(1);
			}
		},
		[handlePageChange, pagination.currentPage]
	);

	const fetchBalvidhyas = useCallback(async () => {
		setLoading(true);
		try {
			const params = new URLSearchParams({
				page: String(pagination.currentPage),
				limit: String(pagination.itemsPerPage),
			});
			if (debouncedSearch) params.set("search", debouncedSearch);
			if (filters.religiousFilter !== "all") {
				params.set("religiousCategory", filters.religiousFilter);
			}
			if (filters.typeFilter !== "all") params.set("type", filters.typeFilter);
			if (filters.categoryFilter !== "all") {
				params.set("category", filters.categoryFilter);
			}
			if (filters.statusFilter !== "all") {
				params.set("status", filters.statusFilter);
			}
			if (filters.trendingFilter !== "all") {
				params.set("trending", filters.trendingFilter);
			}

			const response = await fetch(`/api/balvidhya?${params.toString()}`);

			if (!response.ok) {
				const errorData = await response.json().catch(() => ({}));
				throw new Error(errorData.error || `API error: ${response.status}`);
			}

			const data = await response.json();

			const mappedBalvidhyas = (data.content as BalvidhyaData[]).map(
				(item) => ({
					id: item.id,
					name: item.name || "",
					description: item.description || "",
					type: item.type || "",
					category: item.category || "",
					religiousCategories: resolveReligiousCategories(item),
					status: item.status || "Draft",
					trending: item.trending || false,
					thumbnailUrl: item.thumbnailUrl || "",
					dateAdded: item.dateAdded || item.createdAt || new Date(),
					createdAt: item.createdAt,
					updatedAt: item.updatedAt,
				})
			);

			setBalvidhyas(mappedBalvidhyas);
			updatePagination(data.total, data.pagination.totalPages);
		} catch {
			toast.error("Failed to load Balvidhya content");
		} finally {
			setLoading(false);
		}
		// updatePagination is stable enough for this page; omit to avoid refetch loops
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		pagination.currentPage,
		pagination.itemsPerPage,
		debouncedSearch,
		filters.religiousFilter,
		filters.typeFilter,
		filters.categoryFilter,
		filters.statusFilter,
		filters.trendingFilter,
	]);

	useEffect(() => {
		void fetchBalvidhyas();
	}, [fetchBalvidhyas]);

	const handleAddBalvidhya = () => {
		setCurrentBalvidhya(null);
		setIsFormOpen(true);
	};

	const handleEditBalvidhya = (balvidhya: Balvidhya) => {
		setCurrentBalvidhya(balvidhya);
		setIsFormOpen(true);
	};

	const handleDeleteBalvidhya = (id: string, name: string) => {
		setBalvidhyaToDelete({ id, name });
		setIsDeleteDialogOpen(true);
	};

	const confirmDelete = async () => {
		if (!balvidhyaToDelete) return;
		const loadingToastId = toast.loading(
			`Deleting ${balvidhyaToDelete.name}...`
		);
		try {
			const response = await fetch(`/api/balvidhya/${balvidhyaToDelete.id}`, {
				method: "DELETE",
			});

			if (!response.ok) {
				const errorData = await response.json().catch(() => ({}));
				throw new Error(errorData.error || `API error: ${response.status}`);
			}

			toast.dismiss(loadingToastId);
			toast.success(`${balvidhyaToDelete.name} has been deleted`);
			void fetchBalvidhyas();
		} catch {
			toast.error("Failed to delete content");
		} finally {
			setIsDeleteDialogOpen(false);
			setBalvidhyaToDelete(null);
		}
	};

	const handleUpdateStatus = async (id: string, newStatus: string) => {
		const originalBalvidhyas = [...balvidhyas];
		setBalvidhyas(
			balvidhyas.map((b) => (b.id === id ? { ...b, status: newStatus } : b))
		);
		const loadingToastId = toast.loading("Updating status...");
		try {
			const response = await fetch(`/api/balvidhya/${id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ status: newStatus }),
			});

			if (!response.ok) {
				const errorData = await response.json().catch(() => ({}));
				throw new Error(errorData.error || `API error: ${response.status}`);
			}
			const updatedItem = await response.json();
			setBalvidhyas(
				originalBalvidhyas.map((b) =>
					b.id === id ? { ...b, ...updatedItem } : b
				)
			);
			toast.dismiss(loadingToastId);
			toast.success("Status updated successfully");
		} catch (error: unknown) {
			setBalvidhyas(originalBalvidhyas);
			toast.dismiss(loadingToastId);
			if (error instanceof Error) {
				toast.error(error.message || "Failed to update status");
			} else {
				toast.error("Failed to update status");
			}
		}
	};

	const handleToggleTrending = async (id: string, currentStatus: boolean) => {
		const originalBalvidhyas = [...balvidhyas];
		setBalvidhyas(
			balvidhyas.map((b) =>
				b.id === id ? { ...b, trending: !currentStatus } : b
			)
		);
		const loadingToastId = toast.loading("Updating trending status...");
		try {
			const response = await fetch(`/api/balvidhya/${id}`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ trending: !currentStatus }),
			});

			if (!response.ok) {
				const errorData = await response.json().catch(() => ({}));
				throw new Error(errorData.error || `API error: ${response.status}`);
			}
			const updatedItem = await response.json();
			setBalvidhyas(
				originalBalvidhyas.map((b) =>
					b.id === id ? { ...b, ...updatedItem } : b
				)
			);
			toast.dismiss(loadingToastId);
			toast.success(
				`Content ${currentStatus ? "removed from" : "marked as"} trending`
			);
		} catch (error: unknown) {
			setBalvidhyas(originalBalvidhyas);
			toast.dismiss(loadingToastId);
			if (error instanceof Error) {
				toast.error(error.message || "Failed to update trending status");
			} else {
				toast.error("Failed to update trending status");
			}
		}
	};

	const handleViewBalvidhya = (balvidhya: Balvidhya) => {
		router.push(`/admin/balvidhya/${balvidhya.id}`);
	};

	const handleFormSubmit = async (balvidhyaData: BalvidhyaSubmitData) => {
		setIsSubmitting(true);
		const loadingToastId = toast.loading(
			currentBalvidhya?.id ? "Updating content..." : "Creating content..."
		);
		try {
			const url = currentBalvidhya?.id
				? `/api/balvidhya/${currentBalvidhya.id}`
				: "/api/balvidhya";

			const method = currentBalvidhya?.id ? "PUT" : "POST";

			const requestData = {
				...balvidhyaData,
				thumbnailUrl:
					balvidhyaData.thumbnailUrl === "" ? null : balvidhyaData.thumbnailUrl,
				videoUrl: balvidhyaData.videoUrl === "" ? null : balvidhyaData.videoUrl,
				bookFile: balvidhyaData.bookFile === "" ? null : balvidhyaData.bookFile,
				videoFile:
					balvidhyaData.videoFile === "" ? null : balvidhyaData.videoFile,
			};

			const response = await fetch(url, {
				method,
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify(requestData),
			});

			if (!response.ok) {
				const errorData = await response
					.json()
					.catch(() => ({ message: "Failed to save content" }));
				throw new Error(
					errorData.error || errorData.message || "Failed to save content"
				);
			}

			toast.dismiss(loadingToastId);
			toast.success(
				currentBalvidhya?.id
					? "Content updated successfully"
					: "Content created successfully"
			);

			setIsFormOpen(false);
			setCurrentBalvidhya(null);
			void fetchBalvidhyas();
		} catch (error: unknown) {
			toast.dismiss(loadingToastId);
			if (typeof error === "object" && error !== null && "details" in error) {
				const err = error as ApiErrorResponse;
				if (Array.isArray(err.details)) {
					err.details.forEach((message) => {
						toast.error(String(message));
					});
				} else if (err.details && typeof err.details === "object") {
					Object.values(err.details).forEach((message) => {
						toast.error(String(message));
					});
				}
			} else if (error instanceof Error) {
				toast.error(error.message || "Failed to save content");
			} else {
				toast.error("Failed to save content");
			}
		} finally {
			setIsSubmitting(false);
		}
	};

	if (loading && balvidhyas.length === 0) {
		return (
			<div className="flex justify-center items-center h-screen">
				<div className="animate-spin rounded-full h-32 w-32 border-b-2 border-gray-900"></div>
			</div>
		);
	}

	return (
		<div className="container mx-auto py-6">
			<div className="flex justify-between items-center mb-6">
				<h1 className="text-2xl font-bold">Balvidhya Content Management</h1>
				<div className="text-sm text-gray-600">
					Total Content: {pagination.totalItems}
				</div>
			</div>

			<BalvidhyaTable
				balvidhyas={balvidhyas}
				filters={filters}
				onFiltersChange={handleFiltersChange}
				totalMatching={pagination.totalItems}
				onAddBalvidhya={handleAddBalvidhya}
				onEditBalvidhya={handleEditBalvidhya}
				onDeleteBalvidhya={handleDeleteBalvidhya}
				onUpdateStatus={handleUpdateStatus}
				onToggleTrending={handleToggleTrending}
				onViewBalvidhya={handleViewBalvidhya}
			/>

			<Pagination
				currentPage={pagination.currentPage}
				totalPages={pagination.totalPages}
				totalItems={pagination.totalItems}
				itemsPerPage={pagination.itemsPerPage}
				pageItemCount={balvidhyas.length}
				onPageChange={handlePageChange}
			/>

			{/* Form Dialog */}
			<Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
				<DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>
							{currentBalvidhya?.id ? "Edit Content" : "Add New Content"}
						</DialogTitle>
					</DialogHeader>
					<BalvidhyaForm
						initialData={currentBalvidhya || undefined}
						onSubmit={handleFormSubmit}
						onCancel={() => {
							setIsFormOpen(false);
							setCurrentBalvidhya(null);
						}}
						isLoading={isSubmitting}
					/>
				</DialogContent>
			</Dialog>

			{/* Delete Confirmation Dialog */}
			<Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
				<DialogContent className="sm:max-w-[425px]">
					<DialogHeader>
						<DialogTitle>Confirm Deletion</DialogTitle>
					</DialogHeader>
					<div className="py-4">
						<p className="text-sm text-gray-600 mb-4">
							Are you sure you want to delete &quot;{balvidhyaToDelete?.name}
							&quot;? This action cannot be undone.
						</p>
						<div className="bg-yellow-50 border border-yellow-200 rounded-md p-3">
							<p className="text-xs text-yellow-800">
								⚠️ This will permanently remove the content and all associated
								data.
							</p>
						</div>
					</div>
					<div className="flex justify-end gap-2">
						<button
							className="px-4 py-2 bg-gray-200 text-gray-800 rounded hover:bg-gray-300 transition-colors"
							onClick={() => {
								setIsDeleteDialogOpen(false);
								setBalvidhyaToDelete(null);
							}}
						>
							Cancel
						</button>
						<button
							className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors"
							onClick={confirmDelete}
						>
							Delete Content
						</button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}
