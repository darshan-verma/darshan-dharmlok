/**
 * Map AirIQ REST fare_rules bands into the legacy fare-rules shape the portal shows.
 */

import type { AiriqRestFareRule, AiriqRestOriginalData } from "@/types/airiqRest";

function formatBand(
	kind: "cancellation" | "date_change",
	band: {
		allowed: boolean;
		from?: { value: number; unit: string };
		to?: { value: number; unit: string };
		amount?: number;
		percent?: number;
		text?: string;
	},
): string {
	const windowParts: string[] = [];
	if (band.from) windowParts.push(`${band.from.value} ${band.from.unit}`);
	if (band.to) windowParts.push(`to ${band.to.value} ${band.to.unit}`);
	const window = windowParts.length ? ` (${windowParts.join(" ")} before departure)` : "";
	if (!band.allowed) {
		return `${kind === "cancellation" ? "Cancellation" : "Date change"} not allowed${window}.`;
	}
	const fee =
		band.amount != null
			? `₹${band.amount}`
			: band.percent != null
				? `${band.percent}%`
				: "as per airline";
	const extra = band.text ? ` — ${band.text}` : "";
	return `${kind === "cancellation" ? "Cancellation" : "Date change"} fee ${fee}${window}${extra}.`;
}

export function buildLegacyFareRulesFromRest(
	original: AiriqRestOriginalData,
): {
	FareRules: Array<{ Airline: string; FareRuleDetail: string }>;
	_airiqRest: true;
} {
	const rules = original.fare_rules || {};
	const fare = original.fare_option;
	const ruleIds = new Set<string>();
	if (fare?.fare_rules) {
		for (const id of Object.values(fare.fare_rules)) {
			if (id) ruleIds.add(id);
		}
	}
	if (!ruleIds.size) {
		for (const id of Object.keys(rules)) ruleIds.add(id);
	}

	const lines: string[] = [];
	const refundable = fare?.adult?.refundable_type;
	if (refundable) {
		lines.push(`Refundable type: ${refundable.replace(/_/g, " ")}.`);
	}

	for (const id of ruleIds) {
		const rule = rules[id] as AiriqRestFareRule | undefined;
		if (!rule) continue;
		for (const band of rule.cancellation || []) {
			lines.push(formatBand("cancellation", band));
		}
		for (const band of rule.date_change || []) {
			lines.push(formatBand("date_change", band));
		}
	}

	if (!lines.length) {
		lines.push("Fare rules on request. Please contact support for cancellation and date-change charges.");
	}

	const airline =
		original.segments?.[0]?.airline_name ||
		original.segments?.[0]?.airline_code ||
		"Airline";

	return {
		FareRules: [
			{
				Airline: airline,
				FareRuleDetail: lines.join("\n"),
			},
		],
		_airiqRest: true,
	};
}
