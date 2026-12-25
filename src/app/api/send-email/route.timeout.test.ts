// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createTransport, sendMail } = vi.hoisted(() => ({
  createTransport: vi.fn(),
  sendMail: vi.fn(),
}));
const { mockRequireAuth } = vi.hoisted(() => ({ mockRequireAuth: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport } }));
vi.mock("@/lib/auth", () => ({ requireAuth: mockRequireAuth }));

describe("SMTP timeout isolation", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    sendMail.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
    createTransport.mockReturnValue({ sendMail });
    sendMail.mockRejectedValueOnce(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }));
    sendMail.mockResolvedValueOnce({ messageId: "test" });
    vi.stubEnv("MAIL_HOST", "127.0.0.1");
    vi.stubEnv("MAIL_PORT", "1025");
    mockRequireAuth.mockResolvedValue({ userId: "1", username: "admin", role: "Admin" });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  async function send() {
    const { POST } = await import("./route");
    return POST(
      new Request("http://localhost/", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to: "test@example.invalid", subject: "test", text: "test" }),
      })
    );
  }

  it("does not try a second SMTP port in isolated test mode", async () => {
    vi.stubEnv("ADMIN_E2E_DISABLE_SMTP_FALLBACK", "1");
    expect((await send()).status).toBe(500);
    expect(createTransport).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it("keeps the normal timeout fallback when test mode is absent", async () => {
    vi.stubEnv("ADMIN_E2E_DISABLE_SMTP_FALLBACK", "");
    expect((await send()).status).toBe(200);
    expect(createTransport).toHaveBeenCalledTimes(2);
    expect(createTransport.mock.calls[1][0].port).toBe(587);
  });
});
