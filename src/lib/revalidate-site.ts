import { revalidatePath } from "next/cache";

export function revalidateHomepage() {
	revalidatePath("/");
}

export function revalidateLegalAndFooter() {
	revalidatePath("/");
	revalidatePath("/privacy-policy");
	revalidatePath("/terms-and-conditions");
	revalidatePath("/cookie-policy");
	revalidatePath("/content-disclaimer");
	revalidatePath("/community-guidelines");
	revalidatePath("/delete-account");
	revalidatePath("/refund-and-cancellation");
	revalidatePath("/shipping-and-delivery");
	revalidatePath("/grievance-redressal");
}
