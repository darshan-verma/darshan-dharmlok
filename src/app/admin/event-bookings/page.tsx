"use client";

import { AdminRequestsTable } from "@/app/admin/components/AdminRequestsTable";

export default function EventBookingRequestsPage() {
	return (
		<AdminRequestsTable
			title="Event Booking Requests"
			endpoint="/api/booking-requests?type=event"
			columns={[
				{ key: "targetName", label: "Event" },
				{ key: "name", label: "Name" },
				{ key: "email", label: "Email" },
				{ key: "phone", label: "Phone" },
				{ key: "preferredDate", label: "Preferred date" },
				{ key: "message", label: "Message" },
			]}
		/>
	);
}
