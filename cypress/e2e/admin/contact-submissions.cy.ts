export {};

type Inquiry = {
  name: string;
  phone: string;
  project: string;
  message: string;
};

type ContactSubmission = {
  id: number;
  name: string;
  phone: string;
  project: string | null;
  message: string;
  createdAt: string;
};

type ContactSubmissionPage = {
  items: ContactSubmission[];
  nextCursor: number | null;
};

function newInquiry(): Inquiry {
  const suffix = crypto.randomUUID();
  return {
    name: `مراجعه کننده ${suffix.slice(0, 8)}`,
    phone: "09121234567",
    project: `بررسی تماس ${suffix.slice(0, 8)}`,
    message: `پیام آزمایشی تماس ${suffix} برای بررسی دریافت و نگهداری در صندوق مدیریت.`,
  };
}

function submitInquiry(inquiry: Inquiry) {
  cy.visit("/contact-us");
  cy.intercept("POST", "/api/contact-submissions").as("submitInquiry");
  cy.get("#contact-name").type(inquiry.name);
  cy.get("#contact-phone").type(inquiry.phone);
  cy.get("#contact-project").type(inquiry.project);
  cy.get("#contact-message").type(inquiry.message);
  cy.contains("button", "ارسال پیام").click();

  cy.wait("@submitInquiry").then(({ request, response }) => {
    expect(request.body).to.deep.equal({ ...inquiry, website: "" });
    expect(response?.statusCode).to.equal(201);
    expect(response?.body).to.deep.equal({ ok: true });
  });
  cy.get("@submitInquiry.all").should("have.length", 1);
  cy.contains("پیام شما ثبت شد", { timeout: 15000 }).should("be.visible");
}

function loginAs(role: "admin" | "branchA") {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", role, { log: false }).then(
    ({ username, password }) => {
      cy.visit("/auth/login");
      cy.get("form").should("have.attr", "data-hydrated", "true");
      cy.get('input[name="username"]').type(username, { log: false });
      cy.get('input[name="password"]').type(password, { log: false });
      cy.intercept("POST", "/api/auth/login").as(`${role}Login`);
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      cy.wait(`@${role}Login`, { log: false }).its("response.statusCode").should("eq", 200);
    }
  );
}

function expectInboxEntry(inquiry: Inquiry, submission: ContactSubmission) {
  expect(submission).to.include({
    name: inquiry.name,
    phone: inquiry.phone,
    project: inquiry.project,
    message: inquiry.message,
  });
  expect(submission.createdAt).to.be.a("string");

  cy.get('[aria-label="پیام‌های دریافتی"] article')
    .filter(`:has(h2#contact-submission-${submission.id}-name)`)
    .should("have.length", 1)
    .within(() => {
      cy.get("h2").should("have.text", inquiry.name);
      cy.contains("dd", inquiry.phone).should("be.visible");
      cy.contains("dd", inquiry.project).should("be.visible");
      cy.contains("h3", "شرح پیام").next("p").should("have.text", inquiry.message);

      const expectedDate = new Intl.DateTimeFormat("fa-IR", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Asia/Tehran",
      }).format(new Date(submission.createdAt));
      cy.get("time")
        .should("have.attr", "dateTime", submission.createdAt)
        .and("have.attr", "title", new Date(submission.createdAt).toISOString())
        .and("have.text", expectedDate);
    });
}

describe("admin contact submissions", () => {
  beforeEach(() => {
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  it("public inquiry reaches the admin inbox exactly once", () => {
    const inquiry = newInquiry();
    submitInquiry(inquiry);

    cy.request({
      url: "/api/admin/contact-submissions",
      failOnStatusCode: false,
    }).then(({ body, status }) => {
      expect(status).to.equal(401);
      expect(JSON.stringify(body)).not.to.include(inquiry.message);
    });

    loginAs("branchA");
    cy.request({
      url: "/api/admin/contact-submissions",
      failOnStatusCode: false,
    }).then(({ body, status }) => {
      expect(status).to.equal(403);
      expect(JSON.stringify(body)).not.to.include(inquiry.message);
    });

    loginAs("admin");
    cy.intercept("GET", "/api/admin/contact-submissions").as("loadContactInbox");
    cy.visit("/admin/contact-submissions");
    cy.wait("@loadContactInbox").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      const page = response?.body as ContactSubmissionPage;
      const matching = page.items.filter((item) => item.message === inquiry.message);
      expect(matching, "one persisted copy of the uniquely marked inquiry").to.have.length(1);
      expectInboxEntry(inquiry, matching[0]);
    });
    cy.get('[aria-label="پیام‌های دریافتی"] article').should("have.length.greaterThan", 0);

    cy.reload();
    cy.wait("@loadContactInbox").then(({ response }) => {
      const page = response?.body as ContactSubmissionPage;
      const matching = page.items.filter((item) => item.message === inquiry.message);
      expect(matching, "the inquiry remains after a fresh inbox load").to.have.length(1);
      expectInboxEntry(inquiry, matching[0]);
    });
  });

  it("failed older-page load preserves visible entries", () => {
    const inquiry = newInquiry();
    submitInquiry(inquiry);
    loginAs("admin");

    cy.intercept({ method: "GET", pathname: "/api/admin/contact-submissions" }, (request) => {
      request.continue((response) => {
        expect(response.statusCode).to.equal(200);
        const page = response.body as ContactSubmissionPage;
        const matching = page.items.filter((item) => item.message === inquiry.message);
        expect(matching, "real inbox response contains the submitted inquiry").to.have.length(1);
        response.send({ body: { ...page, nextCursor: 1 } });
      });
    }).as("loadInboxWithOlderPage");
    cy.intercept(
      { method: "GET", pathname: "/api/admin/contact-submissions", query: { cursor: "1" } },
      { statusCode: 503, body: { error: "temporary test failure" } }
    ).as("failOlderPage");

    cy.visit("/admin/contact-submissions");
    cy.wait("@loadInboxWithOlderPage");
    cy.get('[aria-label="پیام‌های دریافتی"] article h2').should("contain.text", inquiry.name);
    cy.contains("button", "نمایش پیام‌های قدیمی‌تر").click();
    cy.wait("@failOlderPage").its("response.statusCode").should("eq", 503);
    cy.get('[aria-label="پیام‌های دریافتی"] article h2').should("contain.text", inquiry.name);
    cy.get('[role="alert"]').should("contain.text", "دریافت پیام‌ها ناموفق بود");
    cy.get('[aria-label="پیام‌های دریافتی"] article h2')
      .filter(`:contains("${inquiry.name}")`)
      .should("have.length", 1);
  });

  it("loads older contact submissions from the persisted cursor page", () => {
    const inquiries = Array.from({ length: 26 }, () => newInquiry());
    const names = inquiries.map((inquiry) => inquiry.name);
    let cursor = 0;
    let submittedCount = 0;

    cy.visit("/contact-us");
    cy.intercept("POST", "/api/contact-submissions").as("submitInquiry");
    for (const inquiry of inquiries) {
      cy.get("#contact-name").type(inquiry.name);
      cy.get("#contact-phone").type(inquiry.phone);
      cy.get("#contact-project").type(inquiry.project);
      cy.get("#contact-message").type(inquiry.message);
      cy.get("#contact-name")
        .should("have.value", inquiry.name)
        .and("not.have.attr", "aria-invalid", "true");
      cy.get("#contact-phone")
        .should("have.value", inquiry.phone)
        .and("not.have.attr", "aria-invalid", "true");
      cy.get("#contact-message")
        .should("have.value", inquiry.message)
        .and("not.have.attr", "aria-invalid", "true");
      cy.contains("button", "ارسال پیام").click();
      cy.wait("@submitInquiry", { requestTimeout: 15000 }).then(({ request, response, error }) => {
        submittedCount += 1;
        expect(request.body.website).to.equal("");
        expect(
          response?.statusCode,
          `contact submission ${submittedCount}: ${error?.message ?? "no network error reported"}`
        ).to.equal(201);
        expect(response?.body).to.deep.equal({ ok: true });
      });
      cy.get("#contact-message").should("have.value", "");
    }
    cy.get("@submitInquiry.all").should("have.length", inquiries.length);
    cy.contains("پیام شما ثبت شد", { timeout: 15000 }).should("be.visible");

    loginAs("admin");
    cy.intercept("GET", "/api/admin/contact-submissions").as("loadContactInbox");
    cy.visit("/admin/contact-submissions");
    cy.wait("@loadContactInbox").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      const page = response?.body as ContactSubmissionPage;
      expect(page.items).to.have.length(25);
      expect(page.nextCursor).to.be.a("number");
      cursor = page.nextCursor as number;
      expect(page.items.map((item) => item.message)).to.deep.equal(
        inquiries
          .slice(1)
          .reverse()
          .map((inquiry) => inquiry.message)
      );
      cy.intercept({
        method: "GET",
        pathname: "/api/admin/contact-submissions",
        query: { cursor: String(cursor) },
      }).as("loadOlderContactPage");
    });

    cy.contains("button", "نمایش پیام‌های قدیمی‌تر").click();
    cy.wait("@loadOlderContactPage").then(({ request, response }) => {
      expect(new URL(request.url).searchParams.get("cursor")).to.equal(String(cursor));
      expect(response?.statusCode).to.equal(200);
      const page = response?.body as ContactSubmissionPage;
      expect(page.items[0]?.message).to.equal(inquiries[0].message);
    });

    const expectedNames = new Set(names);
    cy.get('[aria-label="پیام‌های دریافتی"] h2').should(($headings) => {
      const rendered = Array.from($headings, (heading) => heading.textContent?.trim() ?? "").filter(
        (name) => expectedNames.has(name)
      );
      expect(
        rendered,
        "each of the 26 persisted inquiries appears once across both pages"
      ).to.have.length(26);
      expect([...rendered].sort()).to.deep.equal([...names].sort());
    });
  });
});
