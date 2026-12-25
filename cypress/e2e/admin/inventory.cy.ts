export {};

type Warehouse = {
  warehouseid: number;
  name: string;
  location: string;
  productCount: number;
  totalQuantity: number;
};

type CategoryCreated = { category: { CategoryID: number } };
type SubcategoryCreated = { subcategory: { CategoryContentId: number; CategoryID: number } };
type ProductCreated = { ProductId: number };
type GradeCreated = { ProductGradeId: number };
type WarehouseProductRow = {
  warehouseproductid: number;
  warehouseid?: number;
  ProductId: number;
  ProductGradeId: number | null;
  quantity: number;
};

function loginAsAdmin() {
  cy.task<{ username: string; password: string }>("admin:credentials", "admin", {
    log: false,
  }).then(({ username, password }) => {
    cy.visit("/auth/login");
    cy.get("form").should("have.attr", "data-hydrated", "true");
    cy.get('input[name="username"]').type(username, { log: false });
    cy.get('input[name="password"]').type(password, { log: false });
    cy.intercept("POST", "/api/auth/login").as("inventoryLogin");
    cy.get('input[type="submit"], button[type="submit"]').first().click();
    cy.wait("@inventoryLogin", { log: false }).its("response.statusCode").should("eq", 200);
  });
}

function warehouseRow(name: string) {
  return cy.get('[aria-label="فهرست انبارها"] tbody tr').filter(`:contains("${name}")`);
}

describe("admin warehouse lifecycle", () => {
  beforeEach(() => {
    const origin = new URL(Cypress.config("baseUrl")!);
    const hostPattern = origin.host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cy.intercept(
      { url: new RegExp(`^https?://(?!${hostPattern}(?:/|$))`) },
      { statusCode: 503, body: "", log: false }
    );
  });

  it("creates edits and deletes only its own empty warehouse", () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const created = { name: `E2E انبار ${suffix}`, location: `مکان آزمایشی ${suffix}` };
    const edited = { name: `E2E انبار ویرایش ${suffix}`, location: `مکان جدید ${suffix}` };
    let warehouseId = 0;
    let baselineWarehouses: Warehouse[] = [];
    let baselineTotal = 0;

    loginAsAdmin();
    cy.visit("/admin/warehouses");
    cy.request<{ items: Warehouse[]; total: number }>({
      url: "/api/admin/warehouses?page=1&limit=100",
    }).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.items).to.be.an("array");
      expect(body.total).to.be.at.least(body.items.length);
      expect(body.items.some((warehouse) => warehouse.name === created.name)).to.equal(false);
      expect(body.items.some((warehouse) => warehouse.name === edited.name)).to.equal(false);
      baselineWarehouses = body.items.map((warehouse) => ({ ...warehouse }));
      baselineTotal = body.total;
    });

    cy.contains("button", "ایجاد انبار").click();
    cy.get('[role="dialog"]').within(() => {
      cy.get('input[placeholder="نام انبار را وارد کنید"]').type(created.name);
      cy.get('input[placeholder="مکان انبار را وارد کنید"]').type(created.location);
      cy.intercept("POST", "/api/admin/warehouses").as("createWarehouse");
      cy.contains("button", /^ایجاد$/).click();
    });
    cy.wait("@createWarehouse").then(({ request, response }) => {
      expect(request.body).to.deep.equal(created);
      expect(response?.statusCode).to.equal(201);
      expect(response?.body).to.include(created);
      expect(response?.body.warehouseid).to.be.a("number");
      warehouseId = response?.body.warehouseid as number;
    });
    cy.request<{ items: Warehouse[]; total: number }>({
      url: "/api/admin/warehouses?page=1&limit=100",
    }).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.total).to.equal(baselineTotal + 1);
      const createdRows = body.items.filter((warehouse) => warehouse.warehouseid === warehouseId);
      expect(createdRows).to.have.length(1);
      expect(createdRows[0]).to.include({
        ...created,
        warehouseid: warehouseId,
        productCount: 0,
        totalQuantity: 0,
      });
      expect(body.items.filter((warehouse) => warehouse.warehouseid !== warehouseId)).to.deep.equal(
        baselineWarehouses
      );
    });
    cy.reload();
    warehouseRow(created.name).should("have.length", 1).and("contain.text", created.location);

    warehouseRow(created.name).find(`button[aria-label="ویرایش انبار ${created.name}"]`).click();
    cy.get('[role="dialog"]').within(() => {
      cy.get('input[placeholder="نام انبار را وارد کنید"]').should("have.value", created.name);
      cy.get('input[placeholder="مکان انبار را وارد کنید"]').clear().type(edited.location);
      cy.get('input[placeholder="نام انبار را وارد کنید"]').clear().type(edited.name);
      cy.intercept("PUT", "/api/admin/warehouses/*").as("updateWarehouse");
      cy.contains("button", /^ذخیره$/).click();
    });
    cy.wait("@updateWarehouse").then(({ request, response }) => {
      expect(request.body).to.deep.equal(edited);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include(edited);
      expect(response?.body.warehouseid).to.equal(warehouseId);
    });
    cy.request<{ items: Warehouse[]; total: number }>({
      url: "/api/admin/warehouses?page=1&limit=100",
    }).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.total).to.equal(baselineTotal + 1);
      const editedRows = body.items.filter((warehouse) => warehouse.warehouseid === warehouseId);
      expect(editedRows).to.have.length(1);
      expect(editedRows[0]).to.include({ ...edited, warehouseid: warehouseId });
      expect(body.items.some((item) => item.name === created.name)).to.equal(false);
      expect(body.items.filter((warehouse) => warehouse.warehouseid !== warehouseId)).to.deep.equal(
        baselineWarehouses
      );
    });
    cy.reload();
    warehouseRow(edited.name).should("have.length", 1).and("contain.text", edited.location);
    warehouseRow(created.name).should("not.exist");

    cy.intercept("DELETE", "/api/admin/warehouses/*").as("deleteWarehouse");
    cy.on("window:confirm", (message) => {
      expect(message).to.equal("آیا از حذف این انبار اطمینان دارید؟");
      return true;
    });
    warehouseRow(edited.name).find(`button[aria-label="حذف انبار ${edited.name}"]`).click();
    cy.wait("@deleteWarehouse").then(({ request, response }) => {
      expect(new URL(request.url).pathname).to.equal(`/api/admin/warehouses/${warehouseId}`);
      expect(response?.statusCode).to.equal(200);
      expect(response?.body).to.include({ ...edited, warehouseid: warehouseId });
    });
    cy.request<{ items: Warehouse[]; total: number }>({
      url: "/api/admin/warehouses?page=1&limit=100",
    }).then(({ body, status }) => {
      expect(status).to.equal(200);
      expect(body.total).to.equal(baselineTotal);
      expect(body.items).to.deep.equal(baselineWarehouses);
    });
    cy.reload();
    warehouseRow(edited.name).should("not.exist");
    cy.contains("0 انبار یافت شد").should("be.visible");
  });

  it("warehouse grade changes merge the selected row and preserve total quantity", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2ewh${suffix}`;
    const subcategorySlug = `e2ewhsub${suffix}`;
    const productSlug = `e2ewhproduct${suffix}`;
    const categoryName = `دسته انبار آزمایشی ${suffix}`;
    const subcategoryName = `زیردسته انبار آزمایشی ${suffix}`;
    const productName = `محصول انبار آزمایشی ${suffix}`;
    const warehouseName = `E2E انبار گرید ${suffix}`;
    const warehouseLocation = `مکان انبار گرید ${suffix}`;
    let categoryId = 0;
    let subcategoryId = 0;
    let productId = 0;
    let warehouseId = 0;
    let gradeAId = 0;
    let gradeBId = 0;
    let ungradedRow: WarehouseProductRow | null = null;
    let gradeARow: WarehouseProductRow | null = null;
    let gradeBRow: WarehouseProductRow | null = null;

    loginAsAdmin();

    cy.request<CategoryCreated>({
      method: "POST",
      url: "/api/categories/createCategory",
      body: {
        type: "Category",
        data: {
          name: categoryName,
          slug: categorySlug,
          available: true,
          seoTitle: `عنوان دسته ${suffix}`,
          seoDescription: `شرح دسته ${suffix}`,
          seoKeywords: [`warehouse${suffix}`],
        },
      },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      categoryId = body.category.CategoryID;
      expect(categoryId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request<SubcategoryCreated>({
        method: "POST",
        url: "/api/categories/createSubcategory",
        body: {
          type: "Subcategory",
          data: {
            name: subcategoryName,
            slug: subcategorySlug,
            available: true,
            parentCategoryId: categoryId,
            seoTitle: `عنوان زیردسته ${suffix}`,
            seoDescription: `شرح زیردسته ${suffix}`,
            seoKeywords: [`warehouse-sub${suffix}`],
          },
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(200);
      subcategoryId = body.subcategory.CategoryContentId;
      expect(subcategoryId).to.be.greaterThan(0);
      expect(body.subcategory.CategoryID).to.equal(categoryId);
    });

    cy.then(() =>
      cy.request<ProductCreated>({
        method: "POST",
        url: "/api/admin/products/createNewProduct",
        body: {
          Type: productName,
          Slug: productSlug,
          Description: `warehouse-${suffix}`,
          CategoryId: categoryId,
          CategoryContentId: String(subcategoryId),
          Available: true,
          Price: "0",
          Discount: "0",
          Name: `شرح محصول ${suffix}`,
          SEO_Title: `عنوان محصول ${suffix}`,
          SEO_Description: `شرح محصول ${suffix}`,
        },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      productId = body.ProductId;
      expect(productId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request<GradeCreated>({
        method: "POST",
        url: "/api/products/grades",
        body: { productId, grade: "A", price: 10, discount: 0 },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      gradeAId = body.ProductGradeId;
      expect(gradeAId).to.be.greaterThan(0);
    });
    cy.then(() =>
      cy.request<GradeCreated>({
        method: "POST",
        url: "/api/products/grades",
        body: { productId, grade: "B", price: 12, discount: 0 },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      gradeBId = body.ProductGradeId;
      expect(gradeBId).to.be.greaterThan(0);
    });

    cy.request<{ warehouseid: number }>({
      method: "POST",
      url: "/api/admin/warehouses",
      body: { name: warehouseName, location: warehouseLocation },
    }).then(({ status, body }) => {
      expect(status).to.equal(201);
      warehouseId = body.warehouseid;
      expect(warehouseId).to.be.greaterThan(0);
    });

    cy.then(() =>
      cy.request<WarehouseProductRow>({
        method: "POST",
        url: `/api/admin/warehouses/${warehouseId}/products`,
        body: { productId, quantity: 3, ProductGradeId: null },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      ungradedRow = body;
      expect(body).to.include({ ProductId: productId, ProductGradeId: null, quantity: 3 });
    });
    cy.then(() =>
      cy.request<WarehouseProductRow>({
        method: "POST",
        url: `/api/admin/warehouses/${warehouseId}/products`,
        body: { productId, quantity: 5, ProductGradeId: gradeAId },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      gradeARow = body;
      expect(body).to.include({ ProductId: productId, ProductGradeId: gradeAId, quantity: 5 });
    });
    cy.then(() =>
      cy.request<WarehouseProductRow>({
        method: "POST",
        url: `/api/admin/warehouses/${warehouseId}/products`,
        body: { productId, quantity: 7, ProductGradeId: gradeBId },
      })
    ).then(({ status, body }) => {
      expect(status).to.equal(201);
      gradeBRow = body;
      expect(body).to.include({ ProductId: productId, ProductGradeId: gradeBId, quantity: 7 });
    });

    cy.then(() => {
      expect(ungradedRow).not.to.equal(null);
      expect(gradeARow).not.to.equal(null);
      expect(gradeBRow).not.to.equal(null);
      const candidates = [
        {
          source: ungradedRow!,
          currentGradeId: null,
          targetGradeId: gradeAId,
          destination: gradeARow!,
        },
        {
          source: gradeARow!,
          currentGradeId: gradeAId,
          targetGradeId: gradeBId,
          destination: gradeBRow!,
        },
        {
          source: gradeBRow!,
          currentGradeId: gradeBId,
          targetGradeId: gradeAId,
          destination: gradeARow!,
        },
      ];
      const selected = candidates.find(
        (candidate) => candidate.source.warehouseproductid !== productId
      );
      if (!selected) throw new Error("Could not create a warehouse row ID distinct from ProductId");

      cy.visit("/admin/warehouses");
      warehouseRow(warehouseName).should("have.length", 1);
      warehouseRow(warehouseName)
        .find(`[aria-label="مشاهده محصولات انبار ${warehouseName}"]`)
        .click();
      cy.get('[role="dialog"]').should("contain.text", `محصولات انبار ${warehouseName}`);
      cy.intercept("PUT", `/api/admin/warehouses/${warehouseId}/products/*`).as(
        "mergeWarehouseGrade"
      );
      cy.intercept("DELETE", `/api/admin/warehouses/${warehouseId}/products/*`).as(
        "removeMergedWarehouseRow"
      );
      cy.get('[role="dialog"] table tbody tr')
        .filter((_, row) => {
          const gradeSelect = row.querySelector<HTMLSelectElement>(
            'select[aria-label="گرید محصول"]'
          );
          return gradeSelect?.value === String(selected.currentGradeId ?? "");
        })
        .should("have.length", 1)
        .find('select[aria-label="گرید محصول"]')
        .select(String(selected.targetGradeId));

      cy.wait("@mergeWarehouseGrade").then(({ request, response }) => {
        expect(new URL(request.url).pathname).to.equal(
          `/api/admin/warehouses/${warehouseId}/products/${selected.destination.warehouseproductid}`
        );
        expect(request.url).not.to.include(`/products/${productId}`);
        expect(request.body).to.deep.equal({
          quantity: selected.destination.quantity + selected.source.quantity,
          ProductGradeId: selected.targetGradeId,
        });
        expect(response?.statusCode).to.equal(200);
        expect(response?.body).to.include({
          warehouseproductid: selected.destination.warehouseproductid,
          ProductId: productId,
          ProductGradeId: selected.targetGradeId,
          quantity: selected.destination.quantity + selected.source.quantity,
        });
      });
      cy.wait("@removeMergedWarehouseRow").then(({ request, response }) => {
        expect(new URL(request.url).pathname).to.equal(
          `/api/admin/warehouses/${warehouseId}/products/${selected.source.warehouseproductid}`
        );
        expect(response?.statusCode).to.equal(200);
      });

      cy.request<WarehouseProductRow[]>(`/api/admin/warehouses/${warehouseId}/products`).then(
        ({ status, body }) => {
          expect(status).to.equal(200);
          expect(body).to.have.length(2);
          expect(
            body.some((row) => row.warehouseproductid === selected.source.warehouseproductid)
          ).to.equal(false);
          expect(
            body.some(
              (row) =>
                row.warehouseproductid === selected.destination.warehouseproductid &&
                row.ProductId === productId &&
                row.ProductGradeId === selected.targetGradeId &&
                row.quantity === selected.destination.quantity + selected.source.quantity
            )
          ).to.equal(true);
          const untouched = [ungradedRow!, gradeARow!, gradeBRow!].find(
            (row) =>
              row.warehouseproductid !== selected.source.warehouseproductid &&
              row.warehouseproductid !== selected.destination.warehouseproductid
          )!;
          expect(
            body.some(
              (row) =>
                row.warehouseproductid === untouched.warehouseproductid &&
                row.ProductId === untouched.ProductId &&
                row.ProductGradeId === untouched.ProductGradeId &&
                row.quantity === untouched.quantity
            )
          ).to.equal(true);
        }
      );
      cy.request<{ productId: number; totalQuantity: number }>(
        `/api/admin/warehouses/product-quantity/${productId}`
      ).then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.deep.equal({ productId, totalQuantity: 15 });
      });
    });

    cy.then(() =>
      cy.request<WarehouseProductRow[]>(`/api/admin/warehouses/${warehouseId}/products`)
    )
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(2);
        const ownedRowIds = new Set([
          ungradedRow!.warehouseproductid,
          gradeARow!.warehouseproductid,
          gradeBRow!.warehouseproductid,
        ]);
        expect(body.every((row) => ownedRowIds.has(row.warehouseproductid))).to.equal(true);
        return cy
          .request({
            method: "DELETE",
            url: `/api/admin/warehouses/${warehouseId}/products/${body[0].warehouseproductid}`,
          })
          .its("status")
          .should("eq", 200)
          .then(() =>
            cy
              .request({
                method: "DELETE",
                url: `/api/admin/warehouses/${warehouseId}/products/${body[1].warehouseproductid}`,
              })
              .its("status")
              .should("eq", 200)
          );
      })
      .then(() =>
        cy
          .request({ method: "DELETE", url: `/api/admin/warehouses/${warehouseId}` })
          .its("status")
          .should("eq", 200)
      )
      .then(() =>
        cy.wrap([gradeAId, gradeBId]).each((gradeId) =>
          cy
            .request({ method: "DELETE", url: `/api/products/grades/grade/${gradeId}` })
            .its("status")
            .should("eq", 200)
        )
      )
      .then(() =>
        cy
          .request({ method: "DELETE", url: `/api/admin/products/${productId}` })
          .its("status")
          .should("eq", 200)
      )
      .then(() =>
        cy
          .request({ method: "DELETE", url: "/api/categories/delete", body: { categoryId } })
          .its("status")
          .should("eq", 200)
      );
  });

  it("warehouse assignments reject fractional and wrong-product grade values", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2ewhqty${suffix}`;
    const subcategorySlug = `e2ewhqtysub${suffix}`;
    const productSlug = `e2ewhqtyproduct${suffix}`;
    const foreignProductSlug = `e2ewhqtyforeign${suffix}`;
    const categoryName = `دسته تعداد انبار ${suffix}`;
    const subcategoryName = `زیردسته تعداد انبار ${suffix}`;
    const productName = `محصول تعداد انبار ${suffix}`;
    const foreignProductName = `محصول گرید نامعتبر ${suffix}`;
    const warehouseName = `E2E انبار تعداد ${suffix}`;
    let categoryId = 0;
    let subcategoryId = 0;
    let productId = 0;
    let foreignProductId = 0;
    let warehouseId = 0;
    let gradeId = 0;
    let foreignGradeId = 0;
    let productRowId = 0;
    let zeroQuantityRowId = 0;

    loginAsAdmin();
    cy.request<CategoryCreated>({
      method: "POST",
      url: "/api/categories/createCategory",
      body: {
        type: "Category",
        data: {
          name: categoryName,
          slug: categorySlug,
          available: true,
          seoTitle: `عنوان دسته ${suffix}`,
          seoDescription: `شرح دسته ${suffix}`,
          seoKeywords: [`warehouse${suffix}`],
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
              name: subcategoryName,
              slug: subcategorySlug,
              available: true,
              parentCategoryId: categoryId,
              seoTitle: `عنوان زیردسته ${suffix}`,
              seoDescription: `شرح زیردسته ${suffix}`,
              seoKeywords: [`warehouse-sub${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        subcategoryId = body.subcategory.CategoryContentId;
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: productName,
            Slug: productSlug,
            Description: `warehouse-${suffix}`,
            CategoryId: categoryId,
            CategoryContentId: String(subcategoryId),
            Available: true,
            Price: "0",
            Discount: "0",
            Name: `شرح محصول ${suffix}`,
            SEO_Title: `عنوان محصول ${suffix}`,
            SEO_Description: `شرح محصول ${suffix}`,
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        productId = body.ProductId;
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: foreignProductName,
            Slug: foreignProductSlug,
            Description: `warehouse-foreign-${suffix}`,
            CategoryId: categoryId,
            CategoryContentId: String(subcategoryId),
            Available: true,
            Price: "0",
            Discount: "0",
            Name: `شرح محصول خارجی ${suffix}`,
            SEO_Title: `عنوان محصول خارجی ${suffix}`,
            SEO_Description: `شرح محصول خارجی ${suffix}`,
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        foreignProductId = body.ProductId;
        return cy.request<GradeCreated>({
          method: "POST",
          url: "/api/products/grades",
          body: { productId, grade: "A", price: 10, discount: 0 },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        gradeId = body.ProductGradeId;
        return cy.request<GradeCreated>({
          method: "POST",
          url: "/api/products/grades",
          body: { productId: foreignProductId, grade: "B", price: 12, discount: 0 },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        foreignGradeId = body.ProductGradeId;
        return cy.request<{ warehouseid: number }>({
          method: "POST",
          url: "/api/admin/warehouses",
          body: { name: warehouseName, location: `مکان تعداد ${suffix}` },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        warehouseId = body.warehouseid;
        cy.visit("/admin/warehouses");
        warehouseRow(warehouseName).should("have.length", 1);
        warehouseRow(warehouseName)
          .find(`[aria-label="مشاهده محصولات انبار ${warehouseName}"]`)
          .click();
        cy.get('[role="dialog"] input[aria-label="نام محصول"]')
          .type(productName)
          .type("{downArrow}{enter}");
        cy.get('[role="dialog"] select[aria-label="گرید محصول"]').select(String(gradeId));
        cy.get('[role="dialog"] input[aria-label="تعداد"]').clear().type("1.5");
        cy.intercept("POST", `/api/admin/warehouses/${warehouseId}/products`).as(
          "addWarehouseProduct"
        );
        cy.contains('[role="dialog"] button', "افزودن محصول").should("be.disabled");

        cy.get('[role="dialog"] input[aria-label="تعداد"]').clear().type("4");
        cy.contains('[role="dialog"] button', "افزودن محصول").click();
        cy.wait("@addWarehouseProduct").then(({ request, response }) => {
          expect(request.body).to.deep.equal({
            productId,
            quantity: 4,
            ProductGradeId: gradeId,
          });
          expect(response?.statusCode).to.equal(201);
          productRowId = response?.body.warehouseproductid as number;
          expect(productRowId).to.be.greaterThan(0);
        });
        cy.get("@addWarehouseProduct.all").should("have.length", 1);

        return cy.request<WarehouseProductRow>({
          method: "POST",
          url: `/api/admin/warehouses/${warehouseId}/products`,
          body: { productId, quantity: 3, ProductGradeId: gradeId },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({ warehouseproductid: productRowId, quantity: 7 });
        return cy.request<WarehouseProductRow>({
          method: "POST",
          url: `/api/admin/warehouses/${warehouseId}/products`,
          body: { productId, quantity: 0, ProductGradeId: null },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        expect(body).to.include({ ProductId: productId, ProductGradeId: null, quantity: 0 });
        zeroQuantityRowId = body.warehouseproductid;
        expect(zeroQuantityRowId).to.be.greaterThan(0);
        return cy.request({
          method: "POST",
          url: `/api/admin/warehouses/${warehouseId}/products`,
          body: { productId, quantity: -1, ProductGradeId: gradeId },
          failOnStatusCode: false,
        });
      })
      .then(({ status }) => {
        expect(status).to.equal(400);
        return cy.request({
          method: "POST",
          url: `/api/admin/warehouses/${warehouseId}/products`,
          body: { productId, quantity: 1.5, ProductGradeId: gradeId },
          failOnStatusCode: false,
        });
      })
      .then(({ status }) => {
        expect(status).to.equal(400);
        return cy.request({
          method: "POST",
          url: `/api/admin/warehouses/${warehouseId}/products`,
          body: { productId, quantity: 2, ProductGradeId: foreignGradeId },
          failOnStatusCode: false,
        });
      })
      .then(({ status }) => {
        expect(status).to.equal(400);
        return cy.request({
          method: "PUT",
          url: `/api/admin/warehouses/${warehouseId}/products/${productRowId}`,
          body: { quantity: -1 },
          failOnStatusCode: false,
        });
      })
      .then(({ status }) => {
        expect(status).to.equal(400);
        return cy.request({
          method: "PUT",
          url: `/api/admin/warehouses/${warehouseId}/products/${productRowId}`,
          body: { quantity: 2.5 },
          failOnStatusCode: false,
        });
      })
      .then(({ status }) => {
        expect(status).to.equal(400);
        return cy.request<WarehouseProductRow[]>(`/api/admin/warehouses/${warehouseId}/products`);
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(2);
        expect(
          body.some(
            (row) =>
              row.warehouseproductid === productRowId &&
              row.ProductId === productId &&
              row.ProductGradeId === gradeId &&
              row.quantity === 7
          )
        ).to.equal(true);
        expect(
          body.some(
            (row) =>
              row.ProductId === productId && row.ProductGradeId === null && row.quantity === 0
          )
        ).to.equal(true);
        return cy.request<{ productId: number; totalQuantity: number }>(
          `/api/admin/warehouses/product-quantity/${productId}`
        );
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.deep.equal({ productId, totalQuantity: 7 });
      });

    cy.then(() => {
      expect(productRowId).to.be.greaterThan(0);
      expect(zeroQuantityRowId).to.be.greaterThan(0);
      return cy
        .request({
          method: "DELETE",
          url: `/api/admin/warehouses/${warehouseId}/products/${productRowId}`,
        })
        .its("status")
        .should("eq", 200);
    })
      .then(() =>
        cy
          .request({
            method: "DELETE",
            url: `/api/admin/warehouses/${warehouseId}/products/${zeroQuantityRowId}`,
          })
          .its("status")
          .should("eq", 200)
      )
      .then(() =>
        cy
          .request({ method: "DELETE", url: `/api/admin/warehouses/${warehouseId}` })
          .its("status")
          .should("eq", 200)
      )
      .then(() => cy.request({ method: "DELETE", url: `/api/products/grades/grade/${gradeId}` }))
      .its("status")
      .should("eq", 200)
      .then(() =>
        cy.request({ method: "DELETE", url: `/api/products/grades/grade/${foreignGradeId}` })
      )
      .its("status")
      .should("eq", 200)
      .then(() => cy.request({ method: "DELETE", url: `/api/admin/products/${productId}` }))
      .its("status")
      .should("eq", 200)
      .then(() => cy.request({ method: "DELETE", url: `/api/admin/products/${foreignProductId}` }))
      .its("status")
      .should("eq", 200)
      .then(() =>
        cy
          .request({ method: "DELETE", url: "/api/categories/delete", body: { categoryId } })
          .its("status")
          .should("eq", 200)
      );
  });

  it("warehouse product quantity links filter the matching warehouse and can be cleared", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2ewhfilter${suffix}`;
    const subcategorySlug = `e2ewhfiltersub${suffix}`;
    const productSlug = `e2ewhfilterproduct${suffix}`;
    const categoryName = `دسته فیلتر انبار ${suffix}`;
    const subcategoryName = `زیردسته فیلتر انبار ${suffix}`;
    const productName = `محصول فیلتر انبار ${suffix}`;
    const warehouseName = `E2E انبار دارای محصول ${suffix}`;
    const emptyWarehouseName = `E2E انبار بدون محصول ${suffix}`;
    let categoryId = 0;
    let productId = 0;
    let warehouseId = 0;
    let emptyWarehouseId = 0;
    let warehouseProductId = 0;

    loginAsAdmin();
    cy.request<CategoryCreated>({
      method: "POST",
      url: "/api/categories/createCategory",
      body: {
        type: "Category",
        data: {
          name: categoryName,
          slug: categorySlug,
          available: true,
          seoTitle: `عنوان دسته ${suffix}`,
          seoDescription: `شرح دسته ${suffix}`,
          seoKeywords: [`warehouse${suffix}`],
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
              name: subcategoryName,
              slug: subcategorySlug,
              available: true,
              parentCategoryId: categoryId,
              seoTitle: `عنوان زیردسته ${suffix}`,
              seoDescription: `شرح زیردسته ${suffix}`,
              seoKeywords: [`warehouse-sub${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: productName,
            Slug: productSlug,
            Description: `warehouse-${suffix}`,
            CategoryId: categoryId,
            CategoryContentId: String(body.subcategory.CategoryContentId),
            Available: true,
            Price: "0",
            Discount: "0",
            Name: `شرح محصول ${suffix}`,
            SEO_Title: `عنوان محصول ${suffix}`,
            SEO_Description: `شرح محصول ${suffix}`,
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        productId = body.ProductId;
        return cy.request<{ warehouseid: number }>({
          method: "POST",
          url: "/api/admin/warehouses",
          body: { name: warehouseName, location: `مکان فیلتر ${suffix}` },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        warehouseId = body.warehouseid;
        return cy.request<WarehouseProductRow>({
          method: "POST",
          url: `/api/admin/warehouses/${warehouseId}/products`,
          body: { productId, quantity: 9, ProductGradeId: null },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        expect(body).to.include({ ProductId: productId, quantity: 9 });
        warehouseProductId = body.warehouseproductid;
        expect(warehouseProductId).to.be.greaterThan(0);
        return cy.request<{ warehouseid: number }>({
          method: "POST",
          url: "/api/admin/warehouses",
          body: { name: emptyWarehouseName, location: `مکان خالی ${suffix}` },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        emptyWarehouseId = body.warehouseid;
        cy.visit(`/admin/warehouses?productId=${productId}`);
        cy.location("search").should("eq", `?productId=${productId}`);
        warehouseRow(warehouseName).should("have.length", 1).and("contain.text", "9 عدد");
        warehouseRow(emptyWarehouseName).should("not.exist");
        cy.contains('[role="status"]', "1 انبار یافت شد").should("be.visible");

        cy.contains("button", "پاک کردن").click();
        cy.location("search").should("eq", "");
        warehouseRow(warehouseName).should("have.length", 1);
        warehouseRow(emptyWarehouseName).should("have.length", 1);
      });

    cy.then(() => {
      expect(warehouseProductId).to.be.greaterThan(0);
      return cy.request({
        method: "DELETE",
        url: `/api/admin/warehouses/${warehouseId}/products/${warehouseProductId}`,
      });
    })
      .its("status")
      .should("eq", 200)
      .then(() =>
        cy
          .request({ method: "DELETE", url: `/api/admin/warehouses/${warehouseId}` })
          .its("status")
          .should("eq", 200)
      )
      .then(() =>
        cy
          .request({ method: "DELETE", url: `/api/admin/warehouses/${emptyWarehouseId}` })
          .its("status")
          .should("eq", 200)
      )
      .then(() => cy.request({ method: "DELETE", url: `/api/admin/products/${productId}` }))
      .its("status")
      .should("eq", 200)
      .then(() =>
        cy
          .request({ method: "DELETE", url: "/api/categories/delete", body: { categoryId } })
          .its("status")
          .should("eq", 200)
      );
  });

  it("simultaneous assignment cannot duplicate identity", () => {
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10);
    const categorySlug = `e2ewhrace${suffix}`;
    const subcategorySlug = `e2ewhracesub${suffix}`;
    const productSlug = `e2ewhraceproduct${suffix}`;
    const categoryName = `دسته رقابت انبار ${suffix}`;
    const subcategoryName = `زیردسته رقابت انبار ${suffix}`;
    const productName = `محصول رقابت انبار ${suffix}`;
    const warehouseName = `E2E انبار رقابت ${suffix}`;
    const quantities = [1, 2, 3, 4, 5, 6, 7, 8];
    let categoryId = 0;
    let subcategoryId = 0;
    let productId = 0;
    let warehouseId = 0;
    let warehouseProductId = 0;

    loginAsAdmin();
    cy.request<CategoryCreated>({
      method: "POST",
      url: "/api/categories/createCategory",
      body: {
        type: "Category",
        data: {
          name: categoryName,
          slug: categorySlug,
          available: true,
          seoTitle: `عنوان دسته رقابت ${suffix}`,
          seoDescription: `شرح دسته رقابت ${suffix}`,
          seoKeywords: [`warehouse-race-${suffix}`],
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
              name: subcategoryName,
              slug: subcategorySlug,
              available: true,
              parentCategoryId: categoryId,
              seoTitle: `عنوان زیردسته رقابت ${suffix}`,
              seoDescription: `شرح زیردسته رقابت ${suffix}`,
              seoKeywords: [`warehouse-race-sub-${suffix}`],
            },
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        subcategoryId = body.subcategory.CategoryContentId;
        return cy.request<ProductCreated>({
          method: "POST",
          url: "/api/admin/products/createNewProduct",
          body: {
            Type: productName,
            Slug: productSlug,
            Description: `warehouse-race-${suffix}`,
            CategoryId: categoryId,
            CategoryContentId: String(subcategoryId),
            Available: true,
            Price: "0",
            Discount: "0",
            Name: `شرح ${productName}`,
            SEO_Title: `عنوان ${productName}`,
            SEO_Description: `شرح ${productName}`,
          },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        productId = body.ProductId;
        return cy.request<{ warehouseid: number }>({
          method: "POST",
          url: "/api/admin/warehouses",
          body: { name: warehouseName, location: `مکان انبار ${suffix}` },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        warehouseId = body.warehouseid;
        return cy.request<WarehouseProductRow[]>(`/api/admin/warehouses/${warehouseId}/products`);
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.deep.equal([]);
        return cy.request<WarehouseProductRow>({
          method: "POST",
          url: `/api/admin/warehouses/${warehouseId}/products`,
          body: { productId, quantity: 1, ProductGradeId: null },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(201);
        warehouseProductId = body.warehouseproductid;
        return cy.request<WarehouseProductRow>({
          method: "POST",
          url: `/api/admin/warehouses/${warehouseId}/products`,
          body: { productId, quantity: 2, ProductGradeId: null },
        });
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.include({
          warehouseproductid: warehouseProductId,
          warehouseid: warehouseId,
          ProductId: productId,
          ProductGradeId: null,
          quantity: 3,
        });
        return cy.request<WarehouseProductRow[]>(`/api/admin/warehouses/${warehouseId}/products`);
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({ warehouseproductid: warehouseProductId, quantity: 3 });
        return cy.request({
          method: "DELETE",
          url: `/api/admin/warehouses/${warehouseId}/products/${warehouseProductId}`,
        });
      })
      .then(({ status }) => {
        expect(status).to.equal(200);
        warehouseProductId = 0;
        return cy.request<WarehouseProductRow[]>(`/api/admin/warehouses/${warehouseId}/products`);
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.deep.equal([]);
        return cy.window({ log: false }).then({ timeout: 15_000 }, async (browserWindow) =>
          Promise.all(
            quantities.map(async (quantity) => {
              const response = await browserWindow.fetch(
                `/api/admin/warehouses/${warehouseId}/products`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ productId, quantity, ProductGradeId: null }),
                  credentials: "same-origin",
                  cache: "no-store",
                }
              );
              return {
                status: response.status,
                body: (await response.json()) as WarehouseProductRow,
              };
            })
          )
        );
      })
      .then((responses) => {
        expect(responses.map(({ status }) => status).sort()).to.deep.equal([
          200, 200, 200, 200, 200, 200, 200, 201,
        ]);
        const ids = new Set(responses.map(({ body }) => body.warehouseproductid));
        expect(ids.size, "all concurrent assignment responses identify one row").to.equal(1);
        expect(
          responses.every(
            ({ body }) =>
              body.warehouseid === warehouseId &&
              body.ProductId === productId &&
              body.ProductGradeId === null
          ),
          "all responses preserve the exact warehouse/product/ungraded identity"
        ).to.equal(true);
        warehouseProductId = responses[0].body.warehouseproductid;
        return cy.request<WarehouseProductRow[]>(`/api/admin/warehouses/${warehouseId}/products`);
      })
      .then(({ status, body }) => {
        expect(status).to.equal(200);
        expect(body).to.have.length(1);
        expect(body[0]).to.include({
          warehouseproductid: warehouseProductId,
          ProductId: productId,
          ProductGradeId: null,
          quantity: quantities.reduce((total, quantity) => total + quantity, 0),
        });
      })
      .then(() =>
        cy.request({
          method: "DELETE",
          url: `/api/admin/warehouses/${warehouseId}/products/${warehouseProductId}`,
        })
      )
      .its("status")
      .should("eq", 200)
      .then(() =>
        cy
          .request({ method: "DELETE", url: `/api/admin/warehouses/${warehouseId}` })
          .its("status")
          .should("eq", 200)
      )
      .then(() => cy.request({ method: "DELETE", url: `/api/admin/products/${productId}` }))
      .its("status")
      .should("eq", 200)
      .then(() =>
        cy
          .request({ method: "DELETE", url: "/api/categories/delete", body: { categoryId } })
          .its("status")
          .should("eq", 200)
      );
  });
});
