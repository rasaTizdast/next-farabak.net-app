import { NextResponse } from "next/server";

export const PASSWORD_RESET_COOKIE_NAME = "passwordResetToken";

function getPasswordResetCookieOptions() {
  return {
    path: "/api/auth",
    httpOnly: true,
    secure:
      process.env.NODE_ENV === "production" ||
      process.env.BASE_URL?.startsWith("https://") === true,
    sameSite: "strict" as const,
  };
}

export function getPasswordResetToken(request: Request): string | null {
  const prefix = `${PASSWORD_RESET_COOKIE_NAME}=`;
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));

  return cookie?.slice(prefix.length) || null;
}

export function setPasswordResetCookie(response: NextResponse, token: string): void {
  response.cookies.set(PASSWORD_RESET_COOKIE_NAME, token, {
    ...getPasswordResetCookieOptions(),
    maxAge: 15 * 60,
  });
  response.headers.set("Cache-Control", "no-store");
}

export function clearPasswordResetCookie(response: NextResponse): void {
  response.cookies.set(PASSWORD_RESET_COOKIE_NAME, "", {
    ...getPasswordResetCookieOptions(),
    maxAge: 0,
  });
}
