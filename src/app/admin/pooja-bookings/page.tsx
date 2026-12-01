"use client";

import { AdminRequestsTable } from "@/app/admin/components/AdminRequestsTable";

export default function PoojaBookingRequestsPage() {
	return (
		<AdminRequestsTable
			title="Pooja Booking Requests"
			endpoint="/api/booking-requests?type=pooja"
			columns={[
				{ key: "targetName", label: "Pooja / Panditji" },
				{ key: "name", label: "Name" },
				{ key: "email", label: "Email" },
				{ key: "phone", label: "Phone" },
				{ key: "preferredDate", label: "Preferred date" },
				{ key: "message", label: "Message" },
			]}
		/>
	);
}
