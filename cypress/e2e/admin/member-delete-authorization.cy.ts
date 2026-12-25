export {};

const roles = { admin: "Admin", public: "Public", branchA: "Branch" } as const;
type Account = keyof typeof roles;
type Credentials = { username: string; password: string };
type Identity = { userId: number; role: (typeof roles)[Account] };
type SeededAdmin = { credentials: Credentials; identity: Identity };
type HttpResult = { status: number; text: string; body: unknown };
type MemberReference = { Membersid: number; Slug: string };

const membersUrl = "/api/members";
const profileUrl = "/api/auth/profile";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function memberIdOf(value: unknown) {
  if (!isRecord(value)) return undefined;
  const id = value.Membersid;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function memberReferences(body: unknown): MemberReference[] {
  if (!Array.isArray(body)) throw new Error("Expected an array from public members list");
  return body.map((row: unknown) => {
    const id = memberIdOf(row);
    if (id === undefined || !isRecord(row) || typeof row.Slug !== "string") {
      throw new Error("Public members list contains an invalid member reference");
    }
    return { Membersid: id, Slug: row.Slug };
  });
}

async function browserRequest(win: Window, url: string, init?: RequestInit): Promise<HttpResult> {
  const response = await win.fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    ...init,
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: response.status, text, body };
}

function login(win: Window, credentials: Credentials) {
  return browserRequest(win, "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
}

function profileMatches(response: HttpResult, identity: Identity) {
  if (response.status !== 200 || !isRecord(response.body)) return false;
  const user = response.body.user;
  return isRecord(user) && user.userId === identity.userId && user.role === identity.role;
}

function clearAuthentication() {
  cy.clearCookies({ log: false });
  cy.clearLocalStorage({ log: false });
  return cy.window({ log: false }).then((win) => win.sessionStorage.clear());
}

describe("Member deletion authorization over same-origin HTTP", () => {
  const unique = crypto.randomUUID();
  const shortId = unique.replaceAll("-", "").slice(0, 16);
  const fields = {
    Name: `N-${shortId}`,
    Role: `R-${shortId}`,
    main_description: `Member deletion fixture ${unique}`,
    Slug: `member-delete-${unique}`,
    phonenumber: null,
    main_pic: "",
  };
  let candidateId: number | undefined;
  let createAttempted = false;
  let seededAdmin: SeededAdmin | undefined;

  function matchesOwnedMember(body: unknown, id: number) {
    return (
      isRecord(body) &&
      body.Membersid === id &&
      Object.entries(fields).every(([key, value]) => body[key] === value)
    );
  }

  function loginAndVerify(account: Account, label: string) {
    return clearAuthentication()
      .then(() => cy.task<number>("admin:user-id", account, { log: false }))
      .then((userId) =>
        cy.task<Credentials>("admin:credentials", account, { log: false }).then((credentials) =>
          cy.window({ log: false }).then({ timeout: 45_000 }, async (win) => {
            const identity = { userId, role: roles[account] };
            const response = await login(win, credentials);
            expect(response.status, `${label} login status`).to.equal(200);
            expect(response.body, `${label} login role`).to.include({ role: identity.role });
            const profile = await browserRequest(win, profileUrl);
            expect(profile.status, `${label} profile status`).to.equal(200);
            expect(profileMatches(profile, identity), `${label} live seeded profile`).to.equal(
              true
            );
            if (account === "admin") seededAdmin = { credentials, identity };
          })
        )
      );
  }

  function exactMemberUrl() {
    if (candidateId === undefined) throw new Error("Member creation did not expose a valid ID");
    return `${membersUrl}/${candidateId}`;
  }

  function expectDenied(label: string, expectedStatus: 401 | 403) {
    return cy.window({ log: false }).then({ timeout: 25_000 }, async (win) => {
      const url = exactMemberUrl();
      const { status, text } = await browserRequest(win, url, { method: "DELETE" });
      expect(status, `${label} DELETE ${url}, response ${text}`).to.equal(expectedStatus);
      expect(text, `${label} denial leaks fixture ID`).not.to.match(
        new RegExp(`\\b${candidateId}\\b`)
      );
      for (const value of [fields.Name, fields.Role, fields.main_description, fields.Slug]) {
        expect(text, `${label} denial leaks fixture field ${value}`).not.to.include(value);
      }
    });
  }

  function expectMemberUnchanged(label: string) {
    return loginAndVerify("admin", `Admin after ${label}`).then(() =>
      cy.window({ log: false }).then({ timeout: 25_000 }, async (win) => {
        const { status, body } = await browserRequest(win, exactMemberUrl());
        expect(status, `Admin exact member read after ${label}`).to.equal(200);
        expect(body, `Exact owned member after ${label}`).to.include({
          Membersid: candidateId,
          ...fields,
        });
      })
    );
  }

  function publicMemberList(win: Window) {
    return browserRequest(win, membersUrl, { credentials: "omit" });
  }

  afterEach(() => {
    if (!createAttempted) return;

    return cy.window({ log: false }).then({ timeout: 150_000 }, async (win) => {
      const failures: string[] = [];

      async function check<T>(label: string, action: () => Promise<T>) {
        try {
          return await action();
        } catch (error) {
          failures.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
          return undefined;
        }
      }

      async function readPublicReferences() {
        const response = await publicMemberList(win);
        if (response.status !== 200) throw new Error(`expected HTTP 200, got ${response.status}`);
        return memberReferences(response.body);
      }

      if (candidateId === undefined) {
        await check("Recover member by unique slug", async () => {
          const matches = (await readPublicReferences()).filter((row) => row.Slug === fields.Slug);
          if (matches.length > 1) throw new Error("multiple rows match the fixture slug");
          candidateId = matches[0]?.Membersid;
        });
      }

      const id = candidateId;
      if (id !== undefined) {
        const url = exactMemberUrl();
        await check("Remove owned member if present", async () => {
          const row = await browserRequest(win, url);
          if (row.status === 404) return;
          if (row.status !== 200 || !matchesOwnedMember(row.body, id)) {
            throw new Error(`HTTP ${row.status} did not prove exact row ownership for ID ${id}`);
          }

          if (!seededAdmin) throw new Error("Seeded Admin identity is unavailable");
          const { credentials, identity } = seededAdmin;
          const profile = await browserRequest(win, profileUrl);
          if (!profileMatches(profile, identity)) {
            const response = await login(win, credentials);
            if (response.status !== 200) {
              throw new Error(`cleanup login expected HTTP 200, got ${response.status}`);
            }
            if (!profileMatches(await browserRequest(win, profileUrl), identity)) {
              throw new Error("cleanup login did not establish the seeded Admin profile");
            }
          }

          const result = await browserRequest(win, url, { method: "DELETE" });
          if (result.status !== 200) throw new Error(`expected HTTP 200, got ${result.status}`);
        });

        await check("Verify exact ID absence after cleanup", async () => {
          const result = await browserRequest(win, url);
          expect(result.status, `Owned member ID ${id} after cleanup`).to.equal(404);
        });
      }

      await check("Verify public list absence after cleanup", async () => {
        const rows = await readPublicReferences();
        expect(
          rows.some((row) => row.Membersid === id || row.Slug === fields.Slug),
          "Owned member ID or slug remains in the public list"
        ).to.equal(false);
      });

      expect(failures, "Member fixture cleanup failures").to.deep.equal([]);
    });
  });

  it("allows only Admin to delete the exact image-free member", { retries: 0 }, () => {
    cy.visit("/", { retryOnNetworkFailure: false, retryOnStatusCodeFailure: false });

    return loginAndVerify("admin", "Admin before creation")
      .then(() =>
        cy.window({ log: false }).then({ timeout: 25_000 }, async (win) => {
          const form = new win.FormData();
          form.set("name", fields.Name);
          form.set("role", fields.Role);
          form.set("desc", fields.main_description);
          form.set("slug", fields.Slug);
          createAttempted = true;
          const { status, body } = await browserRequest(win, `${membersUrl}/create`, {
            method: "POST",
            body: form,
          });
          candidateId = memberIdOf(body);
          expect(status, "Admin multipart member create status").to.equal(200);
          expect(candidateId, "Created member ID").to.be.a("number");
          expect(body, "Created exact image-free member").to.include(fields);
        })
      )
      .then(clearAuthentication)
      .then(() =>
        cy.window({ log: false }).then({ timeout: 25_000 }, async (win) => {
          const { status, body } = await browserRequest(win, profileUrl);
          expect(status, "Anonymous profile status").to.equal(200);
          expect(body, "Anonymous live profile").to.include({ user: null });
        })
      )
      .then(() => expectDenied("Anonymous", 401))
      .then(() => expectMemberUnchanged("Anonymous"))
      .then(() => loginAndVerify("public", "Public"))
      .then(() => expectDenied("Public", 403))
      .then(() => expectMemberUnchanged("Public"))
      .then(() => loginAndVerify("branchA", "Branch A"))
      .then(() => expectDenied("Branch A", 403))
      .then(() => expectMemberUnchanged("Branch A"))
      .then(() =>
        cy.window({ log: false }).then({ timeout: 65_000 }, async (win) => {
          const url = exactMemberUrl();
          const deletion = await browserRequest(win, url, { method: "DELETE" });
          expect(deletion.status, `Admin DELETE ${url}, response ${deletion.text}`).to.equal(200);
          expect(deletion.body, "Admin delete result").to.include({ success: true });

          const detail = await browserRequest(win, url);
          expect(detail.status, "Admin exact member read after deletion").to.equal(404);

          const list = await publicMemberList(win);
          expect(list.status, "Public members list after deletion").to.equal(200);
          expect(
            memberReferences(list.body).some(
              (row) => row.Membersid === candidateId || row.Slug === fields.Slug
            ),
            "Deleted member ID or slug remains in the public list"
          ).to.equal(false);
        })
      );
  });
});
