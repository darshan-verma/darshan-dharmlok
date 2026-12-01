"use client";

import { AdminRequestsTable } from "@/app/admin/components/AdminRequestsTable";

export default function DharamshalaBookingRequestsPage() {
	return (
		<AdminRequestsTable
			title="Dharamshala Booking Requests"
			endpoint="/api/booking-requests?type=dharamshala"
			columns={[
				{ key: "targetName", label: "Dharamshala" },
				{ key: "name", label: "Name" },
				{ key: "email", label: "Email" },
				{ key: "phone", label: "Phone" },
				{ key: "preferredDate", label: "Preferred date" },
				{ key: "message", label: "Message" },
			]}
		/>
	);
}
