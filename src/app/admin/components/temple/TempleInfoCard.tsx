"use client";

import {
	Card,
	CardHeader,
	CardTitle,
	CardContent,
	CardFooter,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import Image from "next/image";
import { Plus, Trash2, Video as VideoIcon, Save } from "lucide-react";
import {
	TempleData,
	Faq,
	BlockNoteBlock,
	TravelFieldSetter,
	BlockNoteField,
} from "./types";
import BlockNoteEditor from "@/components/richtext/BlockNoteEditor";
import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import { toast } from "@/lib/toast";
import { useEffect } from "react";
import LocaleTabs from "@/components/admin/LocaleTabs";
import type { ContentLang } from "@/lib/content-lang";
import {
	ADMIN_LOCALE_TAB_FIELDS,
	switchContentLocale,
} from "@/lib/admin-locale-sync";

type Props = {
	editedTemple: TempleData | null;
	isEditing: boolean;
	isSaving: boolean;
	errors: Record<string, string>;
	amenityInput: string;
	setAmenityInput: (val: string) => void;
	amenities: string[];
	setAmenities: (val: string[] | ((prev: string[]) => string[])) => void;
	faqs: Faq[];
	setFaqs: (val: Faq[] | ((prev: Faq[]) => Faq[])) => void;
	imageFiles: string[];
	setImageFiles: (val: string[] | ((prev: string[]) => string[])) => void;
	videoFiles: string[];
	setVideoFiles: (val: string[] | ((prev: string[]) => string[])) => void;
	isUploadingImage: boolean;
	setIsUploadingImage: (val: boolean) => void;
	isUploadingVideo: boolean;
	setIsUploadingVideo: (val: boolean) => void;
	travelByAir: string[];
	setTravelByAir: (val: string[] | ((prev: string[]) => string[])) => void;
	travelByTrain: string[];
	setTravelByTrain: (val: string[] | ((prev: string[]) => string[])) => void;
	travelByBus: string[];
	setTravelByBus: (val: string[] | ((prev: string[]) => string[])) => void;
	travelByRoad: string[];
	setTravelByRoad: (val: string[] | ((prev: string[]) => string[])) => void;
	setEditedTemple: (cb: (prev: TempleData | null) => TempleData | null) => void;
	contentLocale: ContentLang;
	onContentLocaleChange: (locale: ContentLang) => void;
	onSave: () => void;
};

export function TempleInfoCard({
	editedTemple,
	isEditing,
	isSaving,
	amenityInput,
	setAmenityInput,
	amenities,
	setAmenities,
	faqs,
	setFaqs,
	imageFiles,
	setImageFiles,
	videoFiles,
	setVideoFiles,
	isUploadingImage,
	setIsUploadingImage,
	isUploadingVideo,
	setIsUploadingVideo,
	travelByAir,
	setTravelByAir,
	travelByTrain,
	setTravelByTrain,
	travelByBus,
	setTravelByBus,
	travelByRoad,
	setTravelByRoad,
	setEditedTemple,
	contentLocale,
	onContentLocaleChange,
	onSave,
}: Props) {
	// Move useCreateBlockNote hooks to the top level
	const descriptionEditor = useCreateBlockNote();
	const historyEditor = useCreateBlockNote();
	const ritualsEditor = useCreateBlockNote();

	useEffect(() => {
		if (!isEditing && descriptionEditor && editedTemple?.description) {
			try {
				const content = JSON.parse(editedTemple.description);
				descriptionEditor.replaceBlocks(
					descriptionEditor.topLevelBlocks,
					content
				);
			} catch (e) {
				console.error("Failed to parse description for BlockNote", e);
			}
		}
	}, [editedTemple?.description, isEditing, descriptionEditor]);

	useEffect(() => {
		if (!isEditing && historyEditor && editedTemple?.history) {
			try {
				const content = JSON.parse(editedTemple.history);
				historyEditor.replaceBlocks(historyEditor.topLevelBlocks, content);
			} catch (e) {
				console.error("Failed to parse history for BlockNote", e);
			}
		}
	}, [editedTemple?.history, isEditing, historyEditor]);

	useEffect(() => {
		if (!isEditing && ritualsEditor && editedTemple?.rituals) {
			try {
				const content = JSON.parse(editedTemple.rituals);
				ritualsEditor.replaceBlocks(ritualsEditor.topLevelBlocks, content);
			} catch (e) {
				console.error("Failed to parse rituals for BlockNote", e);
			}
		}
	}, [editedTemple?.rituals, isEditing, ritualsEditor]);

	if (!editedTemple) return null;

	// Helper functions
	const extractGoogleMapsSrc = (input?: string) => {
		if (!input) return "";
		const match = input.match(/src=["']([^"']+)["']/);
		if (match && match[1]) return match[1];
		return input.trim();
	};

	function safeBlockNoteHtml(jsonString?: string) {
		try {
			if (!jsonString) return "";
			const blocks: BlockNoteBlock[] = JSON.parse(jsonString);
			if (!Array.isArray(blocks)) return "";
			return blocks
				.map((block) => block.content?.map?.((c) => c.text).join(" ") || "")
				.join("<br/>");
		} catch {
			return "";
		}
	}

	// Amenity handlers
	const handleAddAmenity = () => {
		const val = amenityInput.trim();
		if (!val) return;
		if (amenities.includes(val)) return;
		setAmenities((prev: string[]) => [...prev, val]);
		setAmenityInput("");
	};

	const handleRemoveAmenity = (name: string) => {
		setAmenities((prev) => prev.filter((a) => a !== name));
	};

	// FAQ handlers
	const handleAddFaq = () => {
		setFaqs((prev: Faq[]) => [...prev, { question: "", answer: "" }]);
	};

	const handleRemoveFaq = (idx: number) => {
		setFaqs((prev) => prev.filter((_, i) => i !== idx));
	};

	const handleFaqChange = (
		idx: number,
		field: "question" | "answer",
		value: string
	) => {
		setFaqs((prev) =>
			prev.map((faq, i) => (i === idx ? { ...faq, [field]: value } : faq))
		);
	};

	// Travel field handlers
	const addTravelField = (setter: TravelFieldSetter) => {
		setter((prev) => [...prev, ""]);
	};

	const removeTravelField = (setter: TravelFieldSetter, idx: number) => {
		setter((prev) => prev.filter((_, i) => i !== idx));
	};

	const persistTempleMedia = async (patch: {
		imageFile?: string[];
		videoFile?: string[];
		bannerImage?: string;
		coverImage?: string;
	}) => {
		const response = await fetch(`/api/temple/${editedTemple.id}`, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(patch),
		});
		if (!response.ok) {
			throw new Error("Failed to save temple media");
		}
		return response.json();
	};

	// Image handling — upload to S3 and immediately persist gallery URLs on the temple.
	const handleImageUpload = async (
		event: React.ChangeEvent<HTMLInputElement>
	) => {
		const files = event.target.files;
		if (!files || files.length === 0) return;
		setIsUploadingImage(true);
		const uploaded: string[] = [];
		try {
			for (let i = 0; i < files.length; i++) {
				const file = files[i];
				const formData = new FormData();
				formData.append("file", file);
				formData.append("templeId", editedTemple.id);
				const response = await fetch("/api/upload/temple-image", {
					method: "POST",
					body: formData,
				});
				if (!response.ok) throw new Error("Failed to upload image");
				const { imageUrl } = await response.json();
				uploaded.push(imageUrl);
			}
			const nextFiles = [...imageFiles, ...uploaded];
			setImageFiles(nextFiles);
			await persistTempleMedia({ imageFile: nextFiles });
			toast.success("Image(s) uploaded successfully!");
		} catch {
			toast.error("Failed to upload image(s)");
		} finally {
			setIsUploadingImage(false);
			event.target.value = "";
		}
	};

	const handleRemoveImage = async (url: string) => {
		const nextFiles = imageFiles.filter((img) => img !== url);
		setImageFiles(nextFiles);
		try {
			await persistTempleMedia({ imageFile: nextFiles });
		} catch {
			setImageFiles(imageFiles);
			toast.error("Failed to remove image");
		}
	};

	// Video handling — upload to S3 and immediately persist video URLs on the temple.
	const handleVideoUpload = async (
		event: React.ChangeEvent<HTMLInputElement>
	) => {
		const files = event.target.files;
		if (!files || files.length === 0) return;
		setIsUploadingVideo(true);
		const uploaded: string[] = [];
		try {
			for (let i = 0; i < files.length; i++) {
				const file = files[i];
				const formData = new FormData();
				formData.append("file", file);
				formData.append("templeId", editedTemple.id);
				const response = await fetch("/api/upload/temple-video", {
					method: "POST",
					body: formData,
				});
				if (!response.ok) throw new Error("Failed to upload video");
				const { videoUrl } = await response.json();
				uploaded.push(videoUrl);
			}
			const nextFiles = [...videoFiles, ...uploaded];
			setVideoFiles(nextFiles);
			await persistTempleMedia({ videoFile: nextFiles });
			toast.success("Video(s) uploaded successfully!");
		} catch {
			toast.error("Failed to upload video(s)");
		} finally {
			setIsUploadingVideo(false);
			event.target.value = "";
		}
	};

	const handleRemoveVideo = async (url: string) => {
		const nextFiles = videoFiles.filter((vid) => vid !== url);
		setVideoFiles(nextFiles);
		try {
			await persistTempleMedia({ videoFile: nextFiles });
		} catch {
			setVideoFiles(videoFiles);
			toast.error("Failed to remove video");
		}
	};

	// Banner and Cover Image handling
	const handleBannerImageUpload = async (
		event: React.ChangeEvent<HTMLInputElement>
	) => {
		const file = event.target.files?.[0];
		if (!file) return;
		setIsUploadingImage(true);
		try {
			const formData = new FormData();
			formData.append("file", file);
			formData.append("templeId", editedTemple.id);
			const response = await fetch("/api/upload/temple-image", {
				method: "POST",
				body: formData,
			});
			if (!response.ok) throw new Error("Failed to upload banner image");
			const { imageUrl } = await response.json();
			setEditedTemple((prev) =>
				prev ? { ...prev, bannerImage: imageUrl } : prev
			);
			await persistTempleMedia({ bannerImage: imageUrl });
			toast.success("Banner image uploaded successfully!");
		} catch {
			toast.error("Failed to upload banner image");
		} finally {
			setIsUploadingImage(false);
			event.target.value = "";
		}
	};

	const handleCoverImageUpload = async (
		event: React.ChangeEvent<HTMLInputElement>
	) => {
		const file = event.target.files?.[0];
		if (!file) return;
		setIsUploadingImage(true);
		try {
			const formData = new FormData();
			formData.append("file", file);
			formData.append("templeId", editedTemple.id);
			const response = await fetch("/api/upload/temple-image", {
				method: "POST",
				body: formData,
			});
			if (!response.ok) throw new Error("Failed to upload cover image");
			const { imageUrl } = await response.json();
			setEditedTemple((prev) =>
				prev ? { ...prev, coverImage: imageUrl } : prev
			);
			await persistTempleMedia({ coverImage: imageUrl });
			toast.success("Cover image uploaded successfully!");
		} catch {
			toast.error("Failed to upload cover image");
		} finally {
			setIsUploadingImage(false);
			event.target.value = "";
		}
	};

	// Rich text editor handler
	function handleBlockNoteChange(field: BlockNoteField, val: string): void {
		setEditedTemple((prev) => (prev ? { ...prev, [field]: val } : prev));
	}

	const handleLocaleChange = (next: ContentLang) => {
		setEditedTemple((prev) => {
			if (!prev) return prev;
			const withLocaleFields = {
				...prev,
				amenities,
				travelByAir,
				travelByTrain,
				travelByBus,
				travelByRoad,
			};
			return switchContentLocale(
				withLocaleFields,
				"temple",
				contentLocale,
				next,
				ADMIN_LOCALE_TAB_FIELDS.temple
			);
		});
		onContentLocaleChange(next);
	};

	return (
		<>
			{/* Map Section */}
			<div className="mt-6">
				<Card>
					<CardHeader>
						<CardTitle>Temple Location & Address</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="flex flex-col gap-4 w-full md:w-2/3">
							<div className="space-y-2">
								<Label htmlFor="address">Address</Label>
								<Input
									id="address"
									value={editedTemple.address || ""}
									onChange={(e) =>
										setEditedTemple((prev) =>
											prev ? { ...prev, address: e.target.value } : prev
										)
									}
									placeholder="Enter temple address"
									disabled={!isEditing}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="location">
									Temple Location (Google Maps embed src URL or iframe HTML)
								</Label>
								<Input
									id="location"
									value={editedTemple.location || ""}
									onChange={(e) =>
										setEditedTemple((prev) =>
											prev ? { ...prev, location: e.target.value } : prev
										)
									}
									placeholder="Paste Google Maps embed src URL or iframe HTML"
									disabled={!isEditing}
								/>
								{/* Map Preview */}
								{extractGoogleMapsSrc(editedTemple.location) ? (
									<div className="mt-2 border rounded overflow-hidden">
										<iframe
											src={extractGoogleMapsSrc(editedTemple.location)}
											width="100%"
											height="250"
											style={{ border: 0 }}
											allowFullScreen
											loading="lazy"
										/>
									</div>
								) : null}
							</div>
						</div>
					</CardContent>
				</Card>
			</div>

			{/* Main Temple Info Card */}
			<Card className="mt-6">
				<CardContent className="space-y-6 pt-6">
					{/* Translatable content (English / Hindi tabs) */}
					<Card className="mb-4">
						<CardHeader className="space-y-3">
							<CardTitle>Temple Content</CardTitle>
							{isEditing && (
								<LocaleTabs
									activeLocale={contentLocale}
									onLocaleChange={handleLocaleChange}
									translationStatus={editedTemple?.translationStatus}
								/>
							)}
						</CardHeader>
						<CardContent className="space-y-6">
							<div className="space-y-4">
								<h3 className="text-sm font-semibold text-muted-foreground">
									Temple Information
								</h3>
							<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
								{/* Description Card */}
								<Card>
									<CardHeader>
										<CardTitle>Description</CardTitle>
									</CardHeader>
									<CardContent>
										{isEditing ? (
											<BlockNoteEditor
												key={`description-${contentLocale}`}
												initialContent={editedTemple?.description || ""}
												onChange={(val: string) =>
													handleBlockNoteChange("description", val)
												}
												editable={isEditing}
											/>
										) : (
											<>
												{editedTemple?.description ? (
													<BlockNoteView
														editor={descriptionEditor}
														editable={false}
														theme="light"
														className="p-3"
													/>
												) : (
													<p className="text-muted-foreground italic p-3">
														No biography has been added yet.
													</p>
												)}
											</>
										)}
									</CardContent>
								</Card>

								{/* History Card */}
								<Card>
									<CardHeader>
										<CardTitle>History</CardTitle>
									</CardHeader>
									<CardContent>
										{isEditing ? (
											<BlockNoteEditor
												key={`history-${contentLocale}`}
												initialContent={editedTemple?.history || ""}
												onChange={(val: string) =>
													handleBlockNoteChange("history", val)
												}
												editable={isEditing}
											/>
										) : (
											<>
												{editedTemple?.history ? (
													<BlockNoteView
														editor={historyEditor}
														editable={false}
														theme="light"
														className="p-3"
													/>
												) : (
													<p className="text-muted-foreground italic p-3">
														No biography has been added yet.
													</p>
												)}
											</>
										)}
									</CardContent>
								</Card>

								{/* Additional Info Card */}
								<Card>
									<CardHeader>
										<CardTitle>Additional Info</CardTitle>
									</CardHeader>
									<CardContent>
										{isEditing ? (
											<BlockNoteEditor
												key={`additionalInfo-${contentLocale}`}
												initialContent={editedTemple?.additionalInfo || ""}
												onChange={(val: string) =>
													handleBlockNoteChange("additionalInfo", val)
												}
												editable={isEditing}
											/>
										) : (
											<div
												className="prose prose-sm max-w-none"
												dangerouslySetInnerHTML={{
													__html: safeBlockNoteHtml(
														editedTemple?.additionalInfo
													),
												}}
											/>
										)}
									</CardContent>
								</Card>

								{/* Rituals Card */}
								<Card>
									<CardHeader>
										<CardTitle>Rituals</CardTitle>
									</CardHeader>
									<CardContent>
										{isEditing ? (
											<BlockNoteEditor
												key={`rituals-${contentLocale}`}
												initialContent={editedTemple?.rituals || ""}
												onChange={(val: string) =>
													handleBlockNoteChange("rituals", val)
												}
												editable={isEditing}
											/>
										) : (
											<>
												{editedTemple?.rituals ? (
													<BlockNoteView
														editor={ritualsEditor}
														editable={false}
														theme="light"
														className="p-3"
													/>
												) : (
													<p className="text-muted-foreground italic p-3">
														No biography has been added yet.
													</p>
												)}
											</>
										)}
									</CardContent>
								</Card>
							</div>

							<div className="space-y-2">
								<Label htmlFor="timings">Timings</Label>
								<Input
									id="timings"
									value={editedTemple?.timings || ""}
									onChange={(e) =>
										setEditedTemple((prev) =>
											prev ? { ...prev, timings: e.target.value } : prev
										)
									}
									placeholder="e.g. 6:00 AM - 8:00 PM"
									disabled={!isEditing}
								/>
							</div>
							</div>

							<div className="space-y-4 border-t pt-6">
								<h3 className="text-sm font-semibold text-muted-foreground">
									Best Way of Travel
								</h3>
							<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
								{/* By Air */}
								<div className="space-y-2">
									<Label>Best Way by Air</Label>
									{travelByAir.map((val, idx) => (
										<div key={idx} className="flex gap-2 mb-1">
											<Input
												value={val}
												onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
													setTravelByAir((arr: string[]) =>
														arr.map((v: string, i: number) =>
															i === idx ? e.target.value : v
														)
													)
												}
												placeholder="e.g. Nearest airport, flight info, etc."
												disabled={!isEditing}
											/>
											{isEditing && (
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() => removeTravelField(setTravelByAir, idx)}
												>
													<Trash2 className="h-4 w-4 text-red-500" />
												</Button>
											)}
										</div>
									))}
									{isEditing && (
										<Button
											type="button"
											variant="outline"
											size="sm"
											className="mt-1"
											onClick={() => addTravelField(setTravelByAir)}
										>
											Add Field
										</Button>
									)}
								</div>

								{/* By Train */}
								<div className="space-y-2">
									<Label>Best Way by Train</Label>
									{travelByTrain.map((val, idx) => (
										<div key={idx} className="flex gap-2 mb-1">
											<Input
												value={val}
												onChange={(e) =>
													setTravelByTrain((arr) =>
														arr.map((v, i) => (i === idx ? e.target.value : v))
													)
												}
												placeholder="e.g. Nearest railway station, train info, etc."
												disabled={!isEditing}
											/>
											{isEditing && (
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() =>
														removeTravelField(setTravelByTrain, idx)
													}
												>
													<Trash2 className="h-4 w-4 text-red-500" />
												</Button>
											)}
										</div>
									))}
									{isEditing && (
										<Button
											type="button"
											variant="outline"
											size="sm"
											className="mt-1"
											onClick={() => addTravelField(setTravelByTrain)}
										>
											Add Field
										</Button>
									)}
								</div>

								{/* By Bus */}
								<div className="space-y-2">
									<Label>Best Way by Bus</Label>
									{travelByBus.map((val, idx) => (
										<div key={idx} className="flex gap-2 mb-1">
											<Input
												value={val}
												onChange={(e) =>
													setTravelByBus((arr) =>
														arr.map((v, i) => (i === idx ? e.target.value : v))
													)
												}
												placeholder="e.g. Bus stand, route info, etc."
												disabled={!isEditing}
											/>
											{isEditing && (
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() => removeTravelField(setTravelByBus, idx)}
												>
													<Trash2 className="h-4 w-4 text-red-500" />
												</Button>
											)}
										</div>
									))}
									{isEditing && (
										<Button
											type="button"
											variant="outline"
											size="sm"
											className="mt-1"
											onClick={() => addTravelField(setTravelByBus)}
										>
											Add Field
										</Button>
									)}
								</div>

								{/* By Road */}
								<div className="space-y-2">
									<Label>Best Way by Road</Label>
									{travelByRoad.map((val, idx) => (
										<div key={idx} className="flex gap-2 mb-1">
											<Input
												value={val}
												onChange={(e) =>
													setTravelByRoad((arr) =>
														arr.map((v, i) => (i === idx ? e.target.value : v))
													)
												}
												placeholder="e.g. Highway, driving directions, etc."
												disabled={!isEditing}
											/>
											{isEditing && (
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() =>
														removeTravelField(setTravelByRoad, idx)
													}
												>
													<Trash2 className="h-4 w-4 text-red-500" />
												</Button>
											)}
										</div>
									))}
									{isEditing && (
										<Button
											type="button"
											variant="outline"
											size="sm"
											className="mt-1"
											onClick={() => addTravelField(setTravelByRoad)}
										>
											Add Field
										</Button>
									)}
								</div>
							</div>
							</div>

							<div className="space-y-2 border-t pt-6">
								<Label>Amenities Nearby</Label>
								<div className="flex gap-2">
									<Input
										value={amenityInput}
										onChange={(e) => setAmenityInput(e.target.value)}
										placeholder="Amenity name"
										disabled={!isEditing}
										onKeyDown={(e) => {
											if (e.key === "Enter") {
												e.preventDefault();
												if (isEditing) handleAddAmenity();
											}
										}}
									/>
									<Button
										type="button"
										onClick={handleAddAmenity}
										disabled={!isEditing || !amenityInput.trim()}
									>
										<Plus className="h-4 w-4 mr-1" />
										Add
									</Button>
								</div>
								<div className="flex flex-wrap gap-2 mt-2">
									{amenities.map((a) => (
										<span
											key={a}
											className="inline-flex items-center bg-gray-100 rounded px-2 py-1 text-xs font-medium"
										>
											{a}
											{isEditing && (
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() => handleRemoveAmenity(a)}
													className="ml-1"
												>
													<Trash2 className="h-3 w-3 text-red-500" />
												</Button>
											)}
										</span>
									))}
								</div>
							</div>
						</CardContent>
					</Card>

					{/* FAQs (shared, not localized in tabs) */}
					<Card className="mb-4">
						<CardHeader>
							<CardTitle>FAQs</CardTitle>
						</CardHeader>
						<CardContent className="space-y-4">
							<div className="space-y-2">
								<Label>FAQs</Label>
								{faqs.map((faq, idx) => (
									<div
										key={idx}
										className="flex flex-col md:flex-row gap-2 items-start mb-2"
									>
										<Input
											className="flex-1"
											placeholder="Question"
											value={faq.question}
											onChange={(e) =>
												handleFaqChange(idx, "question", e.target.value)
											}
											disabled={!isEditing}
										/>
										<Input
											className="flex-1"
											placeholder="Answer"
											value={faq.answer}
											onChange={(e) =>
												handleFaqChange(idx, "answer", e.target.value)
											}
											disabled={!isEditing}
										/>
										{isEditing && (
											<Button
												type="button"
												variant="ghost"
												size="icon"
												onClick={() => handleRemoveFaq(idx)}
											>
												<Trash2 className="h-4 w-4 text-red-500" />
											</Button>
										)}
									</div>
								))}
								{isEditing && (
									<Button type="button" onClick={handleAddFaq}>
										<Plus className="h-4 w-4 mr-1" />
										Add FAQ
									</Button>
								)}
							</div>
						</CardContent>
					</Card>

					{/* Images & Videos Card */}
					<Card>
						<CardHeader>
							<CardTitle>Temple Images & Videos</CardTitle>
						</CardHeader>
						<CardContent className="space-y-6">
							{/* Images Section */}
							<div className="space-y-2">
								<Label>Temple Images</Label>
								<div className="flex flex-wrap gap-3">
									{imageFiles.map((img, idx) => (
										<div
											key={img}
											className="relative w-32 h-20 rounded border overflow-hidden flex items-center justify-center bg-muted"
										>
											<Image
												src={img}
												alt={`Temple Image ${idx + 1}`}
												fill
												sizes="128px"
												style={{ objectFit: "cover" }}
												className="object-cover w-full h-full"
											/>
											{isEditing && (
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() => handleRemoveImage(img)}
													className="absolute top-1 right-1 bg-white/80"
												>
													<Trash2 className="h-4 w-4 text-red-500" />
												</Button>
											)}
										</div>
									))}
									{isEditing && (
										<label className="w-32 h-20 flex flex-col items-center justify-center border-2 border-dashed rounded cursor-pointer bg-muted hover:bg-gray-100 transition">
											<Plus className="h-6 w-6 text-gray-400" />
											<span className="text-xs text-gray-500">Add Image</span>
											<input
												type="file"
												accept="image/*"
												multiple
												className="hidden"
												onChange={handleImageUpload}
												disabled={isUploadingImage}
											/>
										</label>
									)}
								</div>
								{isUploadingImage && (
									<p className="text-xs text-blue-600">Uploading image(s)...</p>
								)}
							</div>

							{/* Videos Section */}
							<div className="space-y-2">
								<Label>Temple Videos</Label>
								<div className="flex flex-wrap gap-3">
									{videoFiles.map((vid) => (
										<div
											key={vid}
											className="relative w-40 h-24 rounded border overflow-hidden flex items-center justify-center bg-muted"
										>
											<video
												src={vid}
												controls
												className="object-cover w-full h-full"
											/>
											{isEditing && (
												<Button
													type="button"
													variant="ghost"
													size="icon"
													onClick={() => handleRemoveVideo(vid)}
													className="absolute top-1 right-1 bg-white/80"
												>
													<Trash2 className="h-4 w-4 text-red-500" />
												</Button>
											)}
										</div>
									))}
									{isEditing && (
										<label className="w-40 h-24 flex flex-col items-center justify-center border-2 border-dashed rounded cursor-pointer bg-muted hover:bg-gray-100 transition">
											<VideoIcon className="h-6 w-6 text-gray-400" />
											<span className="text-xs text-gray-500">Add Video</span>
											<input
												type="file"
												accept="video/mp4,video/webm,video/ogg"
												multiple
												className="hidden"
												onChange={handleVideoUpload}
												disabled={isUploadingVideo}
											/>
										</label>
									)}
								</div>
								{isUploadingVideo && (
									<p className="text-xs text-blue-600">Uploading video(s)...</p>
								)}
							</div>
						</CardContent>
					</Card>

					{/* Banner & Cover Images Card */}
					<Card>
						<CardHeader>
							<CardTitle>Banner & Cover Images</CardTitle>
						</CardHeader>
						<CardContent className="space-y-6">
							{/* Banner Image Section */}
							<div className="space-y-2">
								<Label htmlFor="bannerImage">Banner Image</Label>
								{editedTemple.bannerImage && (
									<div className="mt-2 border rounded overflow-hidden max-w-md">
										<Image
											src={editedTemple.bannerImage}
											alt="Banner Image"
											width={400}
											height={200}
											style={{ objectFit: "cover" }}
											className="w-full h-48 object-cover"
										/>
									</div>
								)}
								{isEditing && (
									<Input
										type="file"
										accept="image/*"
										onChange={handleBannerImageUpload}
										disabled={isUploadingImage}
										className="w-full"
									/>
								)}
							</div>

							{/* Cover Image Section */}
							<div className="space-y-2">
								<Label htmlFor="coverImage">Cover Image</Label>
								{editedTemple.coverImage && (
									<div className="mt-2 border rounded overflow-hidden max-w-md">
										<Image
											src={editedTemple.coverImage}
											alt="Cover Image"
											width={400}
											height={200}
											style={{ objectFit: "cover" }}
											className="w-full h-48 object-cover"
										/>
									</div>
								)}
								{isEditing && (
									<Input
										type="file"
										accept="image/*"
										onChange={handleCoverImageUpload}
										disabled={isUploadingImage}
										className="w-full"
									/>
								)}
							</div>
						</CardContent>
					</Card>
				</CardContent>
				{isEditing && (
					<CardFooter>
						<Button onClick={onSave} disabled={isSaving}>
							{isSaving ? (
								<>
									<Save className="h-4 w-4 mr-2 animate-spin" />
									Saving...
								</>
							) : (
								<>
									<Save className="h-4 w-4 mr-2" />
									Save Changes
								</>
							)}
						</Button>
					</CardFooter>
				)}
			</Card>
		</>
	);
}
