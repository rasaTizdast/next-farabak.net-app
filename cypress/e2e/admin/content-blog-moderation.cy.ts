export {};

type PublicCommentPage = {
  comments: Array<Record<string, unknown>>;
  nextCursor: number | null;
};
type AdminCommentPage = {
  comments: Array<{
    id: number;
    body: string;
    status: string;
    reviewNote: string | null;
    author?: { displayName: string; presentation: string };
    parent?: { id: number; body: string; displayName: string; status: string } | null;
  }>;
};

type CreatedRecord = { id: number };

let loginAttempt = 0;

function loginAsAdmin() {
  const loginAlias = `blogAdminLogin${++loginAttempt}`;

  return cy
    .task<{ username: string; password: string }>("admin:credentials", "admin", {
      log: false,
    })
    .then(({ username, password }) => {
      cy.clearCookies({ log: false });
      cy.clearLocalStorage({ log: false });
      cy.visit("/auth/login");
      cy.get("form").should("have.attr", "data-hydrated", "true");
      cy.get('input[name="username"]').type(username, { log: false });
      cy.get('input[name="password"]').type(password, { log: false });
      cy.intercept("POST", "/api/auth/login").as(loginAlias);
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      return cy
        .wait(`@${loginAlias}`, { log: false })
        .then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          expect(response?.body.role).to.equal("Admin");
        })
        .then(() => cy.getCookie("accessToken", { log: false }).should("exist"))
        .then(() => cy.request<{ user: { role: string } | null }>({ url: "/api/auth/profile" }))
        .then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.user?.role).to.equal("Admin");
        });
    });
}

function waitForPublicArticle(path: string, marker: string, attempts = 8) {
  cy.request<string>({
    url: path,
    headers: { accept: "text/html" },
    failOnStatusCode: false,
    followRedirect: false,
  }).then(({ body, headers, status }) => {
    const contentType = headers["content-type"];
    const ready =
      status === 200 &&
      typeof contentType === "string" &&
      contentType.startsWith("text/html") &&
      body.includes(marker);
    if (!ready && attempts > 1) {
      cy.wait(500, { log: false });
      waitForPublicArticle(path, marker, attempts - 1);
      return;
    }
    expect(status, `public article response for ${path}`).to.equal(200);
    expect(body).to.include(marker);
  });
}

function readPublicComments(blogId: number) {
  expect(blogId, "public comment target id").to.be.greaterThan(0);
  return cy.request<PublicCommentPage>(`/api/comments/blog/${blogId}`);
}

function readAdminComments(status: "APPROVED" | "REJECTED") {
  return cy.request<AdminCommentPage>(`/api/admin/comments?status=${status}&targetType=blog`);
}

describe("published blog comment moderation", () => {
  beforeEach(() => {
    loginAttempt = 0;
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  it("publishes, replies to, and moderates a test comment in public views", () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const categoryName = `E2E دسته ${suffix}`;
    const categorySlug = `e2e-category-${suffix}`;
    const blogTitle = `مقاله آزمایشی ${suffix}`;
    const blogSlug = `e2e-blog-${suffix}`;
    const articleMarker = `متن عمومی مقاله آزمایشی ${suffix}`;
    const articleHtml = `<h2>مقاله آزمایشی</h2><p>${articleMarker}</p>`;
    const commentBody = `دیدگاه آزمایشی ${suffix} برای بررسی انتشار و پنهان‌سازی.`;
    const replyBody = `پاسخ تیم آزمایشی ${suffix} برای بررسی والد و نمایش عمومی.`;
    const alias = `بازدیدکننده آزمایشی ${suffix}`;
    const reviewNote = `یادداشت داخلی آزمایشی ${suffix}`;
    const publicPath = `/support/blog/${categorySlug}/${blogSlug}`;
    let blogId = 0;
    let commentId = 0;
    let replyId = 0;

    loginAsAdmin();
    cy.visit("/admin/pages");
    cy.get("main").contains("h1", "مدیریت صفحات").should("be.visible");
    cy.get('button[aria-label="افزودن بلاگ"]').click();
    cy.get('[role="dialog"] #blog-title').type(blogTitle);
    cy.get('[role="dialog"] #blog-slug').clear().type(blogSlug);
    cy.get('[role="dialog"] #blog-author').type("تیم آزمایش فرابک");
    cy.get('[role="dialog"] #blog-seo-title').type(`عنوان SEO ${suffix}`);
    cy.get('[role="dialog"] #blog-seo-desc').type(`توضیحات آزمایشی برای مقاله ${suffix}.`);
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
    });
    cy.get('[role="dialog"]').should("contain.text", categoryName);

    cy.intercept("POST", "/api/blogs/create").as("createBlog");
    cy.contains("button", /^ادامه$/).click();
    cy.wait("@createBlog").then(({ request, response }) => {
      expect(request.body.title).to.equal(blogTitle);
      expect(request.body.slug).to.equal(blogSlug);
      expect(request.body.categories).to.have.length(1);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ title: blogTitle, slug: blogSlug, status: "Draft" });
      blogId = (response?.body as CreatedRecord).id;
      expect(blogId, "created blog id").to.be.a("number").and.greaterThan(0);
    });

    cy.contains("button", "ویرایش HTML").click();
    cy.get("#blog-html-source").type(articleHtml, { delay: 0 });
    cy.intercept("PUT", "/api/blogs/update/*").as("publishBlog");
    cy.contains("button", /^انتشار$/).click();
    cy.wait("@publishBlog").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/blogs/update/${blogId}`);
      expect(request.body.status).to.equal("Published");
      expect(request.body.content).to.include(articleMarker);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ id: blogId, status: "Published" });
    });

    waitForPublicArticle(publicPath, articleMarker);
    cy.visit(publicPath);
    cy.get('nav[aria-label="منوی موبایل"] a[href="/admin"]').should(
      "contain.text",
      "ورود به پنل ادمین"
    );
    cy.get("h1").should("contain.text", blogTitle);
    cy.contains(articleMarker).should("be.visible");
    cy.get('input[type="checkbox"]').check();
    cy.get('input[aria-required="true"]').first().type(alias);
    cy.contains("label", "متن دیدگاه").find("textarea").type(commentBody);
    cy.intercept("POST", "/api/comments").as("submitComment");
    cy.contains("button", "ارسال دیدگاه").click();
    cy.wait("@submitComment").then(({ request, response }) => {
      expect(request.body).to.deep.equal({
        target: { type: "blog", id: blogId },
        body: commentBody,
        mode: "alias",
        alias,
      });
      expect(response?.statusCode).to.equal(202);
      expect(response?.body.status).to.equal("PENDING");
      commentId = response?.body.id;
      expect(commentId).to.be.a("number");
      return cy.task(
        "admin:record-test-comment",
        { id: commentId, blogId, body: commentBody, parentId: null },
        { log: false }
      );
    });
    cy.contains("دیدگاه شما ثبت شد و پس از بررسی نمایش داده می‌شود.").should("be.visible");

    cy.clearCookies();
    cy.visit(publicPath);
    cy.contains(commentBody).should("not.exist");
    cy.then(() => readPublicComments(blogId)).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body).to.deep.equal({ comments: [], nextCursor: null });
    });

    loginAsAdmin();
    cy.intercept("GET", "/api/admin/comments*").as("loadModerationQueue");
    cy.visit("/admin/comments");
    cy.wait("@loadModerationQueue").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      const page = response?.body as { comments: Array<{ id: number; body: string }> };
      expect(
        page.comments.some((comment) => comment.id === commentId && comment.body === commentBody)
      ).to.equal(true);
    });
    cy.contains("li", commentBody).within(() => cy.contains("button", "تأیید").click());
    cy.intercept("PATCH", "/api/admin/comments/*").as("moderateComment");
    cy.get('[role="dialog"]').within(() => cy.contains("button", "تأیید انتشار").click());
    cy.wait("@moderateComment").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/admin/comments/${commentId}`);
      expect(request.body).to.deep.equal({ decision: "APPROVED" });
      expect(response?.statusCode).to.equal(200);
    });
    cy.then(() => readAdminComments("APPROVED")).then(({ body, status }) => {
      expect(status).to.equal(200);
      const comment = body.comments.find((item) => item.id === commentId);
      expect(comment?.body).to.equal(commentBody);
      expect(comment?.status).to.equal("APPROVED");
      expect(comment?.reviewNote).to.equal(null);
    });

    cy.clearCookies();
    cy.visit(publicPath);
    cy.contains(commentBody).should("be.visible");
    cy.then(() => readPublicComments(blogId)).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.comments).to.have.length(1);
      expect(body.comments[0]).to.include({ body: commentBody, displayName: alias });
      expect(body.comments[0]).not.to.have.property("actorId");
      expect(body.comments[0]).not.to.have.property("reviewerId");
      expect(body.comments[0]).not.to.have.property("reviewNote");
    });

    loginAsAdmin();
    cy.visit(publicPath);
    cy.contains("li", commentBody).within(() => {
      cy.contains("summary", "پاسخ تیم فرابک").click();
      cy.contains("label", "متن پاسخ").find("textarea").type(replyBody);
      cy.intercept("POST", "/api/comments").as("submitEditorialReply");
      cy.contains("button", "ارسال پاسخ").click();
    });
    cy.wait("@submitEditorialReply").then(({ request, response }) => {
      expect(request.body).to.deep.equal({
        target: { type: "blog", id: blogId },
        body: replyBody,
        mode: "editorial",
        parentId: commentId,
      });
      expect(response?.statusCode).to.equal(202);
      expect(response?.body.status).to.equal("PENDING");
      replyId = response?.body.id;
      expect(replyId).to.be.a("number").and.greaterThan(0);
      return cy.task(
        "admin:record-test-comment",
        { id: replyId, blogId, body: replyBody, parentId: commentId },
        { log: false }
      );
    });

    cy.clearCookies();
    cy.visit(publicPath);
    cy.contains(replyBody).should("not.exist");
    cy.then(() => readPublicComments(blogId)).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.comments).to.have.length(1);
      expect(body.comments[0].replies).to.deep.equal([]);
    });

    loginAsAdmin();
    cy.intercept("GET", "/api/admin/comments*").as("loadPendingReply");
    cy.visit("/admin/comments?status=PENDING&targetType=blog");
    cy.wait("@loadPendingReply").then(({ response }) => {
      expect(response?.statusCode).to.equal(200);
      const page = response?.body as AdminCommentPage;
      expect(page.comments).to.have.length(1);
      expect(page.comments[0]).to.include({ id: replyId, body: replyBody, status: "PENDING" });
      expect(page.comments[0].author).to.include({
        displayName: "پاسخ تیم فرابک",
        presentation: "EDITORIAL",
      });
      expect(page.comments[0].parent).to.include({
        id: commentId,
        body: commentBody,
        displayName: alias,
        status: "APPROVED",
      });
    });
    cy.contains("li", replyBody).within(() => cy.contains("button", "تأیید").click());
    cy.intercept("PATCH", "/api/admin/comments/*").as("approveEditorialReply");
    cy.get('[role="dialog"]').within(() => cy.contains("button", "تأیید انتشار").click());
    cy.wait("@approveEditorialReply").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/admin/comments/${replyId}`);
      expect(request.body).to.deep.equal({ decision: "APPROVED" });
      expect(response?.statusCode).to.equal(200);
    });
    cy.then(() => readAdminComments("APPROVED")).then(({ body, status }) => {
      expect(status).to.equal(200);
      const reply = body.comments.find((item) => item.id === replyId);
      expect(reply?.body).to.equal(replyBody);
      expect(reply?.status).to.equal("APPROVED");
      expect(reply?.author).to.include({
        displayName: "پاسخ تیم فرابک",
        presentation: "EDITORIAL",
      });
      expect(reply?.parent).to.include({
        id: commentId,
        body: commentBody,
        status: "APPROVED",
      });
    });

    cy.clearCookies();
    cy.visit(publicPath);
    cy.contains(commentBody).should("be.visible");
    cy.contains(replyBody).should("be.visible");
    cy.then(() => readPublicComments(blogId)).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.comments).to.have.length(1);
      expect(body.comments[0].body).to.equal(commentBody);
      const replies = body.comments[0].replies as Array<Record<string, unknown>>;
      expect(replies).to.have.length(1);
      expect(replies[0]).to.include({
        body: replyBody,
        displayName: "پاسخ تیم فرابک",
        presentation: "EDITORIAL",
      });
      expect(replies[0]).not.to.have.property("actorId");
      expect(replies[0]).not.to.have.property("reviewerId");
      expect(replies[0]).not.to.have.property("reviewNote");
    });

    loginAsAdmin();
    cy.intercept("GET", "/api/admin/comments*").as("reloadModerationQueue");
    cy.visit("/admin/comments?status=APPROVED&targetType=blog");
    cy.wait("@reloadModerationQueue");
    cy.get("ul.mt-6 > li")
      .should("have.length", 2)
      .then(($comments) => {
        expect($comments.eq(0)).to.contain.text(replyBody);
        expect($comments.eq(1)).to.contain.text(commentBody);
        cy.wrap($comments.eq(1)).within(() => cy.contains("button", "پنهان کردن").click());
      });
    cy.intercept("PATCH", "/api/admin/comments/*").as("hideComment");
    cy.get('[role="dialog"]').within(() => {
      cy.contains("button", "ثبت تصمیم").click();
      cy.get('[role="alert"]')
        .should("be.visible")
        .and("contain.text", "برای پنهان کردن دیدگاه یادداشت داخلی را وارد کنید.");
    });
    cy.get("@hideComment.all").should("have.length", 0);
    cy.get('[role="dialog"] textarea').type(reviewNote).should("have.value", reviewNote);
    cy.get('[role="dialog"]').within(() => cy.contains("button", "ثبت تصمیم").click());
    cy.wait("@hideComment").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/admin/comments/${commentId}`);
      expect(request.body).to.deep.equal({ decision: "REJECTED", note: reviewNote });
      expect(response?.statusCode).to.equal(200);
    });
    cy.then(() => readAdminComments("REJECTED")).then(({ body, status }) => {
      expect(status).to.equal(200);
      const comment = body.comments.find((item) => item.id === commentId);
      expect(comment?.body).to.equal(commentBody);
      expect(comment?.status).to.equal("REJECTED");
      expect(comment?.reviewNote).to.equal(reviewNote);
    });

    cy.clearCookies();
    cy.visit(publicPath);
    cy.contains(commentBody).should("not.exist");
    cy.contains(replyBody).should("not.exist");
    cy.then(() => readPublicComments(blogId)).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.comments).to.deep.equal([]);
    });

    cy.then(() =>
      cy.task<number>("admin:cleanup-test-comments", [commentId, replyId], { log: false })
    ).should("eq", 2);
    cy.then(() => readPublicComments(blogId)).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.comments).to.deep.equal([]);
    });
  });
});
