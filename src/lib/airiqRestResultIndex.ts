/** Encode/decode AirIQ REST optionid + price_id into ResultIndex */

const SEP = "|";

export function encodeAiriqRestResultIndex(
	optionid: string,
	priceId: string,
): string {
	return `${optionid}${SEP}${priceId}`;
}

export function decodeAiriqRestResultIndex(
	resultIndex: string,
): { optionid: string; price_id: string } | null {
	if (!resultIndex || !resultIndex.includes(SEP)) return null;
	const idx = resultIndex.indexOf(SEP);
	const optionid = resultIndex.slice(0, idx);
	const price_id = resultIndex.slice(idx + 1);
	if (!optionid || !price_id) return null;
	return { optionid, price_id };
}

export function isAiriqRestResultIndex(resultIndex: string): boolean {
	return decodeAiriqRestResultIndex(resultIndex) !== null;
}
