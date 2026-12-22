import "server-only";
import { db } from "./db.js";
import { rateLimit } from "./auth.js";
import { metricsFor, panelMetrics } from "./metrics.js";
import { answerWorkspace, buildBrief } from "./openrouter.js";
import { hasFeature } from "../features.mjs";
import { dayKey, scope } from "../policy.mjs";

export async function summaryFor(user, generate = false) {
  if (!hasFeature(user, "leads") || !hasFeature(user, "tasks")) throw new Error("Feature disabled");
  const metrics = await metricsFor(user);
  const summaries = (await db()).collection("summaries");
  const brief = await buildBrief({
    user,
    metrics,
    generate,
    summaries,
    rateLimit,
    env: process.env,
  });
  return { metrics, ...brief };
}

function directAnswers(question, counts) {
  const q = String(question).toLowerCase();
  const wants = (re) => re.test(q);
  const asksTime = wants(/\b(today|yesterday|this week|this month|last week|last month|right now)\b/);
  const lines = [];
  const push = (line) => {
    if (!lines.includes(line)) lines.push(line);
  };

  if (counts.sales) {
    const totalLeads =
      counts.sales.untouched +
      counts.sales.callback +
      counts.sales.interested +
      counts.sales.not_interested +
      counts.sales.converted;
    if (wants(/\bconverted|conversion\b/)) push(`Converted leads: ${counts.sales.converted}.`);
    if (wants(/\buntouched|new leads?\b/)) push(`Untouched leads: ${counts.sales.untouched}.`);
    if (wants(/\bcallback|call back|follow ?up\b/))
      push(`Leads waiting for callback: ${counts.sales.callback}.`);
    if (wants(/\bnot interested|lost\b/)) push(`Not interested leads: ${counts.sales.not_interested}.`);
    else if (wants(/\binterested\b/)) push(`Interested leads: ${counts.sales.interested}.`);
    if (
      wants(/\btotal leads?\b/) ||
      (wants(/\bhow many leads?\b/) &&
        !wants(/\bconverted|untouched|callback|interested|not interested|lost|new\b/))
    )
      push(`Total leads: ${totalLeads}.`);
    if (asksTime && wants(/\b(converted|conversion|lead|leads|sales)\b/))
      push("Time-based lead changes are not tracked; counts shown are current totals.");
  }

  if (counts.tasks) {
    const totalTasks = counts.tasks.open + counts.tasks.in_progress + counts.tasks.completed;
    if (wants(/\boverdue\b/)) push(`Overdue tasks: ${counts.tasks.overdue}.`);
    if (wants(/\bcompleted|done\b/)) push(`Completed tasks: ${counts.tasks.completed}.`);
    if (wants(/\bin progress\b/)) push(`Tasks in progress: ${counts.tasks.in_progress}.`);
    if (wants(/\bopen|to do|todo|pending\b/) && !wants(/\boverdue\b/))
      push(`Open tasks: ${counts.tasks.open}.`);
    if (
      wants(/\btotal tasks?\b/) ||
      (wants(/\bhow many tasks?\b/) &&
        !wants(/\boverdue|completed|done|in progress|open|to do|todo|pending\b/))
    )
      push(`Total tasks: ${totalTasks}.`);
  }

  if (counts.hr) {
    const totalPeople = counts.hr.admin + counts.hr.manager + counts.hr.employee;
    if (
      wants(/\bhow many (people|members|staff|employees|users|team)\b/) ||
      wants(/\btotal (people|members|staff|employees|users|team)\b/) ||
      wants(/\bteam size\b/)
    ) {
      push(`Active team members: ${totalPeople}.`);
    }
    if (wants(/\bmanagers?\b/) && wants(/\bhow many|count|total|number\b/))
      push(`Managers: ${counts.hr.manager}.`);
    if (
      wants(/\bemployees?\b/) &&
      wants(/\bhow many|count|total|number\b/) &&
      !wants(/\bteam members\b/)
    )
      push(`Employees: ${counts.hr.employee}.`);
  }

  if (wants(/\b(prioritize|priority|next step|recommend|what should i do)\b/)) {
    if (counts.tasks?.overdue)
      push(`Priority: review ${counts.tasks.overdue} overdue task${counts.tasks.overdue === 1 ? "" : "s"}.`);
    else if (counts.sales?.callback)
      push(`Priority: follow up on ${counts.sales.callback} callback${counts.sales.callback === 1 ? "" : "s"}.`);
    else push("Priority: review open assignments and keep statuses current.");
  }

  if (wants(/\b(hiring|payroll|recruitment|salary|finance|revenue)\b/))
    push("Recruitment, payroll, and finance records are not connected to this CRM.");

  return lines;
}

export async function workspaceChat(user, question, useAi) {
  const domains = [];
  if (hasFeature(user, "tasks")) domains.push("tasks");
  if (hasFeature(user, "leads")) domains.push("sales");
  if (hasFeature(user, "hr") || hasFeature(user, "team")) domains.push("hr");
  const results = await Promise.allSettled(
    domains.map((domain) => panelMetrics(domain, user, AbortSignal.timeout(2400))),
  );
  const counts = Object.fromEntries(
    domains.flatMap((domain, index) =>
      results[index].status === "fulfilled" ? [[domain, results[index].value]] : [],
    ),
  );
  if (!Object.keys(counts).length)
    return {
      text: "No enabled workspace data is currently available. Ask your administrator to enable the relevant feature or try again later.",
      source: "Workspace data",
    };

  const lines = directAnswers(question, counts);

  try {
    if (
      !lines.length &&
      counts.tasks &&
      /\b(list|which|show)\b/i.test(question) &&
      /\b(task|tasks|overdue|deadline|deadlines|due)\b/i.test(question)
    ) {
      const filter = {
        ...scope(user),
        status: { $ne: "completed" },
        ...(/\boverdue\b/i.test(question) ? { dueDate: { $lt: dayKey() } } : {}),
      };
      const rows = await (await db())
        .collection("tasks")
        .find(filter, { projection: { title: 1, dueDate: 1 }, maxTimeMS: 1800 })
        .sort({ dueDate: 1 })
        .limit(6)
        .toArray();
      lines.push(
        rows.length
          ? "Tasks:\n" + rows.map((task) => `${task.title} - ${task.dueDate}`).join("\n")
          : "No matching unfinished tasks.",
      );
    }
    if (
      !lines.length &&
      counts.hr &&
      hasFeature(user, "team") &&
      /\b(who|list|names|members)\b/i.test(question) &&
      /\b(hr|team|staff|employee|employees|member|members|manager|managers)\b/i.test(question)
    ) {
      const rows = await (await db())
        .collection("users")
        .find({ ...scope(user), active: true }, { projection: { name: 1, role: 1 }, maxTimeMS: 1800 })
        .sort({ name: 1 })
        .limit(10)
        .toArray();
      lines.push(
        rows.length
          ? "Active team members:\n" + rows.map((person) => `${person.name} - ${person.role}`).join("\n")
          : "No active members.",
      );
    }
  } catch {
    lines.push("Detailed records could not be loaded.");
  }

  if (!lines.length) {
    if (/\b(help|what can you do)\b/i.test(question)) {
      lines.push(
        "Ask a specific question, for example: “How many leads are converted?” or “How many tasks are overdue?”",
      );
    } else {
      lines.push("I can answer only the specific workspace question asked. Try asking about converted leads, overdue tasks, team count, or another enabled workspace metric.");
    }
  }

  return answerWorkspace({ user, question, counts, local: lines.join("\n"), useAi, rateLimit, env: process.env });
}
