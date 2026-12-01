import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import prisma from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin-auth";

const BOOKING_TYPES = ["event", "pooja", "temple", "dharamshala"] as const;
type BookingType = (typeof BOOKING_TYPES)[number];

function isBookingType(value: unknown): value is BookingType {
	return typeof value === "string" && BOOKING_TYPES.includes(value as BookingType);
}

export async function POST(req: NextRequest) {
	try {
		const body = await req.json();
		if (!isBookingType(body.type)) {
			return NextResponse.json({ error: "Invalid booking type" }, { status: 400 });
		}
		const name = typeof body.name === "string" ? body.name.trim() : "";
		const email = typeof body.email === "string" ? body.email.trim() : "";
		const phone = typeof body.phone === "string" ? body.phone.trim() : "";
		const targetName =
			typeof body.targetName === "string" ? body.targetName.trim() : "";
		if (!name || !email || !phone || !targetName) {
			return NextResponse.json(
				{ error: "Name, email, phone and item name are required" },
				{ status: 400 },
			);
		}

		const session = await getServerSession(authOptions);
		const created = await prisma.serviceBookingRequest.create({
			data: {
				type: body.type,
				targetId: typeof body.targetId === "string" ? body.targetId : null,
				targetName,
				userId: session?.user?.id || null,
				name,
				email: email.toLowerCase(),
				phone,
				message: typeof body.message === "string" ? body.message.trim() : null,
				preferredDate:
					typeof body.preferredDate === "string" ? body.preferredDate.trim() : null,
			},
		});
		return NextResponse.json({ ok: true, id: created.id });
	} catch (error) {
		console.error("booking-request POST:", error);
		return NextResponse.json({ error: "Failed to submit request" }, { status: 500 });
	}
}

export async function GET(req: NextRequest) {
	const { error } = await requireAdmin();
	if (error) return error;
	const type = req.nextUrl.searchParams.get("type");
	const rows = await prisma.serviceBookingRequest.findMany({
		where: type && isBookingType(type) ? { type } : undefined,
		orderBy: { createdAt: "desc" },
		take: 500,
	});
	return NextResponse.json({ requests: rows });
}

export async function PATCH(req: NextRequest) {
	const { error } = await requireAdmin();
	if (error) return error;
	const body = await req.json();
	if (!body.id || typeof body.status !== "string") {
		return NextResponse.json({ error: "id and status required" }, { status: 400 });
	}
	const updated = await prisma.serviceBookingRequest.update({
		where: { id: body.id },
		data: { status: body.status },
	});
	return NextResponse.json(updated);
}
