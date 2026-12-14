import { eq, inArray } from "drizzle-orm";
import { db, memberships, user, workspaces } from "@tutordesk/db";

export async function deleteWorkspaceAndMembers(workspaceId: string) {
  return db.transaction(async (tx) => {
    const members = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(eq(memberships.workspaceId, workspaceId));

    const memberIds = members.map((member) => member.userId);

    await tx.delete(workspaces).where(eq(workspaces.id, workspaceId));

    if (memberIds.length === 0) {
      return { deletedWorkspace: true, deletedUsers: 0 };
    }

    const remaining = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(inArray(memberships.userId, memberIds));
    const remainingIds = new Set(remaining.map((member) => member.userId));
    const orphaned = memberIds.filter((id) => !remainingIds.has(id));

    if (orphaned.length > 0) {
      await tx.delete(user).where(inArray(user.id, orphaned));
    }

    return { deletedWorkspace: true, deletedUsers: orphaned.length };
  });
}
