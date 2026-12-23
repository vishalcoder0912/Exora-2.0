import { userFromSession } from "../../../lib/server/auth.js";
import { db } from "../../../lib/server/db.js";
import { dayKey } from "../../../lib/policy.mjs";
import { scanQrAttendance } from "../../operations.js";
import { Shell, Header, Notice } from "../../ui.js";
import { redirect } from "next/navigation";
export const dynamic = "force-dynamic";

export default async function ScanAttendance({ searchParams }) {
  const q = await searchParams;
  const token = typeof q.token === "string" && /^[a-f0-9]{48}$/.test(q.token) ? q.token : "";
  const next = token ? `/attendance/scan?token=${token}` : "/attendance";

  const user = await userFromSession();
  if (!user) redirect("/login?next=" + encodeURIComponent(next));
  if (user.needsPasswordChange) redirect("/password");
  // basic feature/role check
  const { hasFeature } = await import("../../../lib/features.mjs");
  if (!hasFeature(user, "attendance")) redirect("/dashboard?notice=feature_denied");

  if (!token) {
    return (
      <Shell user={user} active="attendance">
        <Header title="Attendance scan" sub="Invalid QR session." />
        <div className="panel">
          <p>This QR link is missing or invalid. Ask your manager to generate a new QR.</p>
          <p><a className="link" href="/attendance">Back to attendance</a></p>
        </div>
      </Shell>
    );
  }

  let status = q.notice || "";
  let marked = false;
  let message = "";
  if (status === "present") { message = "Attendance marked present for today."; marked = true; }
  else if (status === "already_in") { message = "You are already marked present for today."; marked = true; }

  let pre = null;
  if (!marked) {
    try {
      const d = await db();
      const { digest } = await import("../../../lib/crypto.mjs");
      const rec = await d.collection("attendanceQr").findOne({ _id: digest(token) });
      const now = new Date();
      if (!rec) pre = { ok: false, msg: "This QR session was not found. Ask your manager for a new QR." };
      else if (rec.expiresAt <= now || rec.day !== dayKey(now)) pre = { ok: false, msg: "This QR session has expired. Ask your manager for a new QR." };
      else if (user.departmentId !== rec.departmentId) pre = { ok: false, msg: "This QR is for a different department." };
      else pre = { ok: true, msg: "QR session is valid. Confirm to mark your attendance as present for today." };
    } catch {
      pre = { ok: false, msg: "Could not verify this QR right now. Please try again." };
    }
  }

  return (
    <Shell user={user} active="attendance">
      <Header title="Attendance scan" sub="Confirm to mark your attendance for today (IST)." />
      <Notice notice={status === "present" || status === "already_in" ? undefined : status} />
      <section className="panel">
        {marked ? (
          <>
            <p><strong>{message}</strong></p>
            <p><small>Signed in as {user.name} ({user.email}).</small></p>
            <p><a className="link" href="/attendance">Go to attendance</a></p>
          </>
        ) : (
          <>
            <p>{pre?.msg || "Confirm to mark your attendance."}</p>
            <p><small>Signed in as {user.name} ({user.email}).</small></p>
            {pre?.ok ? (
              <form action={scanQrAttendance} style={{ marginTop: 12 }}>
                <input type="hidden" name="token" value={token} />
                <button type="submit">Mark me present</button>
              </form>
            ) : (
              <p style={{ marginTop: 12 }}><a className="link" href="/attendance">Back to attendance</a></p>
            )}
          </>
        )}
      </section>
    </Shell>
  );
}

