export {};

type CreatedRecord = { id: number };
type BlogDetail = {
  blog: { id: number; slug: string; title: string; status: string; content: string };
  categories: Array<{ id: number; name: string; slug: string }>;
};

let ownedBlogId = 0;
let ownedBlogSlug = "";
let ownedCategoryId = 0;
let ownedCategoryName = "";
let ownedCategorySlug = "";
let categoryName = "";
let categorySlug = "";
let initialTitle = "";
let editedTitle = "";
let seoTitle = "";
let seoDescription = "";
let blogSlug = "";
let initialMarker = "";
let editedMarker = "";
let publicPath = "";
let initialHtml = "";
let editedHtml = "";
let suffix = "";

function loginAsAdmin() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.intercept("POST", "/api/auth/login").as("blogAdminLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@blogAdminLogin", { log: false }).its("response.statusCode").should("eq", 200);
  });
}

function expectPublicApiBlogMissing(slug: string) {
  cy.request({ url: `/api/blogs/${slug}`, failOnStatusCode: false })
    .its("status")
    .should("eq", 404);
}

function expectAnonymousBlogMissing(slug: string, publicPath: string, hiddenMarkers: string[]) {
  cy.clearCookies();
  expectPublicApiBlogMissing(slug);
  cy.request<string>({
    url: publicPath,
    headers: { accept: "text/html" },
    failOnStatusCode: false,
    followRedirect: false,
  }).then(({ body, status }) => {
    expect([200, 404], "Next may stream a not-found page with HTTP 200").to.include(status);
    expect(body).to.include("مقاله‌ای یافت نشد");
    hiddenMarkers.forEach((marker) => {
      const markerIndex = body.indexOf(marker);
      const context =
        markerIndex === -1
          ? ""
          : body.slice(Math.max(0, markerIndex - 240), markerIndex + marker.length + 240);
      expect(markerIndex, `anonymous HTML leaked marker at HTTP ${status}: ${context}`).to.equal(
        -1
      );
    });
  });
  cy.visit(publicPath, { failOnStatusCode: false });
  cy.contains("مقاله‌ای یافت نشد").should("be.visible");
  cy.get(`#blog-content-${slug}`).should("not.exist");
  hiddenMarkers.forEach((marker) => cy.contains(marker).should("not.exist"));
}

function expectPublicBlogVisible(path: string, marker: string) {
  cy.request<string>({
    url: path,
    headers: { accept: "text/html" },
    failOnStatusCode: false,
    followRedirect: false,
  }).then(({ body, headers, status }) => {
    const contentType = headers["content-type"];
    expect(status, `public blog response for ${path}`).to.equal(200);
    expect(contentType).to.be.a("string").and.include("text/html");
    expect(body).to.include(marker);
  });
}

describe("Admin blog authoring lifecycle", () => {
  before(() => {
    ownedBlogId = 0;
    ownedBlogSlug = "";
    ownedCategoryId = 0;
    ownedCategoryName = "";
    ownedCategorySlug = "";

    suffix = crypto.randomUUID().slice(0, 8);
    categoryName = `دسته آزمایشی ${suffix}`;
    categorySlug = `e2e-blog-category-${suffix}`;
    initialTitle = `مقاله پیش‌نویس ${suffix}`;
    editedTitle = `مقاله ویرایش‌شده ${suffix}`;
    seoTitle = `عنوان SEO ${suffix}`;
    seoDescription = `توضیحات آزمایشی مقاله ${suffix}`;
    blogSlug = `e2e-blog-lifecycle-${suffix}`;
    initialMarker = `blog-lifecycle-initial-${suffix}`;
    editedMarker = `blog-lifecycle-edited-${suffix}`;
    publicPath = `/support/blog/${categorySlug}/${blogSlug}`;
    initialHtml = `<h2>محتوای اولیه</h2><p>${initialMarker}</p>`;
    editedHtml = `<h2>محتوای ویرایش‌شده</h2><p>${editedMarker}</p><a href="javascript:alert(1)">پیوند نامعتبر</a><img src="x" alt="تصویر آزمایشی" onerror="window.__blogLifecycleXss='${suffix}'"><script>window.__blogLifecycleXss='${suffix}'</script>`;
    ownedBlogSlug = blogSlug;
    ownedCategoryName = categoryName;
    ownedCategorySlug = categorySlug;
  });

  beforeEach(() => {
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
    cy.on("window:before:load", (window) => {
      delete (window as Window & { __blogLifecycleXss?: string }).__blogLifecycleXss;
    });
  });

  after(() => {
    if (ownedBlogId || ownedCategoryId) loginAsAdmin();
    if (ownedBlogId) {
      cy.request<BlogDetail>({
        url: `/api/blogs/getBlogData/${ownedBlogId}`,
        failOnStatusCode: false,
      }).then(({ body, status }) => {
        if (status === 404) return;
        expect(status, "Admin cleanup read for the exact blog").to.equal(200);
        expect(body.blog).to.include({ id: ownedBlogId, slug: ownedBlogSlug });
        cy.request({
          method: "DELETE",
          url: `/api/blogs/delete/${ownedBlogId}`,
          failOnStatusCode: false,
        })
          .its("status")
          .should("eq", 200);
      });
    }
    if (ownedCategoryId) {
      cy.request<Array<{ id: number; name: string; slug: string }>>("/api/blogs/categories").then(
        ({ body }) => {
          const category = body.find((item) => item.id === ownedCategoryId);
          if (!category) return;
          expect(category).to.include({
            id: ownedCategoryId,
            name: ownedCategoryName,
            slug: ownedCategorySlug,
          });
          cy.request({
            method: "DELETE",
            url: "/api/blogs/categories",
            body: { id: ownedCategoryId, force: false },
            failOnStatusCode: false,
          })
            .its("status")
            .should("eq", 200);
        }
      );
    }
  });

  it("creates a draft, publishes, edits HTML, and republishes in Admin", () => {
    loginAsAdmin();
    cy.visit("/admin/pages");
    cy.get("main").contains("h1", "مدیریت صفحات").should("be.visible");
    cy.get('button[aria-label="افزودن بلاگ"]').click();
    cy.get('[role="dialog"] #blog-title').type(initialTitle);
    cy.get('[role="dialog"] #blog-slug').clear().type(blogSlug);
    cy.get('[role="dialog"] #blog-author').type("تیم آزمایش فرابک");
    cy.get('[role="dialog"] #blog-seo-title').type(seoTitle);
    cy.get('[role="dialog"] #blog-seo-desc').type(seoDescription);
    cy.get('[role="dialog"] #blog-image-alt').type(`تصویر مقاله ${suffix}`);

    cy.get('[role="dialog"] #blog-categories').type(categoryName);
    cy.contains("button", "ایجاد دسته بندی جدید").click();
    cy.get("#category-name").should("have.value", categoryName);
    cy.get("#category-slug").clear().type(categorySlug);
    cy.intercept("POST", "/api/blogs/categories").as("createBlogCategory");
    cy.contains("button", /^ایجاد$/).click();
    cy.wait("@createBlogCategory").then(({ request, response }) => {
      expect(request.body).to.deep.equal({ name: categoryName, slug: categorySlug });
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ name: categoryName, slug: categorySlug });
      ownedCategoryId = response?.body.id;
      expect(ownedCategoryId, "created category id").to.be.a("number").and.greaterThan(0);
    });

    cy.intercept("POST", "/api/blogs/create").as("createBlogDraft");
    cy.contains("button", /^ادامه$/).click();
    cy.wait("@createBlogDraft").then(({ request, response }) => {
      expect(request.body.title).to.equal(initialTitle);
      expect(request.body.slug).to.equal(blogSlug);
      expect(request.body.categories).to.deep.equal([ownedCategoryId]);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ title: initialTitle, slug: blogSlug, status: "Draft" });
      ownedBlogId = (response?.body as CreatedRecord).id;
      expect(ownedBlogId, "created blog id").to.be.a("number").and.greaterThan(0);
    });

    cy.then(() => cy.request<BlogDetail>(`/api/blogs/getBlogData/${ownedBlogId}`)).then(
      ({ body, status }) => {
        expect(status).to.equal(200);
        expect(body.blog).to.include({ id: ownedBlogId, slug: blogSlug, status: "Draft" });
        expect(body.categories).to.deep.include({
          id: ownedCategoryId,
          name: categoryName,
          slug: categorySlug,
        });
      }
    );
    expectPublicApiBlogMissing(blogSlug);

    cy.contains("button", "ویرایش HTML").click();
    cy.get("#blog-html-source").type(initialHtml, { delay: 0 });
    cy.intercept("PUT", "/api/blogs/update/*").as("publishInitialBlog");
    cy.contains("button", /^انتشار$/).click();
    cy.wait("@publishInitialBlog").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/blogs/update/${ownedBlogId}`);
      expect(request.body.status).to.equal("Published");
      expect(request.body.content).to.include(initialMarker);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ id: ownedBlogId, status: "Published" });
    });
    cy.visit("/admin/pages");
    cy.get("main").contains("h1", "مدیریت صفحات").should("be.visible");
    cy.get('button[aria-label="باز کردن بلاگ"]').click();
    cy.contains("h3", initialTitle)
      .should("be.visible")
      .closest("div.group")
      .within(() => cy.get('button[aria-label="ویرایش صفحه"]').click());
    cy.get('[role="dialog"] #blog-title')
      .should("have.value", initialTitle)
      .clear()
      .type(editedTitle);
    cy.intercept("PATCH", "/api/blogs/update/*").as("updateBlogMetadata");
    cy.contains("button", /^ادامه$/).click();
    cy.wait("@updateBlogMetadata").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/blogs/update/${ownedBlogId}`);
      expect(request.body).to.include({ title: editedTitle, slug: blogSlug });
      expect(request.body.categories).to.deep.equal([ownedCategoryId]);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ id: ownedBlogId, title: editedTitle });
    });

    cy.contains("button", "ویرایش HTML").click();
    cy.get("#blog-html-source").clear().type(editedHtml, { delay: 0 });
    cy.intercept("PUT", "/api/blogs/update/*").as("republishEditedBlog");
    cy.contains("button", /^انتشار$/).click();
    cy.wait("@republishEditedBlog").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/blogs/update/${ownedBlogId}`);
      expect(request.body.status).to.equal("Published");
      expect(request.body.content).to.include(editedMarker);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ id: ownedBlogId, status: "Published" });
    });
    cy.then(() => cy.request<BlogDetail>(`/api/blogs/getBlogData/${ownedBlogId}`)).then(
      ({ body, status }) => {
        expect(status).to.equal(200);
        expect(body.blog).to.include({ id: ownedBlogId, title: editedTitle, status: "Published" });
        expect(body.blog.content).to.include(editedMarker);
      }
    );
  });

  it("renders the edited published article safely to anonymous visitors", () => {
    cy.clearCookies();
    expectPublicBlogVisible(publicPath, editedMarker);
    cy.request<BlogDetail>(`/api/blogs/${blogSlug}`).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.blog).to.include({ id: ownedBlogId, title: editedTitle, status: "Published" });
      expect(body.blog.content).to.include(editedMarker);
    });

    cy.visit(publicPath);
    cy.get("h1").should("contain.text", editedTitle);
    cy.get(`#blog-content-${blogSlug}`).within(() => {
      cy.contains(editedMarker).should("be.visible");
      cy.get('[onerror], script, a[href^="javascript:"]').should("not.exist");
    });
    cy.window().its("__blogLifecycleXss").should("be.undefined");
  });

  it("unpublishes and deletes the exact article through Admin", () => {
    loginAsAdmin();
    cy.visit("/admin/pages");
    cy.get("main").contains("h1", "مدیریت صفحات").should("be.visible");
    cy.get('button[aria-label="باز کردن بلاگ"]').click();
    cy.contains("h3", editedTitle)
      .should("be.visible")
      .closest("div.group")
      .within(() => cy.get('button[aria-label="ویرایش صفحه"]').click());
    cy.get('[role="dialog"] #blog-title').should("have.value", editedTitle);
    cy.intercept("PATCH", "/api/blogs/update/*").as("prepareUnpublishBlog");
    cy.contains("button", /^ادامه$/).click();
    cy.wait("@prepareUnpublishBlog").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/blogs/update/${ownedBlogId}`);
      expect(response?.statusCode).to.equal(200);
    });
    cy.intercept("PUT", "/api/blogs/update/*").as("unpublishBlog");
    cy.contains("button", "ذخیره پیش‌نویس").click();
    cy.wait("@unpublishBlog").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/blogs/update/${ownedBlogId}`);
      expect(request.body.status).to.equal("Draft");
      expect(request.body.content).to.include(editedMarker);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ id: ownedBlogId, status: "Draft" });
    });
    cy.then(() => cy.request<BlogDetail>(`/api/blogs/getBlogData/${ownedBlogId}`)).then(
      ({ body, status }) => {
        expect(status).to.equal(200);
        expect(body.blog).to.include({ id: ownedBlogId, slug: blogSlug, status: "Draft" });
        expect(body.blog.content).to.include(editedMarker);
      }
    );
    cy.visit("/admin/pages");
    cy.get("main").contains("h1", "مدیریت صفحات").should("be.visible");
    cy.get('button[aria-label="باز کردن بلاگ"]').click();

    cy.contains("h3", editedTitle)
      .should("be.visible")
      .closest("div.group")
      .within(() => cy.get('button[aria-label="حذف صفحه"]').click());
    cy.get('[role="alertdialog"]').should("contain.text", editedTitle);
    cy.intercept("DELETE", "/api/blogs/delete/*").as("deleteBlog");
    cy.get('[role="alertdialog"]').within(() => cy.contains("button", "حذف").click());
    cy.wait("@deleteBlog").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/blogs/delete/${ownedBlogId}`);
      expect(response?.statusCode).to.equal(200);
      return cy
        .request({
          url: `/api/blogs/getBlogData/${ownedBlogId}`,
          failOnStatusCode: false,
        })
        .then(({ status }) => {
          expect(status).to.equal(404);
          ownedBlogId = 0;
        });
    });
    cy.contains("h3", editedTitle).should("not.exist");
    expectPublicApiBlogMissing(blogSlug);
  });

  it("hides the draft and deleted article from anonymous visitors", () => {
    expectAnonymousBlogMissing(blogSlug, publicPath, [
      initialTitle,
      editedTitle,
      seoTitle,
      seoDescription,
      initialMarker,
      editedMarker,
    ]);

    loginAsAdmin();
    cy.then(() => {
      const deletedCategoryId = ownedCategoryId;
      return cy
        .request({
          method: "DELETE",
          url: "/api/blogs/categories",
          body: { id: deletedCategoryId, force: false },
        })
        .then(({ status }) => {
          expect(status).to.equal(200);
          return cy
            .request<Array<{ id: number; slug: string }>>("/api/blogs/categories")
            .then(({ body }) => {
              expect(body.some((category) => category.id === deletedCategoryId)).to.equal(false);
              expect(body.some((category) => category.slug === categorySlug)).to.equal(false);
              ownedCategoryId = 0;
            });
        });
    });
    expectAnonymousBlogMissing(blogSlug, publicPath, [
      initialTitle,
      editedTitle,
      seoTitle,
      seoDescription,
      initialMarker,
      editedMarker,
    ]);
  });
});
