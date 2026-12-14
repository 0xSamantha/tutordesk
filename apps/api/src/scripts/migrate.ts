import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

config({ path: fileURLToPath(new URL("../../../../.env", import.meta.url)), quiet: true });

const connectionString = process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DIRECT_DATABASE_URL or DATABASE_URL is required.");
}

const migrationsFolder = fileURLToPath(
  new URL("../../../../packages/db/migrations", import.meta.url),
);
const client = postgres(connectionString, { max: 1, prepare: false });
const db = drizzle(client);

try {
  await migrate(db, { migrationsFolder });
  console.log("Database migrations applied.");
} finally {
  await client.end();
}
