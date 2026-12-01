import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import prisma from "@/lib/prisma";
import { authOptions } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin-auth";

export async function POST(req: NextRequest) {
	try {
		const body = await req.json();
		const customerName =
			typeof body.customerName === "string" ? body.customerName.trim() : "";
		const email = typeof body.email === "string" ? body.email.trim() : "";
		const phone = typeof body.phone === "string" ? body.phone.trim() : "";
		const productId = typeof body.productId === "string" ? body.productId : "";
		const quantity = Number(body.quantity) || 0;

		if (!customerName || !email || !phone || !productId || quantity < 1) {
			return NextResponse.json(
				{ error: "Customer details, product and quantity are required" },
				{ status: 400 },
			);
		}

		const product = await prisma.product.findUnique({ where: { id: productId } });
		if (!product) {
			return NextResponse.json({ error: "Product not found" }, { status: 404 });
		}

		const qty = Math.min(quantity, Math.max(product.availableQty, 1));
		const session = await getServerSession(authOptions);
		const created = await prisma.eshopOrder.create({
			data: {
				userId: session?.user?.id || null,
				customerName,
				email: email.toLowerCase(),
				phone,
				address: typeof body.address === "string" ? body.address.trim() : null,
				productId: product.id,
				productName: product.name,
				quantity: qty,
				unitPrice: product.pricePerUnit,
				totalAmount: product.pricePerUnit * qty,
				notes: typeof body.notes === "string" ? body.notes.trim() : null,
			},
		});
		return NextResponse.json({ ok: true, id: created.id });
	} catch (error) {
		console.error("eshop-order POST:", error);
		return NextResponse.json({ error: "Failed to place order request" }, { status: 500 });
	}
}

export async function GET() {
	const { error } = await requireAdmin();
	if (error) return error;
	const rows = await prisma.eshopOrder.findMany({
		orderBy: { createdAt: "desc" },
		take: 500,
	});
	return NextResponse.json({ orders: rows });
}

export async function PATCH(req: NextRequest) {
	const { error } = await requireAdmin();
	if (error) return error;
	const body = await req.json();
	if (!body.id || typeof body.status !== "string") {
		return NextResponse.json({ error: "id and status required" }, { status: 400 });
	}
	const updated = await prisma.eshopOrder.update({
		where: { id: body.id },
		data: { status: body.status },
	});
	return NextResponse.json(updated);
}
