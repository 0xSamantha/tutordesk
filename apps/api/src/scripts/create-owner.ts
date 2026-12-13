import { eq } from "drizzle-orm";
import { db, memberships, sqlClient, user as userTable, workspaces } from "@tutordesk/db";
import { createOwnerInputSchema } from "@tutordesk/shared";
import { auth } from "../auth";

function readArg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : undefined;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function usage(): string {
  return [
    "Usage:",
    '  npm run create-owner -- --email you@example.com --name "Your Name" --workspace "Your Tutoring Business"',
    "",
    "Required:",
    "  --email      Owner email",
    "  --name       Owner display name",
    "  --workspace  Workspace/business name",
    "",
    "Optional:",
    "  --password   Owner password (or set OWNER_PASSWORD)",
    "  --slug       Workspace slug (defaults to a slug of --workspace)",
    "  --timezone   IANA timezone (default America/Los_Angeles)",
  ].join("\n");
}

const email = readArg("email");
const name = readArg("name");
const workspaceName = readArg("workspace");
const password = readArg("password") ?? process.env.OWNER_PASSWORD;
const workspaceSlug = readArg("slug") ?? (workspaceName ? slugify(workspaceName) : undefined);
const timeZone = readArg("timezone") ?? "America/Los_Angeles";

if (!email || !name || !workspaceName || !password || !workspaceSlug) {
  console.error(usage());
  process.exit(1);
}

const input = createOwnerInputSchema.parse({
  email,
  password,
  name,
  workspaceName,
  workspaceSlug,
  timeZone,
});

try {
  const existing = await db
    .select({ id: userTable.id })
    .from(userTable)
    .where(eq(userTable.email, input.email))
    .limit(1);

  if (existing.length > 0) {
    throw new Error("A user with that email already exists.");
  }

  const existingWorkspace = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.slug, input.workspaceSlug))
    .limit(1);

  if (existingWorkspace.length > 0) {
    throw new Error("A workspace with that slug already exists.");
  }

  const signUp = await auth.api.signUpEmail({
    body: {
      email: input.email,
      password: input.password,
      name: input.name,
    },
  });

  const ownerId = signUp.user.id;

  const workspace = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(workspaces)
      .values({
        name: input.workspaceName,
        slug: input.workspaceSlug,
        timezone: input.timeZone,
      })
      .returning();

    if (!created) {
      throw new Error("Workspace creation failed.");
    }

    await tx.insert(memberships).values({
      workspaceId: created.id,
      userId: ownerId,
      role: "owner",
      status: "active",
    });

    return created;
  });

  console.log("Owner created.");
  console.log(`  Email: ${input.email}`);
  console.log(`  Workspace: ${workspace.name} (${workspace.slug})`);
  console.log("Sign in at /login.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Owner creation failed.");
  process.exitCode = 1;
} finally {
  await sqlClient.end();
}
