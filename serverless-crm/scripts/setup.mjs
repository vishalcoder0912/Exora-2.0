import { loadLocalEnv } from "../lib/load-env.mjs";
loadLocalEnv();
import { openDatabaseClient, databaseName } from "../lib/database.mjs";
import { installSchemas } from "./schema.mjs";
import { hashPassword } from "../lib/crypto.mjs";
import { emailField, passwordField } from "../lib/policy.mjs";

const name = databaseName(process.env);
const client = await openDatabaseClient(process.env.MONGODB_SETUP_URI || process.env.MONGODB_URI, { pool: 2 });
try {
  const d = client.db(name);
  await installSchemas(d);
  await Promise.all([
    d.collection("users").createIndex({ email: 1 }, { unique: true }),
    d.collection("users").createIndex({ departmentId: 1, active: 1 }),
    d.collection("departments").createIndex({ key: 1 }, { unique: true }),
    d.collection("sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    d.collection("sessions").createIndex({ userId: 1 }),
    d.collection("limits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    d.collection("summaries").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    d.collection("commandDrafts").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    d.collection("attendance").createIndex({ ownerId: 1, day: -1 }, { unique: true }),
    d.collection("attendance").createIndex({ day: 1, departmentId: 1 }),
    d.collection("attendanceQr").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    d.collection("attendanceQr").createIndex({ departmentId: 1, day: 1 }),
    d.collection("referrals").createIndex({ senderId: 1, departmentId: 1, updatedAt: -1 }),
    d.collection("referrals").createIndex({ hrDepartmentId: 1, updatedAt: -1 }),
    d
      .collection("referrals")
      .createIndex(
        { leadId: 1, senderId: 1 },
        { unique: true, partialFilterExpression: { active: true, leadId: { $exists: true } } },
      ),
    ...[
      ["tasks", "title"],
      ["users", "name"],
      ["leads", "name"],
    ].map(([collection, field]) =>
      d
        .collection(collection)
        .createIndex({ [field]: 1, departmentId: 1 }, { collation: { locale: "en", strength: 2 } }),
    ),
    d.collection("audit").createIndex({ at: -1 }),
    ...["leads", "tasks"].flatMap((n) => [
      d.collection(n).createIndex({ updatedAt: -1, _id: -1 }),
      d.collection(n).createIndex({ departmentId: 1, updatedAt: -1, _id: -1 }),
      d.collection(n).createIndex({ departmentId: 1, ownerId: 1, updatedAt: -1, _id: -1 }),
      d.collection(n).createIndex({ departmentId: 1, ownerId: 1, status: 1 }),
    ]),
    d.collection("tasks").createIndex({ status: 1, dueDate: 1 }),
    d.collection("tasks").createIndex({ departmentId: 1, status: 1, dueDate: 1 }),
    d.collection("tasks").createIndex({ departmentId: 1, ownerId: 1, status: 1, dueDate: 1 }),
  ]);
  for (const dep of ["Sales","Operations","Human Resources","Marketing","Finance","Engineering"]) {
    await d.collection("departments").updateOne(
      { key: dep.toLowerCase() },
      { $setOnInsert: { name: dep, key: dep.toLowerCase(), createdAt: new Date() } },
      { upsert: true },
    );
  }
  if (!(await d.collection("users").findOne({ role: "admin" }))) {
    const bootEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
    const bootPass = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    if (bootEmail && bootPass) {
      const email = emailField(bootEmail), password = passwordField(bootPass);
      const department = await d.collection("departments").findOne({ key: "operations" });
      await d.collection("users").insertOne({
        name: "Administrator", email, passwordHash: await hashPassword(password), role: "admin",
        departmentId: String(department._id), active: true, needsPasswordChange: true, authVersion: 1, createdAt: new Date(),
      });
      console.log("Initial admin created. Change password at first sign-in. Remove bootstrap credentials now.");
    } else {
      console.log("No admin exists. Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD, then rerun setup.");
    }
  } else console.log("Admin already exists; unchanged.");
  console.log("Database validation and indexes ready.");
} catch (error) {
  const message = error?.message || "";
  const known = /^(Review existing schema before upgrading|Incompatible records in)/.test(message);
  console.error(known ? message : "Database setup failed. Check the connection, setup permissions and bootstrap values. No credentials or records are logged.");
  console.error("DETAIL:", message);
  process.exitCode = 1;
} finally {
  await client.close();
}

