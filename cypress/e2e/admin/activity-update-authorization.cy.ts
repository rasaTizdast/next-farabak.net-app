export {};

type RoleKey = "public" | "branchA";
type RoleName = "Admin" | "Public" | "Branch";
type Method = "GET" | "POST" | "PUT";
type Credentials = { username: string; password: string };
type Reply = { status: number | null; bodyText: string; transportError: string | null };
type Profile = { user: { userId: number; role: string } | null };
type ActivityDetail = { id?: number; activityID?: number; description: string };
type Activity = { id?: number; title: string; Details_activity: ActivityDetail[] };
type ContentState = { title: string; detail: string };
type Fixture = {
  original: ContentState;
  updated: ContentState;
  denied: Record<"anonymous" | "public" | "branchA", ContentState>;
  baselineVerified: boolean;
  adminUserId: number;
  adminCredentials: Credentials | undefined;
  activityId: number;
  detailId: number;
};

const expectedRoles: Record<RoleKey, RoleName> = {
  public: "Public",
  branchA: "Branch",
};
const requestTimeout = 12_000;
const cleanupTimeout = 90_000;

let fixture: Fixture;
let activityAppOrigin: string;

function visitApp(path: string) {
  if (!activityAppOrigin) throw new Error("The guarded Admin app origin is unavailable");
  return cy.visit(new URL(path, activityAppOrigin).toString(), {
    timeout: 60_000,
    retryOnNetworkFailure: false,
    retryOnStatusCodeFailure: false,
  });
}

function makeFixture(): Fixture {
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  return {
    original: {
      title: "E2E activity " + suffix,
      detail: "E2E activity detail " + suffix,
    },
    updated: {
      title: "E2E updated activity " + suffix,
      detail: "E2E updated detail " + suffix,
    },
    denied: {
      anonymous: {
        title: "E2E anonymous attempt " + suffix,
        detail: "E2E anonymous detail " + suffix,
      },
      public: {
        title: "E2E Public attempt " + suffix,
        detail: "E2E Public detail " + suffix,
      },
      branchA: {
        title: "E2E Branch attempt " + suffix,
        detail: "E2E Branch detail " + suffix,
      },
    },
    baselineVerified: false,
    adminUserId: 0,
    adminCredentials: undefined,
    activityId: 0,
    detailId: 0,
  };
}

function parseJson<T>(bodyText: string): T | undefined {
  try {
    return JSON.parse(bodyText) as T;
  } catch {
    return undefined;
  }
}

function positiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

async function fetchJson(win: Window, method: Method, url: string, body?: unknown): Promise<Reply> {
  const init: RequestInit = {
    cache: "no-store",
    credentials: "same-origin",
    method,
    redirect: "error",
    signal: AbortSignal.timeout(requestTimeout),
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "content-type": "application/json" };
  }

  try {
    const response = await win.fetch(url, init);
    return { status: response.status, bodyText: await response.text(), transportError: null };
  } catch (error) {
    return {
      status: null,
      bodyText: "",
      transportError: error instanceof Error ? error.message : String(error),
    };
  }
}

function browserRequest(method: Method, url: string, body?: unknown) {
  return cy.window({ log: false }).then((win) => fetchJson(win, method, url, body));
}

function assertReply(reply: Reply, expectedStatus: number, label: string) {
  expect(reply.transportError, label + " transport").to.equal(null);
  expect(reply.status, label + " HTTP status; body: " + reply.bodyText).to.equal(expectedStatus);
}

function clearAuthentication() {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.window({ log: false }).then((win) => win.sessionStorage.clear()));
}

function verifyProfile(role: RoleName, userId?: number) {
  return browserRequest("GET", "/api/auth/profile").then((reply) => {
    assertReply(reply, 200, role + " live profile");
    const profile = parseJson<Profile>(reply.bodyText);
    expect(profile?.user, role + " live profile user").not.to.equal(null);
    expect(profile?.user?.role, role + " seeded role").to.equal(role);
    if (userId !== undefined) {
      expect(profile?.user?.userId, role + " seeded user ID").to.equal(userId);
    }
  });
}

function verifyAnonymousProfile() {
  return clearAuthentication().then(() =>
    browserRequest("GET", "/api/auth/profile").then((reply) => {
      assertReply(reply, 200, "Anonymous live profile");
      expect(parseJson<Profile>(reply.bodyText)?.user, "Anonymous profile identity").to.equal(null);
    })
  );
}

function loginAs(role: RoleKey) {
  const expectedRole = expectedRoles[role];
  return clearAuthentication()
    .then(() => cy.task<number>("admin:user-id", role, { log: false }))
    .then((userId) =>
      cy.task<string>("admin:user-role", role, { log: false }).then((databaseRole) => {
        expect(databaseRole, role + " seeded database role").to.equal(expectedRole);
        return cy.task<Credentials>("admin:credentials", role, { log: false }).then((credentials) =>
          browserRequest("POST", "/api/auth/login", credentials).then((reply) => {
            assertReply(reply, 200, role + " login");
            expect(
              parseJson<{ role?: string }>(reply.bodyText)?.role,
              role + " login role"
            ).to.equal(expectedRole);
            return verifyProfile(expectedRole, userId);
          })
        );
      })
    );
}

function loginAdminInBrowser() {
  return cy
    .then(() => visitApp("/auth/login"))
    .then(() => clearAuthentication())
    .then(() => cy.task<number>("admin:user-id", "admin", { log: false }))
    .then((userId) =>
      cy.task<string>("admin:user-role", "admin", { log: false }).then((databaseRole) => {
        expect(databaseRole, "seeded Admin database role").to.equal("Admin");
        return cy
          .task<Credentials>("admin:credentials", "admin", { log: false })
          .then((credentials) => {
            fixture.adminUserId = userId;
            fixture.adminCredentials = credentials;
            return browserRequest("POST", "/api/auth/login", credentials).then((reply) => {
              assertReply(reply, 200, "Admin browser login");
              expect(
                parseJson<{ role?: string }>(reply.bodyText)?.role,
                "Admin login role"
              ).to.equal("Admin");
              return verifyProfile("Admin", userId);
            });
          });
      })
    );
}

function readActivities(label: string) {
  return browserRequest("GET", "/api/activities").then((reply) => {
    assertReply(reply, 200, label + " GET /api/activities");
    const activities = parseJson<Activity[]>(reply.bodyText);
    expect(activities, label + " activity collection").to.be.an("array");
    return activities!;
  });
}

function expectExactActivity(
  activities: Activity[],
  expected: ContentState,
  label: string,
  checkIds = true
): Activity {
  expect(activities, label + " exact collection size").to.have.length(1);
  const activity = activities[0];
  expect(positiveSafeInteger(activity.id), label + " exact activity ID").to.equal(true);
  expect(activity.title, label + " exact activity title").to.equal(expected.title);
  expect(activity.Details_activity, label + " exact detail collection")
    .to.be.an("array")
    .and.have.length(1);
  const detail = activity.Details_activity[0];
  expect(positiveSafeInteger(detail.id), label + " exact detail ID").to.equal(true);
  expect(detail.activityID, label + " detail owner ID").to.equal(activity.id);
  expect(detail.description, label + " exact detail text").to.equal(expected.detail);

  if (checkIds) {
    if (fixture.activityId === 0) fixture.activityId = activity.id!;
    else expect(activity.id, label + " unchanged activity ID").to.equal(fixture.activityId);
    if (fixture.detailId === 0) fixture.detailId = detail.id!;
    else expect(detail.id, label + " unchanged detail ID").to.equal(fixture.detailId);
  }
  return activity;
}

function openAdminActivityEditor(expectedActivities: Activity[]) {
  cy.intercept("GET", "/api/admin/pages").as("loadAdminPages");
  visitApp("/admin/pages");
  cy.wait("@loadAdminPages", { log: false }).then(({ response }) => {
    expect(response?.statusCode, "Admin page-manager response").to.equal(200);
    const pageRows = response?.body?.rowNames as Array<{ editorType: string; name: string }>;
    expect(
      pageRows.some((row) => row.editorType === "activity"),
      "activity editor row"
    ).to.equal(true);
  });

  cy.intercept("GET", "/api/activities").as("loadActivityList");
  cy.get('button[aria-label="ویرایش فعالیت شرکت"]', { timeout: 15_000 }).click();
  cy.get('[role="dialog"][aria-labelledby="activity-editor-title"]').should("be.visible");
  return cy.wait("@loadActivityList", { log: false }).then(({ response }) => {
    expect(response?.statusCode, "ActivityEditor initial GET status").to.equal(200);
    expect(response?.body, "ActivityEditor exact initial collection").to.deep.equal(
      expectedActivities
    );
  });
}

function deniedBody(content: ContentState) {
  return [
    {
      id: fixture.activityId,
      title: content.title,
      Details_activity: [{ id: fixture.detailId, description: content.detail }],
    },
  ];
}

function expectDeniedUpdate(role: "anonymous" | "public" | "branchA", status: 401 | 403) {
  const attempt = fixture.denied[role];
  return browserRequest("PUT", "/api/activities", deniedBody(attempt)).then((reply) => {
    assertReply(reply, status, role + " exact activity PUT");
    expect(reply.bodyText, role + " denial does not expose unique title").not.to.include(
      attempt.title
    );
    expect(reply.bodyText, role + " denial does not expose unique detail").not.to.include(
      attempt.detail
    );
    return readActivities(role + " after denied PUT").then((activities) => {
      expectExactActivity(activities, fixture.original, role + " unchanged persistence");
    });
  });
}

function currentOwnedState(activity: Activity): ContentState | undefined {
  if (!Array.isArray(activity.Details_activity) || activity.Details_activity.length !== 1) {
    return undefined;
  }
  const detail = activity.Details_activity[0];
  const states = [
    fixture.original,
    fixture.updated,
    fixture.denied.anonymous,
    fixture.denied.public,
    fixture.denied.branchA,
  ];
  return states.find(
    (candidate) => candidate.title === activity.title && candidate.detail === detail.description
  );
}

async function ensureAdminForCleanup(win: Window, failures: string[]) {
  if (!fixture.adminCredentials || !positiveSafeInteger(fixture.adminUserId)) {
    failures.push("Cleanup refused: exact seeded Admin identity is unavailable");
    return false;
  }
  const profileReply = await fetchJson(win, "GET", "/api/auth/profile");
  const profile = parseJson<Profile>(profileReply.bodyText);
  if (
    profileReply.status === 200 &&
    profile?.user?.role === "Admin" &&
    profile.user.userId === fixture.adminUserId
  ) {
    return true;
  }

  const loginReply = await fetchJson(win, "POST", "/api/auth/login", fixture.adminCredentials);
  if (
    loginReply.transportError ||
    loginReply.status !== 200 ||
    parseJson<{ role?: string }>(loginReply.bodyText)?.role !== "Admin"
  ) {
    failures.push(
      "Cleanup Admin login failed: " + (loginReply.transportError ?? loginReply.status)
    );
    return false;
  }
  const verifiedReply = await fetchJson(win, "GET", "/api/auth/profile");
  const verified = parseJson<Profile>(verifiedReply.bodyText);
  if (
    verifiedReply.status !== 200 ||
    verified?.user?.role !== "Admin" ||
    verified.user.userId !== fixture.adminUserId
  ) {
    failures.push("Cleanup profile did not match the exact seeded Admin identity");
    return false;
  }
  return true;
}

async function cleanupOwnedActivity(win: Window): Promise<string[]> {
  const failures: string[] = [];
  if (!fixture.baselineVerified) return failures;
  if (!(await ensureAdminForCleanup(win, failures))) return failures;

  const read = await fetchJson(win, "GET", "/api/activities");
  if (read.transportError || read.status !== 200) {
    failures.push("Cleanup activity read failed: " + (read.transportError ?? read.status));
    return failures;
  }
  const activities = parseJson<Activity[]>(read.bodyText);
  if (!Array.isArray(activities)) {
    failures.push("Cleanup refused: activity response was not an array");
    return failures;
  }
  if (activities.length === 0) return failures;
  if (activities.length !== 1) {
    failures.push("Cleanup refused: entire replacement collection contains unexpected rows");
    return failures;
  }

  const activity = activities[0];
  const state = currentOwnedState(activity);
  const detail = activity.Details_activity?.[0];
  if (
    !state ||
    !positiveSafeInteger(activity.id) ||
    !positiveSafeInteger(detail?.id) ||
    detail?.activityID !== activity.id ||
    (fixture.activityId > 0 && activity.id !== fixture.activityId) ||
    (fixture.detailId > 0 && detail.id !== fixture.detailId)
  ) {
    failures.push("Cleanup refused: current row does not prove exact test ownership");
    return failures;
  }

  const deletion = await fetchJson(win, "PUT", "/api/activities", []);
  if (deletion.transportError || deletion.status !== 200) {
    failures.push(
      "Exact activity cleanup PUT failed: " + (deletion.transportError ?? deletion.status)
    );
    return failures;
  }
  const after = await fetchJson(win, "GET", "/api/activities");
  const remaining = parseJson<Activity[]>(after.bodyText);
  if (
    after.transportError ||
    after.status !== 200 ||
    !Array.isArray(remaining) ||
    remaining.length !== 0
  ) {
    failures.push("Cleanup verification failed: activity collection is not empty");
  }
  return failures;
}

// Role denials and persistence readbacks use browser window.fetch; Admin writes go through ActivityEditor.
describe("Admin company activity replacement authorization via browser HTTP and UI", () => {
  beforeEach(() => {
    fixture = makeFixture();
    return cy.task<string>("admin:app-origin", null, { log: false }).then((appOrigin) => {
      const origin = new URL(appOrigin);
      expect(origin.protocol, "guarded app protocol").to.equal("http:");
      expect(["127.0.0.1", "localhost"], "guarded app loopback host").to.include(origin.hostname);
      activityAppOrigin = origin.origin;
      const hostPattern = origin.host.replace(/\./g, "\\.");
      const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
      cy.intercept(
        {
          url: new RegExp(
            "^https?://(?!(?:" + hostPattern + "|" + loopbackHostPattern + ")(?:/|$))"
          ),
        },
        { statusCode: 503, body: "", log: false }
      );
      return loginAdminInBrowser().then(() =>
        readActivities("precondition").then((activities) => {
          expect(activities, "fresh guarded activity baseline must be empty").to.deep.equal([]);
          fixture.baselineVerified = true;
        })
      );
    });
  });

  afterEach(function () {
    if (!fixture.baselineVerified) return;
    const originalFailure = this.currentTest?.state === "failed";
    return cy
      .then({ timeout: cleanupTimeout }, () =>
        cy.window({ log: false }).then((win) => cleanupOwnedActivity(win))
      )
      .then((failures) => {
        if (failures.length === 0) return;
        const message = "Activity fixture cleanup incomplete:\n" + failures.join("\n");
        if (!originalFailure) throw new Error(message);
        Cypress.log({ name: "cleanup", message, consoleProps: () => ({ failures }) });
      });
  });

  it("denies non-admin replacement while preserving the exact activity, then saves through the Admin editor", () => {
    return verifyProfile("Admin", fixture.adminUserId)
      .then(() =>
        browserRequest("PUT", "/api/activities", [
          {
            title: fixture.original.title,
            Details_activity: [{ description: fixture.original.detail }],
          },
        ])
      )
      .then((reply) => assertReply(reply, 200, "Admin browser HTTP create PUT"))
      .then(() => readActivities("Admin browser HTTP create readback"))
      .then((activities) => {
        expectExactActivity(activities, fixture.original, "Admin browser HTTP create readback");
      })
      .then(() => verifyAnonymousProfile())
      .then(() => expectDeniedUpdate("anonymous", 401))
      .then(() => loginAs("public"))
      .then(() => expectDeniedUpdate("public", 403))
      .then(() => loginAs("branchA"))
      .then(() => expectDeniedUpdate("branchA", 403))
      .then(() => loginAdminInBrowser())
      .then(() =>
        openAdminActivityEditor([
          {
            id: fixture.activityId,
            title: fixture.original.title,
            Details_activity: [
              {
                id: fixture.detailId,
                activityID: fixture.activityId,
                description: fixture.original.detail,
              },
            ],
          },
        ])
      )
      .then(() => {
        cy.get('[role="dialog"] input[placeholder="عنوان فعالیت"]')
          .clear()
          .type(fixture.updated.title);
        cy.get('[role="dialog"] textarea[placeholder="توضیحات فعالیت"]')
          .clear()
          .type(fixture.updated.detail);
        cy.intercept("PUT", "/api/activities").as("updateActivity");
        cy.contains('[role="dialog"] button', "ثبت تغییرات").click();
        return cy.wait("@updateActivity", { log: false }).then(({ request, response }) => {
          expect(response?.statusCode, "Admin UI update HTTP status").to.equal(200);
          expect(request.body, "Admin UI exact update body").to.deep.equal([
            {
              id: fixture.activityId,
              title: fixture.updated.title,
              Details_activity: [{ id: fixture.detailId, description: fixture.updated.detail }],
            },
          ]);
        });
      })
      .then(() => {
        cy.get('[role="dialog"][aria-labelledby="activity-editor-title"]').should("not.exist");
        return readActivities("Admin update readback").then((activities) => {
          expectExactActivity(activities, fixture.updated, "Admin update readback");
        });
      });
  });
});
