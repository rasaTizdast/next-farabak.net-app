import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

import { validateRuntimeSettings } from "./guard.mjs";

const require = createRequire(import.meta.url);
const nextRequire = createRequire(require.resolve("next/package.json"));
const { parse } = nextRequire("dotenv");
const systemKeys = [
  "PATH",
  "Path",
  "SystemRoot",
  "SYSTEMROOT",
  "ComSpec",
  "PATHEXT",
  "TEMP",
  "TMP",
  "WINDIR",
];

export async function readDotenvContents(projectRoot) {
  if (!path.isAbsolute(projectRoot)) throw new Error("An absolute project directory is required");
  const names = [
    ".env",
    ".env.local",
    ".env.development",
    ".env.development.local",
    ".env.production",
    ".env.production.local",
  ];
  const contents = [];
  for (const name of names) {
    try {
      contents.push(await readFile(path.join(projectRoot, name), "utf8"));
    } catch (error) {
      if (error?.code !== "ENOENT") throw new Error("Unable to read project environment files");
    }
  }
  return contents;
}

// The caller must supply contents from every dotenv file Next could load, immediately before launch.
export function buildTestEnvironment({
  parent,
  dotenvContents,
  provisioned,
  mode = "development",
}) {
  if (
    !parent ||
    !Array.isArray(dotenvContents) ||
    !provisioned ||
    !["development", "production"].includes(mode)
  ) {
    throw new Error("Invalid isolated process environment inputs");
  }
  const env = Object.create(null);
  for (const content of dotenvContents) {
    if (typeof content !== "string") throw new Error("Invalid dotenv contents");
    for (const key of Object.keys(parse(content))) env[key] = "";
  }
  for (const key of systemKeys) {
    if (typeof parent[key] === "string") env[key] = parent[key];
  }
  Object.assign(env, {
    NODE_ENV: mode,
    DATABASE_URL: provisioned.databaseUrl,
    TEST_DATABASE_URL: "",
    ADMIN_E2E_CURRENCY_URL: provisioned.currencyUrl,
    ADMIN_E2E_DISABLE_SMTP_FALLBACK: "1",
    ADMIN_E2E_S3_PATH_STYLE: "1",
    ADMIN_E2E_STATIC_CATALOG_PARAMS: "1",
    ADMIN_E2E_NEXT_DIST_DIR: provisioned.nextDistDir,
    NEXT_TELEMETRY_DISABLED: "1",
    BASE_URL: provisioned.appOrigin,
    NEXT_PUBLIC_BASE_URL: provisioned.appOrigin,
    LIARA_ENDPOINT: provisioned.storageOrigin,
    LIARA_BUCKET_URL: `${provisioned.storageOrigin}/${provisioned.bucket}`,
    NEXT_PUBLIC_LIARA_BUCKET_URL: `${provisioned.storageOrigin}/${provisioned.bucket}`,
    LIARA_BUCKET_NAME: provisioned.bucket,
    LIARA_ACCESS_KEY: provisioned.storageAccessKey,
    LIARA_SECRET_KEY: provisioned.storageSecretKey,
    MAIL_HOST: provisioned.mailHost,
    MAIL_PORT: provisioned.mailPort,
    MAIL_USER: provisioned.mailUser,
    MAIL_PASS: provisioned.mailPassword,
    MAIL_FROM: provisioned.mailFrom,
    JWT_SECRET: provisioned.jwtSecret,
    REFRESH_TOKEN_SECRET: provisioned.refreshSecret,
    AWS_REGION: "us-east-1",
    AWS_DEFAULT_REGION: "us-east-1",
    AWS_EC2_METADATA_DISABLED: "true",
    AWS_ACCESS_KEY_ID: "",
    AWS_SECRET_ACCESS_KEY: "",
    AWS_SESSION_TOKEN: "",
    AWS_PROFILE: "",
    AWS_SDK_LOAD_CONFIG: "0",
  });
  validateRuntimeSettings(env, provisioned);
  return env;
}
