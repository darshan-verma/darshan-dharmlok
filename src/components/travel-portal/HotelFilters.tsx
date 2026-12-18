"use client";

import React, { useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { RotateCcw, Search, Star } from "lucide-react";
import { formatTravelPriceInr } from "@/lib/formatTravelPrice";

export interface FilterState {
	priceRange: [number, number];
	starRatings: number[];
	mealTypes: string[];
	refundable: boolean;
	/** Case-insensitive hotel name / location search within current results */
	searchQuery: string;
}

interface HotelFiltersProps {
	filters: FilterState;
	onFilterChange: (filters: FilterState) => void;
	priceRange?: {
		min: number;
		max: number;
	};
}

const MEAL_OPTIONS = [
	{ value: "Room_Only", label: "Room Only" },
	{ value: "Breakfast", label: "Breakfast Included" },
	{ value: "HalfBoard", label: "Half Board" },
	{ value: "FullBoard", label: "Full Board" },
	{ value: "AllInclusive", label: "All Inclusive" },
] as const;

const STAR_CLASS_OPTIONS = [5, 4, 3, 2, 1] as const;

function FilterSection({
	title,
	hint,
	children,
}: {
	title: string;
	hint?: string;
	children: React.ReactNode;
}) {
	return (
		<section className="border-b border-slate-100 pb-5 last:border-b-0 last:pb-0">
			<div className="mb-3">
				<h3 className="text-sm font-semibold tracking-wide text-slate-800">
					{title}
				</h3>
				{hint ? (
					<p className="mt-0.5 text-xs text-slate-500">{hint}</p>
				) : null}
			</div>
			{children}
		</section>
	);
}

export default function HotelFilters({
	filters,
	onFilterChange,
	priceRange = { min: 0, max: 50000 },
}: HotelFiltersProps) {
	const [localFilters, setLocalFilters] = useState<FilterState>(filters);

	useEffect(() => {
		setLocalFilters(filters);
	}, [filters]);

	const commit = (next: FilterState) => {
		setLocalFilters(next);
		onFilterChange(next);
	};

	const handlePriceChange = (value: number[]) => {
		commit({
			...localFilters,
			priceRange: [value[0], value[1]] as [number, number],
		});
	};

	const handleStarRatingToggle = (rating: number) => {
		const starRatings = localFilters.starRatings.includes(rating)
			? localFilters.starRatings.filter((r) => r !== rating)
			: [...localFilters.starRatings, rating];
		commit({ ...localFilters, starRatings });
	};

	const handleMealTypeToggle = (mealType: string) => {
		const mealTypes = localFilters.mealTypes.includes(mealType)
			? localFilters.mealTypes.filter((m) => m !== mealType)
			: [...localFilters.mealTypes, mealType];
		commit({ ...localFilters, mealTypes });
	};

	const handleRefundableToggle = () => {
		commit({ ...localFilters, refundable: !localFilters.refundable });
	};

	const handleSearchChange = (value: string) => {
		commit({ ...localFilters, searchQuery: value });
	};

	const resetFilters = () => {
		commit({
			priceRange: [priceRange.min, priceRange.max],
			starRatings: [],
			mealTypes: [],
			refundable: false,
			searchQuery: "",
		});
	};

	const activeCount =
		(localFilters.searchQuery.trim() ? 1 : 0) +
		(localFilters.starRatings.length > 0 ? 1 : 0) +
		(localFilters.mealTypes.length > 0 ? 1 : 0) +
		(localFilters.refundable ? 1 : 0) +
		(localFilters.priceRange[0] > priceRange.min ||
		localFilters.priceRange[1] < priceRange.max
			? 1
			: 0);

	return (
		<aside className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
			<div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-amber-50/40 px-4 py-3.5">
				<div>
					<h2 className="text-base font-semibold text-slate-900">Filters</h2>
					<p className="text-xs text-slate-500">
						{activeCount > 0
							? `${activeCount} active filter${activeCount === 1 ? "" : "s"}`
							: "Refine your hotel results"}
					</p>
				</div>
				<Button
					variant="ghost"
					size="sm"
					onClick={resetFilters}
					className="h-8 gap-1.5 px-2 text-xs text-slate-600 hover:bg-orange-50 hover:text-orange-600"
				>
					<RotateCcw className="h-3.5 w-3.5" />
					Reset
				</Button>
			</div>

			<div className="space-y-5 p-4">
				{/* Search within results */}
				<FilterSection title="Search hotels">
					<div className="relative">
						<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
						<Input
							value={localFilters.searchQuery}
							onChange={(e) => handleSearchChange(e.target.value)}
							placeholder="Hotel name or area"
							className="h-10 rounded-xl border-slate-200 bg-slate-50/70 pl-9 shadow-none focus-visible:ring-orange-500/30"
							aria-label="Search hotels by name"
						/>
					</div>
				</FilterSection>

				{/* Price Range Filter */}
				<FilterSection title="Price range">
					<div className="space-y-4 px-0.5">
						<Slider
							value={[localFilters.priceRange[0], localFilters.priceRange[1]]}
							onValueChange={handlePriceChange}
							min={priceRange.min}
							max={priceRange.max}
							step={500}
							className="w-full"
						/>
						<div className="flex items-center justify-between gap-2">
							<span className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs font-medium tabular-nums text-slate-700 ring-1 ring-slate-200/80">
								₹ {formatTravelPriceInr(localFilters.priceRange[0])}
							</span>
							<span className="text-[10px] uppercase tracking-wider text-slate-400">
								to
							</span>
							<span className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs font-medium tabular-nums text-slate-700 ring-1 ring-slate-200/80">
								₹ {formatTravelPriceInr(localFilters.priceRange[1])}
								{localFilters.priceRange[1] >= priceRange.max ? "+" : ""}
							</span>
						</div>
					</div>
				</FilterSection>

				{/* Hotel star class (property rating, not guest reviews) */}
				<FilterSection
					title="Hotel star class"
					hint="Official property rating (not guest reviews)"
				>
					<div className="space-y-1">
						{STAR_CLASS_OPTIONS.map((rating) => {
							const checked = localFilters.starRatings.includes(rating);
							return (
								<label
									key={rating}
									htmlFor={`star-${rating}`}
									className={`flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
										checked
											? "bg-amber-50 ring-1 ring-amber-200/80"
											: "hover:bg-slate-50"
									}`}
								>
									<Checkbox
										id={`star-${rating}`}
										checked={checked}
										onCheckedChange={() => handleStarRatingToggle(rating)}
										className="border-slate-300 data-[state=checked]:border-amber-600 data-[state=checked]:bg-amber-600"
									/>
									<span className="flex min-w-0 flex-1 items-center justify-between gap-2">
										<span className="text-sm font-medium text-slate-800">
											{rating} Star
										</span>
										<span className="flex items-center gap-0.5" aria-hidden>
											{Array.from({ length: rating }).map((_, i) => (
												<Star
													key={i}
													className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
												/>
											))}
										</span>
									</span>
								</label>
							);
						})}
					</div>
				</FilterSection>

				{/* Meal Type Filter */}
				<FilterSection title="Meal type">
					<div className="space-y-1">
						{MEAL_OPTIONS.map((meal) => {
							const checked = localFilters.mealTypes.includes(meal.value);
							return (
								<label
									key={meal.value}
									htmlFor={`meal-${meal.value}`}
									className={`flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
										checked
											? "bg-sky-50 ring-1 ring-sky-200/70"
											: "hover:bg-slate-50"
									}`}
								>
									<Checkbox
										id={`meal-${meal.value}`}
										checked={checked}
										onCheckedChange={() => handleMealTypeToggle(meal.value)}
										className="border-slate-300 data-[state=checked]:border-sky-600 data-[state=checked]:bg-sky-600"
									/>
									<span className="text-sm text-slate-700">{meal.label}</span>
								</label>
							);
						})}
					</div>
				</FilterSection>

				{/* Cancellation Policy Filter */}
				<FilterSection title="Cancellation">
					<label
						htmlFor="refundable"
						className={`flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 transition-colors ${
							localFilters.refundable
								? "bg-emerald-50 ring-1 ring-emerald-200/80"
								: "hover:bg-slate-50"
						}`}
					>
						<Checkbox
							id="refundable"
							checked={localFilters.refundable}
							onCheckedChange={handleRefundableToggle}
							className="border-slate-300 data-[state=checked]:border-emerald-600 data-[state=checked]:bg-emerald-600"
						/>
						<span className="text-sm text-slate-700">Free cancellation</span>
					</label>
				</FilterSection>
			</div>
		</aside>
	);
}
