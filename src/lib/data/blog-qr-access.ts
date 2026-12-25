export function isBlogQrAccessAllowed({
  status,
  qrCodeKey,
  qrCodeExpiry,
  suppliedKey,
  now = new Date(),
}: {
  status: string;
  qrCodeKey: string | null | undefined;
  qrCodeExpiry: string | Date | null | undefined;
  suppliedKey: string | null | undefined;
  now?: Date;
}): boolean {
  if (!qrCodeKey) return status === "Published";
  if (!qrCodeExpiry || qrCodeExpiry === "never") return suppliedKey === qrCodeKey;

  const expiryTime =
    qrCodeExpiry instanceof Date ? qrCodeExpiry.getTime() : new Date(qrCodeExpiry).getTime();

  if (!Number.isFinite(expiryTime)) return false;
  if (now.getTime() > expiryTime) return status === "Published";

  return suppliedKey === qrCodeKey;
}
