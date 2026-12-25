export type WarrantyBranchCodeSource = {
  name: string;
  location?: string | null;
};

export function getWarrantyBranchCode(branch: WarrantyBranchCodeSource): string {
  return branch.location || branch.name.substring(0, 2).toUpperCase();
}
