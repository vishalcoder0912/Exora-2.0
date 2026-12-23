import { NextResponse } from "next/server";
import { bootstrapAdminIfNeeded, getTeamMemberByEmail } from "@/server/team-members";
import { verifyPassword } from "@/server/crypto";
import { createSession, checkLoginRateLimit, clearLoginRateLimit } from "@/server/auth";
import { isValidEmail, normalizeEmail } from "@/server/auth-shared";
import { getDb } from "@/server/db";

export async function POST(request: Request) {
  try {
    await bootstrapAdminIfNeeded().catch(() => {});

    const body = await request.json().catch(() => null);
    const email = normalizeEmail(body?.email || "");
    const password = String(body?.password || "");

    // Generic errors to avoid account enumeration (OWASP)
    if (!isValidEmail(email) || !password) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const allowed = await checkLoginRateLimit(email);
    if (!allowed) {
      return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
    }

    const user = await getTeamMemberByEmail(email);
    if (!user) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if ((user as any).status !== "Active" || !(user as any).active) {
      return NextResponse.json({ error: "Account is disabled. Contact an admin." }, { status: 403 });
    }

    const ok = verifyPassword(password, String((user as any).passwordHash || ""));
    if (!ok) {
      // track failures (best-effort)
      try {
        const db = await getDb();
        await db.collection("team_members").updateOne({ _id: (user as any)._id }, { $inc: { failedLoginCount: 1 }, $set: { lastFailedLoginAt: new Date() } });
      } catch {}
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    await clearLoginRateLimit(email);
    try {
      const db = await getDb();
      await db.collection("team_members").updateOne({ _id: (user as any)._id }, { $set: { failedLoginCount: 0, lastLoginAt: new Date() } });
    } catch {}

    await createSession(String((user as any)._id), Number((user as any).authVersion || 1));

    return NextResponse.json({
      ok: true,
      user: {
        id: String((user as any)._id),
        name: String((user as any).name || ""),
        email: String((user as any).email || ""),
        access: (user as any).access,
        department: String((user as any).department || "All Departments"),
        status: (user as any).status,
      },
    });
  } catch (err) {
    // Never leak internals
    return NextResponse.json({ error: "Unable to sign in." }, { status: 500 });
  }
}
