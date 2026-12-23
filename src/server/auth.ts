import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ObjectId } from "mongodb";
import { getDb } from "./db";
import { randomToken, sha256 } from "./crypto";
import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  LOGIN_MAX_ATTEMPTS,
  LOGIN_WINDOW_MS,
  type SessionUser,
  safeUserDoc,
  isAdmin,
  normalizeEmail,
} from "./auth-shared";

type SessionDoc = {
  _id: string; // sha256(token)
  userId: string;
  authVersion: number;
  createdAt: Date;
  expiresAt: Date;
  ipHash?: string;
  uaHash?: string;
};

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;

  const db = await getDb();
  const sessions = db.collection<SessionDoc>("sessions");
  const session = await sessions.findOne({ _id: sha256(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;

  const users = db.collection("team_members");
  let _id: ObjectId;
  try {
    _id = new ObjectId(session.userId);
  } catch {
    return null;
  }
  const user = await users.findOne({ _id, active: true } as any);
  if (!user) return null;
  if ((user as any).authVersion !== session.authVersion) return null;
  if ((user as any).status !== "Active") return null;

  return {
    id: String((user as any)._id),
    name: String((user as any).name || ""),
    email: String((user as any).email || ""),
    access: (user as any).access,
    department: String((user as any).department || "All Departments"),
    status: (user as any).status,
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/dashboard?error=forbidden");
  return user;
}

export async function requireAdminApi(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new Response("Unauthorized", { status: 401 });
  }
  if (!isAdmin(user)) {
    throw new Response("Forbidden", { status: 403 });
  }
  return user;
}

export async function createSession(userId: string, authVersion: number): Promise<void> {
  const token = randomToken(32); // 64 hex chars
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  const h = await headers();
  const ip = (h.get("x-forwarded-for") || h.get("x-real-ip") || "").split(",")[0].trim().slice(0, 100);
  const ua = (h.get("user-agent") || "").slice(0, 200);

  const db = await getDb();
  const sessions = db.collection<SessionDoc>("sessions");
  await sessions.insertOne({
    _id: sha256(token),
    userId,
    authVersion,
    createdAt: now,
    expiresAt,
    ipHash: ip ? sha256(ip) : undefined,
    uaHash: ua ? sha256(ua) : undefined,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token && /^[a-f0-9]{64}$/.test(token)) {
    const db = await getDb();
    await db.collection("sessions").deleteOne({ _id: sha256(token) } as any);
  }
  cookieStore.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function checkLoginRateLimit(email: string): Promise<boolean> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") || h.get("x-real-ip") || "unknown").split(",")[0].trim();
  const key = sha256(`login:${normalizeEmail(email)}:${ip}`);
  const db = await getDb();
  const col = db.collection("rate_limits");
  const now = Date.now();
  const windowStart = new Date(now - LOGIN_WINDOW_MS);

  // Remove old entries opportunistically
  await col.deleteMany({ key, at: { $lt: windowStart } } as any).catch(() => {});
  const count = await col.countDocuments({ key, at: { $gte: windowStart } } as any);
  if (count >= LOGIN_MAX_ATTEMPTS) return false;
  await col.insertOne({ key, at: new Date() } as any);
  return true;
}

export async function clearLoginRateLimit(email: string): Promise<void> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") || h.get("x-real-ip") || "unknown").split(",")[0].trim();
  const key = sha256(`login:${normalizeEmail(email)}:${ip}`);
  const db = await getDb();
  await db.collection("rate_limits").deleteMany({ key } as any).catch(() => {});
}

export { safeUserDoc };
