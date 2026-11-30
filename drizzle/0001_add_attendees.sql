CREATE TABLE `attendees` (
	`id` int AUTO_INCREMENT NOT NULL,
	`attendeeId` varchar(32) NOT NULL,
	`qrToken` varchar(64) NOT NULL,
	`fullName` varchar(160) NOT NULL,
	`email` varchar(320) NOT NULL,
	`organization` varchar(180) NOT NULL,
	`phone` varchar(40) NOT NULL,
	`status` enum('Registered','Checked In','Pending','Cancelled') NOT NULL DEFAULT 'Registered',
	`registeredAt` timestamp NOT NULL DEFAULT (now()),
	`checkedInAt` timestamp,
	`emailCount` int NOT NULL DEFAULT 0,
	`lastEmailAt` timestamp,
	`lastEmailStatus` varchar(32),
	CONSTRAINT `attendees_id` PRIMARY KEY(`id`),
	CONSTRAINT `attendees_attendeeId_unique` UNIQUE(`attendeeId`),
	CONSTRAINT `attendees_qrToken_unique` UNIQUE(`qrToken`),
	CONSTRAINT `attendees_email_unique` UNIQUE(`email`)
);
