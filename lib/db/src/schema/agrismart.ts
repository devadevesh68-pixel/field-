import { jsonb, numeric, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const profilesTable = pgTable("profiles", {
  id: text("id").primaryKey(),
  fullName: text("full_name").notNull(),
  farmName: text("farm_name").notNull(),
  locationRegion: text("location_region").notNull(),
  primarySoilType: text("primary_soil_type").notNull(),
  totalAcreage: numeric("total_acreage", { precision: 10, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const advisoriesTable = pgTable("advisories", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  cropType: text("crop_type").notNull(),
  growthStage: text("growth_stage").notNull(),
  category: text("category").notNull(),
  fieldParameters: jsonb("field_parameters").$type<Record<string, unknown>>().notNull(),
  severity: text("severity").notNull(),
  recommendationPayload: jsonb("recommendation_payload")
    .$type<Record<string, unknown>>()
    .notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertProfileSchema = createInsertSchema(profilesTable);
export const insertAdvisorySchema = createInsertSchema(advisoriesTable);
export type ProfileRow = typeof profilesTable.$inferSelect;
export type AdvisoryRow = typeof advisoriesTable.$inferSelect;
export type InsertProfile = z.infer<typeof insertProfileSchema>;
export type InsertAdvisory = z.infer<typeof insertAdvisorySchema>;