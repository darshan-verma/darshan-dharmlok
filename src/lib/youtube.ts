/** Extract a YouTube video ID from watch / share / embed URLs. */
export function getYouTubeVideoId(url: string): string | null {
	try {
		const normalizedUrl = url.trim();
		if (!normalizedUrl) return null;
		const parsedUrl = new URL(normalizedUrl);
		const host = parsedUrl.hostname.toLowerCase();

		if (host.includes("youtu.be")) {
			const id = parsedUrl.pathname.split("/").filter(Boolean)[0] ?? "";
			return id || null;
		}

		if (host.includes("youtube.com") || host.includes("youtube-nocookie.com")) {
			if (parsedUrl.pathname.startsWith("/watch")) {
				return parsedUrl.searchParams.get("v");
			}
			const parts = parsedUrl.pathname.split("/").filter(Boolean);
			const embedIndex = parts.indexOf("embed");
			if (embedIndex !== -1 && parts[embedIndex + 1]) {
				return parts[embedIndex + 1];
			}
			const shortsIndex = parts.indexOf("shorts");
			if (shortsIndex !== -1 && parts[shortsIndex + 1]) {
				return parts[shortsIndex + 1];
			}
			if (parts.length > 0) {
				return parts[parts.length - 1];
			}
		}

		return null;
	} catch {
		return null;
	}
}

export function isYouTubeUrl(url: string): boolean {
	return Boolean(getYouTubeVideoId(url));
}

export function getYouTubeEmbedUrl(
	urlOrId: string,
	opts?: { autoplay?: boolean }
): string {
	const id = getYouTubeVideoId(urlOrId) || urlOrId.trim();
	if (!id) return "";
	const params = new URLSearchParams({
		controls: "1",
		rel: "0",
		modestbranding: "1",
	});
	if (opts?.autoplay) params.set("autoplay", "1");
	return `https://www.youtube.com/embed/${id}?${params.toString()}`;
}

export function getYouTubeThumbnailUrl(urlOrId: string): string {
	const id = getYouTubeVideoId(urlOrId) || urlOrId.trim();
	return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : "";
}
