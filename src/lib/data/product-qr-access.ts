export function isProductQrCodeExpiryValid(
  expiryValue: string | null | undefined,
  now: Date = new Date()
): boolean {
  if (expiryValue === "never") return true;
  if (!expiryValue) return false;

  const expiryTime = new Date(expiryValue).getTime();
  return Number.isFinite(expiryTime) && now.getTime() <= expiryTime;
}
