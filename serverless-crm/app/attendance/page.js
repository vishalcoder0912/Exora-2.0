import QRCode from "qrcode";
import { headers } from "next/headers";
import { requireFeature } from "../../lib/server/auth.js";
import { db } from "../../lib/server/db.js";
import { canManage, validDay, dayKey } from "../../lib/policy.mjs";
import { register, attendanceStates } from "../../lib/server/attendance.js";
import { clock, recordAbsence, makeAttendanceQr } from "../operations.js";
import { displayDay, Shell, Header, Notice, Input, Select, State } from "../ui.js";
export const dynamic = "force-dynamic";

function time(date) {
  return date
    ? date.toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
}
function Times({ record }) {
  const minutes = record?.checkOut ? Math.floor((record.checkOut - record.checkIn) / 60000) : null;
  return (
    <>
      <td data-label="In">{time(record?.checkIn)}</td>
      <td data-label="Out">{time(record?.checkOut)}</td>
      <td data-label="Duration">
        {minutes == null ? "—" : Math.floor(minutes / 60) + "h " + (minutes % 60) + "m"}
      </td>
    </>
  );
}
function selectedDay(value, today) {
  try {
    return validDay(value) <= today ? value : today;
  } catch {
    return today;
  }
}
export default async function Attendance({ searchParams }) {
  const user = await requireFeature("attendance"),
    q = await searchParams,
    today = dayKey(),
    day = selectedDay(q.day, today),
    manager = canManage(user);
  const { rows, recent } = await register(await db(), user, day);
  const mine = rows.find((r) => r.id === user.id),
    row = mine?.record;
  const kind = mine?.status === "unmarked" ? "in" : row?.checkIn && !row.checkOut ? "out" : null;
  const qrToken = typeof q.qr === "string" && /^[a-f0-9]{48}$/.test(q.qr) ? q.qr : "";
  const qrExp = typeof q.qrExp === "string" ? q.qrExp : "";
  const h = await headers();
  const proto = h.get("x-forwarded-proto") || "http";
  const host = h.get("x-forwarded-host") || h.get("host") || "localhost:3000";
  const origin = proto + "://" + host;
  const qrPath = qrToken ? `/attendance/scan?token=${qrToken}` : "";
  const qrUrl = qrPath ? origin + qrPath : "";
  const qrDataUrl = qrUrl ? await QRCode.toDataURL(qrUrl, { margin: 1, width: 260 }) : "";
  const canMakeQr = manager && user.role !== "admin" && !!user.departmentId && day === today;

  return (
    <Shell user={user} active="attendance">
      <Header
        title="Attendance"
        sub="Check in, check out and review attendance in India Standard Time."
      />
      <Notice notice={q.notice} />
      <section className="panel panel-top">
        <div>
          <small>
            {day === today ? "Today" : "Viewing"} · {displayDay(day, true)}
          </small>
          <h2>{user.name}</h2>
          <small>
            {row?.checkIn
              ? "In " + time(row.checkIn) + " · Out " + time(row.checkOut)
              : mine?.status === "unmarked"
                ? "No check-in recorded"
                : mine?.status || "No record"}
          </small>
        </div>
        {day === today && kind && (
          <form action={clock}>
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="day" value={today} />
            <input type="hidden" name="version" value={row?.version || 0} />
            <button>Check {kind}</button>
          </form>
        )}
        <form method="get" className="inline-form">
          <label>
            View date
            <input type="date" name="day" max={today} required defaultValue={day} />
          </label>
          <button className="quiet">View</button>
          {today !== day && (
            <a className="link" href="/attendance">
              Today
            </a>
          )}
        </form>
      </section>

      {canMakeQr && (
        <section className="panel">
          <h2>QR check-in (today)</h2>
          <small>
            Show this QR to your department. Staff sign in on their phone and scan it to mark themselves present.
            Each QR is a unique session and expires in 5 minutes.
          </small>
          <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap", marginTop: 12 }}>
            <form action={makeAttendanceQr}>
              <input type="hidden" name="day" value={today} />
              <button type="submit">Generate QR session</button>
            </form>
            {qrDataUrl ? (
              <div>
                <img src={qrDataUrl} alt="Attendance QR code" width={260} height={260} style={{ border: "1px solid #e5e7eb", borderRadius: 8, background: "#fff" }} />
                <p style={{ marginTop: 8, wordBreak: "break-all" }}>
                  <small>Session ID: <code>{qrToken}</code></small>
                </p>
                {qrExp ? <p><small>Expires: {new Date(qrExp).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit" })} IST</small></p> : null}
                <p><small>Scan link: <code style={{fontSize:11}}>{qrUrl}</code></small></p>
              </div>
            ) : (
              <small>No active QR shown. Generate one for today.</small>
            )}
          </div>
        </section>
      )}

      {manager && (
        <div className="stat-grid">
          {attendanceStates.map((s) => (
            <div className="stat" key={s}>
              <small>
                {s === "unmarked"
                  ? "Unmarked"
                  : s === "leave"
                    ? "On leave"
                    : s === "absent"
                      ? "Absent"
                      : "Present"}
              </small>
              <strong>{rows.filter((r) => r.status === s).length}</strong>
            </div>
          ))}
        </div>
      )}
      <section className="panel table-wrap">
        <h2>
          {manager
            ? (user.role === "admin" ? "Organization" : "Department") + " register"
            : "My record"}{" "}
          · {displayDay(day, true)}
        </h2>
        {manager && (
          <small>
            Active members only. Leave unrecorded days unmarked until verified. Check-ins and
            check-outs cannot be overwritten. QR check-ins mark the person present with the server time.
          </small>
        )}
        <table className="register">
          <thead>
            <tr>
              <th>Member</th>
              <th>Status</th>
              <th>In</th>
              <th>Out</th>
              <th>Duration</th>
              {manager && <th>Manage</th>}
            </tr>
          </thead>
          <tbody>
            {!rows.length && (
              <tr>
                <td colSpan={manager ? 6 : 5}>No active accounts on this date.</td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <b>{r.name}</b>
                  <small>
                    {r.role}
                    {manager ? " · " + r.email : ""}
                  </small>
                </td>
                <td>
                  <State status={r.status} />
                  {r.record && (
                    <details>
                      <summary>Recent changes</summary>
                      {r.record.history.map((h, i) => (
                        <p key={i} className="history">
                          {h.status} · {h.note} ·{" "}
                          {h.at.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                        </p>
                      ))}
                    </details>
                  )}
                </td>
                <Times record={r.record} />
                {manager && (
                  <td className="day-tools">
                    {r.editable ? (
                      <details>
                        <summary>Mark day</summary>
                        <form action={recordAbsence} className="stack">
                          <input type="hidden" name="ownerId" value={r.id} />
                          <input type="hidden" name="day" value={day} />
                          <input type="hidden" name="version" value={r.record?.version || 0} />
                          <Select
                            name="status"
                            label="Day status"
                            options={["absent", "leave", "unmarked"]
                              .filter((s) => s !== r.status)
                              .map((s) => ({ value: s, label: s }))}
                          />
                          <Input name="note" label="Reason" maxLength={180} />
                          <button>Save day</button>
                        </form>
                      </details>
                    ) : (
                      "—"
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="panel table-wrap">
        <h2>My last 30 recorded days</h2>
        {!recent.length ? (
          <small>No attendance entries yet.</small>
        ) : (
          <table className="register">
            <thead>
              <tr>
                <th>Day</th>
                <th>Status</th>
                <th>In</th>
                <th>Out</th>
                <th>Duration</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((r) => (
                <tr key={r.day}>
                  <td>
                    <b>{displayDay(r.day, true)}</b>
                  </td>
                  <td>
                    <State status={r.status} />
                  </td>
                  <Times record={r} />
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </Shell>
  );
}
