export function makeStorageCorsConfig(appOrigin) {
  let origin;
  try {
    origin = new URL(appOrigin);
  } catch {
    throw new Error("Invalid isolated app origin");
  }
  if (
    origin.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) ||
    !origin.port ||
    origin.username ||
    origin.password ||
    origin.origin !== appOrigin
  ) {
    throw new Error("Invalid isolated app origin");
  }
  return `<CORSConfiguration><CORSRule><AllowedOrigin>${origin.origin}</AllowedOrigin><AllowedMethod>PUT</AllowedMethod><AllowedMethod>GET</AllowedMethod><AllowedMethod>HEAD</AllowedMethod><AllowedHeader>*</AllowedHeader></CORSRule></CORSConfiguration>`;
}
