import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { serverErrorResponse, unauthorizedResponse } from "@/lib/api-response";
import { verifyActiveToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { profileUpdateSchema, validateBody } from "@/lib/validation";

/**
 * @swagger
 * /api/auth/profile:
 *   get:
 *     summary: Get the authenticated user's profile.
 *     tags: [auth]
 *     responses:
 *       200:
 *         description: Successfully retrieved user profile, or null if unauthenticated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 user:
 *                   oneOf:
 *                     - type: object
 *                       properties:
 *                         userId:
 *                           type: string
 *                         firstName:
 *                           type: string
 *                         lastName:
 *                           type: string
 *                         email:
 *                           type: string
 *                         phoneNumber:
 *                           type: string
 *                     - type: "null"
 *
 *   patch:
 *     summary: Update the authenticated user's profile.
 *     tags: [auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               firstName:
 *                 type: string
 *                 description: New first name
 *               lastName:
 *                 type: string
 *                 description: New last name
 *               email:
 *                 type: string
 *                 description: New email
 *               phoneNumber:
 *                 type: string
 *                 description: New phone number
 *               job:
 *                 type: string
 *                 description: New job
 *               city:
 *                 type: string
 *                 description: New city
 *     responses:
 *       200:
 *         description: Profile updated successfully.
 *       400:
 *         description: No valid fields provided for update.
 *       401:
 *         description: Unauthorized access.
 *       500:
 *         description: Internal server error.
 */
export async function GET(): Promise<Response> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("accessToken")?.value;

    if (!token) {
      return NextResponse.json({ user: null });
    }

    // Verify the token
    let decoded;
    try {
      decoded = await verifyActiveToken(token);
    } catch {
      // Invalid or expired token means the visitor is simply logged out
      return NextResponse.json({ user: null });
    }

    const user = await prisma.client.findUnique({
      where: { UserID: parseInt(decoded.userId, 10) },
      select: {
        UserID: true,
        Username: true,
        FirstName: true,
        LastName: true,
        Email: true,
        PhoneNumber: true,
        Role: true,
      },
    });

    if (!user) {
      return NextResponse.json({ user: null });
    }

    return NextResponse.json({
      user: {
        userId: user.UserID,
        username: user.Username,
        firstName: user.FirstName,
        lastName: user.LastName,
        email: user.Email,
        phoneNumber: user.PhoneNumber,
        role: user.Role,
      },
    });
  } catch (error) {
    console.error(error);
    return serverErrorResponse("خطای داخلی سرور");
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("accessToken")?.value;

    if (!token) {
      return unauthorizedResponse("توکن احراز هویت الزامی است");
    }

    // Use jose to verify the token
    let decoded;
    try {
      decoded = await verifyActiveToken(token);
    } catch {
      return unauthorizedResponse("Unauthorized");
    }

    const result = await validateBody(request, profileUpdateSchema);
    if ("error" in result) return result.error;
    const updates = result.data;

    await prisma.client.update({
      where: { UserID: parseInt(decoded.userId, 10) },
      data: {
        FirstName: updates.firstName,
        LastName: updates.lastName,
        Email: updates.email,
        PhoneNumber: updates.phoneNumber,
        City: updates.city,
        Job: updates.job,
      },
    });

    return NextResponse.json({ message: "پروفایل با موفقیت به‌روزرسانی شد" });
  } catch (error) {
    console.error(error);
    return serverErrorResponse("خطای داخلی سرور");
  }
}
