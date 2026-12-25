/** Select path-style URLs only for the explicitly isolated local test service. */
export function localStorageOptions(): { s3ForcePathStyle?: true } {
  if (process.env.ADMIN_E2E_S3_PATH_STYLE !== "1") return {};
  let endpoint: URL;
  try {
    endpoint = new URL(process.env.LIARA_ENDPOINT ?? "");
  } catch {
    throw new Error("Invalid isolated storage endpoint");
  }
  if (
    endpoint.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(endpoint.hostname) ||
    !endpoint.port ||
    endpoint.username ||
    endpoint.password ||
    endpoint.pathname !== "/" ||
    endpoint.search ||
    endpoint.hash
  ) {
    throw new Error("Invalid isolated storage endpoint");
  }
  return { s3ForcePathStyle: true };
}
