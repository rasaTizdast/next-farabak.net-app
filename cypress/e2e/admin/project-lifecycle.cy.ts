export {};

type ProjectResponse = {
  ProjectID: number;
  Title: string;
  Description: string;
  Slug: string;
  IsActive: boolean;
  Main_img_URL: string;
  date: string;
  city: string;
};

type ProjectDetailResponse = {
  project: ProjectResponse;
  media: Array<{ MediaID: number; ProjectID: number; MediaType: string; MediaURL: string }>;
};

type ProjectListItemResponse = {
  id: number;
  title: string;
  smallDesc: string;
  mainImg: string;
  date: string;
  location: string;
  slug: string;
  media: Array<{ type: string | null; url: string }>;
};

const pixelPngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWNQCKj4D8IMMAYAPwQHnbOlJQoAAAAASUVORK5CYII=";
const replacementPngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAF0lEQVQImWP4z8DwHwwZGP7///+f4T8AR8oI+LCJx+4AAAAASUVORK5CYII=";

Cypress.on("uncaught:exception", (error) => {
  const normalizedMessage = error.message.replaceAll("\u200B", "");
  if (normalizedMessage.includes("'ProjectPage [Prerender]' cannot have a negative time stamp.")) {
    return false;
  }
});

function assertOwnedStorageObject(url: string, key: string, expectedBucket?: string) {
  const parsed = new URL(url);
  expect(parsed.protocol).to.equal("http:");
  expect(["127.0.0.1", "localhost", "[::1]"]).to.include(parsed.hostname);
  expect(parsed.port).not.to.equal("");
  expect(parsed.username).to.equal("");
  expect(parsed.password).to.equal("");
  expect(parsed.search).to.equal("");
  expect(parsed.hash).to.equal("");

  const pathSegments = parsed.pathname.slice(1).split("/");
  const [bucket, ...objectSegments] = pathSegments;
  expect(pathSegments.every(Boolean)).to.equal(true);
  expect(bucket).to.match(/^farabak-admin-test-[a-z0-9]+-[a-z0-9]{1,12}$/);
  if (expectedBucket) expect(bucket).to.equal(expectedBucket);
  expect(objectSegments.join("/")).to.equal(key);
  return parsed.toString();
}

function loginAsAdmin() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.intercept("POST", "/api/auth/login").as("projectAdminLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@projectAdminLogin", { log: false }).its("response.statusCode").should("eq", 200);
    cy.location("pathname", { timeout: 15000 }).should("equal", "/admin");
  });
}

function visitProjectListContaining(title: string) {
  cy.visit("/about-us/projects");
  cy.contains("h3", title, { timeout: 15000 }).should("be.visible");
}

function visitProjectListWithout(title: string) {
  cy.visit("/about-us/projects");
  cy.get("h1", { timeout: 15000 }).should("contain.text", "پروژه‌ها، به‌عنوان سابقه منتشرشده");
  cy.contains("h3", title).should("not.exist");
}

function visitProjectDetail(path: string, marker: string) {
  cy.visit(path);
  cy.contains(marker, { timeout: 15000 }).should("be.visible");
}

function visitProjectNotFound(path: string) {
  cy.request({ url: path, failOnStatusCode: false }).then(({ headers, status }) => {
    expect([200, 404]).to.include(status);
    expect(headers["content-type"]).to.include("text/html");
  });
  cy.visit(path, { failOnStatusCode: false });
  cy.get("h1", { timeout: 15000 }).should("contain.text", "صفحه مورد نظر یافت نشد");
}

describe("admin project lifecycle", () => {
  let projectId = 0;
  let projectDeleted = false;

  beforeEach(() => {
    projectId = 0;
    projectDeleted = false;
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost|\\[::1\\])(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|${loopbackHostPattern})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  it("creates, edits, publishes, and removes only its test project and media", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const slug = `e2eproject${suffix}`;
    const initialTitle = `پروژه آزمایشی ${suffix}`;
    const updatedTitle = `پروژه ویرایش‌شده ${suffix}`;
    const initialDescription = `شرح اولیه پروژه آزمایشی ${suffix}`;
    const updatedDescription = `شرح ویرایش‌شده پروژه آزمایشی ${suffix}`;
    const city = `شهر آزمایشی ${suffix}`;
    const updatedCity = `شهر ویرایش‌شده ${suffix}`;
    const publicPath = `/about-us/projects/${slug}`;
    let originalDate = "";
    let mainImageKey = "";
    let originalGalleryKey = "";
    let replacementGalleryKey = "";
    let mainImageObjectUrl = "";
    let originalObjectUrl = "";
    let storageBucket = "";
    let replacementObjectUrl = "";
    const browserConsoleErrors: string[] = [];

    loginAsAdmin();
    cy.visit("/admin/pages", {
      onBeforeLoad(win) {
        const originalError = win.console.error.bind(win.console);
        win.console.error = (...args) => {
          browserConsoleErrors.push(args.map((argument) => String(argument)).join(" "));
          originalError(...args);
        };
      },
    });
    cy.get("main").contains("h1", "مدیریت صفحات").should("be.visible");
    cy.get('button[aria-label="افزودن پروژه‌ها"]').click();

    cy.get('[role="dialog"] #new-project-title').should("have.length", 1);
    cy.get('[role="dialog"]')
      .should("have.attr", "aria-labelledby", "new-project-heading")
      .find("h2#new-project-heading")
      .should("be.visible");
    cy.get('[role="dialog"] label[for="new-project-title"]').should("exist");
    cy.get('[role="dialog"] input#new-project-title').type(initialTitle);
    cy.get('[role="dialog"] #new-project-slug').clear().type(slug);
    cy.get('[role="dialog"] #new-project-city').type(city);
    cy.get('[role="dialog"] #new-project-description').type(initialDescription);
    cy.get('[role="dialog"] label[for="new-project-date"]').should("exist");
    cy.get('[role="dialog"] input#new-project-date').should("have.length", 1).click();
    cy.get("button.zm-DaysButton[role=gridcell][data-disabled=false]").first().click();
    cy.get('[role="dialog"] input#new-project-date').should("not.have.value", "");
    cy.get('[role="dialog"] #new-project-isActive').should("be.checked");

    cy.get('[role="dialog"] input[type="file"]')
      .eq(0)
      .selectFile(
        {
          contents: Cypress.Buffer.from(pixelPngBase64, "base64"),
          fileName: `main-${suffix}.png`,
          mimeType: "image/png",
        },
        { force: true }
      );
    cy.get('[role="dialog"] input[type="file"]')
      .eq(1)
      .selectFile(
        {
          contents: Cypress.Buffer.from(pixelPngBase64, "base64"),
          fileName: `gallery-${suffix}.png`,
          mimeType: "image/png",
        },
        { force: true }
      );
    cy.get('[role="dialog"] img[alt="تصویر اصلی"]').should("be.visible");
    cy.get('[role="dialog"] img[alt="Detail 1"]')
      .should("be.visible")
      .should(($image) => {
        expect(($image[0] as HTMLImageElement).naturalWidth).to.equal(2);
      });

    cy.contains('[role="dialog"] button', "ذخیره پروژه").click();
    cy.get('[role="dialog"]', { timeout: 15000 }).should("not.exist");
    cy.request<ProjectListItemResponse[]>("/api/projects").then(({ body, status }) => {
      expect(status).to.equal(200);
      const project = body.find((item) => item.slug === slug);
      expect(project, "created project in public API").not.to.equal(undefined);
      if (!project) throw new Error("Created project was not returned by the projects API");
      projectId = project.id;
      expect(projectId).to.be.a("number").and.greaterThan(0);
      expect(project).to.include({
        title: initialTitle,
        smallDesc: initialDescription,
        slug,
        location: city,
      });
      expect(project.mainImg).to.match(new RegExp(`^projects/${slug}/main/`));
      mainImageKey = project.mainImg;
    });

    cy.then(() => cy.request<ProjectDetailResponse>(`/api/projects/${projectId}`)).then(
      ({ body, status }) => {
        expect(status).to.equal(200);
        expect(body.project).to.include({
          ProjectID: projectId,
          Title: initialTitle,
          Description: initialDescription,
          Slug: slug,
          IsActive: true,
          city,
        });
        originalDate = body.project.date;
        expect(Number.isNaN(new Date(originalDate).getTime())).to.equal(false);
        expect(body.project.Main_img_URL).to.match(new RegExp(`^projects/${slug}/main/`));
        expect(body.project.Main_img_URL).to.equal(mainImageKey);
        expect(body.media).to.have.length(1);
        expect(body.media[0]).to.include({ ProjectID: projectId, MediaType: "image" });
        expect(body.media[0].MediaURL).to.match(new RegExp(`^projects/${slug}/details/`));
        originalGalleryKey = body.media[0].MediaURL;
      }
    );

    visitProjectListContaining(initialTitle);
    visitProjectDetail(publicPath, initialDescription);
    cy.get("h1").should("contain.text", initialTitle);
    cy.contains(initialDescription).should("be.visible");
    cy.get('[role="region"][aria-label="گالری تصاویر پروژه"]')
      .find("img")
      .should("have.length", 1)
      .should(($images) => {
        expect(
          ($images[0] as HTMLImageElement).naturalWidth,
          "initial gallery image loaded"
        ).to.be.greaterThan(0);
      })
      .then(($images) => {
        const image = $images[0] as HTMLImageElement;
        const optimizedImageUrl = new URL(image.getAttribute("src")!, window.location.origin);
        expect(optimizedImageUrl.pathname).to.equal("/_next/image");
        const source = optimizedImageUrl.searchParams.get("url");
        expect(source).to.be.a("string");
        if (!source) throw new Error("The initial rendered image did not include its source URL");
        originalObjectUrl = assertOwnedStorageObject(source, originalGalleryKey);
        storageBucket = new URL(originalObjectUrl).pathname.slice(1).split("/")[0]!;
        mainImageObjectUrl = assertOwnedStorageObject(
          new URL(
            `/${storageBucket}/${mainImageKey}`,
            new URL(originalObjectUrl).origin
          ).toString(),
          mainImageKey,
          storageBucket
        );
        cy.window().then(async (browserWindow) => {
          const mainImage = await browserWindow.fetch(mainImageObjectUrl, {
            cache: "no-store",
            redirect: "error",
          });
          expect(mainImage.status, "main project image exists before project deletion").to.equal(
            200
          );
          expect(mainImage.headers.get("content-type")).to.include("image/png");
          const mainBytes = new Uint8Array(await mainImage.arrayBuffer());
          const mainBinary = Array.from(mainBytes, (byte) => String.fromCharCode(byte)).join("");
          expect(browserWindow.btoa(mainBinary)).to.equal(pixelPngBase64);

          const originalImage = await browserWindow.fetch(originalObjectUrl, { redirect: "error" });
          expect(
            originalImage.status,
            "original gallery object exists before replacement"
          ).to.equal(200);
          expect(originalImage.headers.get("content-type")).to.include("image/png");
          const bytes = new Uint8Array(await originalImage.arrayBuffer());
          const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
          expect(browserWindow.btoa(binary)).to.equal(pixelPngBase64);
        });
      });

    loginAsAdmin();
    browserConsoleErrors.length = 0;
    cy.visit("/admin/pages", {
      onBeforeLoad(win) {
        const originalError = win.console.error.bind(win.console);
        win.console.error = (...args) => {
          browserConsoleErrors.push(args.map((argument) => String(argument)).join(" "));
          originalError(...args);
        };
      },
    });
    cy.get('button[aria-label="باز کردن پروژه‌ها"]', { timeout: 15000 }).click();
    cy.contains("h3", initialTitle)
      .should("be.visible")
      .parents("div.group")
      .within(() => cy.get('button[aria-label="ویرایش صفحه"]').click());
    cy.get('[role="dialog"] #project-title').should("have.value", initialTitle);
    cy.get('[role="dialog"] #project-slug').should("have.value", slug);
    cy.get('[role="dialog"] #project-city').clear().type(updatedCity);
    cy.get('[role="dialog"] #project-title').clear().type(updatedTitle);
    cy.get('[role="dialog"] #project-description').clear().type(updatedDescription);
    cy.get('[role="dialog"] #project-isActive').should("be.checked");
    cy.get('[role="dialog"] label[for="project-date"]').should("exist");
    cy.get('[role="dialog"] input#project-date').should("have.length", 1).click();
    cy.get("button.zm-DaysButton[role=gridcell][data-disabled=false]").eq(1).click();
    cy.document().then((document) => {
      const dialog = document.querySelector('[role="dialog"]');
      const dateInput = dialog?.querySelector("input#project-date") as HTMLInputElement | null;
      expect(dateInput, "project date input after selection").not.to.equal(null);
      expect(dateInput?.value, "selected project date").to.not.equal("");
    });
    cy.document().then((document) => {
      const dialog = document.querySelector('[role="dialog"]');
      const dialogText = dialog?.textContent?.replace(/\s+/g, " ").slice(0, 600) ?? "missing";
      const pageTitle = document.querySelector("h1")?.textContent ?? "missing";
      expect(
        dialog?.textContent,
        `project editor after date update: page=${pageTitle}; dialog=${dialogText}; console=${browserConsoleErrors.join(" || ")}`
      ).to.include("ذخیره پروژه");
    });
    cy.get('[role="dialog"] img[alt="Detail 1"]')
      .parent()
      .find('button[aria-label="حذف تصویر"]')
      .click();
    cy.get('[role="dialog"] img[alt="Detail 1"]').should("not.exist");
    cy.get('[role="dialog"] input[type="file"]')
      .eq(1)
      .selectFile(
        {
          contents: Cypress.Buffer.from(replacementPngBase64, "base64"),
          fileName: `replacement-gallery-${suffix}.png`,
          mimeType: "image/png",
        },
        { force: true }
      );
    cy.get('[role="dialog"] img[alt="Detail 1"]')
      .should("be.visible")
      .should(($image) => {
        expect(($image[0] as HTMLImageElement).naturalWidth).to.equal(2);
      });
    cy.get('[role="dialog"] img[alt="Detail 1"]').then(($image) => {
      const previewUrl = $image.attr("src");
      cy.window().then(async (browserWindow) => {
        const preview = await browserWindow.fetch(previewUrl!);
        const bytes = new Uint8Array(await preview.arrayBuffer());
        const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
        expect(browserWindow.btoa(binary)).to.equal(replacementPngBase64);
      });
    });
    cy.contains('[role="dialog"] button', "ذخیره پروژه").click();
    cy.get('[role="dialog"]', { timeout: 15000 }).should("not.exist");
    cy.then(() => cy.request<ProjectDetailResponse>(`/api/projects/${projectId}`)).then(
      ({ body, status }) => {
        expect(status).to.equal(200);
        expect(body.project).to.include({
          ProjectID: projectId,
          Title: updatedTitle,
          Description: updatedDescription,
          Slug: slug,
          IsActive: true,
          city: updatedCity,
        });
        const updatedDate = new Date(body.project.date);
        expect(Number.isNaN(updatedDate.getTime())).to.equal(false);
        expect(updatedDate.toDateString()).not.to.equal(new Date(originalDate).toDateString());
        expect(body.media).to.have.length(1);
        expect(body.media[0]).to.include({ MediaType: "image" });
        expect(body.media[0].MediaURL).to.match(new RegExp(`^projects/${slug}/details/`));
        expect(body.media[0].MediaURL).not.to.equal("");
        expect(body.media[0].MediaURL).not.to.equal(originalGalleryKey);
        replacementGalleryKey = body.media[0].MediaURL;
        replacementObjectUrl = assertOwnedStorageObject(
          new URL(
            `/${storageBucket}/${replacementGalleryKey}`,
            new URL(originalObjectUrl).origin
          ).toString(),
          replacementGalleryKey,
          storageBucket
        );
      }
    );

    visitProjectListContaining(updatedTitle);
    visitProjectListWithout(initialTitle);
    cy.request(`/api/projects/getProjectData/${slug}`).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.images).to.have.length(1);
      expect(body.images[0].img).to.equal(replacementGalleryKey);
    });
    cy.intercept("GET", "/_next/image*", (request) => {
      const optimizedUrl = new URL(request.url).searchParams.get("url") ?? "";
      if (optimizedUrl.endsWith(`/${replacementGalleryKey}`)) {
        request.alias = "replacementProjectImage";
      }
    });
    visitProjectDetail(publicPath, updatedDescription);
    cy.get('script[type="application/ld+json"]').should(($scripts) => {
      const structuredData = JSON.parse($scripts[0]?.textContent ?? "{}");
      const article = structuredData["@graph"].find(
        (item: Record<string, unknown>) =>
          Array.isArray(item["@type"]) && item["@type"].includes("Article")
      );
      const imageUrls = article?.image as string[] | undefined;
      expect(imageUrls).to.deep.equal([replacementObjectUrl]);
      const imageUrl = imageUrls?.[0];
      if (!imageUrl) throw new Error("The public article did not include its gallery image URL");
      expect(assertOwnedStorageObject(imageUrl, replacementGalleryKey, storageBucket)).to.equal(
        replacementObjectUrl
      );
    });
    cy.wait("@replacementProjectImage", { timeout: 15000 }).then(({ request, response }) => {
      const source = new URL(request.url).searchParams.get("url");
      expect(source).to.be.a("string");
      if (!source) throw new Error("The optimized image request did not include its source URL");
      expect(assertOwnedStorageObject(source, replacementGalleryKey, storageBucket)).to.equal(
        replacementObjectUrl
      );
      cy.window().then(async (browserWindow) => {
        const rawImage = await browserWindow.fetch(replacementObjectUrl, { redirect: "error" });
        expect(rawImage.status).to.equal(200);
        expect(rawImage.headers.get("content-type")).to.include("image/png");
        const bytes = new Uint8Array(await rawImage.arrayBuffer());
        const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
        expect(browserWindow.btoa(binary)).to.equal(replacementPngBase64);
      });
      cy.then(() => {
        expect(
          response?.statusCode,
          `Next image response: ${JSON.stringify({ source, body: response?.body })}`
        ).to.equal(200);
      });
    });
    cy.get("h1").should("contain.text", updatedTitle);
    cy.contains(updatedDescription).should("be.visible");
    cy.contains("dd", updatedCity).should("be.visible");
    cy.get('[role="region"][aria-label="گالری تصاویر پروژه"]').find("img").should("have.length", 1);
    cy.get('[role="region"][aria-label="گالری تصاویر پروژه"] img').should(($images) => {
      const image = $images[0] as HTMLImageElement;
      const optimizedImageUrl = new URL(image.getAttribute("src")!, window.location.origin);
      expect(optimizedImageUrl.pathname).to.equal("/_next/image");
      const source = optimizedImageUrl.searchParams.get("url");
      expect(source).to.be.a("string");
      if (!source) throw new Error("The rendered image did not include its source URL");
      expect(assertOwnedStorageObject(source, replacementGalleryKey, storageBucket)).to.equal(
        replacementObjectUrl
      );
      expect(image.naturalWidth).to.be.greaterThan(0);
    });
    cy.then(() => {
      expect(originalObjectUrl, "captured original gallery object URL").not.to.equal("");
      return cy.request({
        url: originalObjectUrl,
        failOnStatusCode: false,
        followRedirect: false,
      });
    }).then(({ status }) => {
      expect(status, "the exact original gallery object was deleted after replacement").to.equal(
        404
      );
    });

    loginAsAdmin();
    cy.visit("/admin/pages");
    cy.location("pathname").should("equal", "/admin/pages");
    cy.get("main").contains("h1", "مدیریت صفحات", { timeout: 15000 }).should("be.visible");
    cy.request({ url: "/api/admin/pages", failOnStatusCode: false }).then(({ body, status }) => {
      expect(status, `Admin pages API response: ${JSON.stringify(body)}`).to.equal(200);
      const projectRow = body.rowNames.find(
        (row: { editorType: string }) => row.editorType === "project"
      );
      expect(projectRow?.pages).to.be.greaterThan(0);
      expect(body.subPages["/about-us/projects"].map((page: { id: number }) => page.id)).to.include(
        projectId
      );
    });
    cy.get('button[aria-label="باز کردن پروژه‌ها"]', { timeout: 15000 }).click();
    cy.contains("h3", updatedTitle)
      .should("be.visible")
      .parents("div.group")
      .within(() => cy.get('button[aria-label="ویرایش صفحه"]').click());
    cy.get('[role="dialog"] img[alt="Detail 1"]')
      .parent()
      .find('button[aria-label="حذف تصویر"]')
      .click();
    cy.get('[role="dialog"] img[alt^="Detail "]').should("not.exist");
    cy.contains('[role="dialog"] button', "ذخیره پروژه").click();
    cy.get('[role="dialog"]', { timeout: 15000 }).should("not.exist");
    cy.then(() => cy.request<ProjectDetailResponse>(`/api/projects/${projectId}`)).then(
      ({ body, status }) => {
        expect(status).to.equal(200);
        expect(body.project).to.include({ ProjectID: projectId, IsActive: true });
        expect(body.media).to.deep.equal([]);
      }
    );
    cy.request(`/api/projects/getProjectData/${slug}`).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.images).to.deep.equal([]);
    });
    cy.then(() =>
      cy.request({ url: replacementObjectUrl, failOnStatusCode: false, followRedirect: false })
    ).then(({ status }) => {
      expect(status, "removed gallery image is absent from isolated storage").to.equal(404);
    });
    visitProjectDetail(publicPath, updatedDescription);
    cy.get('[role="img"][aria-label="تصویر پروژه موجود نیست"]').should("be.visible");
    cy.get('[role="region"][aria-label="گالری تصاویر پروژه"]').should("not.exist");
    cy.get('script[type="application/ld+json"]').should(($scripts) => {
      const structuredData = JSON.parse($scripts[0]?.textContent ?? "{}");
      const article = structuredData["@graph"].find(
        (item: Record<string, unknown>) =>
          Array.isArray(item["@type"]) && item["@type"].includes("Article")
      );
      expect(article?.image).to.deep.equal([]);
    });

    loginAsAdmin();
    cy.visit("/admin/pages");
    cy.get('button[aria-label="باز کردن پروژه‌ها"]', { timeout: 15000 }).click();
    cy.contains("h3", updatedTitle)
      .should("be.visible")
      .parents("div.group")
      .within(() => cy.get('button[aria-label="ویرایش صفحه"]').click());
    cy.get('[role="dialog"] #project-isActive').should("be.checked").uncheck();
    cy.intercept("PUT", "/api/projects/*").as("unpublishProject");
    cy.contains('[role="dialog"] button', "ذخیره پروژه").click();
    cy.wait("@unpublishProject").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/projects/${projectId}`);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ ProjectID: projectId, IsActive: false });
    });
    cy.get('[role="dialog"]').should("not.exist");
    cy.then(() => cy.request<ProjectDetailResponse>(`/api/projects/${projectId}`)).then(
      ({ body, status }) => {
        expect(status).to.equal(200);
        expect(body.project).to.include({ ProjectID: projectId, IsActive: false });
      }
    );
    cy.request({ url: `/api/projects/getProjectData/${slug}`, failOnStatusCode: false }).then(
      ({ body, status }) => {
        expect(status).to.equal(404);
        expect(body).to.have.property("message", "Project not found");
      }
    );
    visitProjectListWithout(updatedTitle);
    visitProjectNotFound(publicPath);

    loginAsAdmin();
    cy.visit("/admin/pages");
    cy.get('button[aria-label="باز کردن پروژه‌ها"]', { timeout: 15000 }).click();
    cy.contains("h3", updatedTitle)
      .should("be.visible")
      .parents("div.group")
      .within(() => cy.get('button[aria-label="ویرایش صفحه"]').click());
    cy.get('[role="dialog"] #project-isActive').should("not.be.checked").check();
    cy.intercept("PUT", "/api/projects/*").as("republishProject");
    cy.contains('[role="dialog"] button', "ذخیره پروژه").click();
    cy.wait("@republishProject").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/projects/${projectId}`);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ ProjectID: projectId, IsActive: true });
    });
    cy.get('[role="dialog"]').should("not.exist");
    cy.then(() => cy.request<ProjectDetailResponse>(`/api/projects/${projectId}`)).then(
      ({ body, status }) => {
        expect(status).to.equal(200);
        expect(body.project).to.include({ ProjectID: projectId, IsActive: true });
      }
    );
    visitProjectListContaining(updatedTitle);
    visitProjectDetail(publicPath, updatedDescription);

    loginAsAdmin();
    cy.visit("/admin/pages");
    cy.get('button[aria-label="باز کردن پروژه‌ها"]', { timeout: 15000 }).click();
    cy.contains("h3", updatedTitle)
      .should("be.visible")
      .parents("div.group")
      .within(() => cy.get('button[aria-label="حذف صفحه"]').click());
    cy.get('[role="alertdialog"]').should("contain.text", updatedTitle);
    cy.then(() => cy.request<ProjectDetailResponse>(`/api/projects/${projectId}`)).then(
      ({ body, status }) => {
        expect(status).to.equal(200);
        expect(body.project.Main_img_URL).to.equal(mainImageKey);
        return cy.window().then(async (browserWindow) => {
          const mainImage = await browserWindow.fetch(mainImageObjectUrl, {
            cache: "no-store",
            redirect: "error",
          });
          expect(
            mainImage.status,
            "main image exists immediately before project deletion"
          ).to.equal(200);
          expect(mainImage.headers.get("content-type")).to.include("image/png");
          const bytes = new Uint8Array(await mainImage.arrayBuffer());
          const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
          expect(browserWindow.btoa(binary)).to.equal(pixelPngBase64);
        });
      }
    );
    cy.intercept("DELETE", "/api/projects/*").as("deleteProject");
    cy.get('[role="alertdialog"]').within(() => cy.contains("button", /^حذف$/).click());
    cy.wait("@deleteProject").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/projects/${projectId}`);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body.message).to.include("موفقیت");
      projectDeleted = true;
    });
    cy.then(() => {
      expect(mainImageObjectUrl, "captured main project image URL").not.to.equal("");
      return cy.request({
        url: mainImageObjectUrl,
        failOnStatusCode: false,
        followRedirect: false,
      });
    }).then(({ status }) => {
      expect(status, "main image was removed with its test project").to.equal(404);
    });
    cy.then(() => cy.request({ url: `/api/projects/${projectId}`, failOnStatusCode: false })).then(
      ({ body, status }) => {
        expect(status).to.equal(404);
        expect(body).to.have.property("error");
      }
    );
    cy.request({ url: `/api/projects/getProjectData/${slug}`, failOnStatusCode: false }).then(
      ({ body, status }) => {
        expect(status).to.equal(404);
        expect(body).to.have.property("message", "Project not found");
      }
    );
    cy.request<{ subPages: Record<string, Array<{ id: number; name: string }>> }>(
      "/api/admin/pages"
    ).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.subPages["/about-us/projects"]).not.to.deep.include({
        id: projectId,
        name: updatedTitle,
      });
    });
    visitProjectListWithout(updatedTitle);
    visitProjectNotFound(publicPath);

    cy.then(() => {
      expect(projectDeleted, "test project was removed through the Admin UI").to.equal(true);
    });
  });

  afterEach(() => {
    if (projectId > 0 && !projectDeleted) {
      cy.request({
        method: "DELETE",
        url: `/api/projects/${projectId}`,
        failOnStatusCode: false,
      }).then(({ status }) => {
        expect([200, 404]).to.include(status);
      });
    }
  });
});
