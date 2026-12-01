/** TBO hotel guest rules shared by the guest form (client) and /api/travel/hotel/book (server). */

export const TBO_TITLES = ["Mr", "Ms", "Mrs"] as const;
export const TBO_CHILD_TITLES = ["Mr", "Ms"] as const;
export const TBO_CHILD_MIN_AGE = 1;
export const TBO_CHILD_MAX_AGE = 17;
export const TBO_NAME_MIN_LENGTH = 3;

export interface TboValidationInfo {
	PanMandatory?: boolean;
	PassportMandatory?: boolean;
	CorporateBookingAllowed?: boolean;
	PanCountRequired?: number;
	SamePaxNameAllowed?: boolean;
	SpaceAllowed?: boolean;
	SpecialCharAllowed?: boolean;
	PaxNameMinLength?: number;
	PaxNameMaxLength?: number;
	CharLimit?: boolean;
	PackageFare?: boolean;
	PackageDetailsMandatory?: boolean;
	DepartureDetailsMandatory?: boolean;
	GSTAllowed?: boolean;
}

export interface TboGuestInput {
	ti: string;
	pt: "ADULT" | "CHILD";
	fN: string;
	lN: string;
	pan?: string;
	pNum?: string;
	age?: number;
}

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/**
 * TBO rejects a company PAN on a personal booking, and rejects a PAN that
 * does not belong to the guest. 4th character P = individual.
 * 5th character is the first letter of the PAN surname.
 */
export function personalPanError(panRaw: string, lastName: string): string | null {
	const pan = panRaw.trim().toUpperCase();
	if (!pan) return "PAN is required";
	if (!PAN_REGEX.test(pan)) return "enter a valid PAN (e.g. ABCPT1234F)";
	if (pan[3] !== "P") {
		return "use a personal PAN (4th character must be P). A company PAN is not accepted";
	}
	const initial = (lastName.match(/[A-Za-z]/) || [""])[0].toUpperCase();
	if (initial && pan[4] !== initial) {
		return `PAN does not match the last name — the 5th character must be ${initial}`;
	}
	return null;
}

export function nameLimits(v?: TboValidationInfo | null) {
	const min = Math.max(TBO_NAME_MIN_LENGTH, Number(v?.PaxNameMinLength) || 0);
	const max = Math.max(min, Number(v?.PaxNameMaxLength) || 50);
	return { min, max };
}

export function validateTboName(
	value: string,
	label: string,
	v?: TboValidationInfo | null,
): string | null {
	const name = value.trim();
	const { min, max } = nameLimits(v);
	if (!name) return `${label} is required`;
	if (name.length < min) return `${label} must be at least ${min} characters`;
	if (name.length > max) return `${label} must be at most ${max} characters`;
	if (/\d/.test(name)) return `${label} must not contain numbers`;
	if (!v?.SpaceAllowed && /\s/.test(name)) {
		return `${label} must not contain spaces`;
	}
	if (!v?.SpecialCharAllowed && /[^A-Za-z\s]/.test(name)) {
		return `${label} must contain letters only (no special characters)`;
	}
	return null;
}

/** Returns a list of human-readable errors (empty = valid). */
export function validateTboGuests(
	rooms: { travellerInfo: TboGuestInput[] }[],
	v?: TboValidationInfo | null,
): string[] {
	const errs: string[] = [];
	const seenFirstNames = new Map<string, string>();

	rooms.forEach((room, ri) => {
		const leadIdx = room.travellerInfo.findIndex((t) => t.pt === "ADULT");
		if (leadIdx < 0) errs.push(`Room ${ri + 1}: at least one adult is required`);

		room.travellerInfo.forEach((t, gi) => {
			const typeNo =
				room.travellerInfo.slice(0, gi + 1).filter((x) => x.pt === t.pt).length;
			const who = `Room ${ri + 1}, ${t.pt === "ADULT" ? "Adult" : "Child"} ${typeNo}`;
			const allowedTitles: readonly string[] =
				t.pt === "CHILD" ? TBO_CHILD_TITLES : TBO_TITLES;
			if (!allowedTitles.includes(t.ti)) {
				errs.push(`${who}: title must be one of ${allowedTitles.join(" / ")}`);
			}
			const fErr = validateTboName(t.fN || "", "First name", v);
			if (fErr) errs.push(`${who}: ${fErr}`);
			const lErr = validateTboName(t.lN || "", "Last name", v);
			if (lErr) errs.push(`${who}: ${lErr}`);

			if (t.pt === "CHILD") {
				const age = Number(t.age);
				if (
					!Number.isInteger(age) ||
					age < TBO_CHILD_MIN_AGE ||
					age > TBO_CHILD_MAX_AGE
				) {
					errs.push(
						`${who}: child age must be between ${TBO_CHILD_MIN_AGE} and ${TBO_CHILD_MAX_AGE}`,
					);
				}
			}

			const first = (t.fN || "").trim().toLowerCase();
			if (first && v?.SamePaxNameAllowed !== true) {
				if (seenFirstNames.has(first)) {
					errs.push(
						`${who}: first name duplicates ${seenFirstNames.get(first)} — each guest must have a different first name`,
					);
				} else {
					seenFirstNames.set(first, who);
				}
			}

			if (v?.PanMandatory && t.pt === "ADULT") {
				const panError = personalPanError(t.pan || "", t.lN || "");
				if (panError) errs.push(`${who}: ${panError}`);
			}
			if (v?.PassportMandatory && !(t.pNum || "").trim()) {
				errs.push(`${who}: passport number is required`);
			}
		});
	});

	return errs;
}
