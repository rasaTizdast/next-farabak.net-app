export {};

type RoleKey = "admin" | "public" | "branchA";
type RoleName = "Admin" | "Public" | "Branch";
type ApiMethod = "GET" | "POST" | "PUT" | "DELETE";
type AuthProfile = { user: { userId: number; role: string } | null };
type Faq = {
  FaqDetailsid: number;
  Q: string;
  A: string;
  Available: boolean;
};
type FaqValues = Pick<Faq, "Q" | "A" | "Available">;
type FaqList = { faqs: Faq[] };
type FaqResponse = { faq: Faq };
type DeniedResponse = {
  method: ApiMethod;
  url: string;
  status: number;
  bodyText: string;
};
type NativeResponse = {
  status: number | null;
  body: unknown;
  bodyText: string;
  transportError: string | null;
};
type Fixture = {
  suffix: string;
  original: FaqValues;
  attempted: FaqValues;
  updated: FaqValues;
  faqId: number | undefined;
  postIdCandidate: number | undefined;
};

const expectedRoles: Record<RoleKey, RoleName> = {
  admin: "Admin",
  public: "Public",
  branchA: "Branch",
};

const faqListUrl = "/api/admin/faqs";
const cleanupTimeoutMs = 5_000;
let fixture: Fixture | undefined;

function makeFixture(): Fixture {
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12);
  return {
    suffix,
    original: {
      Q: `faqrole-${suffix}-q`,
      A: `faqrole-${suffix}-a`,
      Available: true,
    },
    attempted: {
      Q: `faqrole-${suffix}-wq`,
      A: `faqrole-${suffix}-wa`,
      Available: false,
    },
    updated: {
      Q: `faqrole-${suffix}-uq`,
      A: `faqrole-${suffix}-ua`,
      Available: false,
    },
    faqId: undefined,
    postIdCandidate: undefined,
  };
}

function apiRequest<T = unknown>(
  method: ApiMethod,
  url: string,
  body?: unknown
): Cypress.Chainable<Cypress.Response<T>> {
  return cy.request<T>({
    method,
    url,
    ...(body === undefined ? {} : { body }),
    failOnStatusCode: false,
    retryOnNetworkFailure: false,
    retryOnStatusCodeFailure: false,
    log: false,
  });
}

function responseText(body: unknown): string {
  return typeof body === "string" ? body : JSON.stringify(body ?? null);
}

function valuesMatch(actual: Faq | undefined, expected: FaqValues): boolean {
  return (
    actual !== undefined &&
    actual.Q === expected.Q &&
    actual.A === expected.A &&
    actual.Available === expected.Available
  );
}

function expectFaqValues(actual: Faq, id: number, expected: FaqValues, label: string) {
  expect(actual, `${label} exact FAQ ID`).to.include({ FaqDetailsid: id });
  expect(actual, `${label} exact FAQ values`).to.include(expected);
}

function clearAuthentication() {
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() => cy.window({ log: false }).then((win) => win.sessionStorage.clear()));
}

function loginAs(role: RoleKey): Cypress.Chainable<number> {
  const expectedRole = expectedRoles[role];
  return clearAuthentication()
    .then(() => cy.task<number>("admin:user-id", role, { log: false }))
    .then((userId) =>
      cy
        .task<string>("admin:user-role", role, { log: false })
        .then((seededRole) => {
          expect(seededRole, `${role} seeded database role`).to.equal(expectedRole);
          return cy.task<{ username: string; password: string }>("admin:credentials", role, {
            log: false,
          });
        })
        .then(({ username, password }) => {
          return apiRequest<{ role: string }>("POST", "/api/auth/login", {
            username,
            password,
          }).then(({ status, body }) => {
            expect(status, `${role} login status`).to.equal(200);
            expect(body.role, `${role} login role`).to.equal(expectedRole);
            return apiRequest<AuthProfile>("GET", "/api/auth/profile").then(
              ({ status: profileStatus, body: profileBody }) => {
                expect(profileStatus, `${role} live profile status`).to.equal(200);
                expect(profileBody.user, `${role} live profile user`).not.to.equal(null);
                expect(profileBody.user?.userId, `${role} live seeded user ID`).to.equal(userId);
                expect(profileBody.user?.role, `${role} live profile role`).to.equal(expectedRole);
                return userId;
              }
            );
          });
        })
    );
}

function verifyUnauthenticatedProfile() {
  return clearAuthentication().then(() =>
    apiRequest<AuthProfile>("GET", "/api/auth/profile").then(({ status, body }) => {
      expect(status, "unauthenticated profile status").to.equal(200);
      expect(body.user, "unauthenticated profile user").to.equal(null);
    })
  );
}

function readFaqByQuestion(question: string, expected: FaqValues): Cypress.Chainable<Faq> {
  return apiRequest<FaqList>("GET", faqListUrl).then(({ status, body }) => {
    expect(status, "Admin FAQ list status").to.equal(200);
    expect(body.faqs, "Admin FAQ list rows").to.be.an("array");
    const matches = body.faqs.filter((faq) => faq.Q === question);
    expect(matches, `Admin list has one FAQ for ${question}`).to.have.length(1);
    const listedFaq = matches[0];
    expect(listedFaq, "Admin list FAQ exact values").to.include(expected);
    expect(listedFaq.FaqDetailsid, "Admin list FAQ ID").to.be.a("number").and.to.be.greaterThan(0);
    fixture!.faqId = listedFaq.FaqDetailsid;
    return apiRequest<FaqResponse>("GET", `${faqListUrl}/${listedFaq.FaqDetailsid}`).then(
      ({ status: detailStatus, body: detailBody }) => {
        expect(detailStatus, "Admin FAQ detail status").to.equal(200);
        expectFaqValues(detailBody.faq, listedFaq.FaqDetailsid, expected, "Admin FAQ detail");
        return detailBody.faq;
      }
    );
  });
}

function verifyOriginalFaqAndNoAttempt(label: string): Cypress.Chainable<null> {
  const currentFixture = fixture!;
  return apiRequest<FaqList>("GET", faqListUrl)
    .then(({ status, body }) => {
      expect(status, `${label} Admin FAQ list status`).to.equal(200);
      expect(body.faqs, `${label} Admin FAQ list rows`).to.be.an("array");
      const matches = body.faqs.filter((faq) => faq.Q === currentFixture.original.Q);
      expect(matches, `${label} original FAQ remains unique`).to.have.length(1);
      expectFaqValues(matches[0], currentFixture.faqId!, currentFixture.original, `${label} list`);
      [currentFixture.attempted.Q, currentFixture.updated.Q].forEach((value) => {
        expect(JSON.stringify(body), `${label} Admin list excludes ${value}`).not.to.include(value);
      });
      return apiRequest<FaqResponse>("GET", `${faqListUrl}/${currentFixture.faqId}`);
    })
    .then(({ status, body }) => {
      expect(status, `${label} Admin FAQ detail status`).to.equal(200);
      expectFaqValues(body.faq, currentFixture.faqId!, currentFixture.original, `${label} detail`);
      expect(JSON.stringify(body), `${label} detail excludes attempted FAQ values`)
        .not.to.include(currentFixture.attempted.Q)
        .and.not.to.include(currentFixture.attempted.A);
      return cy.wrap(null, { log: false });
    });
}

function deniedCalls(): Array<{ method: ApiMethod; url: string; body?: FaqValues }> {
  return [
    { method: "GET", url: faqListUrl },
    { method: "POST", url: faqListUrl, body: fixture!.attempted },
    { method: "GET", url: `${faqListUrl}/${fixture!.faqId}` },
    { method: "PUT", url: `${faqListUrl}/${fixture!.faqId}`, body: fixture!.attempted },
    { method: "DELETE", url: `${faqListUrl}/${fixture!.faqId}` },
  ];
}

function runDeniedMatrix(): Cypress.Chainable<DeniedResponse[]> {
  const calls = deniedCalls();
  const responses: DeniedResponse[] = [];
  const send = (index: number): Cypress.Chainable<DeniedResponse[]> => {
    const call = calls[index];
    if (!call) return cy.wrap(responses, { log: false });
    return apiRequest(call.method, call.url, call.body).then(({ status, body }) => {
      responses.push({ ...call, status, bodyText: responseText(body) });
      return send(index + 1);
    });
  };
  return send(0);
}

function assertDeniedResponses(
  responses: DeniedResponse[],
  expectedStatus: 401 | 403,
  roleLabel: string
) {
  const currentFixture = fixture!;
  expect(responses, `${roleLabel} protected FAQ call count`).to.have.length(5);
  responses.forEach((result) => {
    expect(result.status, `${roleLabel} ${result.method} ${result.url} status`).to.equal(
      expectedStatus
    );
    [
      currentFixture.original.Q,
      currentFixture.original.A,
      currentFixture.attempted.Q,
      currentFixture.attempted.A,
      currentFixture.updated.Q,
      currentFixture.updated.A,
    ].forEach((value) => {
      expect(result.bodyText, `${roleLabel} denial does not echo ${value}`).not.to.include(value);
    });
    const exactFixtureId = new RegExp(`(^|[^0-9])${currentFixture.faqId}([^0-9]|$)`);
    expect(result.bodyText, `${roleLabel} denial does not echo FAQ ID`).not.to.match(
      exactFixtureId
    );
  });
}

function runRoleMatrix(role: "anonymous" | "public" | "branchA"): Cypress.Chainable<null> {
  const expectedStatus: 401 | 403 = role === "anonymous" ? 401 : 403;
  const roleLabel = role === "branchA" ? "Branch A" : role === "public" ? "Public" : "anonymous";
  const prepare: Cypress.Chainable<null> =
    role === "anonymous"
      ? verifyUnauthenticatedProfile().then(() => cy.wrap(null, { log: false }))
      : loginAs(role).then(() => cy.wrap(null, { log: false }));
  return prepare
    .then(() => runDeniedMatrix())
    .then((responses) => loginAs("admin").then(() => ({ responses, expectedStatus, roleLabel })))
    .then(({ responses, expectedStatus: status, roleLabel: label }) =>
      verifyOriginalFaqAndNoAttempt(`${label} denied matrix`).then(() => {
        assertDeniedResponses(responses, status, label);
        return cy.wrap(null, { log: false });
      })
    );
}

function nativeRequest(
  win: Window,
  method: ApiMethod,
  url: string,
  body?: unknown
): Promise<NativeResponse> {
  const controller = new AbortController();
  const init: RequestInit = {
    cache: "no-store",
    credentials: "include",
    method,
    redirect: "error",
    signal: controller.signal,
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "content-type": "application/json" };
  }
  const timeoutId = win.setTimeout(() => controller.abort(), cleanupTimeoutMs);
  return win
    .fetch(url, init)
    .then(async (response) => {
      const bodyText = await response.text();
      let parsedBody: unknown = bodyText;
      try {
        parsedBody = JSON.parse(bodyText);
      } catch {
        // Keep a non-JSON response available for the cleanup report.
      }
      return {
        status: response.status,
        body: parsedBody,
        bodyText,
        transportError: null,
      };
    })
    .catch((error: unknown) => ({
      status: null,
      body: null,
      bodyText: "",
      transportError: error instanceof Error ? error.message : String(error),
    }))
    .finally(() => win.clearTimeout(timeoutId));
}

function nativeFaqList(response: NativeResponse, failures: string[], label: string): Faq[] | null {
  if (response.status !== 200 || response.transportError) {
    failures.push(
      `${label}: expected HTTP 200, got ${response.status ?? "transport error"}${response.transportError ? ` (${response.transportError})` : ""}`
    );
    return null;
  }
  const body = response.body as FaqList | null;
  if (!body || !Array.isArray(body.faqs)) {
    failures.push(`${label}: response did not contain an FAQ list`);
    return null;
  }
  return body.faqs;
}

function exactReservedValues(faq: Faq): FaqValues | undefined {
  if (!fixture) return undefined;
  return [fixture.original, fixture.attempted, fixture.updated].find((values) =>
    valuesMatch(faq, values)
  );
}

function isReservedQuestion(question: string): boolean {
  return Boolean(
    fixture && [fixture.original.Q, fixture.attempted.Q, fixture.updated.Q].includes(question)
  );
}

async function cleanupOneFaq(win: Window, id: number, failures: string[]): Promise<void> {
  const listBeforeResponse = await nativeRequest(win, "GET", faqListUrl);
  const listBefore = nativeFaqList(listBeforeResponse, failures, `cleanup FAQ ${id} fresh list`);
  const detailBefore = await nativeRequest(win, "GET", `${faqListUrl}/${id}`);
  const listedRows = listBefore?.filter((faq) => faq.FaqDetailsid === id) ?? [];

  if (detailBefore.status === 404 && listedRows.length === 0 && listBefore !== null) return;
  if (listBefore === null) return;
  if (listedRows.length !== 1) {
    failures.push(`cleanup FAQ ${id}: exact ID was not present once in the fresh Admin list`);
    return;
  }
  if (detailBefore.status !== 200 || detailBefore.transportError) {
    failures.push(
      `cleanup FAQ ${id}: expected HTTP 200 detail before deletion, got ${detailBefore.status ?? "transport error"}${detailBefore.transportError ? ` (${detailBefore.transportError})` : ""}`
    );
    return;
  }

  const listedFaq = listedRows[0];
  const detailBody = detailBefore.body as FaqResponse | null;
  const detailFaq = detailBody?.faq;
  const allowedState = detailFaq && exactReservedValues(detailFaq);
  if (
    !detailFaq ||
    !allowedState ||
    !isReservedQuestion(detailFaq.Q) ||
    detailFaq.FaqDetailsid !== id ||
    !valuesMatch(listedFaq, allowedState) ||
    listedFaq.Q !== detailFaq.Q
  ) {
    failures.push(
      `cleanup FAQ ${id}: current Admin list/detail values did not prove test ownership`
    );
    return;
  }

  const deletion = await nativeRequest(win, "DELETE", `${faqListUrl}/${id}`);
  if (deletion.status !== 200 || deletion.transportError) {
    failures.push(
      `cleanup FAQ ${id}: expected HTTP 200 delete, got ${deletion.status ?? "transport error"}${deletion.transportError ? ` (${deletion.transportError})` : ""}`
    );
  }

  const [detailAfter, listAfterResponse] = await Promise.all([
    nativeRequest(win, "GET", `${faqListUrl}/${id}`),
    nativeRequest(win, "GET", faqListUrl),
  ]);
  const listAfter = nativeFaqList(listAfterResponse, failures, `cleanup FAQ ${id} absence list`);
  if (detailAfter.status !== 404 || detailAfter.transportError) {
    failures.push(
      `cleanup FAQ ${id}: expected exact detail absence (404), got ${detailAfter.status ?? "transport error"}${detailAfter.transportError ? ` (${detailAfter.transportError})` : ""}`
    );
  }
  if (listAfter?.some((faq) => faq.FaqDetailsid === id)) {
    failures.push(`cleanup FAQ ${id}: exact FAQ ID remains in the Admin list`);
  }
}

function cleanupOwnedFaqs(): Cypress.Chainable<null> {
  if (!fixture) return cy.wrap(null, { log: false });
  const currentFixture = fixture;
  const failures: string[] = [];
  return cy
    .task<{ username: string; password: string }>("admin:credentials", "admin", {
      log: false,
    })
    .then((credentials) =>
      cy.task<number>("admin:user-id", "admin", { log: false }).then((adminUserId) =>
        cy.task<string>("admin:user-role", "admin", { log: false }).then((databaseRole) =>
          cy
            .clearCookies({ log: false })
            .then(() => cy.clearLocalStorage({ log: false }))
            .then(() => cy.window({ log: false }))
            .then(async (win) => {
              if (databaseRole !== "Admin") {
                failures.push("cleanup: seeded Admin database role could not be verified");
              } else {
                const login = await nativeRequest(win, "POST", "/api/auth/login", credentials);
                if (login.status !== 200 || login.transportError) {
                  failures.push(
                    `cleanup: Admin login failed with ${login.status ?? "transport error"}${login.transportError ? ` (${login.transportError})` : ""}`
                  );
                } else {
                  const profileResponse = await nativeRequest(win, "GET", "/api/auth/profile");
                  const profile = profileResponse.body as AuthProfile | null;
                  if (
                    profileResponse.status !== 200 ||
                    profileResponse.transportError ||
                    profile?.user?.userId !== adminUserId ||
                    profile.user.role !== "Admin"
                  ) {
                    failures.push("cleanup: live profile did not prove the seeded Admin identity");
                  } else {
                    const initialListResponse = await nativeRequest(win, "GET", faqListUrl);
                    const initialList = nativeFaqList(
                      initialListResponse,
                      failures,
                      "cleanup initial Admin FAQ list"
                    );
                    const ids = new Set<number>();
                    if (currentFixture.faqId !== undefined) ids.add(currentFixture.faqId);
                    if (initialList !== null) {
                      initialList.forEach((faq) => {
                        if (!isReservedQuestion(faq.Q)) return;
                        if (!exactReservedValues(faq)) {
                          failures.push(
                            `cleanup: reserved test question ${faq.Q} had unexpected values and was preserved`
                          );
                          return;
                        }
                        if (Number.isSafeInteger(faq.FaqDetailsid) && faq.FaqDetailsid > 0) {
                          ids.add(faq.FaqDetailsid);
                          if (
                            faq.Q === currentFixture.original.Q &&
                            currentFixture.faqId === undefined
                          ) {
                            currentFixture.faqId = faq.FaqDetailsid;
                          }
                        } else {
                          failures.push("cleanup: reserved test question had an invalid FAQ ID");
                        }
                      });
                    }
                    for (const id of ids) await cleanupOneFaq(win, id, failures);
                  }
                }
              }
              if (failures.length > 0) {
                throw new Error(`FAQ authorization cleanup failed:\n${failures.join("\n")}`);
              }
              return null;
            })
        )
      )
    );
}

describe("Admin FAQ authorization over same-origin HTTP", () => {
  beforeEach(() => {
    fixture = makeFixture();
    cy.visit("/");
  });

  afterEach(() => cleanupOwnedFaqs());

  it("allows only Admin to read or mutate FAQ management APIs", () => {
    return verifyUnauthenticatedProfile()
      .then(() => loginAs("admin"))
      .then(() => loginAs("public"))
      .then(() => loginAs("branchA"))
      .then(() => loginAs("admin"))
      .then(() => apiRequest<FaqResponse>("POST", faqListUrl, fixture!.original))
      .then(({ status, body }) => {
        expect(status, "Admin FAQ create status").to.equal(201);
        const candidateId = body.faq?.FaqDetailsid;
        fixture!.postIdCandidate = Number.isSafeInteger(candidateId) ? candidateId : undefined;
        return apiRequest<FaqList>("GET", faqListUrl).then(
          ({ status: listStatus, body: listBody }) => {
            expect(listStatus, "Admin FAQ list after create").to.equal(200);
            const matches = listBody.faqs.filter((faq) => faq.Q === fixture!.original.Q);
            expect(matches, "created FAQ recovered by exact unique question").to.have.length(1);
            fixture!.faqId = matches[0].FaqDetailsid;
            expect(matches[0], "created FAQ exact Q/A/Available values").to.include(
              fixture!.original
            );
            expect(fixture!.faqId, "created FAQ has exact positive ID")
              .to.be.a("number")
              .and.to.be.greaterThan(0);
            if (fixture!.postIdCandidate !== undefined) {
              expect(fixture!.postIdCandidate, "POST FAQ ID agrees with exact list row").to.equal(
                fixture!.faqId
              );
            }
            return readFaqByQuestion(fixture!.original.Q, fixture!.original);
          }
        );
      })
      .then(() => runRoleMatrix("anonymous"))
      .then(() => runRoleMatrix("public"))
      .then(() => runRoleMatrix("branchA"))
      .then(() => loginAs("admin"))
      .then(() => readFaqByQuestion(fixture!.original.Q, fixture!.original))
      .then(() =>
        apiRequest<FaqResponse>("PUT", `${faqListUrl}/${fixture!.faqId}`, fixture!.updated).then(
          ({ status, body }) => {
            expect(status, "Admin FAQ update status").to.equal(200);
            expectFaqValues(
              body.faq,
              fixture!.faqId!,
              fixture!.updated,
              "Admin FAQ update response"
            );
          }
        )
      )
      .then(() => readFaqByQuestion(fixture!.updated.Q, fixture!.updated))
      .then(() => readFaqByQuestion(fixture!.updated.Q, fixture!.updated))
      .then(() =>
        apiRequest("DELETE", `${faqListUrl}/${fixture!.faqId}`).then(({ status }) => {
          expect(status, "Admin exact FAQ delete status").to.equal(200);
        })
      )
      .then(() => apiRequest("GET", `${faqListUrl}/${fixture!.faqId}`))
      .then(({ status }) => {
        expect(status, "deleted Admin FAQ exact detail status").to.equal(404);
        return apiRequest<FaqList>("GET", faqListUrl);
      })
      .then(({ status, body }) => {
        expect(status, "Admin FAQ list after delete status").to.equal(200);
        expect(
          body.faqs.some((faq) => faq.FaqDetailsid === fixture!.faqId),
          "deleted FAQ ID absent"
        ).to.equal(false);
        [fixture!.original.Q, fixture!.attempted.Q, fixture!.updated.Q].forEach((question) => {
          expect(
            body.faqs.some((faq) => faq.Q === question),
            `deleted test FAQ ${question} absent`
          ).to.equal(false);
        });
      });
  });
});
