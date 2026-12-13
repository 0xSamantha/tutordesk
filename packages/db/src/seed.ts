import "dotenv/config";
import { sqlClient } from "./client";

console.log("No seed data is defined for M0.");
await sqlClient.end();
