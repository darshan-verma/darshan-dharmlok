/**
 * AirIQ REST Authentication
 * POST /generate-token with api_key → Bearer token (expires_in seconds, typically 4h)
 */

import fs from "fs";
import path from "path";
import { promisify } from "util";

const writeFile = promisify(fs.writeFile);
const readFile = promisify(fs.readFile);
const unlink = promisify(fs.unlink);
const mkdir = promisify(fs.mkdir);

interface TokenCache {
	token: string;
	expiresAt: number;
	createdAt: number;
}

const TOKEN_CACHE_DIR = path.join(process.cwd(), ".cache");
const TOKEN_CACHE_FILE = path.join(TOKEN_CACHE_DIR, "airiq-rest-token.json");

let memoryCache: TokenCache | null = null;
let authenticationPromise: Promise<string> | null = null;

const BUFFER_MS = 5 * 60 * 1000; // renew 5 minutes before expiry

export function isAiriqRestEnabled(): boolean {
	return Boolean(
		process.env.AIRIQ_API_KEY?.trim() &&
			(process.env.AIRIQ_REST_API_URL?.trim() ||
				process.env.AIRIQ_API_URL?.includes("airiqtech.com")),
	);
}

export function getAiriqRestBaseUrl(): string {
	const url =
		process.env.AIRIQ_REST_API_URL?.trim() ||
		(process.env.AIRIQ_API_URL?.includes("airiqtech.com")
			? process.env.AIRIQ_API_URL.trim()
			: "");
	if (!url) {
		throw new Error(
			"Missing AIRIQ_REST_API_URL (e.g. https://api-test.airiqtech.com)",
		);
	}
	return url.replace(/\/$/, "");
}

function getApiKey(): string {
	const key = process.env.AIRIQ_API_KEY?.trim();
	if (!key) {
		throw new Error("Missing AIRIQ_API_KEY");
	}
	return key;
}

function isTokenValid(cache: TokenCache | null): boolean {
	if (!cache?.token) return false;
	return Date.now() < cache.expiresAt - BUFFER_MS;
}

async function ensureCacheDir(): Promise<void> {
	try {
		await mkdir(TOKEN_CACHE_DIR, { recursive: true });
	} catch (error) {
		const nodeError = error as { code?: string };
		if (nodeError.code !== "EEXIST") {
			console.error("[AirIQ REST] Error creating cache directory:", error);
		}
	}
}

async function readTokenFromFile(): Promise<TokenCache | null> {
	try {
		const data = await readFile(TOKEN_CACHE_FILE, "utf-8");
		return JSON.parse(data) as TokenCache;
	} catch (error) {
		const nodeError = error as { code?: string };
		if (nodeError.code !== "ENOENT") {
			console.warn("[AirIQ REST] Error reading token cache:", error);
		}
		return null;
	}
}

async function writeTokenToFile(cache: TokenCache): Promise<void> {
	try {
		await ensureCacheDir();
		await writeFile(TOKEN_CACHE_FILE, JSON.stringify(cache, null, 2), "utf-8");
	} catch (error) {
		console.error("[AirIQ REST] Error writing token cache:", error);
	}
}

async function deleteTokenFile(): Promise<void> {
	try {
		await unlink(TOKEN_CACHE_FILE);
	} catch (error) {
		const nodeError = error as { code?: string };
		if (nodeError.code !== "ENOENT") {
			console.warn("[AirIQ REST] Error deleting token cache:", error);
		}
	}
}

async function authenticateAPI(): Promise<string> {
	const baseUrl = getAiriqRestBaseUrl();
	const apiKey = getApiKey();

	const response = await fetch(`${baseUrl}/generate-token`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ api_key: apiKey }),
	});

	const text = await response.text();
	if (!response.ok) {
		console.error("[AirIQ REST] generate-token failed:", response.status, text);
		throw new Error(
			`AirIQ generate-token failed: ${response.status} ${response.statusText} - ${text}`,
		);
	}

	let data: {
		token?: string;
		expires_in?: number;
		expires_at?: string;
	};
	try {
		data = JSON.parse(text);
	} catch {
		throw new Error("AirIQ generate-token returned invalid JSON");
	}

	if (!data.token) {
		throw new Error("AirIQ generate-token: no token in response");
	}

	const expiresInSec =
		typeof data.expires_in === "number" && data.expires_in > 0
			? data.expires_in
			: 14400;
	const expiresAtFromApi = data.expires_at
		? Date.parse(data.expires_at)
		: NaN;
	const expiresAt = Number.isFinite(expiresAtFromApi)
		? expiresAtFromApi
		: Date.now() + expiresInSec * 1000;

	const cache: TokenCache = {
		token: data.token,
		expiresAt,
		createdAt: Date.now(),
	};
	memoryCache = cache;
	await writeTokenToFile(cache);

	const hoursLeft =
		Math.round(((expiresAt - Date.now()) / (1000 * 60 * 60)) * 10) / 10;
	console.log(
		`✓ AirIQ REST token cached (expires in ~${hoursLeft}h)`,
	);
	return data.token;
}

export async function getAiriqRestToken(): Promise<string> {
	if (isTokenValid(memoryCache)) {
		return memoryCache!.token;
	}

	const fileCache = await readTokenFromFile();
	if (isTokenValid(fileCache)) {
		memoryCache = fileCache;
		return fileCache!.token;
	}

	if (authenticationPromise) {
		return authenticationPromise;
	}

	authenticationPromise = authenticateAPI()
		.then((token) => {
			authenticationPromise = null;
			return token;
		})
		.catch((error) => {
			authenticationPromise = null;
			throw error;
		});

	return authenticationPromise;
}

export async function clearAiriqRestTokenCache(): Promise<void> {
	memoryCache = null;
	await deleteTokenFile();
}
