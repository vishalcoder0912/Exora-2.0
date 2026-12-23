import { NextResponse } from "next/server";
import { requireAdminApi } from "@/server/auth";
import { deleteTeamMember, updateTeamMember } from "@/server/team-members";
import { TEAM_ACCESS, TEAM_STATUS, isValidEmail } from "@/server/auth-shared";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    await requireAdminApi();
    const { id } = await ctx.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const patch: any = {};
    if (body.name !== undefined) patch.name = String(body.name || "");
    if (body.email !== undefined) {
      const email = String(body.email || "");
      if (!isValidEmail(email)) return NextResponse.json({ error: "Invalid email." }, { status: 400 });
      patch.email = email;
    }
    if (body.password !== undefined) patch.password = String(body.password || "");
    if (body.access !== undefined) {
      const access = String(body.access || "");
      if (!TEAM_ACCESS.includes(access as any)) return NextResponse.json({ error: "Invalid access level." }, { status: 400 });
      patch.access = access;
    }
    if (body.department !== undefined) patch.department = String(body.department || "");
    if (body.status !== undefined) {
      const status = String(body.status || "");
      if (!TEAM_STATUS.includes(status as any)) return NextResponse.json({ error: "Invalid status." }, { status: 400 });
      patch.status = status;
    }

    const member = await updateTeamMember(id, patch);
    return NextResponse.json({ member });
  } catch (err: any) {
    if (err instanceof Response) return err;
    const message = String(err?.message || "Unable to update team member.");
    const status =
      message.includes("not found") ? 404 :
      message.includes("already exists") ? 409 :
      message.includes("Invalid") || message.includes("required") || message.includes("Password") ? 400 :
      message.includes("MONGODB_URI") ? 503 : 500;
    const safe = status === 500 ? "Unable to update team member." : message;
    return NextResponse.json({ error: safe }, { status });
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    await requireAdminApi();
    const { id } = await ctx.params;
    await deleteTeamMember(id);
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    if (err instanceof Response) return err;
    const message = String(err?.message || "Unable to remove team member.");
    const status = message.includes("not found") ? 404 : message.includes("Invalid") ? 400 : message.includes("MONGODB_URI") ? 503 : 500;
    const safe = status === 500 ? "Unable to remove team member." : message;
    return NextResponse.json({ error: safe }, { status });
  }
}
