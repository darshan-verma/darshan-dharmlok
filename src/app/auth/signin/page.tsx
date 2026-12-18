"use client";

import { Suspense, useState } from "react";
import { signIn, getSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "@/lib/toast";
import Image from "next/image";
import { useSession } from "next-auth/react";
import { HindiQuoteLoadingFrame } from "@/components/ui/sign-up";

/** Only allow same-origin relative paths (blocks open redirects). */
function safeCallbackUrl(raw: string | null): string | null {
	if (!raw) return null;
	if (!raw.startsWith("/") || raw.startsWith("//")) return null;
	return raw;
}

function SignInContent() {
	const router = useRouter();
	const searchParams = useSearchParams();
	const callbackUrl = safeCallbackUrl(searchParams.get("callbackUrl"));
	useSession();
	const [isLoading, setIsLoading] = useState(false);
	const [showPassword, setShowPassword] = useState(false);
	const [formData, setFormData] = useState({
		email: "",
		password: "",
	});
	const [errors, setErrors] = useState<Record<string, string>>({});

	const validateForm = () => {
		const newErrors: Record<string, string> = {};

		if (!formData.email.trim()) {
			newErrors.email = "Email is required";
		} else if (!/\S+@\S+\.\S+/.test(formData.email)) {
			newErrors.email = "Email is invalid";
		}
		if (!formData.password) {
			newErrors.password = "Password is required";
		}

		setErrors(newErrors);
		return Object.keys(newErrors).length === 0;
	};

	const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const { name, value } = e.target;
		setFormData((prev) => ({
			...prev,
			[name]: value,
		}));
		if (errors[name]) {
			setErrors((prev) => ({
				...prev,
				[name]: "",
			}));
		}
	};

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!validateForm()) return;
		setIsLoading(true);

		try {
			const response = await signIn("credentials", {
				redirect: false,
				email: formData.email,
				password: formData.password,
			});
			if (response?.error) {
				throw new Error(response.error);
			}
			toast.success("Sign in successful!");

			// Wait for session to update and fetch the latest session
			setTimeout(async () => {
				const updatedSession = await getSession();
				const role = updatedSession?.user?.role?.toLowerCase();
				// Prefer explicit return path (e.g. community engage → sign-in → back)
				if (callbackUrl) {
					router.replace(callbackUrl);
					return;
				}
				if (role === "admin") {
					router.replace("/admin");
				} else if (role === "kathavachak") {
					router.replace("/dashboard/kathavachak/posts");
				} else if (role === "dharmguru") {
					router.replace("/dashboard/dharmguru/posts");
				} else if (role === "hoteldharamshala") {
					router.replace("/dashboard/hotel_dharamshala_vendor");
				} else if (role === "panditji") {
					router.replace("/dashboard/panditji");
				} else if (role === "seller") {
					router.replace("/dashboard/seller");
				} else if (role === "yoga" || role === "trainer" || role === "yoga-trainer") {
					router.replace("/dashboard/yoga/go-live");
				} else if (
					role === "motivationalspeaker" ||
					role === "motivational-speaker" ||
					role === "motivation-speaker"
				) {
					router.replace("/dashboard/motivational-speaker/go-live");
				} else {
					router.replace("/dashboard");
				}
			}, 300);
		} catch (error) {
			console.error("Sign in error:", error);
			toast.error(error instanceof Error ? error.message : "Sign in failed");
		} finally {
			setIsLoading(false);
		}
	};

	return (
		<div className="space-y-6">
			<div className="flex flex-col items-center justify-center mb-4">
				<div className="w-32 h-auto mb-2">
					<Image
						src="/dharmlok-logo.svg"
						alt="Dharmlok Logo"
						width={150}
						height={80}
						priority
					/>
				</div>
			</div>
			<h2 className="text-2xl font-bold text-center text-gray-900 mb-6">
				Sign In to Your Account
			</h2>
			<form className="space-y-6" onSubmit={handleSubmit}>
				<div>
					<label
						htmlFor="email"
						className="block text-sm font-medium text-gray-700"
					>
						Email address
					</label>
					<div className="mt-1">
						<input
							id="email"
							name="email"
							type="email"
							autoComplete="email"
							required
							value={formData.email}
							onChange={handleChange}
							className={`appearance-none block w-full px-3 py-2 border ${
								errors.email ? "border-red-500" : "border-gray-300"
							} rounded-md shadow-sm placeholder-gray-400 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm`}
							placeholder="you@example.com"
						/>
					</div>
					{errors.email && (
						<p className="mt-1 text-sm text-red-600">{errors.email}</p>
					)}
				</div>

				<div>
					<div className="flex items-center justify-between">
						<label
							htmlFor="password"
							className="block text-sm font-medium text-gray-700"
						>
							Password
						</label>
						<a
							href="/auth/forgot-password"
							className="text-sm text-indigo-600 hover:text-indigo-500"
						>
							Forgot password?
						</a>
					</div>
					<div className="mt-1 relative rounded-md shadow-sm">
						<input
							id="password"
							name="password"
							type={showPassword ? "text" : "password"}
							autoComplete="current-password"
							required
							value={formData.password}
							onChange={handleChange}
							className={`appearance-none block w-full px-3 py-2 border ${
								errors.password ? "border-red-500" : "border-gray-300"
							} rounded-md shadow-sm placeholder-gray-400 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm pr-10`}
							placeholder="••••••••"
						/>
						<button
							type="button"
							onClick={() => setShowPassword(!showPassword)}
							className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-500"
						>
							{showPassword ? (
								<svg
									className="h-5 w-5"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
									/>
								</svg>
							) : (
								<svg
									className="h-5 w-5"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
									/>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
									/>
								</svg>
							)}
						</button>
					</div>
					{errors.password && (
						<p className="mt-1 text-sm text-red-600">{errors.password}</p>
					)}
				</div>

				<div>
					<button
						type="submit"
						disabled={isLoading}
						className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
					>
						{isLoading ? "Signing in..." : "Sign in"}
					</button>
				</div>
			</form>

			{isLoading && (
				<div className="mt-6 flex justify-center">
					<HindiQuoteLoadingFrame lines={["कर्म करो, फल की चिंता मत करो।", "— भगवद् गीता"]} />
				</div>
			)}

			<div className="mt-6">
				<div className="relative">
					<div className="absolute inset-0 flex items-center">
						<div className="w-full border-t border-gray-300"></div>
					</div>
					<div className="relative flex justify-center text-sm">
						<span className="px-2 bg-white text-gray-500">
							Don&apos;t have an account?
						</span>
					</div>
				</div>

				<div className="mt-6">
					<a
						href="/auth/register"
						className="w-full flex justify-center py-2 px-4 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
					>
						Create new account
					</a>
				</div>
			</div>
		</div>
	);
}

export default function SignInPage() {
	return (
		<Suspense
			fallback={
				<div className="space-y-6 animate-pulse">
					<div className="h-20 bg-gray-100 rounded" />
					<div className="h-8 bg-gray-100 rounded w-2/3 mx-auto" />
					<div className="h-10 bg-gray-100 rounded" />
					<div className="h-10 bg-gray-100 rounded" />
					<div className="h-10 bg-gray-100 rounded" />
				</div>
			}
		>
			<SignInContent />
		</Suspense>
	);
}
