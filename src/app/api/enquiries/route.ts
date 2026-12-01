import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-auth";

export async function POST(req: NextRequest) {
	try {
		const body = await req.json();
		const name = typeof body.name === "string" ? body.name.trim() : "";
		const email = typeof body.email === "string" ? body.email.trim() : "";
		const phone = typeof body.phone === "string" ? body.phone.trim() : "";
		const subject = typeof body.subject === "string" ? body.subject.trim() : "";
		const message = typeof body.message === "string" ? body.message.trim() : "";

		if (!name || !email || !message) {
			return NextResponse.json(
				{ error: "Name, email and message are required" },
				{ status: 400 },
			);
		}

		const created = await prisma.enquiry.create({
			data: {
				name,
				email: email.toLowerCase(),
				phone: phone || null,
				subject: subject || null,
				message,
			},
		});

		return NextResponse.json({ ok: true, id: created.id });
	} catch (error) {
		console.error("enquiry POST:", error);
		return NextResponse.json({ error: "Failed to submit enquiry" }, { status: 500 });
	}
}

export async function GET() {
	const { error } = await requireAdmin();
	if (error) return error;
	const rows = await prisma.enquiry.findMany({
		orderBy: { createdAt: "desc" },
		take: 500,
	});
	return NextResponse.json({ enquiries: rows });
}

export async function PATCH(req: NextRequest) {
	const { error } = await requireAdmin();
	if (error) return error;
	const body = await req.json();
	if (!body.id || typeof body.status !== "string") {
		return NextResponse.json({ error: "id and status required" }, { status: 400 });
	}
	const updated = await prisma.enquiry.update({
		where: { id: body.id },
		data: { status: body.status },
	});
	return NextResponse.json(updated);
}
