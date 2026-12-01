"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useSession } from "next-auth/react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
	CheckCircle2,
	ExternalLink,
	Hotel,
	KeyRound,
	CreditCard,
	ListChecks,
	AlertTriangle,
} from "lucide-react";

/** Format YYYY-MM-DD in local time */
function ymd(d: Date) {
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${y}-${m}-${day}`;
}

function buildHotelSearchHref(opts: {
	location: string;
	locationCode: string;
	rooms?: number;
	adults?: number;
	children?: number;
	hotelCode?: string;
	nights?: number;
	offsetDays?: number;
}) {
	const start = new Date();
	start.setDate(start.getDate() + (opts.offsetDays ?? 14));
	const end = new Date(start);
	end.setDate(end.getDate() + (opts.nights ?? 1));
	const params = new URLSearchParams({
		location: opts.location,
		locationCode: opts.locationCode,
		checkIn: ymd(start),
		checkOut: ymd(end),
		rooms: String(opts.rooms ?? 1),
		adults: String(opts.adults ?? 1),
		children: String(opts.children ?? 0),
		tboOnly: "1",
		uat: "1",
	});
	if (opts.hotelCode) params.set("hotelCode", opts.hotelCode);
	return `/travel-portal/hotel-search?${params.toString()}`;
}

type CheckItem = {
	sno: number | string;
	category: string;
	title: string;
	href?: string;
	note?: string;
};

export default function TboHotelUatPortalPage() {
	const { data: session, status } = useSession();

	const scenarios = useMemo(
		() => [
			{
				label: "Domestic city search — New Delhi (1 Adult)",
				href: buildHotelSearchHref({
					location: "New Delhi / Delhi",
					locationCode: "130443",
					adults: 1,
				}),
			},
			{
				label: "Domestic — 2 Adults + 2 Children",
				href: buildHotelSearchHref({
					location: "New Delhi / Delhi",
					locationCode: "130443",
					adults: 2,
					children: 2,
				}),
			},
			{
				label: "Domestic — 2 Rooms (1 Adult each)",
				href: buildHotelSearchHref({
					location: "New Delhi / Delhi",
					locationCode: "130443",
					rooms: 2,
					adults: 2,
				}),
			},
			{
				label: "International — try city search (GuestNationality IN)",
				href: "/travel-portal/hotel-search?tboOnly=1&uat=1&rooms=1&adults=1",
				note: "Search an international city from the location box; nationality stays IN for TBO India",
			},
			{
				label: "RSP sample hotel codes (B2C staging) — search then filter",
				href: buildHotelSearchHref({
					location: "New Delhi / Delhi",
					locationCode: "130443",
					adults: 1,
				}),
				note: "Sample RSP HotelCodes from sheet: 1000084, 1000027, 1000089, … (use when returned by TBO)",
			},
			{
				label: "Supplements sample — try HotelCode 1376565 via city search",
				href: buildHotelSearchHref({
					location: "New Delhi / Delhi",
					locationCode: "130443",
					hotelCode: "1376565",
				}),
				note: "Sheet sample codes: 1376565,1345318,1345320,…",
			},
			{
				label: "Published fare sample — 1088049 Hotel Crestwood (Kolkata)",
				href: buildHotelSearchHref({
					location: "Kolkata/Calcutta",
					locationCode: "113128",
					hotelCode: "1088049",
				}),
			},
		],
		[],
	);

	const checklist: CheckItem[] = [
		{
			sno: 0,
			category: "Search",
			title: "Parallel search (≤100 HotelCodes per RQ)",
			href: scenarios[0].href,
		},
		{
			sno: "1–3",
			category: "Search",
			title: "Pax limits: max 6 rooms / 8 adults / 4 children per room",
			note: "UI counters are capped; try exceeding via +/- controls",
		},
		{
			sno: 4,
			category: "Search",
			title: "Child age 1–17",
			note: "Children ages collected on search / echoed on Book",
		},
		{
			sno: 5,
			category: "Search",
			title: "City + hotel-code search",
			href: scenarios[4].href,
		},
			{
				sno: "6–7",
				category: "Search",
				title: "Nationality (IN for international) + INR currency",
				href: "/travel-portal/hotel-search?tboOnly=1&uat=1&rooms=1&adults=1",
			},
			{
				sno: "8–15",
				category: "Search",
				title:
					"Filters, full feed, rooms, TotalFare, room name, inclusions, cancel policy (UTC)",
				href: buildHotelSearchHref({
					location: "New Delhi / Delhi",
					locationCode: "130443",
					adults: 1,
				}),
			},
			{
				sno: "16–24",
				category: "PreBook",
				title:
					"TotalFare, RSP, promotions, supplements, inclusions, meal, cancel, RateConditions, amenities",
				href: buildHotelSearchHref({
					location: "New Delhi / Delhi",
					locationCode: "130443",
					adults: 1,
				}),
			},
		{
			sno: "25–34",
			category: "Book",
			title:
				"Titles Mr/Ms/Mrs, child ages, nationality, name validation, NetAmount vs TotalFare, voucher, PAN",
		},
		{
			sno: "35–37",
			category: "Hold",
			title: "Hold / GenerateVoucher / LCD — optional (In-house, not Tech House)",
			note: "Not mandatory for Dharmlok In-house go-live",
		},
		{
			sno: "38–39",
			category: "BookingDetail",
			title: "GetBookingDetail after ~120s + voucher field checks",
		},
		{
			sno: 40,
			category: "Cancel",
			title: "Portal cancellation (SendChangeRequest)",
			href: "/travel-portal/my-trips",
		},
	];

	const signInHref = `/auth/signin?callbackUrl=${encodeURIComponent(
		"/travel-portal/tbo-hotel-uat",
	)}`;

	return (
		<div className="min-h-screen bg-gradient-to-b from-amber-50/80 via-white to-orange-50/40">
			<div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
				<div className="mb-8 space-y-3">
					<Badge className="bg-orange-600 hover:bg-orange-600">
						TBO Hotel · Portal Verification UAT
					</Badge>
					<h1 className="text-3xl font-semibold tracking-tight text-gray-900 sm:text-4xl">
						Dharmlok Hotel Portal — TBO UAT
					</h1>
					<p className="max-w-3xl text-sm leading-relaxed text-gray-600 sm:text-base">
						Entry page for TBO portal verification (Excel · Portal Verification
						sheet). Use TBO-only hotel search links below to create test
						bookings and verify Search → PreBook → Book → BookingDetail → Cancel.
					</p>
				</div>

				<div className="mb-8 grid gap-4 md:grid-cols-3">
					<Card className="border-orange-100 shadow-sm">
						<CardHeader className="pb-2">
							<CardTitle className="flex items-center gap-2 text-base">
								<ExternalLink className="h-4 w-4 text-orange-600" />
								UI URL
							</CardTitle>
						</CardHeader>
						<CardContent className="space-y-2 text-sm text-gray-700">
							<p className="break-all font-medium text-gray-900">
								https://dev.dharmlok.com/travel-portal/tbo-hotel-uat
							</p>
							<p className="text-xs text-gray-500">
								Hotel search (TBO only):{" "}
								<span className="break-all">
									/travel-portal/hotel-search?tboOnly=1
								</span>
							</p>
						</CardContent>
					</Card>

					<Card className="border-orange-100 shadow-sm">
						<CardHeader className="pb-2">
							<CardTitle className="flex items-center gap-2 text-base">
								<KeyRound className="h-4 w-4 text-orange-600" />
								Test credentials
							</CardTitle>
						</CardHeader>
						<CardContent className="space-y-1 text-sm text-gray-700">
							<p>
								<span className="text-gray-500">Email:</span>{" "}
								<span className="font-medium">tbo.uat@dharmlok.com</span>
							</p>
							<p>
								<span className="text-gray-500">Password:</span>{" "}
								<span className="font-medium">TboUat@2026</span>
							</p>
							{status === "authenticated" ? (
								<p className="flex items-center gap-1 text-xs text-green-700">
									<CheckCircle2 className="h-3.5 w-3.5" />
									Signed in as {session?.user?.email || session?.user?.name}
								</p>
							) : (
								<Button asChild size="sm" className="mt-2 bg-orange-600 hover:bg-orange-700">
									<Link href={signInHref}>Sign in</Link>
								</Button>
							)}
						</CardContent>
					</Card>

					<Card className="border-orange-100 shadow-sm">
						<CardHeader className="pb-2">
							<CardTitle className="flex items-center gap-2 text-base">
								<CreditCard className="h-4 w-4 text-orange-600" />
								Payment
							</CardTitle>
						</CardHeader>
						<CardContent className="space-y-1 text-sm text-gray-700">
							<p className="font-medium text-gray-900">
								Agency Limit (no end-customer PG)
							</p>
							<p className="text-xs text-gray-500">
								PreBook / Book use <code className="rounded bg-gray-100 px-1">PaymentType=Limit</code>.
								No online payment gateway step for TBO hotel UAT bookings.
							</p>
						</CardContent>
					</Card>
				</div>

				<Card className="mb-8 border-amber-200 bg-amber-50/60 shadow-sm">
					<CardContent className="flex gap-3 pt-6 text-sm text-amber-950">
						<AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
						<div className="space-y-1">
							<p className="font-medium">Verification notes</p>
							<ul className="list-disc space-y-1 pl-4 text-xs sm:text-sm">
								<li>
									All scenario links force <strong>TBO-only</strong> inventory
									(TripJack hidden).
								</li>
								<li>
									International searches use <strong>GuestNationality=IN</strong>{" "}
									(TBO India). PAN may be required on Book.
								</li>
								<li>
									Hold is <strong>not mandatory</strong> (In-house Agent, not Tech
									House). Default flow is vouchered booking.
								</li>
								<li>
									Corporate booking is disabled for this agency.
								</li>
							</ul>
						</div>
					</CardContent>
				</Card>

				<section className="mb-8">
					<div className="mb-4 flex items-center gap-2">
						<Hotel className="h-5 w-5 text-orange-600" />
						<h2 className="text-xl font-semibold text-gray-900">
							Quick test scenarios
						</h2>
					</div>
					<div className="grid gap-3 sm:grid-cols-2">
						{scenarios.map((s) => (
							<a
								key={s.label}
								href={s.href}
								className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm transition hover:border-orange-300 hover:shadow-md"
							>
								<p className="text-sm font-medium text-gray-900">{s.label}</p>
								{s.note ? (
									<p className="mt-1 text-xs text-gray-500">{s.note}</p>
								) : null}
								<p className="mt-2 text-xs text-orange-700">Open search →</p>
							</a>
						))}
					</div>
				</section>

				<section>
					<div className="mb-4 flex items-center gap-2">
						<ListChecks className="h-5 w-5 text-orange-600" />
						<h2 className="text-xl font-semibold text-gray-900">
							Portal Verification checklist
						</h2>
					</div>
					<div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
						<ul className="divide-y divide-gray-100">
							{checklist.map((item) => (
								<li
									key={`${item.category}-${item.sno}`}
									className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
								>
									<div className="min-w-0">
										<div className="mb-1 flex flex-wrap items-center gap-2">
											<Badge variant="outline" className="text-[10px]">
												{item.category}
											</Badge>
											<span className="text-[10px] text-gray-400">
												#{item.sno}
											</span>
										</div>
										<p className="text-sm text-gray-800">{item.title}</p>
										{item.note ? (
											<p className="mt-0.5 text-xs text-gray-500">{item.note}</p>
										) : null}
									</div>
									{item.href ? (
										<Button asChild variant="outline" size="sm" className="shrink-0">
											<a href={item.href}>Open</a>
										</Button>
									) : null}
								</li>
							))}
						</ul>
					</div>
				</section>

				<p className="mt-8 text-center text-xs text-gray-400">
					Dharmlok Travel Portal · TBO Hotel Portal Verification UAT ·{" "}
					{new Date().toISOString().slice(0, 10)}
				</p>
			</div>
		</div>
	);
}
