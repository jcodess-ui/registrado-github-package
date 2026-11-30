import { int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const attendees = mysqlTable("attendees", {
  id: int("id").autoincrement().primaryKey(),
  attendeeId: varchar("attendeeId", { length: 32 }).notNull().unique(),
  qrToken: varchar("qrToken", { length: 64 }).notNull().unique(),
  qrImage: text("qrImage"),
  fullName: varchar("fullName", { length: 160 }).notNull(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  organization: varchar("organization", { length: 180 }).notNull(),
  phone: varchar("phone", { length: 40 }).notNull(),
  status: mysqlEnum("status", ["Registered", "Checked In", "Pending", "Cancelled"]).default("Registered").notNull(),
  registeredAt: timestamp("registeredAt").defaultNow().notNull(),
  checkedInAt: timestamp("checkedInAt"),
  emailCount: int("emailCount").default(0).notNull(),
  lastEmailAt: timestamp("lastEmailAt"),
  lastEmailStatus: varchar("lastEmailStatus", { length: 32 }),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Attendee = typeof attendees.$inferSelect;
export type InsertAttendee = typeof attendees.$inferInsert;
