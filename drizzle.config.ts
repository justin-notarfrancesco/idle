/**
 * drizzle-kit config. `generate` (schema → SQL in `drizzle/`) needs no
 * database; `migrate` applies the checked-in SQL to `DATABASE_URL`.
 *
 * Next.js loads `.env.local` itself at runtime; drizzle-kit runs outside
 * Next, so load it here the same way.
 */

import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: ".env.local" });

export default defineConfig({
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    // Empty string keeps `generate` (no DB needed) working without env.
    url: process.env.DATABASE_URL ?? "",
  },
});
