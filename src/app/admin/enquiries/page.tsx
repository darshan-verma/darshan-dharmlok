"use client";

import { AdminRequestsTable } from "@/app/admin/components/AdminRequestsTable";

export default function EnquiriesAdminPage() {
	return (
		<AdminRequestsTable
			title="List Enquiry"
			endpoint="/api/enquiries"
			columns={[
				{ key: "name", label: "Name" },
				{ key: "email", label: "Email" },
				{ key: "phone", label: "Phone" },
				{ key: "subject", label: "Subject" },
				{ key: "message", label: "Message" },
			]}
		/>
	);
}
