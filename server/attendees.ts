import { and, eq } from "drizzle-orm";
import { Router } from "express";
import QRCode from "qrcode";
import { z } from "zod";
import { attendees } from "../drizzle/schema";
import { getDb } from "./db";

const registrationSchema = z.object({
  attendeeId: z.string().min(6).max(32),
  qrToken: z.string().min(12).max(64),
  fullName: z.string().trim().min(2).max(160),
  email: z.string().trim().email().max(320),
  organization: z.string().trim().min(1).max(180),
  phone: z.string().trim().min(5).max(40),
});

const eventSchema = z.object({ name: z.string().max(180), date: z.string().max(100), venue: z.string().max(180) }).partial();
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character] ?? character));

function jsonError(res: import("express").Response, status: number, message: string) {
  return res.status(status).json({ error: message });
}

function asRecord(row: typeof attendees.$inferSelect) {
  return {
    ...row,
    registeredAt: row.registeredAt.toISOString(),
    checkedInAt: row.checkedInAt?.toISOString() ?? null,
    lastEmailAt: row.lastEmailAt?.toISOString() ?? null,
  };
}

export function attendeeRoutes() {
  const router = Router();

  router.get("/", async (_req, res) => {
    const db = await getDb();
    if (!db) return jsonError(res, 503, "Database is not available");
    try {
      const rows = await db.select().from(attendees).orderBy(attendees.registeredAt);
      return res.json(rows.map(asRecord));
    } catch (error) {
      console.error("Attendee list failed", error);
      return jsonError(res, 503, "Attendee storage is unavailable");
    }
  });

  router.post("/", async (req, res) => {
    const parsed = registrationSchema.safeParse(req.body);
    if (!parsed.success) return jsonError(res, 400, parsed.error.issues[0]?.message ?? "Check the registration details");
    const db = await getDb();
    if (!db) return jsonError(res, 503, "Database is not available");
    try {
      const [existing] = await db.select({ id: attendees.id }).from(attendees).where(eq(attendees.email, parsed.data.email.toLowerCase())).limit(1);
      if (existing) return jsonError(res, 409, "An attendee with this email address is already registered.");
      const qrImage = await QRCode.toDataURL(JSON.stringify({ id: parsed.data.attendeeId, token: parsed.data.qrToken }), { width: 340, margin: 2, errorCorrectionLevel: "H", color: { dark: "#082559", light: "#ffffff" } });
      const [row] = await db.insert(attendees).values({ ...parsed.data, email: parsed.data.email.toLowerCase(), qrImage });
      const [saved] = await db.select().from(attendees).where(eq(attendees.id, Number(row.insertId))).limit(1);
      if (!saved) return jsonError(res, 500, "Registration could not be confirmed");
      return res.status(201).json(asRecord(saved));
    } catch (error) {
      if ((error as { code?: string })?.code === "ER_DUP_ENTRY") return jsonError(res, 409, "This email or registration ID is already in use. Please try again.");
      console.error("Registration save failed", error);
      return jsonError(res, 503, "Attendee storage is unavailable");
    }
  });

  router.patch("/:attendeeId/check-in", async (req, res) => {
    const body = z.object({ qrToken: z.string().min(12).max(64).optional() }).safeParse(req.body);
    if (!body.success) return jsonError(res, 400, "Invalid check-in payload");
    const db = await getDb();
    if (!db) return jsonError(res, 503, "Database is not available");
    try {
      const conditions = body.data.qrToken
        ? and(eq(attendees.attendeeId, req.params.attendeeId), eq(attendees.qrToken, body.data.qrToken))
        : eq(attendees.attendeeId, req.params.attendeeId);
      const [record] = await db.select().from(attendees).where(conditions).limit(1);
      if (!record) return jsonError(res, 404, "No matching attendee was found. Check the ID and try again.");
      if (record.status === "Checked In") return res.status(409).json({ ...asRecord(record), error: "This attendee has already checked in." });
      if (record.status === "Cancelled") return jsonError(res, 409, "This registration was cancelled.");
      await db.update(attendees).set({ status: "Checked In", checkedInAt: new Date() }).where(eq(attendees.id, record.id));
      const [updated] = await db.select().from(attendees).where(eq(attendees.id, record.id)).limit(1);
      return res.json(updated ? asRecord(updated) : asRecord(record));
    } catch (error) {
      console.error("Check-in update failed", error);
      return jsonError(res, 503, "Attendee storage is unavailable");
    }
  });

  router.patch("/:attendeeId/status", async (req, res) => {
    const body = z.object({ status: z.enum(["Registered", "Checked In", "Pending", "Cancelled"]) }).safeParse(req.body);
    if (!body.success) return jsonError(res, 400, "Invalid attendee status");
    const db = await getDb();
    if (!db) return jsonError(res, 503, "Database is not available");
    try {
      const [record] = await db.select().from(attendees).where(eq(attendees.attendeeId, req.params.attendeeId)).limit(1);
      if (!record) return jsonError(res, 404, "Attendee not found");
      const checkedInAt = body.data.status === "Checked In" ? (record.checkedInAt ?? new Date()) : null;
      await db.update(attendees).set({ status: body.data.status, checkedInAt }).where(eq(attendees.id, record.id));
      const [updated] = await db.select().from(attendees).where(eq(attendees.id, record.id)).limit(1);
      return res.json(updated ? asRecord(updated) : asRecord(record));
    } catch (error) {
      console.error("Status update failed", error);
      return jsonError(res, 503, "Attendee storage is unavailable");
    }
  });

  router.patch("/:attendeeId", async (req, res) => {
    const body = z.object({ fullName: z.string().trim().min(2).max(160), email: z.string().trim().email().max(320), organization: z.string().trim().min(1).max(180), phone: z.string().trim().min(5).max(40) }).safeParse(req.body);
    if (!body.success) return jsonError(res, 400, "Check the attendee details");
    const db = await getDb();
    if (!db) return jsonError(res, 503, "Database is not available");
    try {
      const [record] = await db.select().from(attendees).where(eq(attendees.attendeeId, req.params.attendeeId)).limit(1);
      if (!record) return jsonError(res, 404, "Attendee not found");
      const normalizedEmail = body.data.email.toLowerCase();
      const [duplicate] = await db.select({ id: attendees.id }).from(attendees).where(eq(attendees.email, normalizedEmail)).limit(1);
      if (duplicate && duplicate.id !== record.id) return jsonError(res, 409, "Another attendee already uses this email address.");
      await db.update(attendees).set({ ...body.data, email: normalizedEmail }).where(eq(attendees.id, record.id));
      const [updated] = await db.select().from(attendees).where(eq(attendees.id, record.id)).limit(1);
      return res.json(updated ? asRecord(updated) : asRecord(record));
    } catch (error) {
      console.error("Attendee edit failed", error);
      return jsonError(res, 503, "Attendee storage is unavailable");
    }
  });

  router.delete("/:attendeeId", async (req, res) => {
    const db = await getDb();
    if (!db) return jsonError(res, 503, "Database is not available");
    try {
      const result = await db.delete(attendees).where(eq(attendees.attendeeId, req.params.attendeeId));
      if (result[0].affectedRows === 0) return jsonError(res, 404, "Attendee not found");
      return res.status(204).end();
    } catch (error) {
      console.error("Attendee delete failed", error);
      return jsonError(res, 503, "Attendee storage is unavailable");
    }
  });

  router.post("/:attendeeId/email", async (req, res) => {
    const db = await getDb();
    if (!db) return jsonError(res, 503, "Database is not available");
    try {
      const [record] = await db.select().from(attendees).where(eq(attendees.attendeeId, req.params.attendeeId)).limit(1);
      if (!record) return jsonError(res, 404, "Attendee not found");
      const eventInput = eventSchema.safeParse(req.body?.event ?? {});
      const eventName = eventInput.success ? eventInput.data.name || process.env.SEMINAR_NAME || "The Future of Interface Design" : process.env.SEMINAR_NAME || "The Future of Interface Design";
      const eventDate = eventInput.success ? eventInput.data.date || process.env.SEMINAR_DATE || "December 12, 2026 · 9:30 AM" : process.env.SEMINAR_DATE || "December 12, 2026 · 9:30 AM";
      const eventVenue = eventInput.success ? eventInput.data.venue || process.env.SEMINAR_VENUE || "Southbank Forum, London" : process.env.SEMINAR_VENUE || "Southbank Forum, London";
      const apiKey = process.env.RESEND_API_KEY;
      const from = process.env.EMAIL_FROM;
      let delivered = false;
      let detail = "Preview saved. Add RESEND_API_KEY and EMAIL_FROM to enable live delivery.";
      if (apiKey && from) {
        const png = await QRCode.toBuffer(JSON.stringify({ id: record.attendeeId, token: record.qrToken }), { width: 320, margin: 2, errorCorrectionLevel: "H" });
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from,
            to: [record.email],
            subject: `Your ticket — ${eventName}`,
            html: `<div style="font-family:Arial,sans-serif;color:#082559"><h1>Your seminar ticket</h1><p>Hello ${escapeHtml(record.fullName)}, your registration is confirmed.</p><p><b>${escapeHtml(eventName)}</b><br>${escapeHtml(eventDate)}<br>${escapeHtml(eventVenue)}</p><p>Attendee ID: <b>${escapeHtml(record.attendeeId)}</b></p><img alt="Your check-in QR code" width="220" src="cid:registrado-ticket" /></div>`,
            attachments: [{ filename: `${record.attendeeId}-ticket.png`, content: png.toString("base64"), content_id: "registrado-ticket" }],
          }),
        });
        if (!response.ok) {
          const error = await response.text();
          detail = `Email provider returned ${response.status}: ${error.slice(0, 240)}`;
        } else {
          delivered = true;
          detail = "Ticket email sent.";
        }
      }
      const sentAt = new Date();
      await db.update(attendees).set({ emailCount: record.emailCount + 1, lastEmailAt: sentAt, lastEmailStatus: delivered ? "sent" : "preview" }).where(eq(attendees.id, record.id));
      return res.json({ delivered, preview: !delivered, detail, sentAt: sentAt.toISOString(), attendeeId: record.attendeeId });
    } catch (error) {
      console.error("Ticket email failed", error);
      return jsonError(res, 502, "Ticket email could not be sent. Check the email settings and try again.");
    }
  });

  return router;
}
