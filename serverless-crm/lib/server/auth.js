import "server-only";
import { allowed, profile } from "../features.mjs";
import { securityEvent } from "./security.js";
import { ROLES } from "../policy.mjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db, oid, safeUser } from "./db.js";
import { digest, sessionToken } from "../crypto.mjs";
import { hasFeature, resolveFeatures } from "../features.mjs";
import {
  sessionCookieName,
  sessionCookieOptions,
  clearSessionCookieOptions,
} from "../session-cookie.mjs";
const name = sessionCookieName();
const ttl = 8 * 60 * 60 * 1000;
const idle = 30 * 60 * 1000;
export async function userFromSession() {
  const token = (await cookies()).get(name)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const now = new Date();
  const d = await db(),
    session = await d
      .collection("sessions")
      .findOne({ _id: digest(token), expiresAt: { $gt: now }, lastSeenAt: { $gt: new Date(now.getTime() - idle) } });
  if (!session) return null;
  const doc = await d.collection("users").findOne(
    { _id: oid(session.userId), active: true, authVersion: session.authVersion },
    {
      projection: {
        name: 1,
        email: 1,
        departmentId: 1,
        role: 1,
        active: 1,
        needsPasswordChange: 1,
        authVersion: 1,
      },
    },
  );
  if (
    !doc ||
    !ROLES.includes(doc.role) ||
    typeof doc.departmentId !== "string" ||
    !/^[a-f0-9]{24}$/.test(doc.departmentId)
  )
    return null;
  if (
    !doc ||
    !ROLES.includes(doc.role) ||
    typeof doc.departmentId !== "string" ||
    !/^[a-f0-9]{24}$/.test(doc.departmentId)
  )
    return null;
  if (now.getTime() - session.lastSeenAt.getTime() > 5 * 60000)
    await d.collection("sessions").updateOne({ _id: session._id, lastSeenAt: session.lastSeenAt }, { $set: { lastSeenAt: now } });
  const user = safeUser(doc);
  if (user.role === "admin") {
    return { ...user, departmentName: "All departments", departmentKey: "admin", features: resolveFeatures(user.role, "admin") };
  }
  const department = await d.collection("departments").findOne(
    { _id: oid(user.departmentId) },
    { projection: { name: 1, key: 1, features: 1 }, maxTimeMS: 1600 },
  );
  if (!department) return null;
  try {
    return {
      ...user,
      departmentName: department.name,
      departmentKey: department.key,
      features: resolveFeatures(user.role, department.key, department.features?.[user.role]),
    };
  } catch {
    securityEvent("session.invalid_policy", user);
    return null;
  }
}
export async function requireUser(step) {
  const user = await userFromSession();
  if (!user) redirect("/login");
  if (user.needsPasswordChange && step !== "password") redirect("/password");
  return user;
}
export async function requireFeature(feature) {
  const user = await requireUser();
  if (!hasFeature(user, feature)) {
    securityEvent("route.denied", user);
    redirect("/dashboard?notice=feature_denied");
  }
  return user;
}
}
export async function requireUser(step) {
  const user = await userFromSession();
  if (!user) redirect("/login");
  if (user.needsPasswordChange && step !== "password") redirect("/password");
  return user;
}
export async function requireFeature(feature) {
  const user = await requireUser();
  if (!hasFeature(user, feature)) redirect("/dashboard?notice=feature_denied");
  return user;
}
export async function panelUser(feature) {
  const user = await userFromSession();
  return user && !user.needsPasswordChange && hasFeature(user, feature) ? user : null;
}
export async function createSession(user) {
  const d = await db(),
    token = sessionToken(),
    expiresAt = new Date(Date.now() + ttl);
  const browser = await cookies();
  const previous = browser.get(name)?.value;
  if (previous && /^[a-f0-9]{64}$/.test(previous))
    await d.collection("sessions").deleteOne({ _id: digest(previous) });
  await d
    .collection("sessions")
    .insertOne({ _id: digest(token), userId: user.id, authVersion: user.authVersion, expiresAt, lastSeenAt: new Date() });
  browser.set(name, token, sessionCookieOptions(expiresAt));
}
export async function destroySession() {
  const c = await cookies(),
    token = c.get(name)?.value;
  if (token && /^[a-f0-9]{64}$/.test(token))
    await (await db()).collection("sessions").deleteOne({ _id: digest(token) });
  c.set(name, "", clearSessionCookieOptions());
}
export async function rateLimit(key, limit, windowMs) {
  const now = Date.now(),
    bucket = Math.floor(now / windowMs),
    d = await db();
  const id = digest(`${key}:${bucket}`),
    col = d.collection("limits");
  let result;
  try {
    result = await col.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((bucket + 2) * windowMs) } },
      { upsert: true, returnDocument: "after" },
    );
  } catch (e) {
    if (e?.code !== 11000) throw e;
    result = await col.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 } },
      { returnDocument: "after" },
    );
  }
  return result?.count <= limit;
}
export async function loginFingerprint() {
  const h = await headers();
  // Vercel overwrites x-vercel-forwarded-for; don't accept arbitrary client IP headers.
  return process.env.VERCEL
    ? h.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "unknown"
    : "local";
}
