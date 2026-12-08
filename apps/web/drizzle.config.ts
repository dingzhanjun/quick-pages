import { defineConfig } from "drizzle-kit";

// drizzle-kit doesn't load .env files itself; Next.js does for the app.
try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on the real environment (e.g. in CI or production).
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  casing: "snake_case",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
