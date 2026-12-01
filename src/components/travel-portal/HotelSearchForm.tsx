"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Card } from "@/components/ui/card";
import { Search, Calendar as CalendarIcon, Users } from "lucide-react";
import { format } from "date-fns";
import HotelLocationSelector from "@/app/(frontend)/components/travel-portal/HotelLocationSelector";
import {
	MAX_ADULTS_PER_ROOM,
	MAX_CHILDREN_PER_ROOM,
	MAX_SEARCH_ROOMS,
	buildRoomsWithAges,
	encodePaxLayout,
	type RoomOccupancy,
} from "@/lib/tboHotelSession";

interface City {
	name: string;
	country: string;
	code?: string;
	type?: "country" | "city" | "hotel";
	hotelCode?: string;
	cityCode?: string;
	countryCode?: string;
}

interface HotelSearchFormProps {
	initialValues?: {
		location: string;
		cityCode?: string;
		checkIn: Date;
		checkOut: Date;
		rooms: number;
		adults: number;
		children: number;
		childAges?: number[];
		paxLayout?: string;
	};
	onSearch: (searchData: HotelSearchData) => void;
}

export interface HotelSearchData {
	location: string;
	cityCode?: string;
	/** When set, Search is hotel-based (single TBO HotelCode) instead of full city. */
	hotelCode?: string;
	checkIn: Date;
	checkOut: Date;
	rooms: number;
	adults: number;
	children: number;
	/** One age (1–17) per child, in order; distributed across rooms like adults. */
	childAges?: number[];
	/** Room-wise occupancy, see encodePaxLayout. */
	paxLayout?: string;
}

const DEFAULT_CHILD_AGE = 5;

export default function HotelSearchForm({
	initialValues,
	onSearch,
}: HotelSearchFormProps) {
	const [location, setLocation] = useState<City>({
		name: initialValues?.location || "",
		country: "",
		cityCode: initialValues?.cityCode,
	});

	const [checkIn, setCheckIn] = useState<Date | undefined>(
		initialValues?.checkIn || undefined
	);
	const [checkOut, setCheckOut] = useState<Date | undefined>(
		initialValues?.checkOut || undefined
	);
	const [roomList, setRoomList] = useState<RoomOccupancy[]>(() =>
		buildRoomsWithAges(
			Math.min(MAX_SEARCH_ROOMS, Math.max(1, initialValues?.rooms || 1)),
			Math.max(1, initialValues?.adults || 2),
			Array.from(
				{ length: Math.max(0, initialValues?.children || 0) },
				(_, i) => initialValues?.childAges?.[i] ?? DEFAULT_CHILD_AGE,
			),
			initialValues?.paxLayout,
		).map((r) => ({
			adults: Math.min(MAX_ADULTS_PER_ROOM, r.adults),
			children: Math.min(MAX_CHILDREN_PER_ROOM, r.children),
			childrenAges: r.childrenAges.slice(0, MAX_CHILDREN_PER_ROOM),
		})),
	);
	const rooms = roomList.length;
	const adults = roomList.reduce((s, r) => s + r.adults, 0);
	const children = roomList.reduce((s, r) => s + r.children, 0);

	const updateRoom = (index: number, patch: (room: RoomOccupancy) => RoomOccupancy) =>
		setRoomList((prev) => prev.map((r, i) => (i === index ? patch(r) : r)));

	const setRoomAdults = (index: number, value: number) =>
		updateRoom(index, (r) => ({
			...r,
			adults: Math.min(MAX_ADULTS_PER_ROOM, Math.max(1, value)),
		}));

	const setRoomChildren = (index: number, value: number) =>
		updateRoom(index, (r) => {
			const count = Math.min(MAX_CHILDREN_PER_ROOM, Math.max(0, value));
			return {
				...r,
				children: count,
				childrenAges: Array.from(
					{ length: count },
					(_, i) => r.childrenAges[i] ?? DEFAULT_CHILD_AGE,
				),
			};
		});

	const setChildAge = (index: number, childIndex: number, age: number) =>
		updateRoom(index, (r) => ({
			...r,
			childrenAges: r.childrenAges.map((a, j) => (j === childIndex ? age : a)),
		}));

	const addRoom = () =>
		setRoomList((prev) =>
			prev.length >= MAX_SEARCH_ROOMS
				? prev
				: [...prev, { adults: 1, children: 0, childrenAges: [] }],
		);

	const removeRoom = () =>
		setRoomList((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));

	const handleLocationChange = (selectedLocation: City) => {
		setLocation(selectedLocation);
	};

	const handleSearch = () => {
		if (!location.name || !checkIn || !checkOut) {
			alert("Please fill all required fields");
			return;
		}

		if (!location.cityCode) {
			alert("Please select a city from the suggestions");
			return;
		}

		onSearch({
			location: location.name,
			cityCode: location.cityCode,
			...(location.type === "hotel" && location.hotelCode
				? { hotelCode: location.hotelCode }
				: {}),
			checkIn,
			checkOut,
			rooms,
			adults,
			children,
			childAges: roomList.flatMap((r) => r.childrenAges),
			paxLayout: encodePaxLayout(roomList),
		});
	};

	return (
		<Card className="p-4 bg-white shadow-md">
			<div className="flex flex-col gap-4">
				<div className="grid grid-cols-1 md:grid-cols-6 gap-4 items-end">
					{/* Location Selector */}
					<div className="md:col-span-2">
						<Label
							htmlFor="location"
							className="text-sm font-medium text-gray-700"
						>
							CITY, AREA OR PROPERTY
						</Label>
						<div className="mt-1">
							<HotelLocationSelector
								location={location}
								onLocationChange={handleLocationChange}
								placeholder="City, Property Name Or Location"
							/>
						</div>
					</div>

					{/* Check-in Date */}
					<div>
						<Label
							htmlFor="check-in"
							className="text-sm font-medium text-gray-700"
						>
							CHECK-IN
						</Label>
						<Popover>
							<PopoverTrigger asChild>
								<Button
									variant="outline"
									className="w-full justify-start text-left font-normal mt-1"
								>
									<CalendarIcon className="mr-2 h-4 w-4" />
									{checkIn ? format(checkIn, "EEE, d MMM yyyy") : "Select date"}
								</Button>
							</PopoverTrigger>
							<PopoverContent className="w-auto p-0" align="start">
								<Calendar
									mode="single"
									selected={checkIn}
									onSelect={setCheckIn}
									disabled={(date) => date < new Date()}
									initialFocus
								/>
							</PopoverContent>
						</Popover>
					</div>

					{/* Check-out Date */}
					<div>
						<Label
							htmlFor="check-out"
							className="text-sm font-medium text-gray-700"
						>
							CHECK-OUT
						</Label>
						<Popover>
							<PopoverTrigger asChild>
								<Button
									variant="outline"
									className="w-full justify-start text-left font-normal mt-1"
								>
									<CalendarIcon className="mr-2 h-4 w-4" />
									{checkOut
										? format(checkOut, "EEE, d MMM yyyy")
										: "Select date"}
								</Button>
							</PopoverTrigger>
							<PopoverContent className="w-auto p-0" align="start">
								<Calendar
									mode="single"
									selected={checkOut}
									onSelect={setCheckOut}
									disabled={(date) => date < (checkIn || new Date())}
									initialFocus
								/>
							</PopoverContent>
						</Popover>
					</div>

					{/* Rooms & Guests */}
					<div>
						<Label
							htmlFor="rooms-guests"
							className="text-sm font-medium text-gray-700"
						>
							ROOMS & GUESTS
						</Label>
						<Popover>
							<PopoverTrigger asChild>
								<Button
									variant="outline"
									className="w-full justify-start text-left font-normal mt-1"
								>
									<Users className="mr-2 h-4 w-4" />
									{rooms} Room{rooms > 1 ? "s" : ""}, {adults} Adult
									{adults > 1 ? "s" : ""}
									{children > 0 &&
										`, ${children} Child${children > 1 ? "ren" : ""}`}
								</Button>
							</PopoverTrigger>
							<PopoverContent
								className="w-96 max-h-[70vh] overflow-y-auto"
								align="start"
							>
								<div className="space-y-4">
									<div className="flex items-center justify-between border-b pb-3">
										<div>
											<Label>Rooms</Label>
											<p className="text-xs text-gray-500">
												Max {MAX_SEARCH_ROOMS} rooms
											</p>
										</div>
										<div className="flex items-center gap-2">
											<Button
												variant="outline"
												size="sm"
												onClick={removeRoom}
												disabled={rooms <= 1}
											>
												-
											</Button>
											<span className="w-8 text-center">{rooms}</span>
											<Button
												variant="outline"
												size="sm"
												onClick={addRoom}
												disabled={rooms >= MAX_SEARCH_ROOMS}
											>
												+
											</Button>
										</div>
									</div>
									{roomList.map((room, ri) => (
										<div
											key={ri}
											className="space-y-3 border-b pb-3 last:border-b-0"
										>
											<p className="text-sm font-semibold text-gray-800">
												Room {ri + 1}
											</p>
											<div className="flex items-center justify-between">
												<Label className="font-normal">
													Adults (max {MAX_ADULTS_PER_ROOM})
												</Label>
												<div className="flex items-center gap-2">
													<Button
														variant="outline"
														size="sm"
														aria-label={`Fewer adults in room ${ri + 1}`}
														onClick={() => setRoomAdults(ri, room.adults - 1)}
														disabled={room.adults <= 1}
													>
														-
													</Button>
													<span className="w-8 text-center">{room.adults}</span>
													<Button
														variant="outline"
														size="sm"
														aria-label={`More adults in room ${ri + 1}`}
														onClick={() => setRoomAdults(ri, room.adults + 1)}
														disabled={room.adults >= MAX_ADULTS_PER_ROOM}
													>
														+
													</Button>
												</div>
											</div>
											<div className="flex items-center justify-between">
												<Label className="font-normal">
													Children 1–17 yrs (max {MAX_CHILDREN_PER_ROOM})
												</Label>
												<div className="flex items-center gap-2">
													<Button
														variant="outline"
														size="sm"
														aria-label={`Fewer children in room ${ri + 1}`}
														onClick={() => setRoomChildren(ri, room.children - 1)}
														disabled={room.children <= 0}
													>
														-
													</Button>
													<span className="w-8 text-center">{room.children}</span>
													<Button
														variant="outline"
														size="sm"
														aria-label={`More children in room ${ri + 1}`}
														onClick={() => setRoomChildren(ri, room.children + 1)}
														disabled={room.children >= MAX_CHILDREN_PER_ROOM}
													>
														+
													</Button>
												</div>
											</div>
											{room.children > 0 && (
												<div className="grid grid-cols-2 gap-2">
													{room.childrenAges.map((age, ci) => (
														<label
															key={ci}
															className="flex items-center justify-between gap-2 text-sm"
														>
															<span>Child {ci + 1} age</span>
															<select
																aria-label={`Age of child ${ci + 1} in room ${ri + 1}`}
																className="h-8 rounded-md border border-input bg-white px-2 text-sm"
																value={age}
																onChange={(e) =>
																	setChildAge(ri, ci, parseInt(e.target.value, 10))
																}
															>
																{Array.from({ length: 17 }, (_, i) => i + 1).map((n) => (
																	<option key={n} value={n}>
																		{n} yr
																	</option>
																))}
															</select>
														</label>
													))}
												</div>
											)}
										</div>
									))}
								</div>
							</PopoverContent>
						</Popover>
					</div>

					{/* Search Button */}
					<div>
						<Button
							onClick={handleSearch}
							className="w-full bg-blue-600 hover:bg-blue-700 mt-1"
						>
							<Search className="mr-2 h-4 w-4" />
							SEARCH
						</Button>
					</div>
				</div>
			</div>
		</Card>
	);
}
