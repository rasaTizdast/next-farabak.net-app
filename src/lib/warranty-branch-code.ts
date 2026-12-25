import { prisma } from "@/lib/prisma";
import { getWarrantyBranchCode } from "@/lib/warranty-branch-code-format";

export async function userOwnsWarrantyBranchCode(userId: number, branchCode: string) {
  if (!Number.isSafeInteger(userId) || !branchCode) return false;

  const branches = await prisma.branch.findMany({
    where: { UserID: userId },
    select: { name: true, location: true },
  });

  return branches.some((branch) => getWarrantyBranchCode(branch) === branchCode);
}
