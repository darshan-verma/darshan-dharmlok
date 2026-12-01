"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/lib/toast";

export function BookingRequestDialog({
	open,
	onOpenChange,
	type,
	targetId,
	targetName,
	title,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	type: "event" | "pooja" | "temple" | "dharamshala";
	targetId?: string;
	targetName: string;
	title?: string;
}) {
	const [name, setName] = useState("");
	const [email, setEmail] = useState("");
	const [phone, setPhone] = useState("");
	const [preferredDate, setPreferredDate] = useState("");
	const [message, setMessage] = useState("");
	const [submitting, setSubmitting] = useState(false);

	const submit = async () => {
		if (!name.trim() || !email.trim() || !phone.trim()) {
			toast.error("Name, email and phone are required");
			return;
		}
		setSubmitting(true);
		try {
			const res = await fetch("/api/booking-requests", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					type,
					targetId,
					targetName,
					name: name.trim(),
					email: email.trim(),
					phone: phone.trim(),
					preferredDate,
					message,
				}),
			});
			if (!res.ok) throw new Error("failed");
			toast.success("Request submitted. Our team will contact you.");
			setName("");
			setEmail("");
			setPhone("");
			setPreferredDate("");
			setMessage("");
			onOpenChange(false);
		} catch {
			toast.error("Could not submit request");
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>{title || `Request booking: ${targetName}`}</DialogTitle>
				</DialogHeader>
				<div className="space-y-3">
					<div className="space-y-1">
						<Label>Name</Label>
						<Input value={name} onChange={(e) => setName(e.target.value)} />
					</div>
					<div className="space-y-1">
						<Label>Email</Label>
						<Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
					</div>
					<div className="space-y-1">
						<Label>Phone</Label>
						<Input value={phone} onChange={(e) => setPhone(e.target.value)} />
					</div>
					<div className="space-y-1">
						<Label>Preferred date</Label>
						<Input
							type="date"
							value={preferredDate}
							onChange={(e) => setPreferredDate(e.target.value)}
						/>
					</div>
					<div className="space-y-1">
						<Label>Message</Label>
						<Textarea value={message} onChange={(e) => setMessage(e.target.value)} />
					</div>
					<Button className="w-full" onClick={submit} disabled={submitting}>
						{submitting ? "Submitting..." : "Submit request"}
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
