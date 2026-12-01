"use client";

import { AdminRequestsTable } from "@/app/admin/components/AdminRequestsTable";

export default function TempleBookingRequestsPage() {
	return (
		<AdminRequestsTable
			title="Temple Booking Requests"
			endpoint="/api/booking-requests?type=temple"
			columns={[
				{ key: "targetName", label: "Temple" },
				{ key: "name", label: "Name" },
				{ key: "email", label: "Email" },
				{ key: "phone", label: "Phone" },
				{ key: "preferredDate", label: "Preferred date" },
				{ key: "message", label: "Message" },
			]}
		/>
	);
}
