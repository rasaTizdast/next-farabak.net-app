export {};

type CategoryCreated = {
  category: { CategoryID: number };
};

type SubcategoryCreated = {
  subcategory: { CategoryContentId: number };
};

type ProductCreated = {
  ProductId: number;
};

type PresignedProductImage = {
  uploadUrl: string;
  key: string;
};

type AdminProductRow = {
  ProductId: number;
  img1: string | null;
};

type AdminProductsResponse = {
  data: AdminProductRow[];
};

type ProductPair = {
  slug: string;
  firstProductId: number;
  secondProductId: number;
};

const firstImageBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWNQCKj4D8IMMAYAPwQHnbOlJQoAAAAASUVORK5CYII=";
const secondImageBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAF0lEQVQImWP4z8DwHwwZGP7///+f4T8AR8oI+LCJx+4AAAAASUVORK5CYII=";
const firstVideoBase64 = "Zmlyc3QtdmlkZW8=";
const secondVideoBase64 = "c2Vjb25kLXZpZGVv";

let categoryId = 0;
let testProductIds: number[] = [];

function loginAsAdmin() {
  cy.clearCookies();
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.intercept("POST", "/api/auth/login").as("productImageAdminLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@productImageAdminLogin", { log: false }).its("response.statusCode").should("eq", 200);
    cy.location("pathname", { timeout: 15000 }).should("equal", "/admin");
  });
}

function createProductPair(): Cypress.Chainable<ProductPair> {
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
  const categorySlug = `e2eimg${suffix}`;
  const subcategorySlug = `e2eimgsub${suffix}`;
  const slug = `e2eproductimage${suffix}`;
  let subcategoryId = 0;
  let firstProductId = 0;
  let secondProductId = 0;

  const createProduct = (type: string) =>
    cy.request<ProductCreated>({
      method: "POST",
      url: "/api/admin/products/createNewProduct",
      body: {
        Type: type,
        Slug: slug,
        Description: `Image isolation ${suffix}`,
        CategoryId: categoryId,
        CategoryContentId: String(subcategoryId),
        Available: true,
        Price: "10",
        Discount: "0",
        Name: `Image test ${type}`,
        SEO_Title: `Image test ${type}`,
        SEO_Description: `Image isolation ${suffix}`,
      },
    });

  return cy
    .request<CategoryCreated>({
      method: "POST",
      url: "/api/categories/createCategory",
      body: {
        type: "Category",
        data: {
          name: `تصاویر آزمایشی ${suffix}`,
          slug: categorySlug,
          available: true,
          seoTitle: `تصاویر آزمایشی ${suffix}`,
          seoDescription: `دسته تصاویر آزمایشی ${suffix}`,
          seoKeywords: [`image${suffix}`],
        },
      },
    })
    .then(({ status, body }) => {
      expect(status).to.equal(201);
      categoryId = body.category.CategoryID;
      return cy.request<SubcategoryCreated>({
        method: "POST",
        url: "/api/categories/createSubcategory",
        body: {
          type: "Subcategory",
          data: {
            name: `زیر دسته تصاویر ${suffix}`,
            slug: subcategorySlug,
            available: true,
            parentCategoryId: categoryId,
            seoTitle: `زیر دسته تصاویر ${suffix}`,
            seoDescription: `زیر دسته تصاویر آزمایشی ${suffix}`,
            seoKeywords: [`imagesub${suffix}`],
          },
        },
      });
    })
    .then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      return createProduct(`محصول تصویر اول ${suffix}`);
    })
    .then(({ status, body }) => {
      expect(status).to.equal(201);
      firstProductId = body.ProductId;
      testProductIds.push(firstProductId);
      return createProduct(`محصول تصویر دوم ${suffix}`);
    })
    .then(({ status, body }) => {
      expect(status).to.equal(201);
      secondProductId = body.ProductId;
      testProductIds.push(secondProductId);
      return {
        slug,
        firstProductId,
        secondProductId,
      };
    });
}

function requestProductImage(productId: number, slug: string) {
  return cy
    .request<PresignedProductImage>({
      method: "POST",
      url: "/api/s3/upload",
      body: {
        type: "productImage",
        folderName: slug,
        productId,
        contentType: "image/png",
        imageType: "mini",
      },
    })
    .then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.key).to.match(new RegExp(`^_products/${productId}/`));

      const signedUrl = new URL(body.uploadUrl);
      expect(signedUrl.protocol).to.equal("http:");
      expect(["127.0.0.1", "localhost", "[::1]"]).to.include(signedUrl.hostname);
      expect(signedUrl.port).not.to.equal("");
      expect(signedUrl.username).to.equal("");
      expect(signedUrl.password).to.equal("");
      expect(signedUrl.search).not.to.equal("");
      expect(signedUrl.hash).to.equal("");

      const pathSegments = signedUrl.pathname.slice(1).split("/");
      const [bucket, ...objectSegments] = pathSegments;
      expect(bucket).to.match(/^farabak-admin-test-[a-z0-9]+-[a-z0-9]{1,12}$/);
      expect(pathSegments.every(Boolean)).to.equal(true);
      expect(objectSegments.join("/")).to.equal(`productImages/${body.key}`);

      return cy.wrap({
        key: body.key,
        signedUrl: body.uploadUrl,
        objectUrl: storageObjectUrl(body.uploadUrl, `productImages/${body.key}`),
      });
    });
}

function storageObjectUrl(
  signedUrlValue: string,
  storageKey: string,
  expectedSignedKey = storageKey
) {
  const signedUrl = new URL(signedUrlValue);
  const pathSegments = signedUrl.pathname.slice(1).split("/");
  const [bucket, ...objectSegments] = pathSegments;
  expect(signedUrl.protocol).to.equal("http:");
  expect(["127.0.0.1", "localhost", "[::1]"]).to.include(signedUrl.hostname);
  expect(signedUrl.port).not.to.equal("");
  expect(signedUrl.username).to.equal("");
  expect(signedUrl.password).to.equal("");
  expect(bucket).to.match(/^farabak-admin-test-[a-z0-9]+-[a-z0-9]{1,12}$/);
  expect(pathSegments.every(Boolean)).to.equal(true);
  expect(objectSegments.join("/")).to.equal(expectedSignedKey);
  signedUrl.pathname = `/${bucket}/${storageKey}`;
  signedUrl.search = "";
  signedUrl.hash = "";
  return signedUrl.toString();
}

function putSignedObject(signedUrl: string, objectBase64: string, contentType: string) {
  return cy.window().then(async (browserWindow) => {
    const binary = browserWindow.atob(objectBase64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    const body = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(body).set(bytes);

    const response = await browserWindow.fetch(signedUrl, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body,
      redirect: "error",
    });
    return { status: response.status };
  });
}

function putProductImage(signedUrl: string, imageBase64: string) {
  return putSignedObject(signedUrl, imageBase64, "image/png");
}

function uploadProductBlogImage(productId: number, fileName: string, imageBase64: string) {
  return cy.window().then(async (browserWindow) => {
    const binary = browserWindow.atob(imageBase64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    const fileBytes = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(fileBytes).set(bytes);

    const formData = new browserWindow.FormData();
    formData.append("file", new browserWindow.File([fileBytes], fileName, { type: "image/png" }));
    formData.append("productId", String(productId));
    const response = await browserWindow.fetch("/api/products/productBlog/upload", {
      method: "POST",
      body: formData,
      redirect: "error",
    });
    return { status: response.status, body: (await response.json()) as { url?: string } };
  });
}

function assertObjectBytes(
  url: string,
  expectedStatus: number,
  expectedBase64?: string,
  contentType = "image/png"
) {
  return cy.window().then(async (browserWindow) => {
    const response = await browserWindow.fetch(url, {
      cache: "no-store",
      redirect: "error",
    });
    expect(response.status).to.equal(expectedStatus);

    if (expectedStatus === 200) {
      expect(response.headers.get("content-type")).to.include(contentType);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
      expect(browserWindow.btoa(binary)).to.equal(expectedBase64);
    }
  });
}

function readTestProducts() {
  return cy
    .request<AdminProductsResponse>(`/api/admin/products?category=${categoryId}&limit=100`)
    .then(({ status, body }) => {
      expect(status).to.equal(200);
      return body.data;
    });
}

describe("admin product image ownership", () => {
  beforeEach(() => {
    categoryId = 0;
    testProductIds = [];
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const loopbackHostPattern = "(?:127\\.0\\.0\\.1|localhost)(?::\\d+)?";
    cy.intercept(
      { url: new RegExp(`^https?://(?!(?:${hostPattern}|${loopbackHostPattern})(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  afterEach(() => {
    for (const productId of [...testProductIds].reverse()) {
      cy.request({
        method: "DELETE",
        url: "/api/s3/delete",
        body: { type: "productImages", productId },
        failOnStatusCode: false,
      });
      cy.request({
        method: "DELETE",
        url: `/api/admin/products/${productId}`,
        failOnStatusCode: false,
      });
    }

    if (categoryId > 0) {
      cy.request({
        method: "DELETE",
        url: "/api/categories/delete",
        body: { categoryId },
        failOnStatusCode: false,
      });
    }
  });

  it("assigns separate product image keys when two product types share a slug", () => {
    loginAsAdmin();
    createProductPair().then(({ slug, firstProductId, secondProductId }) =>
      requestProductImage(firstProductId, slug).then((firstImage) =>
        requestProductImage(secondProductId, slug).then((secondImage) => {
          expect(firstImage.key).not.to.equal(secondImage.key);
          expect(firstImage.objectUrl).not.to.equal(secondImage.objectUrl);
        })
      )
    );
  });

  it("deletes one product image without removing its same-slug sibling image", () => {
    loginAsAdmin();
    createProductPair().then(({ slug, firstProductId, secondProductId }) => {
      let firstImage: { key: string; signedUrl: string; objectUrl: string };

      return requestProductImage(firstProductId, slug)
        .then((image) => {
          firstImage = image;
          return putProductImage(image.signedUrl, firstImageBase64);
        })
        .then(({ status }) => {
          expect(status).to.equal(200);
          return cy.request({
            method: "PATCH",
            url: `/api/admin/products/${firstProductId}/updateImages`,
            body: { img1: firstImage.key },
          });
        })
        .then(({ status }) => {
          expect(status).to.equal(200);
          return requestProductImage(secondProductId, slug);
        })
        .then((secondImage) => {
          return putProductImage(secondImage.signedUrl, secondImageBase64).then(({ status }) => {
            expect(status).to.equal(200);
            return cy
              .request({
                method: "PATCH",
                url: `/api/admin/products/${secondProductId}/updateImages`,
                body: { img1: secondImage.key },
              })
              .then(({ status }) => {
                expect(status).to.equal(200);
                return readTestProducts();
              })
              .then((products) => {
                expect(
                  products.find((product) => product.ProductId === firstProductId)?.img1
                ).to.equal(firstImage.key);
                expect(
                  products.find((product) => product.ProductId === secondProductId)?.img1
                ).to.equal(secondImage.key);
                return cy.request({
                  method: "DELETE",
                  url: "/api/s3/delete",
                  body: { type: "productImages", productId: firstProductId },
                });
              })
              .then(({ status }) => {
                expect(status).to.equal(200);
                return assertObjectBytes(firstImage.objectUrl, 404).then(() =>
                  assertObjectBytes(secondImage.objectUrl, 200, secondImageBase64)
                );
              })
              .then(() => readTestProducts())
              .then((products) => {
                expect(
                  products.find((product) => product.ProductId === secondProductId)?.img1
                ).to.equal(secondImage.key);
                return cy.request({
                  method: "DELETE",
                  url: `/api/admin/products/${firstProductId}`,
                });
              })
              .then(({ status }) => {
                expect(status).to.equal(200);
                testProductIds = testProductIds.filter((productId) => productId !== firstProductId);
              });
          });
        });
    });
  });

  it("stores product blog images under their owning product IDs", () => {
    loginAsAdmin();
    createProductPair().then(({ slug, firstProductId, secondProductId }) => {
      const fileName = "same-name-product-blog.png";

      requestProductImage(firstProductId, slug).then((storageReference) => {
        uploadProductBlogImage(firstProductId, fileName, firstImageBase64).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            expect(body.url).to.equal(
              `productImages/_products/${firstProductId}/productBlog/${fileName}`
            );
          }
        );

        uploadProductBlogImage(secondProductId, fileName, secondImageBase64).then(
          ({ status, body }) => {
            expect(status).to.equal(200);
            const secondObjectKey = `productImages/_products/${secondProductId}/productBlog/${fileName}`;
            expect(body.url).to.equal(secondObjectKey);

            const signedStorageKey = `productImages/${storageReference.key}`;
            const secondObjectUrl = storageObjectUrl(
              storageReference.signedUrl,
              secondObjectKey,
              signedStorageKey
            );
            const firstObjectUrl = storageObjectUrl(
              storageReference.signedUrl,
              `productImages/_products/${firstProductId}/productBlog/${fileName}`,
              signedStorageKey
            );
            assertObjectBytes(firstObjectUrl, 200, firstImageBase64);
            assertObjectBytes(secondObjectUrl, 200, secondImageBase64);

            cy.request({
              method: "DELETE",
              url: "/api/s3/delete",
              body: { type: "productImages", productId: firstProductId },
            })
              .its("status")
              .should("eq", 200);
            assertObjectBytes(firstObjectUrl, 404);
            assertObjectBytes(secondObjectUrl, 200, secondImageBase64);
          }
        );
      });
    });
  });

  it("presigns product blog videos under their owning product IDs", () => {
    loginAsAdmin();
    createProductPair().then(({ slug, firstProductId, secondProductId }) => {
      const fileName = "same-name-product-blog.mp4";
      const requestVideo = (productId: number) =>
        cy.request<{ uploadUrl: string; url: string }>({
          method: "POST",
          url: "/api/products/productBlog/uploadVideo",
          body: { productId, fileName, contentType: "video/mp4" },
        });

      requestProductImage(firstProductId, slug).then((storageReference) => {
        requestVideo(firstProductId).then(({ status, body: firstVideo }) => {
          expect(status).to.equal(200);
          const firstObjectKey = `productImages/_products/${firstProductId}/productBlogVideos/${fileName}`;
          expect(firstVideo.url).to.equal(firstObjectKey);
          const signedStorageKey = `productImages/${storageReference.key}`;
          const firstObjectUrl = storageObjectUrl(
            storageReference.signedUrl,
            firstObjectKey,
            signedStorageKey
          );

          putSignedObject(firstVideo.uploadUrl, firstVideoBase64, "video/mp4").then(
            ({ status: uploadStatus }) => {
              expect(uploadStatus).to.equal(200);
              requestVideo(secondProductId).then(({ status: secondStatus, body: secondVideo }) => {
                expect(secondStatus).to.equal(200);
                const secondObjectKey = `productImages/_products/${secondProductId}/productBlogVideos/${fileName}`;
                expect(secondVideo.url).to.equal(secondObjectKey);
                const secondObjectUrl = storageObjectUrl(
                  storageReference.signedUrl,
                  secondObjectKey,
                  signedStorageKey
                );

                putSignedObject(secondVideo.uploadUrl, secondVideoBase64, "video/mp4").then(
                  ({ status: secondUploadStatus }) => {
                    expect(secondUploadStatus).to.equal(200);
                    assertObjectBytes(firstObjectUrl, 200, firstVideoBase64, "video/mp4");
                    assertObjectBytes(secondObjectUrl, 200, secondVideoBase64, "video/mp4");

                    cy.request({
                      method: "DELETE",
                      url: "/api/s3/delete",
                      body: { type: "productImages", productId: firstProductId },
                    })
                      .its("status")
                      .should("eq", 200);
                    assertObjectBytes(firstObjectUrl, 404);
                    assertObjectBytes(secondObjectUrl, 200, secondVideoBase64, "video/mp4");
                  }
                );
              });
            }
          );
        });
      });
    });
  });
});
