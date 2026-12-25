export {};

type CreatedRecord = { id: number };
type BlogAdminRead = {
  blog: {
    id: number;
    slug: string;
    title: string;
    status: string;
    content: string;
    QrCode_key: string | null;
    QrCode_expiryDays: string | null;
  };
};
type BlogPublicRead = {
  blog: { id: number; slug: string; title: string; status: string; content: string };
  categories: { slug: string | null }[];
};
type AdminBlogPageRow = {
  id: number;
  name: string;
  QrCode_key: string | null;
  QrCode_expiryDays: string | null;
};
type AdminPagesRead = { subPages: { "/support/blog": AdminBlogPageRow[] } };

let categoryId = 0;
let blogId = 0;
let categoryName = "";
let categorySlug = "";
let blogTitle = "";
let blogSlug = "";
let marker = "";
let publicPath = "";
let uniqueKey = "";
let timedKey = "";
let timedExpiry = "";
let faqQuestion = "";
let faqAnswer = "";
let suffix = "";
let adminLoginAttempt = 0;

function loginAsAdmin() {
  adminLoginAttempt += 1;
  const loginAttempt = adminLoginAttempt;
  return cy
    .clearCookies({ log: false })
    .then(() => cy.clearLocalStorage({ log: false }))
    .then(() =>
      cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
        log: false,
      })
    )
    .then(({ username, password }) => {
      cy.visit("/auth/login");
      cy.get("form").should("have.attr", "data-hydrated", "true");
      cy.get('input[name="username"]')
        .clear({ log: false })
        .type(username, { log: false })
        .should(($input) => expect($input.val()).to.equal(username));
      cy.get('input[name="password"]')
        .clear({ log: false })
        .type(password, { log: false })
        .should(($input) => expect($input.val()).to.equal(password));
      const loginAlias = `blogQrAdminLogin${loginAttempt}`;
      cy.intercept("POST", "/api/auth/login").as(loginAlias);
      cy.get('input[type="submit"], button[type="submit"]').first().click();
      return cy
        .wait(`@${loginAlias}`, { log: false })
        .then(({ response }) => {
          expect(response?.statusCode).to.equal(200);
          expect(response?.body.role).to.equal("Admin");
        })
        .then(() =>
          cy
            .getCookie("accessToken", { log: false })
            .then(
              (cookie) =>
                expect(cookie, `Admin access cookie after login attempt ${loginAttempt}`).to.exist
            )
        )
        .then(() => cy.request<{ user: { role: string } | null }>({ url: "/api/auth/profile" }))
        .then(({ status, body }) => {
          expect(status).to.equal(200);
          expect(body.user?.role).to.equal("Admin");
        });
    });
}

function openBlogQrModal() {
  cy.intercept("GET", "/api/admin/pages").as("loadBlogQrAdminPages");
  cy.visit("/admin/pages");
  cy.wait("@loadBlogQrAdminPages", { timeout: 15000 }).its("response.statusCode").should("eq", 200);
  cy.get("main").contains("h1", "مدیریت صفحات").should("be.visible");
  cy.get('button[aria-label="باز کردن بلاگ"]').click();
  cy.contains("h3", blogTitle)
    .should("be.visible")
    .closest("div.group")
    .within(() => cy.get('button[aria-label="مدیریت QR Code"]').click());
  cy.contains("h1", "تولید کد QR").should("be.visible");
}

function expectAnonymousPageMissing(path: string) {
  return cy
    .request<string>({
      url: path,
      headers: { accept: "text/html" },
      failOnStatusCode: false,
      followRedirect: false,
    })
    .then(({ body, status }) => {
      expect([200, 404], "Next may stream a not-found page with HTTP 200").to.include(status);
      expect(body).to.include("مقاله‌ای یافت نشد");
      expect(body).not.to.include(blogTitle);
      expect(body).not.to.include(marker);
      return cy.visit(path, { failOnStatusCode: false });
    })
    .then(() => {
      cy.contains("مقاله‌ای یافت نشد", { timeout: 30_000 })
        .should("be.visible")
        .then(() => {
          cy.document().then((document) => {
            const safePath = path.replace(/([?&]key=)[^&]+/g, "$1[redacted]");
            const bodyText = document.body.innerText;
            expect(
              bodyText,
              `visible article page for ${safePath}: ${bodyText.slice(0, 1200)}`
            ).to.include("مقاله‌ای یافت نشد");
          });
        });
      cy.contains(blogTitle).should("not.exist");
      cy.contains(marker).should("not.exist");
    });
}

function expectAnonymousPageVisible(path: string) {
  cy.request<string>({
    url: path,
    headers: { accept: "text/html" },
    failOnStatusCode: false,
    followRedirect: false,
  }).then(({ body, headers, status }) => {
    expect(status).to.equal(200);
    expect(headers["content-type"]).to.include("text/html");
    expect(body).to.include(blogTitle);
    expect(body).to.include(marker);
  });
  cy.visit(path);
  cy.get("h1", { timeout: 30_000 }).should("contain.text", blogTitle);
  cy.get("#blog-content-" + blogSlug, { timeout: 30_000 })
    .contains(marker)
    .should("be.visible");
}

describe("Admin blog QR access", () => {
  before(() => {
    categoryId = 0;
    blogId = 0;
    uniqueKey = "";
    timedKey = "";
    timedExpiry = "";
    adminLoginAttempt = 0;
    suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    categoryName = "دسته QR آزمایشی " + suffix;
    categorySlug = "e2e-blog-qr-category-" + suffix;
    blogTitle = "مقاله QR آزمایشی " + suffix;
    blogSlug = "e2e-blog-qr-" + suffix;
    marker = "blog-qr-private-" + suffix;
    faqQuestion = "پرسش آزمایشی QR " + suffix;
    faqAnswer = "پاسخ آزمایشی QR " + suffix;
    publicPath = "/support/blog/" + categorySlug + "/" + blogSlug;
  });

  beforeEach(() => {
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replaceAll(".", "\\.");
    cy.intercept(
      { url: new RegExp("^https?://(?!" + hostPattern + "(?:/|$))") },
      { statusCode: 503, body: "", log: false }
    );
  });

  after(() => {
    if (blogId || categoryId) cy.then(() => loginAsAdmin());
    if (blogId) {
      const cleanupBlogId = blogId;
      cy.request<BlogAdminRead>({
        url: "/api/blogs/getBlogData/" + cleanupBlogId,
        failOnStatusCode: false,
      }).then(({ body, status }) => {
        if (status === 404) {
          blogId = 0;
          return null;
        }
        expect(status, "Admin cleanup read for the exact blog").to.equal(200);
        expect(body.blog).to.include({ id: cleanupBlogId, slug: blogSlug });
        return cy
          .request({
            method: "DELETE",
            url: "/api/blogs/delete/" + cleanupBlogId,
            failOnStatusCode: false,
          })
          .then(({ status: deleteStatus }) => {
            expect(deleteStatus).to.equal(200);
            return cy
              .request({
                url: "/api/blogs/getBlogData/" + cleanupBlogId,
                failOnStatusCode: false,
              })
              .then(({ status: adminStatus }) => {
                expect(adminStatus, "Admin read after deleting the exact article").to.equal(404);
                return cy.request({
                  url: "/api/blogs/" + blogSlug,
                  failOnStatusCode: false,
                });
              })
              .then(({ status }) => {
                expect(status, "public API after deleting the exact article").to.equal(404);
                blogId = 0;
              });
          });
      });
    }
    if (categoryId) {
      const cleanupCategoryId = categoryId;
      return cy
        .request<Array<{ id: number; name: string; slug: string }>>("/api/blogs/categories")
        .then(({ body }) => {
          const category = body.find((item) => item.id === cleanupCategoryId);
          if (!category) {
            categoryId = 0;
            return null;
          }
          expect(category).to.include({
            id: cleanupCategoryId,
            name: categoryName,
            slug: categorySlug,
          });
          return cy
            .request({
              method: "DELETE",
              url: "/api/blogs/categories",
              body: { id: cleanupCategoryId, force: false },
              failOnStatusCode: false,
            })
            .then(({ status }) => {
              expect(status).to.equal(200);
              return cy
                .request<Array<{ id: number; name: string; slug: string }>>("/api/blogs/categories")
                .then(({ body }) => {
                  expect(body.some((item) => item.id === cleanupCategoryId)).to.equal(false);
                  categoryId = 0;
                });
            });
        });
    }
  });

  it("runs the QR access, expiry, and cleanup lifecycle with exact readback", () => {
    cy.then(() => loginAsAdmin());
    cy.request<{ id: number }>({
      method: "POST",
      url: "/api/blogs/categories",
      body: { name: categoryName, slug: categorySlug },
    }).then(({ status, body }) => {
      expect(status).to.equal(200);
      categoryId = body.id;
      expect(categoryId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request<CreatedRecord>({
        method: "POST",
        url: "/api/blogs/create",
        body: {
          title: blogTitle,
          SEO_Title: "عنوان SEO " + suffix,
          slug: blogSlug,
          author: "تیم آزمایش فرابک",
          SEO_description: "توضیحات QR " + suffix,
          image_URL: "",
          image_alt: "تصویر QR " + suffix,
          categories: [categoryId],
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      blogId = body.id;
      expect(blogId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request({
        method: "PUT",
        url: "/api/blogs/update/" + blogId,
        body: { status: "Draft", content: "<p>" + marker + "</p>" },
      })
    )
      .its("status")
      .should("eq", 200);

    cy.then(() =>
      cy.request({
        method: "POST",
        url: "/api/blogs/manage/" + blogId + "/faqs",
        body: { question: faqQuestion, answer: faqAnswer, order: 1, available: true },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      expect(body.faq).to.include({ question: faqQuestion, answer: faqAnswer, available: true });
    });

    cy.intercept("POST", "/api/blogs/qrCode").as("createBlogQr");
    openBlogQrModal();
    cy.get('[aria-label="مدت زمان اعتبار کد QR"]').select("");
    cy.contains("button", "تولید کد QR با لینک یکتا").click();
    cy.contains("h2", "هشدار: ایجاد لینک یکتا").should("be.visible");
    cy.contains("button", "بله، تولید کن").click();
    cy.wait("@createBlogQr").then(({ request, response }) => {
      expect(request.body).to.include({ blogId, qrCodeExpiryDays: "never" });
      assert.isString(request.body.qrCodeKey);
      assert.notEqual(request.body.qrCodeKey, "");
      uniqueKey = request.body.qrCodeKey;
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({
        id: blogId,
        QrCode_key: uniqueKey,
        QrCode_expiryDays: null,
      });
    });

    cy.then(() => cy.request<AdminPagesRead>("/api/admin/pages")).then(({ status, body }) => {
      expect(status).to.equal(200);
      const row = body.subPages["/support/blog"].find((item) => item.id === blogId);
      expect(row).to.include({
        id: blogId,
        name: blogTitle,
        QrCode_key: uniqueKey,
        QrCode_expiryDays: null,
      });
    });

    openBlogQrModal();
    cy.contains("strong", "مدت اعتبار باقی‌مانده:")
      .parent()
      .should("contain.text", "بدون تاریخ انقضا");
    cy.contains("button", "حذف کد QR یکتا").scrollIntoView().should("be.visible");
    cy.clearCookies();
    cy.request({ url: "/api/blogs/" + blogSlug, failOnStatusCode: false })
      .its("status")
      .should("eq", 404);
    cy.request({
      url: "/api/blogs/" + blogSlug + "?key=wrong-" + suffix,
      failOnStatusCode: false,
    })
      .its("status")
      .should("eq", 404);
    cy.then(() =>
      cy.request<BlogPublicRead>({
        url: "/api/blogs/" + blogSlug + "?key=" + encodeURIComponent(uniqueKey),
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.blog).to.include({
        id: blogId,
        slug: blogSlug,
        title: blogTitle,
        status: "Draft",
      });
      expect(body.blog.content).to.include(marker);
      expect(body.categories.map((category) => category.slug)).to.include(categorySlug);
      expect(JSON.stringify(body)).not.to.include(uniqueKey);
    });

    expectAnonymousPageMissing(publicPath);
    expectAnonymousPageMissing(publicPath + "?key=wrong-" + suffix);
    cy.then(() =>
      cy.request<string>({
        url: publicPath + "?key=" + encodeURIComponent(uniqueKey),
        headers: { accept: "text/html" },
        failOnStatusCode: false,
        followRedirect: false,
      })
    ).then(({ body, headers, status }) => {
      expect(status).to.equal(200);
      expect(headers["content-type"]).to.include("text/html");
      const embeddedErrors = Array.from(
        body.matchAll(/"message":"((?:\\.|[^"\\])*)"/g),
        (match) => {
          try {
            return JSON.parse(`"${match[1]}"`) as string;
          } catch {
            return match[1];
          }
        }
      );
      const safeBody = body.replaceAll(uniqueKey, "[redacted-key]");
      const errorSnippets = ["Error:", "TypeError:", "message", "digest"]
        .map((needle) => {
          const index = safeBody.toLowerCase().lastIndexOf(needle.toLowerCase());
          return index < 0 ? "" : safeBody.slice(Math.max(0, index - 120), index + 700);
        })
        .filter(Boolean);
      const responseDetails =
        embeddedErrors.join(" | ") || errorSnippets.join(" | ") || `tail=${safeBody.slice(-2200)}`;
      expect(
        body.includes(blogTitle),
        `matching Draft QR key should render the article title; ${responseDetails}`
      ).to.equal(true);
      expect(
        body.includes(marker),
        "matching Draft QR key should render the article content"
      ).to.equal(true);
    });
    cy.then(() => cy.visit(publicPath + "?key=" + encodeURIComponent(uniqueKey)));
    cy.get("h1").should("contain.text", blogTitle);
    cy.get("#blog-content-" + blogSlug)
      .contains(marker)
      .should("be.visible");

    cy.then(() => loginAsAdmin());
    cy.intercept("DELETE", "/api/blogs/qrCode").as("deleteBlogQr");
    openBlogQrModal();
    cy.contains("button", "حذف کد QR یکتا").click();
    cy.wait("@deleteBlogQr").then(({ request, response }) => {
      expect(request.body).to.deep.equal({ blogId });
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ QrCode_key: null, QrCode_expiryDays: null });
    });

    cy.then(() => cy.request<AdminPagesRead>("/api/admin/pages")).then(({ body, status }) => {
      expect(status).to.equal(200);
      const row = body.subPages["/support/blog"].find((item) => item.id === blogId);
      expect(row).to.include({ id: blogId, QrCode_key: null, QrCode_expiryDays: null });
    });

    cy.clearCookies();
    cy.then(() =>
      cy.request({
        url: "/api/blogs/" + blogSlug + "?key=" + encodeURIComponent(uniqueKey),
        failOnStatusCode: false,
      })
    )
      .its("status")
      .should("eq", 404);
    cy.then(() => expectAnonymousPageMissing(publicPath + "?key=" + encodeURIComponent(uniqueKey)));

    cy.then(() => loginAsAdmin())
      .then(() =>
        cy.request({
          method: "PUT",
          url: "/api/blogs/update/" + blogId,
          body: { status: "Published", content: "<p>" + marker + "</p>" },
        })
      )
      .its("status")
      .should("eq", 200);

    cy.clearCookies();
    cy.clearLocalStorage();
    expectAnonymousPageVisible(publicPath);

    cy.request<{ blogs: { slug: string }[] }>("/api/blogs").then(({ body }) => {
      expect(body.blogs.some((blog) => blog.slug === blogSlug)).to.equal(true);
    });
    cy.request<{ blogs: { slug: string }[] }>("/api/blogs/category/" + categorySlug).then(
      ({ body }) => {
        expect(body.blogs.some((blog) => blog.slug === blogSlug)).to.equal(true);
      }
    );
    cy.request<{ faqs: { question: string; answer: string }[] }>(
      "/api/blogs/" + blogSlug + "/faqs"
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(
        body.faqs.some(({ question, answer }) => question === faqQuestion && answer === faqAnswer)
      ).to.equal(true);
    });
    cy.request<string>("/sitemap.xml").then(({ body }) => {
      expect(body).to.include("https://farabak.net" + publicPath);
    });

    cy.then(() => loginAsAdmin());
    openBlogQrModal();
    cy.get('[aria-label="مدت زمان اعتبار کد QR"]').select("1");
    cy.intercept("POST", "/api/blogs/qrCode").as("createTimedBlogQr");
    cy.contains("button", "تولید کد QR با لینک یکتا").click();
    cy.contains("button", "بله، تولید کن").click();
    cy.wait("@createTimedBlogQr").then(({ request, response }) => {
      expect(request.body.blogId).to.equal(blogId);
      expect(request.body.qrCodeExpiryDays).to.be.a("string");
      expect(new Date(request.body.qrCodeExpiryDays).getTime()).to.be.greaterThan(Date.now());
      timedKey = request.body.qrCodeKey;
      timedExpiry = request.body.qrCodeExpiryDays;
      expect(timedKey).to.be.a("string");
      expect(timedKey).not.to.equal("");
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({
        id: blogId,
        QrCode_key: timedKey,
        QrCode_expiryDays: timedExpiry,
      });
    });

    cy.then(() => cy.request<AdminPagesRead>("/api/admin/pages")).then(({ status, body }) => {
      expect(status).to.equal(200);
      const row = body.subPages["/support/blog"].find((item) => item.id === blogId);
      expect(row).to.include({
        id: blogId,
        name: blogTitle,
        QrCode_key: timedKey,
        QrCode_expiryDays: timedExpiry,
      });
    });

    cy.clearCookies();
    cy.clearLocalStorage();
    expectAnonymousPageMissing(publicPath);
    cy.request({ url: "/api/blogs/" + blogSlug, failOnStatusCode: false })
      .its("status")
      .should("eq", 404);
    cy.request({ url: "/api/blogs/" + blogSlug + "/faqs", failOnStatusCode: false })
      .its("status")
      .should("eq", 404);
    cy.request<{ blogs: { slug: string }[] }>("/api/blogs").then(({ body }) => {
      expect(body.blogs.some((blog) => blog.slug === blogSlug)).to.equal(false);
    });
    cy.request<{ blogs: { slug: string }[] }>("/api/blogs/category/" + categorySlug).then(
      ({ body }) => {
        expect(body.blogs.some((blog) => blog.slug === blogSlug)).to.equal(false);
      }
    );
    cy.request<string>("/sitemap.xml").then(({ body }) => {
      expect(body).not.to.include("https://farabak.net" + publicPath);
    });
    cy.then(() =>
      cy.request<BlogPublicRead>({
        url: "/api/blogs/" + blogSlug + "?key=" + encodeURIComponent(timedKey),
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.blog).to.include({ id: blogId, slug: blogSlug, status: "Published" });
      expect(body.blog.content).to.include(marker);
      expect(JSON.stringify(body)).not.to.include(timedKey);
    });
    cy.then(() =>
      cy.request<{ faqs: { question: string; answer: string }[] }>({
        url: "/api/blogs/" + blogSlug + "/faqs?key=" + encodeURIComponent(timedKey),
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(
        body.faqs.some(({ question, answer }) => question === faqQuestion && answer === faqAnswer)
      ).to.equal(true);
    });
    cy.then(() =>
      cy.request<string>({
        url: publicPath + "?key=" + encodeURIComponent(timedKey),
        headers: { accept: "text/html" },
        failOnStatusCode: false,
        followRedirect: false,
      })
    ).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body).to.include(blogTitle);
      expect(body).to.include(marker);
    });

    cy.then(() => loginAsAdmin());
    const expiredAt = new Date(Date.now() - 60_000).toISOString();
    cy.then(() =>
      cy.request({
        method: "POST",
        url: "/api/blogs/qrCode",
        body: { blogId, qrCodeKey: timedKey, qrCodeExpiryDays: expiredAt },
      })
    )
      .its("status")
      .should("eq", 200);

    cy.then(() => cy.request<AdminPagesRead>("/api/admin/pages")).then(({ status, body }) => {
      expect(status).to.equal(200);
      const row = body.subPages["/support/blog"].find((item) => item.id === blogId);
      expect(row).to.include({
        id: blogId,
        QrCode_key: timedKey,
        QrCode_expiryDays: expiredAt,
      });
    });

    cy.clearCookies();
    cy.clearLocalStorage();
    expectAnonymousPageVisible(publicPath);
    cy.request<BlogPublicRead>("/api/blogs/" + blogSlug).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.blog).to.include({ id: blogId, slug: blogSlug, status: "Published" });
      expect(body.blog.content).to.include(marker);
    });
    cy.request<{ faqs: { question: string; answer: string }[] }>(
      "/api/blogs/" + blogSlug + "/faqs"
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(
        body.faqs.some(({ question, answer }) => question === faqQuestion && answer === faqAnswer)
      ).to.equal(true);
    });
    cy.request<{ blogs: { slug: string }[] }>("/api/blogs").then(({ body }) => {
      expect(body.blogs.some((blog) => blog.slug === blogSlug)).to.equal(true);
    });
    cy.request<{ blogs: { slug: string }[] }>("/api/blogs/category/" + categorySlug).then(
      ({ body }) => {
        expect(body.blogs.some((blog) => blog.slug === blogSlug)).to.equal(true);
      }
    );
    cy.request<string>("/sitemap.xml").then(({ body }) => {
      expect(body).to.include("https://farabak.net" + publicPath);
    });

    cy.then(() => loginAsAdmin())
      .then(() =>
        cy.request({
          method: "PUT",
          url: "/api/blogs/update/" + blogId,
          body: { status: "Draft", content: "<p>" + marker + "</p>" },
        })
      )
      .its("status")
      .should("eq", 200);

    cy.clearCookies();
    cy.clearLocalStorage();
    cy.then(() => {
      cy.request({ url: "/api/blogs/" + blogSlug, failOnStatusCode: false })
        .its("status")
        .should("eq", 404);
      cy.request({
        url: "/api/blogs/" + blogSlug + "?key=" + encodeURIComponent(timedKey),
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 404);
      expectAnonymousPageMissing(publicPath + "?key=" + encodeURIComponent(timedKey));
    });

    cy.then(() => loginAsAdmin());
    cy.then(() => {
      const cleanupBlogId = blogId;
      return cy
        .request<BlogAdminRead>("/api/blogs/getBlogData/" + cleanupBlogId)
        .then(({ body, status }) => {
          expect(status).to.equal(200);
          expect(body.blog).to.include({ id: cleanupBlogId, slug: blogSlug });
          return cy
            .request({
              method: "DELETE",
              url: "/api/blogs/delete/" + cleanupBlogId,
              failOnStatusCode: false,
            })
            .then(({ status: deleteStatus }) => {
              expect(deleteStatus).to.equal(200);
              return cy.request({
                url: "/api/blogs/getBlogData/" + cleanupBlogId,
                failOnStatusCode: false,
              });
            })
            .then(({ status: adminStatus }) => {
              expect(adminStatus, "Admin read after deleting the exact article").to.equal(404);
              return cy.request({
                url: "/api/blogs/" + blogSlug,
                failOnStatusCode: false,
              });
            })
            .then(({ status: publicStatus }) => {
              expect(publicStatus, "public API after deleting the exact article").to.equal(404);
              blogId = 0;
            });
        });
    });
    cy.then(() => {
      const cleanupCategoryId = categoryId;
      return cy
        .request<Array<{ id: number; name: string; slug: string }>>("/api/blogs/categories")
        .then(({ body }) => {
          const category = body.find((item) => item.id === cleanupCategoryId);
          expect(category).to.include({
            id: cleanupCategoryId,
            name: categoryName,
            slug: categorySlug,
          });
          return cy
            .request({
              method: "DELETE",
              url: "/api/blogs/categories",
              body: { id: cleanupCategoryId, force: false },
            })
            .then(({ status }) => {
              expect(status).to.equal(200);
              return cy.request<Array<{ id: number; name: string; slug: string }>>(
                "/api/blogs/categories"
              );
            });
        })
        .then(({ body }) => {
          expect(body.some((item) => item.id === cleanupCategoryId)).to.equal(false);
          categoryId = 0;
        });
    });
  });
});
