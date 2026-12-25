import type { AuthUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Restrict branch-scoped resources to admins and the branch's owner. */
export async function canAccessBranch(user: AuthUser, branchId: number): Promise<boolean> {
  if (typeof user.role !== "string") return false;
  const role = user.role.toLowerCase();
  if (role === "admin") return true;
  if (role !== "branch") return false;
  const userId = Number(user.userId);
  if (!Number.isSafeInteger(userId) || userId < 1) return false;
  return Boolean(
    await prisma.branch.findFirst({
      where: { branchid: branchId, UserID: userId },
      select: { branchid: true },
    })
  );
}
