import { loadLocalEnv } from "../lib/load-env.mjs";
loadLocalEnv();
import { openDatabaseClient, databaseName } from "../lib/database.mjs";
import { emailField } from "../lib/policy.mjs";

const leads = [
  { name: "Aditi Rane", company: "Northwind Logistics", email: "aditi.rane@example.com", phone: "+91 9821 110001", status: "interested", ownerEmail: "employee.sales@exora.local" },
  { name: "Sahil Bansal", company: "BluePeak Retail", email: "sahil.bansal@example.com", phone: "+91 9821 110002", status: "interested", ownerEmail: "manager.sales@exora.local" },
  { name: "Neha Kapoor", company: "Summit Manufacturing", email: "neha.kapoor@example.com", phone: "+91 9821 110003", status: "interested", ownerEmail: "employee.sales@exora.local" },
  { name: "Rohan Gupta", company: "Crescent Finance", email: "rohan.gupta@example.com", phone: "+91 9821 110004", status: "interested", ownerEmail: "manager.sales@exora.local" },
  { name: "Isha Malhotra", company: "Orchid Health", email: "isha.malhotra@example.com", phone: "+91 9821 110005", status: "interested", ownerEmail: "employee.sales@exora.local" },
  { name: "Karan Mehta", company: "Vertex SaaS", email: "karan.mehta@example.com", phone: "+91 9821 110006", status: "interested", ownerEmail: "manager.sales@exora.local" },
  { name: "Priya Nair", company: "Harbor Media", email: "priya.nair@example.com", phone: "+91 9821 110007", status: "callback", ownerEmail: "employee.sales@exora.local" },
  { name: "Vikram Rao", company: "Aster Commerce", email: "vikram.rao@example.com", phone: "+91 9821 110008", status: "callback", ownerEmail: "manager.sales@exora.local" },
  { name: "Meera Iyer", company: "Pioneer Energy", email: "meera.iyer@example.com", phone: "+91 9821 110009", status: "callback", ownerEmail: "employee.sales@exora.local" },
  { name: "Arjun Nair", company: "Nimbus Tech", email: "arjun.nair@example.com", phone: "+91 9821 110010", status: "callback", ownerEmail: "manager.sales@exora.local" },
  { name: "Sneha Kulkarni", company: "Evergreen Foods", email: "sneha.kulkarni@example.com", phone: "+91 9821 110011", status: "callback", ownerEmail: "employee.sales@exora.local" },
  { name: "Dev Patel", company: "Silverline Auto", email: "dev.patel@example.com", phone: "+91 9821 110012", status: "callback", ownerEmail: "manager.sales@exora.local" },
  { name: "Tara Deshmukh", company: "Northwind Logistics", email: "tara.deshmukh@example.com", phone: "+91 9821 110013", status: "untouched", ownerEmail: "employee.sales@exora.local" },
  { name: "Manav Chaudhary", company: "BluePeak Retail", email: "manav.chaudhary@example.com", phone: "+91 9821 110014", status: "untouched", ownerEmail: "employee.marketing@exora.local" },
  { name: "Zoya Ansari", company: "Summit Manufacturing", email: "zoya.ansari@example.com", phone: "+91 9821 110015", status: "untouched", ownerEmail: "employee.sales@exora.local" },
  { name: "Rehan Khan", company: "Crescent Finance", email: "rehan.khan@example.com", phone: "+91 9821 110016", status: "untouched", ownerEmail: "employee.marketing@exora.local" },
  { name: "Sanya Gupta", company: "Orchid Health", email: "sanya.gupta@example.com", phone: "+91 9821 110017", status: "untouched", ownerEmail: "manager.sales@exora.local" },
  { name: "Nikhil Pillai", company: "Vertex SaaS", email: "nikhil.pillai@example.com", phone: "+91 9821 110018", status: "untouched", ownerEmail: "employee.sales@exora.local" },
  { name: "Ira Sethi", company: "Harbor Media", email: "ira.sethi@example.com", phone: "+91 9821 110019", status: "untouched", ownerEmail: "manager.sales@exora.local" },
  { name: "Rajat Bansal", company: "Aster Commerce", email: "rajat.bansal@example.com", phone: "+91 9821 110020", status: "untouched", ownerEmail: "employee.marketing@exora.local" },
  { name: "Nisha Vyas", company: "Pioneer Energy", email: "nisha.vyas@example.com", phone: "+91 9821 110021", status: "untouched", ownerEmail: "employee.sales@exora.local" },
  { name: "Amanbir Kaur", company: "Nimbus Tech", email: "amanbir.kaur@example.com", phone: "+91 9821 110022", status: "untouched", ownerEmail: "manager.sales@exora.local" },
  { name: "Vivaan Joshi", company: "Evergreen Foods", email: "vivaan.joshi@example.com", phone: "+91 9821 110023", status: "interested", ownerEmail: "employee.sales@exora.local" },
  { name: "Lakshmi Menon", company: "Silverline Auto", email: "lakshmi.menon@example.com", phone: "+91 9821 110024", status: "interested", ownerEmail: "manager.sales@exora.local" },
  { name: "Sahil Arora", company: "Northwind Logistics", email: "sahil.arora@example.com", phone: "+91 9821 110025", status: "interested", ownerEmail: "employee.sales@exora.local" },
  { name: "Riya Banerjee", company: "BluePeak Retail", email: "riya.banerjee@example.com", phone: "+91 9821 110026", status: "interested", ownerEmail: "manager.sales@exora.local" },
  { name: "Naomi Fernandes", company: "Summit Manufacturing", email: "naomi.fernandes@example.com", phone: "+91 9821 110027", status: "converted", ownerEmail: "employee.sales@exora.local" },
  { name: "Kavya Shetty", company: "Crescent Finance", email: "kavya.shetty@example.com", phone: "+91 9821 110028", status: "converted", ownerEmail: "manager.sales@exora.local" },
  { name: "Pooja Reddy", company: "Orchid Health", email: "pooja.reddy@example.com", phone: "+91 9821 110029", status: "not_interested", ownerEmail: "employee.sales@exora.local" },
  { name: "Gaurav Saxena", company: "Vertex SaaS", email: "gaurav.saxena@example.com", phone: "+91 9821 110030", status: "not_interested", ownerEmail: "manager.sales@exora.local" },
];
const tasks = [
  { title: "Prepare Q4 sales deck", dueDate: "2026-12-14", status: "in_progress", ownerEmail: "employee.sales@exora.local" },
  { title: "Update CRM pipeline", dueDate: "2026-12-15", status: "open", ownerEmail: "employee.sales@exora.local" },
  { title: "Reconcile vendor invoices", dueDate: "2026-12-13", status: "in_progress", ownerEmail: "employee.finance@exora.local" },
  { title: "Schedule onboarding session", dueDate: "2026-12-16", status: "open", ownerEmail: "employee.hr@exora.local" },
  { title: "Publish campaign report", dueDate: "2026-12-17", status: "open", ownerEmail: "employee.marketing@exora.local" },
  { title: "Review pull requests", dueDate: "2026-12-18", status: "in_progress", ownerEmail: "employee.operations@exora.local" },
  { title: "Client follow-up emails", dueDate: "2026-12-12", status: "open", ownerEmail: "employee.sales@exora.local" },
  { title: "Update payroll records", dueDate: "2026-12-19", status: "open", ownerEmail: "employee.finance@exora.local" },
  { title: "Design QA checklist", dueDate: "2026-12-20", status: "in_progress", ownerEmail: "employee.operations@exora.local" },
  { title: "Prepare interview scorecards", dueDate: "2026-12-21", status: "open", ownerEmail: "employee.hr@exora.local" },
  { title: "Refresh website landing page", dueDate: "2026-12-11", status: "in_progress", ownerEmail: "employee.marketing@exora.local" },
  { title: "Close monthly books", dueDate: "2026-12-10", status: "open", ownerEmail: "employee.finance@exora.local" },
  { title: "Customer onboarding call", dueDate: "2026-12-22", status: "open", ownerEmail: "employee.sales@exora.local" },
  { title: "Security access review", dueDate: "2026-12-23", status: "open", ownerEmail: "employee.operations@exora.local" },
  { title: "Plan sprint demo", dueDate: "2026-12-24", status: "open", ownerEmail: "manager.operations@exora.local" },
  { title: "Update knowledge base", dueDate: "2026-12-25", status: "open", ownerEmail: "employee.operations@exora.local" },
  { title: "Prepare renewal proposal", dueDate: "2026-12-26", status: "open", ownerEmail: "manager.sales@exora.local" },
  { title: "Social content calendar", dueDate: "2026-12-27", status: "open", ownerEmail: "employee.marketing@exora.local" },
  { title: "Inventory audit", dueDate: "2026-12-28", status: "open", ownerEmail: "employee.operations@exora.local" },
  { title: "Partner outreach", dueDate: "2026-12-29", status: "open", ownerEmail: "employee.sales@exora.local" },
  { title: "Draft policy updates", dueDate: "2026-12-30", status: "open", ownerEmail: "manager.hr@exora.local" },
  { title: "Test billing workflow", dueDate: "2026-12-31", status: "open", ownerEmail: "employee.finance@exora.local" },
  { title: "Organize team retrospective", dueDate: "2027-01-01", status: "open", ownerEmail: "manager.operations@exora.local" },
  { title: "Clean lead duplicates", dueDate: "2027-01-02", status: "open", ownerEmail: "employee.sales@exora.local" },
  { title: "Prepare board metrics", dueDate: "2027-01-03", status: "open", ownerEmail: "manager.sales@exora.local" },
  { title: "Review support tickets", dueDate: "2027-01-04", status: "open", ownerEmail: "employee.operations@exora.local" },
  { title: "Update benefits sheet", dueDate: "2027-01-05", status: "open", ownerEmail: "employee.hr@exora.local" },
  { title: "QA release candidate", dueDate: "2027-01-06", status: "in_progress", ownerEmail: "employee.operations@exora.local" },
  { title: "Send partner invoices", dueDate: "2027-01-07", status: "completed", ownerEmail: "employee.finance@exora.local" },
  { title: "Finalize event budget", dueDate: "2027-01-08", status: "completed", ownerEmail: "employee.marketing@exora.local" },
  { title: "Document API changes", dueDate: "2027-01-09", status: "open", ownerEmail: "employee.operations@exora.local" },
  { title: "Follow up with stale leads", dueDate: "2027-01-10", status: "open", ownerEmail: "employee.sales@exora.local" },
  { title: "Archive completed contracts", dueDate: "2027-01-11", status: "open", ownerEmail: "employee.finance@exora.local" },
  { title: "Review marketing spend", dueDate: "2027-01-12", status: "open", ownerEmail: "manager.operations@exora.local" },
  { title: "Confirm interview panels", dueDate: "2027-01-13", status: "open", ownerEmail: "employee.hr@exora.local" },
  { title: "Update employee directory", dueDate: "2027-01-14", status: "open", ownerEmail: "employee.hr@exora.local" },
  { title: "Run retrospective workshop", dueDate: "2027-01-15", status: "open", ownerEmail: "manager.operations@exora.local" },
  { title: "Approve leave requests", dueDate: "2027-01-16", status: "open", ownerEmail: "manager.hr@exora.local" },
  { title: "Verify invoice approvals", dueDate: "2027-01-17", status: "open", ownerEmail: "employee.finance@exora.local" },
  { title: "Confirm project handover", dueDate: "2027-01-18", status: "open", ownerEmail: "employee.operations@exora.local" },
];

const name = databaseName(process.env);
const client = await openDatabaseClient(process.env.MONGODB_SETUP_URI || process.env.MONGODB_URI, { pool: 2 });
function history(actorId, ownerId, status) { return [{ at: new Date(), actorId, kind: "created", ownerId, status }]; }
try {
  const d = client.db(name);
  const admin = await d.collection("users").findOne({ role: "admin", active: true });
  if (!admin) throw new Error("No active admin found. Run npm run setup first.");
  const actorId = String(admin._id);
  const users = await d.collection("users").find({ active: true }, { projection: { _id: 1, email: 1, departmentId: 1 } }).toArray();
  const byEmail = new Map(users.map((u) => [u.email, u]));
  let leadCount = 0;
  for (const lead of leads) {
    const owner = byEmail.get(emailField(lead.ownerEmail));
    if (!owner) { console.log(`SKIP lead ${lead.email} (owner missing: ${lead.ownerEmail})`); continue; }
    const existing = await d.collection("leads").findOne({ email: lead.email, ownerId: String(owner._id) });
    if (existing) { console.log(`SKIP lead ${lead.email}`); continue; }
    const now = new Date();
    await d.collection("leads").insertOne({ name: lead.name, company: lead.company, email: lead.email, phone: lead.phone, ownerId: String(owner._id), departmentId: owner.departmentId, status: lead.status, version: 1, createdAt: now, updatedAt: now, history: history(actorId, String(owner._id), lead.status) });
    leadCount++; console.log(`CREATED lead ${lead.email}`);
  }
  let taskCount = 0;
  for (const task of tasks) {
    const owner = byEmail.get(emailField(task.ownerEmail));
    if (!owner) { console.log(`SKIP task ${task.title} (owner missing)`); continue; }
    const existing = await d.collection("tasks").findOne({ title: task.title, ownerId: String(owner._id) });
    if (existing) { console.log(`SKIP task ${task.title}`); continue; }
    const now = new Date();
    await d.collection("tasks").insertOne({ title: task.title, dueDate: task.dueDate, ownerId: String(owner._id), departmentId: owner.departmentId, status: task.status, version: 1, createdAt: now, updatedAt: now, history: history(actorId, String(owner._id), task.status) });
    taskCount++; console.log(`CREATED task ${task.title}`);
  }
  console.log(`\nDone. Inserted ${leadCount} leads, ${taskCount} tasks into ${name}.`);
} catch (error) {
  console.error("Seed failed:", error?.message || "unknown error");
  process.exitCode = 1;
} finally { await client.close(); }
