import { loadLocalEnv } from "../lib/load-env.mjs";
loadLocalEnv();
import { openDatabaseClient, databaseName } from "../lib/database.mjs";
import { installSchemas } from "./schema.mjs";
import { hashPassword } from "../lib/crypto.mjs";
import { emailField, passwordField } from "../lib/policy.mjs";

const demoUsers = [
  { name: "Sales Manager", email: "manager.sales@exora.local", password: "ExoraDemo@2026!Sales", role: "manager", department: "sales" },
  { name: "Operations Manager", email: "manager.operations@exora.local", password: "ExoraDemo@2026!Ops", role: "manager", department: "operations" },
  { name: "HR Manager", email: "manager.hr@exora.local", password: "ExoraDemo@2026!HR", role: "manager", department: "human resources" },
  { name: "Sales Employee", email: "employee.sales@exora.local", password: "ExoraDemo@2026!Emp1", role: "employee", department: "sales" },
  { name: "Operations Employee", email: "employee.operations@exora.local", password: "ExoraDemo@2026!Emp2", role: "employee", department: "operations" },
  { name: "HR Employee", email: "employee.hr@exora.local", password: "ExoraDemo@2026!Emp3", role: "employee", department: "human resources" },
  { name: "Marketing Employee", email: "employee.marketing@exora.local", password: "ExoraDemo@2026!Emp4", role: "employee", department: "marketing" },
  { name: "Finance Employee", email: "employee.finance@exora.local", password: "ExoraDemo@2026!Emp5", role: "employee", department: "finance" },
];

const name = databaseName(process.env);
const client = await openDatabaseClient(process.env.MONGODB_SETUP_URI || process.env.MONGODB_URI, { pool: 2 });
try {
  const d = client.db(name);
  await installSchemas(d);
  for (const user of demoUsers) {
    const email = emailField(user.email);
    const password = passwordField(user.password);
    const existing = await d.collection("users").findOne({ email });
    if (existing) { console.log(`SKIP ${email} (already exists)`); continue; }
    const department = await d.collection("departments").findOne({ key: user.department.toLowerCase() });
    if (!department) { console.log(`SKIP ${email} (department not found: ${user.department})`); continue; }
    await d.collection("users").insertOne({
      name: user.name, email, passwordHash: await hashPassword(password), role: user.role,
      departmentId: String(department._id), active: true, needsPasswordChange: true, authVersion: 1, createdAt: new Date(),
    });
    console.log(`CREATED ${user.role.padEnd(8)} ${email}`);
  }
  console.log("\nDemo credentials (change on first login):");
  for (const user of demoUsers) console.log(`${user.role.padEnd(8)} | ${user.email.padEnd(32)} | ${user.password}`);
} catch (error) {
  console.error("Failed to create demo users:", error?.message || "unknown error");
  process.exitCode = 1;
} finally {
  await client.close();
}
