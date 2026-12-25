import { revalidateTag } from "next/cache";
import { NextRequest, NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth";
import { TAGS } from "@/lib/data/tags";
import { prisma } from "@/lib/prisma";

interface SpecTemplate {
  SpecTemplateId: number;
  Name: string;
  InsertDate: Date;
  ModifyDate: Date;
  Items?: SpecTemplateItem[];
}

interface SpecTemplateItem {
  SpecTemplateItemId: number;
  SpecTemplateId: number;
  Title: string;
  InsertDate: Date;
  ModifyDate: Date;
}

// GET /api/specTemplates - Get all templates
export async function GET() {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    if (auth.role?.toLowerCase() !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Using the correct case as defined in the schema
    const templates = await prisma.$queryRaw<SpecTemplate[]>`
      SELECT * FROM "support"."SpecTemplate"
    `;

    // For each template, get its items in parallel
    const itemsList = await Promise.all(
      templates.map(
        (template) =>
          prisma.$queryRaw<SpecTemplateItem[]>`
          SELECT * FROM "support"."SpecTemplateItem" 
          WHERE "SpecTemplateId" = ${template.SpecTemplateId}
          ORDER BY "SpecTemplateItemId" ASC
        `
      )
    );
    templates.forEach((template, i) => {
      template.Items = itemsList[i];
    });

    return NextResponse.json(templates);
  } catch (error) {
    console.error("Error fetching spec templates:", error);
    return NextResponse.json({ message: "Error fetching spec templates" }, { status: 500 });
  }
}

// POST /api/specTemplates - Create a new template
export async function POST(request: NextRequest) {
  try {
    const auth = await requireAuth();
    if (auth instanceof NextResponse) return auth;
    if (auth.role?.toLowerCase() !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const { Name, Items }: { Name?: string; Items?: { Title: string }[] } = body;

    if (!Name) {
      return NextResponse.json({ message: "Template name is required" }, { status: 400 });
    }

    // Create the template using raw SQL
    type ResultRow = { SpecTemplateId: number };
    const result = await prisma.$queryRaw<ResultRow[]>`
      INSERT INTO "support"."SpecTemplate" ("Name", "InsertDate", "ModifyDate")
      VALUES (${Name}, NOW(), NOW())
      RETURNING "SpecTemplateId"
    `;

    const templateId = result[0].SpecTemplateId;

    // Then create all items using raw SQL
    if (Items && Items.length > 0) {
      for (const item of Items) {
        await prisma.$queryRaw<Record<string, unknown>[]>`
            INSERT INTO "support"."SpecTemplateItem" ("SpecTemplateId", "Title", "InsertDate", "ModifyDate")
            VALUES (${templateId}, ${item.Title}, NOW(), NOW())
        `;
      }
    }

    // Get the complete template with items
    const template = await prisma.$queryRaw<SpecTemplate[]>`
      SELECT * FROM "support"."SpecTemplate" WHERE "SpecTemplateId" = ${templateId}
    `;

    const items = await prisma.$queryRaw<SpecTemplateItem[]>`
      SELECT * FROM "support"."SpecTemplateItem" WHERE "SpecTemplateId" = ${templateId}
      ORDER BY "SpecTemplateItemId" ASC
    `;

    const completeTemplate = {
      ...template[0],
      Items: items,
    };

    revalidateTag(TAGS.productSpecs, "max");
    return NextResponse.json(completeTemplate);
  } catch (error) {
    console.error("Error creating spec template:", error);
    return NextResponse.json({ message: "Error creating spec template" }, { status: 500 });
  }
}
