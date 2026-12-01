"use client";

import { AdminRequestsTable } from "@/app/admin/components/AdminRequestsTable";

export default function EshopOrdersAdminPage() {
	return (
		<AdminRequestsTable
			title="E-shop Order Requests"
			endpoint="/api/eshop-orders"
			columns={[
				{ key: "customerName", label: "Customer" },
				{ key: "email", label: "Email" },
				{ key: "phone", label: "Phone" },
				{ key: "productName", label: "Product" },
				{ key: "quantity", label: "Qty" },
				{ key: "totalAmount", label: "Total" },
				{ key: "address", label: "Address" },
			]}
		/>
	);
}
