import "server-only";
import { ObjectId } from "mongodb";
import { getDb } from "./db";
import { hashPassword, encryptString, decryptString } from "./crypto";
import {
  normalizeEmail,
  isValidEmail,
  isStrongEnoughPassword,
  sanitizeName,
  cleanText,
  TEAM_ACCESS,
  TEAM_STATUS,
  type TeamAccess,
  type TeamStatus,
} from "./auth-shared";

export type TeamMemberPublic = {
  id: string;
  name: string;
  email: string;
  access: TeamAccess;
  department: string;
  status: TeamStatus;
  createdAt: string;
  updatedAt: string;
  hasPassword: boolean;
};

export type TeamMemberWithSecret = TeamMemberPublic & { password: string };

function toPublic(doc: any): TeamMemberPublic {
  return {
    id: String(doc._id),
    name: String(doc.name || ""),
    email: String(doc.email || ""),
    access: doc.access,
    department: String(doc.department || "All Departments"),
    status: doc.status,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt || ""),
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : String(doc.updatedAt || ""),
    hasPassword: Boolean(doc.passwordHash),
  };
}

function toSecret(doc: any): TeamMemberWithSecret {
  let password = "";
  try {
    password = doc.passwordEncrypted ? decryptString(doc.passwordEncrypted) : "";
  } catch {
    password = "";
  }
  return { ...toPublic(doc), password };
}

function assertObjectId(id: string): ObjectId {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error("Invalid ID");
  return new ObjectId(id);
}

export async function ensureTeamMemberIndexes() {
  const db = await getDb();
  const col = db.collection("team_members");
  await Promise.all([
    col.createIndex({ email: 1 }, { unique: true }),
    col.createIndex({ createdAt: -1 }),
    col.createIndex({ status: 1 }),
  ]).catch(() => {});
}

export async function listTeamMembers(): Promise<TeamMemberWithSecret[]> {
  const db = await getDb();
  const docs = await db
    .collection("team_members")
    .find({}, { projection: { passwordHash: 1, passwordEncrypted: 1, name: 1, email: 1, access: 1, department: 1, status: 1, createdAt: 1, updatedAt: 1 } })
    .sort({ createdAt: -1 })
    .limit(500)
    .toArray();
  return docs.map(toSecret);
}

export type CreateTeamMemberInput = {
  name: string;
  email: string;
  password: string;
  access: TeamAccess;
  department: string;
  status: TeamStatus;
};

export async function createTeamMember(input: CreateTeamMemberInput): Promise<TeamMemberWithSecret> {
  const name = sanitizeName(input.name);
  const email = normalizeEmail(input.email);
  const password = String(input.password || "");
  const access = input.access;
  const department = cleanText(input.department, 60) || "All Departments";
  const status = input.status;

  if (!name) throw new Error("Name is required.");
  if (!isValidEmail(email)) throw new Error("A valid email is required.");
  const passCheck = isStrongEnoughPassword(password);
  if (!passCheck.ok) throw new Error(passCheck.reason || "Invalid password.");
  if (!TEAM_ACCESS.includes(access)) throw new Error("Invalid access level.");
  if (!TEAM_STATUS.includes(status)) throw new Error("Invalid status.");

  const db = await getDb();
  const col = db.collection("team_members");
  await ensureTeamMemberIndexes();

  const now = new Date();
  const doc = {
    name,
    email,
    passwordHash: hashPassword(password),
    passwordEncrypted: encryptString(password), // encrypted at rest; only returned to authenticated admin via API
    access,
    department,
    status,
    active: status === "Active",
    authVersion: 1,
    failedLoginCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const res = await col.insertOne(doc as any);
    return toSecret({ ...doc, _id: res.insertedId });
  } catch (err: any) {
    if (err?.code === 11000) throw new Error("A team member with this email already exists.");
    throw err;
  }
}

export type UpdateTeamMemberInput = Partial<CreateTeamMemberInput>;

export async function updateTeamMember(id: string, input: UpdateTeamMemberInput): Promise<TeamMemberWithSecret> {
  const _id = assertObjectId(id);
  const db = await getDb();
  const col = db.collection("team_members");
  const existing = await col.findOne({ _id });
  if (!existing) throw new Error("Team member not found.");

  const updates: any = { updatedAt: new Date() };
  if (input.name !== undefined) {
    const name = sanitizeName(input.name);
    if (!name) throw new Error("Name is required.");
    updates.name = name;
  }
  if (input.email !== undefined) {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) throw new Error("A valid email is required.");
    updates.email = email;
  }
  if (input.password !== undefined) {
    const password = String(input.password || "");
    const passCheck = isStrongEnoughPassword(password);
    if (!passCheck.ok) throw new Error(passCheck.reason || "Invalid password.");
    updates.passwordHash = hashPassword(password);
    updates.passwordEncrypted = encryptString(password);
    updates.authVersion = ((existing as any).authVersion || 1) + 1; // invalidate sessions on password change
  }
  if (input.access !== undefined) {
    if (!TEAM_ACCESS.includes(input.access)) throw new Error("Invalid access level.");
    updates.access = input.access;
  }
  if (input.department !== undefined) {
    updates.department = cleanText(input.department, 60) || "All Departments";
  }
  if (input.status !== undefined) {
    if (!TEAM_STATUS.includes(input.status)) throw new Error("Invalid status.");
    updates.status = input.status;
    updates.active = input.status === "Active";
  }

  try {
    await col.updateOne({ _id }, { $set: updates });
  } catch (err: any) {
    if (err?.code === 11000) throw new Error("A team member with this email already exists.");
    throw err;
  }
  const updated = await col.findOne({ _id });
  if (!updated) throw new Error("Team member not found.");
  return toSecret(updated);
}

export async function deleteTeamMember(id: string): Promise<void> {
  const _id = assertObjectId(id);
  const db = await getDb();
  const res = await db.collection("team_members").deleteOne({ _id });
  if (res.deletedCount !== 1) throw new Error("Team member not found.");
  // also remove sessions
  await db.collection("sessions").deleteMany({ userId: String(_id) } as any).catch(() => {});
}

export async function getTeamMemberByEmail(email: string) {
  const db = await getDb();
  return db.collection("team_members").findOne({ email: normalizeEmail(email) });
}

export async function bootstrapAdminIfNeeded() {
  const db = await getDb();
  const col = db.collection("team_members");
  const count = await col.countDocuments();
  if (count > 0) return;

  // Seed ONLY when DB is empty. Use env credentials if provided, otherwise create a local default
  // that MUST be changed (and we mark it). This avoids hardcoding secrets in source.
  const email = normalizeEmail(process.env.BOOTSTRAP_ADMIN_EMAIL || "admin@nexus.local");
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD || "ChangeMe123!";
  const name = sanitizeName(process.env.BOOTSTRAP_ADMIN_NAME || "System Admin");
  if (!isValidEmail(email)) return;
  const now = new Date();
  await ensureTeamMemberIndexes();
  await col.insertOne({
    name,
    email,
    passwordHash: hashPassword(password),
    passwordEncrypted: encryptString(password),
    access: "Admin",
    department: "All Departments",
    status: "Active",
    active: true,
    authVersion: 1,
    failedLoginCount: 0,
    mustChangePassword: !process.env.BOOTSTRAP_ADMIN_PASSWORD,
    createdAt: now,
    updatedAt: now,
  } as any);
}
