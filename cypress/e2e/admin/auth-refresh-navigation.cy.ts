type SeededRole = "admin" | "branchA" | "public";
type ProfileRole = "Admin" | "Branch" | "Public";

type AuthProfile = {
  userId: number;
  role: string;
};

function verifyLiveProfile(expectedUserId: number, expectedRole: ProfileRole) {
  return cy
    .request<{ user: AuthProfile | null }>({ url: "/api/auth/profile", log: false })
    .then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.user).to.not.equal(null);
      expect(body.user?.userId).to.equal(expectedUserId);
      expect(body.user?.role).to.equal(expectedRole);
    });
}

function loginThroughApi(role: SeededRole, expectedRole: ProfileRole) {
  return cy.task<number>("admin:user-id", role, { log: false }).then((userId) => {
    return cy
      .task<{ username: string; password: string }>("admin:credentials", role, { log: false })
      .then(({ username, password }) => {
        return cy
          .request({
            method: "POST",
            url: "/api/auth/login",
            body: { username, password },
            log: false,
          })
          .then(({ status, body }) => {
            expect(status).to.equal(200);
            expect(body.role).to.equal(expectedRole);
            return cy
              .getCookie("accessToken", { log: false })
              .should("exist")
              .then(() => cy.getCookie("refreshToken", { log: false }).should("exist"))
              .then(() => verifyLiveProfile(userId, expectedRole))
              .then(() => userId);
          });
      });
  });
}

describe("AUTH-REFRESH-001 and AUTH-REFRESH-002: browser role checks after refresh", () => {
  beforeEach(() => {
    cy.visit("/");
    cy.clearCookies({ log: false });
    cy.clearLocalStorage({ log: false });
    cy.window({ log: false }).then((window) => window.sessionStorage.clear());
  });

  it("keeps an Admin on /admin/products after refreshing a missing access cookie", () => {
    loginThroughApi("admin", "Admin").then((adminId) => {
      cy.getCookie("refreshToken", { log: false }).then((refreshCookie) => {
        expect(refreshCookie).to.not.equal(null);
        const refreshToken = refreshCookie!.value;

        cy.clearCookie("accessToken", { log: false });
        cy.getCookie("accessToken", { log: false }).should("be.null");
        cy.getCookie("refreshToken", { log: false }).should((cookie) => {
          expect(cookie?.value).to.equal(refreshToken);
        });

        cy.visit("/admin/products");
        cy.location("pathname").should("eq", "/admin/products");
        cy.getCookie("accessToken", { log: false }).should((cookie) => {
          expect(cookie).to.not.equal(null);
          expect(cookie?.httpOnly).to.equal(true);
        });
        cy.getCookie("refreshToken", { log: false }).should((cookie) => {
          expect(cookie?.value).to.equal(refreshToken);
        });
        verifyLiveProfile(adminId, "Admin");
      });
    });
  });

  it("redirects Public to /dashboard after refreshing a missing access cookie", () => {
    loginThroughApi("public", "Public").then((publicUserId) => {
      cy.getCookie("refreshToken", { log: false }).then((refreshCookie) => {
        expect(refreshCookie).to.not.equal(null);
        const refreshToken = refreshCookie!.value;

        cy.clearCookie("accessToken", { log: false });
        cy.getCookie("accessToken", { log: false }).should("be.null");
        cy.getCookie("refreshToken", { log: false }).should((cookie) => {
          expect(cookie?.value).to.equal(refreshToken);
        });

        cy.visit("/admin/products");
        cy.location("pathname").should("eq", "/dashboard");
        cy.getCookie("accessToken", { log: false }).should((cookie) => {
          expect(cookie).to.not.equal(null);
          expect(cookie?.httpOnly).to.equal(true);
        });
        cy.getCookie("refreshToken", { log: false }).should((cookie) => {
          expect(cookie?.value).to.equal(refreshToken);
        });
        verifyLiveProfile(publicUserId, "Public");
      });
    });
  });

  it("redirects Branch A to its page after refreshing an expired access cookie", () => {
    loginThroughApi("branchA", "Branch").then((branchAId) => {
      cy.getCookie("accessToken", { log: false }).then((originalAccessCookie) => {
        expect(originalAccessCookie).to.not.equal(null);
        cy.getCookie("refreshToken", { log: false }).then((refreshCookie) => {
          expect(refreshCookie).to.not.equal(null);
          const refreshToken = refreshCookie!.value;

          cy.task<string>("admin:expired-access-token", "branchA", { log: false }).then(
            (expiredAccessToken) => {
              cy.setCookie("accessToken", expiredAccessToken, {
                httpOnly: true,
                path: "/",
                log: false,
              });
              cy.getCookie("accessToken", { log: false }).should((cookie) => {
                expect(cookie?.value).to.equal(expiredAccessToken);
              });
              cy.getCookie("refreshToken", { log: false }).should((cookie) => {
                expect(cookie?.value).to.equal(refreshToken);
              });

              cy.visit("/admin/products");
              cy.location("pathname").should("eq", "/admin/branches/my");
              cy.getCookie("accessToken", { log: false }).should((cookie) => {
                expect(cookie).to.not.equal(null);
                expect(cookie?.value).not.to.equal(expiredAccessToken);
                expect(cookie?.httpOnly).to.equal(true);
              });
              cy.getCookie("refreshToken", { log: false }).should((cookie) => {
                expect(cookie?.value).to.equal(refreshToken);
              });
              verifyLiveProfile(branchAId, "Branch");
            }
          );
        });
      });
    });
  });

  it("renews a login-issued refresh token from both body and cookie", () => {
    loginThroughApi("admin", "Admin").then((adminId) => {
      cy.getCookie("refreshToken", { log: false }).then((refreshCookie) => {
        expect(refreshCookie).to.not.equal(null);
        const refreshToken = refreshCookie!.value;
        let bodyAccessToken: string | undefined;
        let accessCookieHeaderCount = 0;

        cy.clearCookie("accessToken", { log: false });
        cy.request({
          method: "POST",
          url: "/api/auth/refresh-token",
          body: { refreshToken },
          log: false,
        }).then(({ status, body, headers }) => {
          expect(status).to.equal(200);
          expect(body.success).to.equal(true);
          expect(body.user?.userId).to.equal(adminId);
          expect(body.user?.username).to.be.a("string");
          expect(body.user?.username).not.to.equal("");
          expect(body.user?.role).to.equal("Admin");
          expect(body.accessToken).to.be.a("string");
          expect(body.accessToken).not.to.equal("");
          bodyAccessToken = body.accessToken;
          const setCookieHeaders = headers["set-cookie"];
          const setCookieValues = Array.isArray(setCookieHeaders)
            ? setCookieHeaders
            : [setCookieHeaders];
          accessCookieHeaderCount = setCookieValues.filter((value) =>
            value?.startsWith("accessToken=")
          ).length;
        });

        cy.getCookie("accessToken", { log: false }).should((cookie) => {
          expect(cookie).to.not.equal(null);
          expect(cookie?.httpOnly).to.equal(true);
          const readClaims = (token?: string) => {
            const payload = token?.split(".")[1];
            if (!payload) return null;
            const base64 = payload.replaceAll("-", "+").replaceAll("_", "/");
            const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
            const claims = JSON.parse(atob(padded)) as { exp?: number; iat?: number };
            return { exp: claims.exp, iat: claims.iat };
          };
          expect(
            cookie?.value,
            JSON.stringify({
              bodyClaims: readClaims(bodyAccessToken),
              cookieClaims: readClaims(cookie?.value),
              accessCookieHeaderCount,
            })
          ).to.equal(bodyAccessToken);
        });
        verifyLiveProfile(adminId, "Admin");

        cy.clearCookie("accessToken", { log: false });
        cy.getCookie("refreshToken", { log: false }).should((cookie) => {
          expect(cookie?.value).to.equal(refreshToken);
        });
        cy.request({
          method: "POST",
          url: "/api/auth/refresh-token",
          body: {},
          log: false,
        }).then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.success).to.equal(true);
          expect(body.user?.userId).to.equal(adminId);
          expect(body.user?.role).to.equal("Admin");
          expect(body.accessToken).to.be.a("string");
          expect(body.accessToken).not.to.equal("");
        });

        cy.getCookie("accessToken", { log: false }).should((cookie) => {
          expect(cookie).to.not.equal(null);
          expect(cookie?.httpOnly).to.equal(true);
        });
        cy.getCookie("refreshToken", { log: false }).should((cookie) => {
          expect(cookie?.value).to.equal(refreshToken);
        });
        verifyLiveProfile(adminId, "Admin");
      });
    });
  });
});
