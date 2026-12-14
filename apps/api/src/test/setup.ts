import { fileURLToPath } from "node:url";
import { config } from "dotenv";

config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)), quiet: true });

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? "silent";
process.env.DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://tutordesk:tutordesk@localhost:5433/tutordesk";
process.env.BETTER_AUTH_SECRET =
  process.env.BETTER_AUTH_SECRET ?? "test-secret-with-at-least-thirty-two-characters";
process.env.BETTER_AUTH_URL = process.env.BETTER_AUTH_URL ?? "http://localhost:4000";
process.env.WEB_ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:5173";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:5173";
process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_test_tutordesk";
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? "sk_test_tutordesk";
process.env.RATE_LIMIT_ENABLED = "false";
