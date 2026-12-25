export {};

const memberGroup = "اعضا هیئت مدیره";

type MemberFields = {
  name: string;
  role: string;
  desc: string;
  phone: string;
  slug: string;
};

function openAdminPages() {
  cy.session("content-company-admin", () => {
    cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
      log: false,
    }).then(({ username, password }) => {
      cy.visit("/auth/login");
      cy.get("form").should("have.attr", "data-hydrated", "true");
      cy.intercept("POST", "/api/auth/login").as("companyLogin");
      cy.get('input[name="username"]').type(username, { log: false });
      cy.get('input[name="password"]').type(password, { log: false });
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      cy.wait("@companyLogin", { log: false }).its("response.statusCode").should("eq", 200);
      cy.location("pathname", { timeout: 30000 }).should("eq", "/admin");
    });
  });
  cy.visit("/admin/pages");
}

function writeMemberFields(fields: MemberFields) {
  for (const [field, value] of Object.entries(fields)) {
    cy.get(`[name="${field}"]`).clear();
    cy.get(`[name="${field}"]`).type(value, { delay: 0 });
  }
}

function expectInvalidMemberName(submitLabel: RegExp, mutationAlias: string) {
  cy.contains("button", submitLabel).click();
  cy.get('[name="name"]').should("have.attr", "aria-invalid", "true");
  cy.get('[name="name"]')
    .invoke("attr", "aria-describedby")
    .then((descriptionId) => {
      expect(descriptionId, "associated name error").to.match(/\S/);
      cy.get(`#${descriptionId}`)
        .should("be.visible")
        .and("contain.text", "نام باید حداکثر ۲۰ کاراکتر باشد.")
        .invoke("text")
        .then((message) => {
          cy.get('[role="alert"][aria-live="assertive"]')
            .should("be.visible")
            .and("contain.text", message.trim());
        });
    });
  cy.get(`@${mutationAlias}.all`).should("have.length", 0);
}

function openMemberRow(path: string, name: string) {
  cy.get(`button[aria-label="باز کردن ${memberGroup}"]`).click();
  return cy
    .get(`a[aria-label="مشاهده صفحه"][href="${path}"]`)
    .should("have.length", 1)
    .closest(".group")
    .should(($row) => expect($row.find("h3").text()).to.equal(name));
}

function readPublicDetail(
  path: string,
  expectedHeading: string | null,
  assertDetail: (document: Document) => void,
  attempts = 8
) {
  cy.request<string>({
    url: path,
    headers: { accept: "text/html" },
    failOnStatusCode: false,
    followRedirect: false,
  }).then(({ body, headers, status }) => {
    expect(status, `document status for ${path}`).to.be.oneOf([200, 404]);
    expect(headers["content-type"], `document content type for ${path}`).to.match(
      /^text\/html(?:\s*;|$)/i
    );
    const document = new DOMParser().parseFromString(body, "text/html");
    const actualHeading = document.querySelector("h1")?.textContent;
    // Next can send its not-found signal after a streaming response has started with HTTP 200.
    const streamedNotFound = Boolean(
      document.querySelector('meta[name="robots"][content="noindex"]') &&
      document.querySelector(
        'meta[name="next-error"][content="not-found"], template[data-dgst="NEXT_HTTP_ERROR_FALLBACK;404"]'
      )
    );
    const notFound = streamedNotFound || (status === 404 && actualHeading === "صفحه یافت نشد");
    const matches =
      expectedHeading === null ? notFound : status === 200 && actualHeading === expectedHeading;
    if (!matches && attempts > 1) {
      // Member mutations mark cached data stale. A fresh request can trigger its refresh.
      cy.wait(500, { log: false });
      readPublicDetail(path, expectedHeading, assertDetail, attempts - 1);
      return;
    }
    expect(
      matches,
      `public response at ${path} expected ${expectedHeading ?? "not found"} (HTTP ${status}, heading ${actualHeading ?? "absent"}, streamed not found ${streamedNotFound})`
    ).to.equal(true);
    assertDetail(document);
  });
}

function expectPublicMember(path: string, fields: MemberFields, previousPhone?: string) {
  cy.clearCookies({ log: false });
  readPublicDetail(path, fields.name, (document) => {
    const intro = document.querySelector("h1")?.closest("header");
    const introCopy = Array.from(intro?.querySelectorAll("p") ?? [], (node) => node.textContent);
    expect(introCopy, "public role").to.include(fields.role);
    const biography = document.querySelector('section[aria-labelledby="member-bio-title"]');
    const biographyCopy = Array.from(
      biography?.querySelectorAll("p") ?? [],
      (node) => node.textContent
    );
    expect(biographyCopy, "public biography").to.include(fields.desc);
    expect(
      document.querySelectorAll(`a[href="tel:${fields.phone}"]`).length,
      "public phone link"
    ).to.equal(1);
    expect(
      document.querySelectorAll(`a[href="https://wa.me/${fields.phone}"]`).length,
      "public WhatsApp link"
    ).to.equal(1);
    if (previousPhone) {
      expect(
        document.querySelectorAll(`a[href="tel:${previousPhone}"]`).length,
        "previous public phone link"
      ).to.equal(0);
    }
  });
}

describe("admin company content", () => {
  beforeEach(() => {
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      {
        statusCode: 503,
        body: "",
        log: false,
      }
    );
  });

  it("member lifecycle updates public detail", () => {
    const suffix = crypto.randomUUID();
    const nameSuffix = suffix.slice(0, 8);
    const overlongName = "ن".repeat(21);
    const created = {
      name: `عضو ${nameSuffix}`,
      role: "سمت آزمایشی اولیه",
      desc: "معرفی اولیه عضو آزمایشی برای بررسی صفحه عمومی.",
      phone: "12025550101",
      slug: `e2e-member-${suffix}`,
    };
    const edited = {
      name: `عضو جدید ${nameSuffix}`,
      role: "سمت آزمایشی جدید",
      desc: "معرفی به‌روزشده عضو آزمایشی برای بررسی صفحه عمومی.",
      phone: "12025550102",
      slug: created.slug,
    };
    const publicPath = `/about-us/members/${created.slug}`;

    openAdminPages();
    cy.intercept("POST", "/api/members/create").as("createMember");
    cy.get(`button[aria-label="افزودن ${memberGroup}"]`).click();
    cy.get('[role="dialog"][aria-labelledby="new-member-title"]').within(() => {
      writeMemberFields({ ...created, name: overlongName });
      expectInvalidMemberName(/^ایجاد عضو$/, "createMember");
      cy.get('[name="name"]').clear();
      cy.get('[name="name"]').type(created.name);
      cy.contains("button", /^ایجاد عضو$/).click();
    });
    cy.wait("@createMember").then(({ response }) => {
      expect(response?.statusCode, "create member response status").to.equal(200);
      expect(response?.body.Slug).to.equal(created.slug);
      const memberId = response?.body.Membersid as number;
      expect(memberId, "ID of the created member").to.be.a("number");
      const memberEndpoint = `/api/members/${memberId}`;

      cy.get("@createMember.all").should("have.length", 1);
      cy.get('[role="dialog"][aria-labelledby="new-member-title"]').should("not.exist");
      expectPublicMember(publicPath, created);

      openAdminPages();
      cy.intercept("GET", memberEndpoint).as("loadCreatedMember");
      cy.intercept("PUT", "/api/members/update").as("updateMember");
      openMemberRow(publicPath, created.name).find('button[aria-label="ویرایش صفحه"]').click();
      cy.wait("@loadCreatedMember").its("response.body.Membersid").should("eq", memberId);
      cy.get('[role="dialog"][aria-labelledby="member-editor-title"]').within(() => {
        cy.get('[name="name"]').should("have.value", created.name);
        cy.get('[name="slug"]').should("have.value", created.slug);
        writeMemberFields({ ...edited, name: overlongName });
        expectInvalidMemberName(/^ذخیره تغییرات$/, "updateMember");
        cy.get('[name="name"]').clear();
        cy.get('[name="name"]').type(edited.name);
        cy.contains("button", /^ذخیره تغییرات$/).click();
      });
      cy.wait("@updateMember").then(({ response: update }) => {
        expect(update?.statusCode).to.equal(200);
        expect(update?.body.Membersid).to.equal(memberId);
      });
      cy.get("@updateMember.all").should("have.length", 1);
      cy.get('[role="dialog"][aria-labelledby="member-editor-title"]').should("not.exist");
      expectPublicMember(publicPath, edited, created.phone);

      openAdminPages();
      cy.intercept("DELETE", memberEndpoint).as("deleteMember");
      openMemberRow(publicPath, edited.name).find('button[aria-label="حذف صفحه"]').click();
      cy.get('[role="alertdialog"]').within(() => {
        cy.contains("p", `«${edited.name}»`).should("be.visible");
        cy.contains("button", /^حذف$/).click();
      });
      cy.wait("@deleteMember").its("response.statusCode").should("eq", 200);
      cy.get('[role="alertdialog"]').should("not.exist");
      cy.get(`a[aria-label="مشاهده صفحه"][href="${publicPath}"]`).should("not.exist");
      cy.clearCookies({ log: false });
      readPublicDetail(publicPath, null, (document) => {
        const publicText = document.documentElement.textContent;
        expect(publicText, "deleted public name").not.to.include(edited.name);
        expect(publicText, "deleted public role").not.to.include(edited.role);
        expect(publicText, "deleted public description").not.to.include(edited.desc);
        expect(
          document.querySelectorAll('section[aria-labelledby="member-bio-title"]').length,
          "deleted public biography"
        ).to.equal(0);
        expect(
          document.querySelectorAll(`a[href="tel:${edited.phone}"]`).length,
          "deleted public phone link"
        ).to.equal(0);
      });
    });
  });
});
