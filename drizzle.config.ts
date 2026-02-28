import type { Config } from "drizzle-kit";

export default {
  schema: "./app/lib/schema.server.ts",
  out: "./migrations",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.DATABASE_PATH ?? "./data/xkcd-ai.db",
  },
} satisfies Config;
