import { NextResponse } from "next/server";
import { requireAdminApi } from "@/server/auth";
import { createTeamMember, listTeamMembers, ensureTeamMemberIndexes, bootstrapAdminIfNeeded } from "@/server/team-members";
import { TEAM_ACCESS, TEAM_STATUS, isValidEmail } from "@/server/auth-shared";

export async function GET() {
  try {
    await bootstrapAdminIfNeeded().catch(() => {});
    await requireAdminApi();
    await ensureTeamMemberIndexes().catch(() => {});
    const members = await listTeamMembers();
    return NextResponse.json({ members });
  } catch (err: any) {
    if (err instanceof Response) return err;
    const message = String(err?.message || "Unable to load team members.");
    const status = message.includes("MONGODB_URI") ? 503 : 500;
    return NextResponse.json({ error: status === 503 ? "Database is not configured." : "Unable to load team members." }, { status });
  }
}

export async function POST(request: Request) {
  try {
    await bootstrapAdminIfNeeded().catch(() => {});
    await requireAdminApi();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const name = String(body.name || "");
    const email = String(body.email || "");
    const password = String(body.password || "");
    const access = String(body.access || "");
    const department = String(body.department || "All Departments");
    const status = String(body.status || "Active");

    if (!TEAM_ACCESS.includes(access as any)) return NextResponse.json({ error: "Invalid access level." }, { status: 400 });
    if (!TEAM_STATUS.includes(status as any)) return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    if (!isValidEmail(email)) return NextResponse.json({ error: "Invalid email." }, { status: 400 });

    const member = await createTeamMember({
      name,
      email,
      password,
      access: access as any,
      department,
      status: status as any,
    });
    return NextResponse.json({ member }, { status: 201 });
  } catch (err: any) {
    if (err instanceof Response) return err;
    const message = String(err?.message || "Unable to create team member.");
    const status =
      message.includes("already exists") ? 409 :
      message.includes("required") || message.includes("Invalid") || message.includes("Password") ? 400 :
      message.includes("MONGODB_URI") ? 503 : 500;
    const safe = status === 500 ? "Unable to create team member." : message;
    return NextResponse.json({ error: safe }, { status });
  }
}
