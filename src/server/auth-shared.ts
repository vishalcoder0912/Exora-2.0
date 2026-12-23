import "server-only";

export const TEAM_ACCESS = ["Admin", "Manager", "Member"] as const;
export type TeamAccess = (typeof TEAM_ACCESS)[number];
export const TEAM_STATUS = ["Active", "Invited", "Disabled"] as const;
export type TeamStatus = (typeof TEAM_STATUS)[number];

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  access: TeamAccess;
  department: string;
  status: TeamStatus;
};

export function normalizeEmail(email: string): string {
  return String(email || "").trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isStrongEnoughPassword(password: string): { ok: boolean; reason?: string } {
  const value = String(password || "");
  if (value.length < 10) return { ok: false, reason: "Password must be at least 10 characters." };
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    return { ok: false, reason: "Password must include at least one letter and one number." };
  }
  return { ok: true };
}

export function sanitizeName(name: string): string {
  return String(name || "").trim().replace(/\s+/g, " ").slice(0, 100);
}

export function cleanText(value: unknown, max = 200): string {
  return String(value ?? "").trim().slice(0, max);
}

export function isAdmin(user: SessionUser | null | undefined): boolean {
  return user?.access === "Admin" && user?.status === "Active";
}

export function safeUserDoc(doc: any): SessionUser & { createdAt: string; updatedAt: string } {
  return {
    id: String(doc._id),
    name: String(doc.name || ""),
    email: String(doc.email || ""),
    access: doc.access,
    department: String(doc.department || "All Departments"),
    status: doc.status,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt || ""),
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt || ""),
  };
}

export const SESSION_COOKIE = "nexus_session";
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_MAX_ATTEMPTS = 10;
