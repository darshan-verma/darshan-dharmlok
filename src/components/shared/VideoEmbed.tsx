"use client";

import {
	getYouTubeEmbedUrl,
	getYouTubeThumbnailUrl,
	isYouTubeUrl,
} from "@/lib/youtube";

interface VideoEmbedProps {
	url: string;
	className?: string;
	autoPlay?: boolean;
	title?: string;
	/** When false, show thumbnail + play affordance for YouTube instead of iframe. */
	active?: boolean;
	onActivate?: () => void;
}

export function VideoEmbed({
	url,
	className = "w-full h-full object-contain",
	autoPlay = false,
	title = "Video",
	active = true,
	onActivate,
}: VideoEmbedProps) {
	if (isYouTubeUrl(url)) {
		const embedUrl = getYouTubeEmbedUrl(url, { autoplay: autoPlay && active });
		const thumbnail = getYouTubeThumbnailUrl(url);

		if (!active) {
			return (
				<button
					type="button"
					onClick={onActivate}
					className={`relative block overflow-hidden bg-gray-900 ${className}`}
					aria-label={`Play ${title}`}
				>
					{/* eslint-disable-next-line @next/next/no-img-element */}
					<img
						src={thumbnail}
						alt={title}
						className="absolute inset-0 h-full w-full object-cover"
					/>
					<span className="absolute inset-0 bg-black/30" />
				</button>
			);
		}

		return (
			<iframe
				src={embedUrl}
				title={title}
				className={className}
				allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
				allowFullScreen
			/>
		);
	}

	if (!active) {
		return (
			<button
				type="button"
				onClick={onActivate}
				className={`relative block overflow-hidden bg-gray-900 ${className}`}
				aria-label={`Play ${title}`}
			>
				<video
					src={url}
					className="absolute inset-0 h-full w-full object-cover"
					preload="metadata"
					muted
				/>
			</button>
		);
	}

	return (
		<video
			src={url}
			controls
			autoPlay={autoPlay}
			className={className}
			preload="metadata"
		/>
	);
}
