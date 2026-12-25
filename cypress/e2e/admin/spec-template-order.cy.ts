export {};

type CreatedSpecTemplate = {
  SpecTemplateId: number;
  Name: string;
  Items: Array<{ SpecTemplateItemId: number; Title: string }>;
};

let productWizardVisit = 0;

function loginAsAdmin() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.intercept("POST", "/api/auth/login").as("specTemplateAdminLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@specTemplateAdminLogin", { log: false }).its("response.statusCode").should("eq", 200);
  });
}

function openProductSpecificationsStep() {
  productWizardVisit += 1;
  const productsAlias = `specTemplateProducts${productWizardVisit}`;
  const categoriesAlias = `specTemplateCategories${productWizardVisit}`;

  cy.intercept("GET", "/api/admin/products?page=1&limit=30").as(productsAlias);
  cy.intercept("GET", "/api/categories/getAll").as(categoriesAlias);
  cy.visit("/admin/products");
  cy.wait(`@${productsAlias}`).its("response.statusCode").should("eq", 200);
  cy.wait(`@${categoriesAlias}`).its("response.statusCode").should("eq", 200);
  cy.get("main").contains("h1", "مدیریت محصولات").should("be.visible");
  cy.get('[data-testid="new-product-button"]').click();
  cy.get('[role="dialog"] #new-product-wizard-title').should("be.visible");
  cy.get('[aria-label="مرحله 5: مشخصات"]', { timeout: 15000 }).should("be.visible").click();
}

describe("admin specification templates", () => {
  let templateId = 0;
  let templateDeleted = false;

  beforeEach(() => {
    templateId = 0;
    templateDeleted = false;
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|${loopbackHostPattern})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    if (templateId > 0 && !templateDeleted) {
      cy.request({
        method: "DELETE",
        url: `/api/specTemplates/${templateId}`,
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 200);
    }
  });

  it("spec templates preserve item order", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const templateName = `قالب آزمایشی ${suffix}`;
    const firstTitle = `عنوان اول ${suffix}`;
    const secondTitle = `عنوان دوم ${suffix}`;

    loginAsAdmin();
    openProductSpecificationsStep();
    cy.contains("button", "مدیریت قالب‌ها").click();
    cy.get('[role="dialog"] #spec-template-manager-title').should("be.visible");
    cy.contains('[role="dialog"] button', "ایجاد قالب جدید").click();
    cy.get('[role="dialog"] #spec-template-editor-title').should("be.visible");
    cy.get("#template-name").type(templateName);
    cy.get('[role="dialog"] button').contains("افزودن مورد").click();
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]').eq(0).type(firstTitle);
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]').eq(1).type(secondTitle);

    cy.intercept("POST", "/api/specTemplates").as("createSpecTemplate");
    cy.get('[role="dialog"] button').contains("ایجاد").click();
    cy.wait("@createSpecTemplate").then(({ response }) => {
      const template = response?.body as CreatedSpecTemplate | undefined;
      templateId = template?.SpecTemplateId ?? 0;
      expect(templateId, "test template id").to.be.greaterThan(0);
      expect(response?.statusCode).to.equal(200);
      expect(template?.Items.map((item) => item.Title)).to.deep.equal([firstTitle, secondTitle]);
    });

    cy.get('[role="dialog"] #spec-template-editor-title').should("not.exist");
    cy.contains('[role="dialog"] h3', templateName).should("be.visible");
    cy.contains('[role="dialog"] h3', templateName)
      .closest(".flex.items-center.justify-between")
      .contains("button", "انتخاب")
      .click();
    cy.get('[data-testid="spec-title-0"]').should("have.value", firstTitle);
    cy.get('[data-testid="spec-title-1"]').should("have.value", secondTitle);

    cy.then(() => cy.request<CreatedSpecTemplate>(`/api/specTemplates/${templateId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.SpecTemplateId).to.equal(templateId);
        expect(body.Items.map((item) => item.Title)).to.deep.equal([firstTitle, secondTitle]);
      }
    );
  });

  it("editing and deleting a spec template affects only that template", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const originalName = `قالب ویرایشی ${suffix}`;
    const editedName = `قالب ویرایش‌شده ${suffix}`;
    const originalTitles = [`مشخصه اول ${suffix}`, `مشخصه دوم ${suffix}`];
    const editedTitles = [`مشخصه تازه اول ${suffix}`, `مشخصه تازه دوم ${suffix}`];

    loginAsAdmin();
    openProductSpecificationsStep();
    cy.contains("button", "مدیریت قالب‌ها").click();
    cy.get('[role="dialog"] #spec-template-manager-title').should("be.visible");
    cy.contains('[role="dialog"] button', "ایجاد قالب جدید").click();
    cy.get('[role="dialog"] #spec-template-editor-title').should("be.visible");
    cy.get("#template-name").type(originalName);
    cy.get('[role="dialog"] button').contains("افزودن مورد").click();
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]').eq(0).type(originalTitles[0]);
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]').eq(1).type(originalTitles[1]);

    cy.intercept("POST", "/api/specTemplates").as("createEditableSpecTemplate");
    cy.get('[role="dialog"] button').contains("ایجاد").click();
    cy.wait("@createEditableSpecTemplate").then(({ response }) => {
      const template = response?.body as CreatedSpecTemplate | undefined;
      templateId = template?.SpecTemplateId ?? 0;
      expect(templateId, "test template id").to.be.greaterThan(0);
      expect(response?.statusCode).to.equal(200);
      expect(template?.Items.map((item) => item.Title)).to.deep.equal(originalTitles);
    });

    cy.contains('[role="dialog"] h3', originalName)
      .closest(".flex.items-center.justify-between")
      .find('button[aria-label="ویرایش قالب"]')
      .click();
    cy.get('[role="dialog"] #spec-template-editor-title').should("be.visible");
    cy.get("#template-name").should("have.value", originalName).clear().type(editedName);
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]')
      .eq(0)
      .should("have.value", originalTitles[0])
      .clear()
      .type(editedTitles[0]);
    cy.get('[role="dialog"] input[aria-label="عنوان مشخصات"]')
      .eq(1)
      .should("have.value", originalTitles[1])
      .clear()
      .type(editedTitles[1]);

    cy.intercept("PUT", "**/api/specTemplates/**").as("updateSpecTemplate");
    cy.get('[role="dialog"] button').contains("به‌روزرسانی").click();
    cy.wait("@updateSpecTemplate").then(({ request, response }) => {
      expect(request.url).to.include(`/api/specTemplates/${templateId}`);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body.SpecTemplateId).to.equal(templateId);
      expect(response?.body.Name).to.equal(editedName);
      expect(response?.body.Items.map((item: { Title: string }) => item.Title)).to.deep.equal(
        editedTitles
      );
    });

    cy.contains('[role="dialog"] h3', originalName).should("not.exist");
    cy.contains('[role="dialog"] h3', editedName).should("be.visible");
    cy.then(() => cy.request<CreatedSpecTemplate>(`/api/specTemplates/${templateId}`)).then(
      ({ status, body }) => {
        expect(status).to.equal(200);
        expect(body.Name).to.equal(editedName);
        expect(body.Items.map((item) => item.Title)).to.deep.equal(editedTitles);
      }
    );

    let deleteConfirmation = "";
    cy.window().then((window) => {
      cy.stub(window, "confirm").callsFake((message: string) => {
        deleteConfirmation = message;
        return true;
      });
    });
    cy.intercept("**/api/specTemplates/**", (request) => {
      if (request.method === "DELETE") request.alias = "deleteSpecTemplate";
    });
    cy.contains('[role="dialog"] h3', editedName)
      .closest(".flex.items-center.justify-between")
      .find('button[aria-label="حذف قالب"]')
      .click();
    cy.then(() => {
      expect(deleteConfirmation).to.equal("آیا از حذف این قالب اطمینان دارید؟");
    });
    cy.wait("@deleteSpecTemplate").then(({ response }) => {
      templateDeleted = true;
      expect(response?.statusCode).to.equal(200);
    });
    cy.request({
      url: `/api/specTemplates/${templateId}`,
      failOnStatusCode: false,
    })
      .its("status")
      .should("eq", 404);
    cy.contains('[role="dialog"] h3', editedName).should("not.exist");
  });
});
