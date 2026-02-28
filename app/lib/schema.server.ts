import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const videos = sqliteTable("videos", {
  id: text("id").primaryKey(),
  comicId: integer("comic_id").notNull(),
  comicTitle: text("comic_title").notNull().default(""),
  comicImageUrl: text("comic_image_url").notNull().default(""),
  theme: text("theme").notNull(),
  status: text("status", {
    enum: ["pending", "generating", "completed", "failed"],
  })
    .notNull()
    .default("pending"),
  videoUrl: text("video_url"),
  thumbsUp: integer("thumbs_up").notNull().default(0),
  runId: text("run_id"),
  errorMessage: text("error_message"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(datetime('now'))`),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(datetime('now'))`),
});

export type Video = typeof videos.$inferSelect;
export type NewVideo = typeof videos.$inferInsert;
