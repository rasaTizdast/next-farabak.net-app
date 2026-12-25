import { NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";

import {
  errorResponse,
  notFoundResponse,
  serverErrorResponse,
  unauthorizedResponse,
} from "@/lib/api-response";
import { requireAuth } from "@/lib/auth";
import { canAccessBranch } from "@/lib/branch-access";
import { prisma } from "@/lib/prisma";
import {
  createInvoiceSchema,
  invoiceIdParamSchema,
  updateInvoiceSchema,
  validateBody,
  validateParams,
} from "@/lib/validation";

interface WarrantyRaw {
  warrantyid: number;
  invoicedetailid: number;
  warrantycode: string;
  branchid: number | string;
  startdate: Date | string;
  expirydate: Date | string;
  status: string;
  [key: string]: unknown;
}

interface WarrantyDetailRaw extends WarrantyRaw {
  displayStatus: string;
  warrantycodes: {
    code: string;
    startdate: Date | string;
    expirydate: Date | string;
    status: string;
    branchid: number | string;
  }[];
}

interface InvoiceDetailRaw {
  Invoice_Details: number;
  ProductId: number;
  quantity: number;
  price: number;
  total_price: number;
  [key: string]: unknown;
}

class InvoiceStockError extends Error {}

/**
 * Generate a shorter unique GUID for invoices
 * Takes the first part of a UUID and checks if it already exists
 */
async function generateShortGuid(): Promise<string> {
  let isUnique = false;
  let shortGuid = "";

  while (!isUnique) {
    // Generate a full UUID and take only the first part before the first hyphen
    const fullUuid = uuidv4();
    shortGuid = fullUuid.split("-")[0].toUpperCase(); // Convert to uppercase

    // Check if this short GUID already exists in the database (case-insensitive)
    const existingInvoice = await prisma.invoice.findFirst({
      where: {
        FactorGuid: {
          contains: `FARABAK-${shortGuid}`,
          mode: "insensitive", // Case-insensitive check
        },
      },
    });

    isUnique = !existingInvoice;
  }

  return `FARABAK-${shortGuid}`;
}

/**
 * @swagger
 * /api/admin/invoices:
 *   get:
 *     summary: Get all invoices
 *     responses:
 *       200:
 *         description: List of all invoices
 *       500:
 *         description: Server error
 */
export async function GET() {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    if (auth.role !== "Admin") {
      return errorResponse("دسترسی غیرمجاز", 403);
    }

    // First, fetch all invoices with basic information
    const invoices = await prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT 
        i."Invoiceid", i."FactorGuid", i."Fullname", i."Phonenumber",
        i."UserId", i."TotalAmount", i."Checked", i."Date"
      FROM 
        "info"."Invoice" i
      ORDER BY
        i."Invoiceid" DESC
    `;

    // For each invoice, get its details and warranties
    const invoicesWithDetails = await Promise.all(
      invoices.map(async (invoice) => {
        // Get invoice details and warranties in parallel
        const [details, warranties] = await Promise.all([
          prisma.$queryRaw<Record<string, unknown>[]>`
            SELECT
              id."Invoice_Details", id."ProductId", id."quantity",
              id."price", id."total_price"
            FROM
              "info"."Invoice_Details" id
            WHERE
              id."Invoiceid" = ${invoice.Invoiceid}
          `,
          prisma.$queryRaw<Record<string, unknown>[]>`
            SELECT
              w."warrantyid", w."invoicedetailid", w."warrantycode",
              w."startdate", w."expirydate", w."status", w."ProductId", w."branchid"
            FROM
              "info"."warranty" w
            JOIN
              "info"."Invoice_Details" id ON w."invoicedetailid" = id."Invoice_Details"
            WHERE
              id."Invoiceid" = ${invoice.Invoiceid}
          `,
        ]);

        // Process warranty status
        const processedWarranties = (warranties as WarrantyRaw[]).map((warranty) => {
          const today = new Date();
          const expiryDate = new Date(warranty.expirydate);

          // Add a display status without modifying the database
          let displayStatus = warranty.status;
          if (today > expiryDate) {
            displayStatus = "Expired";
          } else {
            displayStatus = "Active";
          }

          return {
            ...warranty,
            displayStatus,
          };
        });

        // Group warranties by invoice detail and product
        const warrantiesByDetail = processedWarranties.reduce<
          Record<
            number,
            {
              warrantyid: number;
              invoicedetailid: number;
              warrantycode: string;
              branchid: number | string;
              startdate: Date | string;
              expirydate: Date | string;
              status: string;
              displayStatus: string;
              warrantycodes: {
                code: string;
                startdate: Date | string;
                expirydate: Date | string;
                status: string;
                branchid: number | string;
              }[];
            }
          >
        >((acc, warranty) => {
          const key = warranty.invoicedetailid;
          if (!acc[key]) {
            acc[key] = {
              ...warranty,
              warrantycodes: [
                {
                  code: warranty.warrantycode,
                  startdate: warranty.startdate,
                  expirydate: warranty.expirydate,
                  status: warranty.status,
                  branchid: warranty.branchid,
                },
              ],
            };
          } else {
            // Add this warranty code to the existing entry
            acc[key].warrantycodes.push({
              code: warranty.warrantycode,
              startdate: warranty.startdate,
              expirydate: warranty.expirydate,
              status: warranty.status,
              branchid: warranty.branchid,
            });
          }
          return acc;
        }, {});

        // Map warranty data to invoice details
        const detailsWithWarranty = (details as InvoiceDetailRaw[]).map((detail) => {
          const warranty = warrantiesByDetail[detail.Invoice_Details];

          return {
            ...detail,
            warranty: warranty || null,
          };
        });

        // Sort details by ProductId to group same products together
        const sortedDetails = detailsWithWarranty.toSorted(
          (
            a: InvoiceDetailRaw & { warranty: WarrantyDetailRaw | null },
            b: InvoiceDetailRaw & { warranty: WarrantyDetailRaw | null }
          ) => {
            // First sort by ProductId to group same products together
            if (a.ProductId !== b.ProductId) {
              return (a.ProductId || 0) - (b.ProductId || 0);
            }
            // If same product, preserve original order
            return 0;
          }
        );

        return {
          ...invoice,
          Invoice_Details: sortedDetails,
        };
      })
    );

    return NextResponse.json(invoicesWithDetails);
  } catch (error) {
    console.error("Error fetching invoices:", error);
    return serverErrorResponse("خطا در بارگذاری فاکتورها");
  }
}

/**
 * @swagger
 * /api/admin/invoices:
 *   post:
 *     summary: Create a new invoice with details and warranties
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - branchId
 *               - invoiceData
 *             properties:
 *               branchId:
 *                 type: integer
 *                 description: ID of the branch creating the invoice
 *               invoiceData:
 *                 type: object
 *                 description: Invoice data with products and warranties
 *     responses:
 *       201:
 *         description: Invoice created successfully
 *       400:
 *         description: Bad request
 *       500:
 *         description: Server error
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    if (auth.role !== "Admin" && auth.role !== "Branch") {
      return unauthorizedResponse("دسترسی غیرمجاز");
    }

    const bodyValidation = await validateBody(request, createInvoiceSchema);
    if ("error" in bodyValidation) return bodyValidation.error;

    const { branchId, invoiceData } = bodyValidation.data;
    if (!(await canAccessBranch(auth, branchId))) return errorResponse("Forbidden", 403);

    const branch = await prisma.branch.findFirst({
      where: { branchid: branchId },
      select: { UserID: true },
    });
    if (!branch) return errorResponse("Branch not found", 404);

    const ownerUserId = Number(branch.UserID);
    if (
      !Number.isSafeInteger(ownerUserId) ||
      ownerUserId < 1 ||
      invoiceData.UserId !== ownerUserId
    ) {
      return errorResponse("Forbidden", 403);
    }

    // Generate shorter, unique GUID
    const factorGuid = await generateShortGuid();

    // Commit the header, lines, warranties and stock changes together.
    const createdInvoice = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.create({
        data: {
          FactorGuid: factorGuid,
          Fullname: invoiceData.Fullname,
          Phonenumber: invoiceData.Phonenumber,
          TotalAmount: invoiceData.TotalAmount,
          Date: invoiceData.Date,
          UserId: ownerUserId,
          Checked: true, // Always set to true for branch-created invoices
        },
      });

      const invoiceId = invoice.Invoiceid;
      for (const product of invoiceData.products) {
        const stockRows = await tx.$queryRaw<
          { branchproductid: number; quantity: number | null }[]
        >`
          SELECT "branchproductid", "quantity"
          FROM "support"."branchproduct"
          WHERE "branchid" = ${branchId} AND "ProductId" = ${product.ProductId}
          FOR UPDATE
        `;
        if (stockRows.length !== 1 || (stockRows[0].quantity ?? 0) < product.quantity) {
          throw new InvoiceStockError("Insufficient or ambiguous branch stock");
        }
        // Create invoice detail
        const invoiceDetail = await tx.$queryRaw<Record<string, unknown>[]>`
          INSERT INTO "info"."Invoice_Details" (
            "Invoiceid", "UserId", "ProductId", "quantity", "price", "total_price"
          )
          VALUES (
            ${invoiceId}, 
            ${ownerUserId},
            ${product.ProductId}, 
            ${product.quantity}, 
            ${product.price}, 
            ${product.total_price}
          )
          RETURNING *
        `;

        const createdDetail = invoiceDetail[0];

        // If product has warranty, create it
        if (product.warranty && product.warranty.hasWarranty) {
          await tx.$queryRaw<Record<string, unknown>[]>`
            INSERT INTO "info"."warranty" (
              "userid", "invoicedetailid", "branchid", "warrantycode", 
              "ProductId", "startdate", "expirydate", "status"
            )
            VALUES (
              ${ownerUserId},
              ${createdDetail.Invoice_Details}, 
              ${branchId}, 
              ${product.warranty.warrantycode}, 
              ${product.ProductId}, 
              ${product.warranty.startdate}, 
              ${product.warranty.expirydate}, 
              'Active'
            )
          `;
        }

        // Update branch product quantity
        await tx.$queryRaw<Record<string, unknown>[]>`
          UPDATE "support"."branchproduct"
          SET "quantity" = "quantity" - ${product.quantity}
          WHERE "branchproductid" = ${stockRows[0].branchproductid}
        `;
      }
      return invoice;
    });

    return NextResponse.json(
      {
        message: "فاکتور با موفقیت ثبت شد",
        invoice: createdInvoice,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof InvoiceStockError) {
      return errorResponse("موجودی محصول در شعبه کافی یا معتبر نیست", 409);
    }
    console.error("Error creating invoice:", error);
    return serverErrorResponse("خطا در ثبت فاکتور");
  }
}

/**
 * @swagger
 * /api/admin/invoices:
 *   patch:
 *     summary: Update the checked status of an invoice.
 *     tags:
 *       - Admin
 *       - Branch
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               checked:
 *                 type: boolean
 *     parameters:
 *       - name: id
 *         in: query
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Successfully updated the invoice.
 *       401:
 *         description: Unauthorized or missing token.
 *       500:
 *         description: Server error.
 */
export async function PATCH(req: Request): Promise<Response> {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    const userRole = auth.role;

    // Allow both Admin and Branch users to update invoice status
    if (!userRole || (userRole !== "Admin" && userRole !== "Branch")) {
      return unauthorizedResponse("Unauthorized");
    }

    // Get invoice ID from query parameters
    const { searchParams } = new URL(req.url);
    const idValidation = validateParams(
      { invoiceId: searchParams.get("id") ?? undefined },
      invoiceIdParamSchema
    );
    if ("error" in idValidation) return idValidation.error;
    const invoiceId = idValidation.data.invoiceId;

    // Validate request body
    const bodyValidation = await validateBody(req, updateInvoiceSchema);
    if ("error" in bodyValidation) return bodyValidation.error;
    const checked = bodyValidation.data.checked;

    // Branch invoice ownership is stored on the invoice header, not inferred from warranties.
    if (userRole === "Branch") {
      const userId = Number(auth.userId);
      if (!Number.isSafeInteger(userId) || userId < 1) {
        return errorResponse("You are not authorized to update this invoice", 403);
      }

      const associatedBranch = await prisma.branch.findFirst({
        where: { UserID: userId },
        select: { branchid: true },
      });
      if (!associatedBranch) return notFoundResponse("Branch not found");

      const ownedInvoice = await prisma.invoice.findFirst({
        where: { Invoiceid: invoiceId, UserId: userId },
        select: { Invoiceid: true },
      });
      if (!ownedInvoice) {
        return errorResponse("You are not authorized to update this invoice", 403);
      }
    }

    // Update the invoice
    const updatedInvoice = await prisma.invoice.update({
      where: { Invoiceid: invoiceId },
      data: { Checked: checked },
    });

    return NextResponse.json(updatedInvoice, { status: 200 });
  } catch (error) {
    console.error("Error updating invoice:", error);
    return serverErrorResponse("Failed to update invoice");
  }
}

/**
 * @swagger
 * /api/admin/invoices:
 *   delete:
 *     summary: Delete an invoice and its details.
 *     tags:
 *       - Admin
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - name: invoiceId
 *         in: query
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Successfully deleted the invoice.
 *       401:
 *         description: Unauthorized or missing token.
 *       500:
 *         description: Server error.
 */
export async function DELETE(req: Request): Promise<Response> {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;

    if (auth.role !== "Admin") {
      return unauthorizedResponse("Unauthorized");
    }

    const { searchParams } = new URL(req.url);
    const idValidation = validateParams(
      { invoiceId: searchParams.get("invoiceId") ?? undefined },
      invoiceIdParamSchema
    );
    if ("error" in idValidation) return idValidation.error;
    const invoiceId = idValidation.data.invoiceId;

    // Keep the invoice and its details consistent if either delete fails.
    await prisma.$transaction(async (tx) => {
      await tx.invoice_Details.deleteMany({
        where: { Invoiceid: invoiceId },
      });
      await tx.invoice.delete({ where: { Invoiceid: invoiceId } });
    });

    return NextResponse.json(
      { message: "Invoice and its details successfully deleted" },
      { status: 200 }
    );
  } catch (error) {
    console.error(error);
    return serverErrorResponse("Failed to delete invoice");
  }
}
