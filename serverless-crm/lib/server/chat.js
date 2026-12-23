import "server-only";
import { allowed, check } from "../features.mjs";
import { scope, dayKey, textField, LEAD_STATES, TASK_STATES } from "../policy.mjs";
import { panelMetrics } from "./metrics.js";
import { bounded } from "./panel-runtime.js";
import { hiring, attendanceToday, workload } from "./insights.js";
import { rankChat } from "./openrouter.js";
import { securityEvent } from "./security.js";

const topics = [
  [
    "tasks",
    /\b(task[s]?|work|deadlines?|overdue|late|assignments?|unfinished|pending work|due|completed|done|in progress|open|todo|to do)\b/i,
  ],
  [
    "leads",
    /\b(sales?|sold|deals?|pipeline|leads?|converted|conversions?|customers?|call ?backs?|follow[- ]?ups?)\b/i,
  ],
  [
    "attendance",
    /\b(attendance|absen\w*|present|unmarked|leave|check(?:ed)?[- ]?(in|out)|punch\w*)\b/i,
  ],
  ["referrals", /\b(hr|referrals?|interviews?|recruit\w*|candidates?|hiring)\b/i],
  ["team", /\b(headcount|team|staff|members?|students?|employees?|managers?|people)\b/i],
];

function norm(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9@.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function findPerson(d, user, question) {
  const q = norm(question);
  const wantsSelf = /\b(my|me|i|mine|myself)\b/.test(q);
  // Users without team access can only resolve themselves.
  if (!allowed(user, "team") && user.role !== "admin") {
    if (!wantsSelf) return null;
    return { id: user.id, name: user.name, role: user.role };
  }

  const rows = await d
    .collection("users")
    .find(
      { ...scope(user), active: true },
      { projection: { name: 1, role: 1, email: 1 }, maxTimeMS: 1800 },
    )
    .sort({ name: 1 })
    .limit(300)
    .toArray();
  if (!rows.length) return null;

  if (wantsSelf) {
    const me = rows.find((r) => String(r._id) === user.id);
    if (me) return { id: String(me._id), name: me.name, role: me.role };
  }

  const emailMatch = q.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/);
  if (emailMatch) {
    const m = rows.find((r) => String(r.email || "").toLowerCase() === emailMatch[0]);
    if (m) return { id: String(m._id), name: m.name, role: m.role };
  }

  let best = null;
  for (const r of rows) {
    const name = norm(r.name);
    if (!name || name.length < 3) continue;
    const parts = name.split(" ").filter((p) => p.length >= 3);
    const full = q.includes(name);
    const matchedParts = parts.filter((p) => new RegExp(`\\b${escapeRe(p)}\\b`).test(q));
    if (full || matchedParts.length) {
      const score = full ? name.length + 100 : Math.max(...matchedParts.map((p) => p.length), 0);
      if (!best || score > best.score) best = { id: String(r._id), name: r.name, role: r.role, score };
    }
  }
  return best ? { id: best.id, name: best.name, role: best.role } : null;
}

async function personAnswer(d, user, question, person) {
  const q = String(question).toLowerCase();
  const wants = (re) => re.test(q);
  const asksSales = wants(/\b(sales?|sold|deals?|converted|conversions?)\b/);
  const asksLeads = wants(/\b(leads?|pipeline|callbacks?|call ?backs?|interested|untouched|not interested|follow ?up)\b/);
  const asksTasks = wants(/\b(tasks?|work|overdue|late|completed|done|in progress|open|todo|to do|assignments?|deadline|pending)\b/);
  const asksAnythingSpecific = asksSales || asksLeads || asksTasks;
  const lines = [];
  const who = person.name;

  if ((asksSales || asksLeads) && allowed(user, "leads")) {
    const rows = await d
      .collection("leads")
      .aggregate(
        [{ $match: { ...scope(user), ownerId: person.id } }, { $group: { _id: "$status", count: { $sum: 1 } } }],
        { maxTimeMS: 1800 },
      )
      .toArray();
    const c = Object.fromEntries(LEAD_STATES.map((k) => [k, rows.find((r) => r._id === k)?.count ?? 0]));
    const total = LEAD_STATES.reduce((n, k) => n + c[k], 0);
    if (asksSales && !asksLeads) {
      lines.push(`${who}: ${c.converted} converted sale${c.converted === 1 ? "" : "s"} (converted leads). Total leads assigned: ${total}.`);
      const extra = [];
      if (c.interested) extra.push(`${c.interested} interested`);
      if (c.callback) extra.push(`${c.callback} callback`);
      if (c.untouched) extra.push(`${c.untouched} untouched`);
      if (c.not_interested) extra.push(`${c.not_interested} not interested`);
      if (extra.length) lines.push(`Other lead statuses: ${extra.join(", ")}.`);
    } else if (wants(/\bconverted|conversion|sold|sales?\b/)) {
      lines.push(`${who}: ${c.converted} converted lead${c.converted === 1 ? "" : "s"} out of ${total} total lead${total === 1 ? "" : "s"}.`);
    } else if (wants(/\bcallback|call back|follow ?up\b/)) {
      lines.push(`${who}: ${c.callback} lead${c.callback === 1 ? "" : "s"} waiting for callback (total ${total}).`);
    } else if (wants(/\buntouched|new\b/)) {
      lines.push(`${who}: ${c.untouched} untouched/new lead${c.untouched === 1 ? "" : "s"} (total ${total}).`);
    } else if (wants(/\binterested\b/)) {
      lines.push(`${who}: ${c.interested} interested lead${c.interested === 1 ? "" : "s"} (total ${total}).`);
    } else if (wants(/\bnot interested|lost\b/)) {
      lines.push(`${who}: ${c.not_interested} not-interested lead${c.not_interested === 1 ? "" : "s"} (total ${total}).`);
    } else {
      lines.push(`${who} leads: ${total} total (${c.untouched} untouched, ${c.callback} callback, ${c.interested} interested, ${c.not_interested} not interested, ${c.converted} converted).`);
    }
  } else if ((asksSales || asksLeads) && !allowed(user, "leads")) {
    lines.push("Leads/sales data is not available for this account.");
  }

  if (asksTasks && allowed(user, "tasks")) {
    const today = dayKey();
    const rows = await d
      .collection("tasks")
      .aggregate(
        [
          { $match: { ...scope(user), ownerId: person.id } },
          {
            $group: {
              _id: "$status",
              count: { $sum: 1 },
              overdue: {
                $sum: {
                  $cond: [
                    { $and: [{ $ne: ["$status", "completed"] }, { $lt: ["$dueDate", today] }] },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ],
        { maxTimeMS: 1800 },
      )
      .toArray();
    const c = Object.fromEntries(TASK_STATES.map((k) => [k, rows.find((r) => r._id === k)?.count ?? 0]));
    const overdue = rows.reduce((n, r) => n + (r.overdue || 0), 0);
    const total = TASK_STATES.reduce((n, k) => n + c[k], 0);
    if (wants(/\boverdue|late|past due\b/)) lines.push(`${who}: ${overdue} overdue task${overdue === 1 ? "" : "s"} (open ${c.open}, in progress ${c.in_progress}, completed ${c.completed}).`);
    else if (wants(/\bcompleted|done\b/)) lines.push(`${who}: ${c.completed} completed task${c.completed === 1 ? "" : "s"} out of ${total} total.`);
    else if (wants(/\bin progress\b/)) lines.push(`${who}: ${c.in_progress} task${c.in_progress === 1 ? "" : "s"} in progress (total ${total}).`);
    else if (wants(/\bopen|to do|todo|pending\b/)) lines.push(`${who}: ${c.open} open task${c.open === 1 ? "" : "s"} (total ${total}, overdue ${overdue}).`);
    else lines.push(`${who} tasks: ${total} total (${c.open} open, ${c.in_progress} in progress, ${c.completed} completed, ${overdue} overdue).`);
  } else if (asksTasks && !allowed(user, "tasks")) {
    lines.push("Task data is not available for this account.");
  }

  if (!asksAnythingSpecific) {
    const parts = [];
    if (allowed(user, "leads")) {
      const rows = await d
        .collection("leads")
        .aggregate(
          [{ $match: { ...scope(user), ownerId: person.id } }, { $group: { _id: "$status", count: { $sum: 1 } } }],
          { maxTimeMS: 1800 },
        )
        .toArray();
      const c = Object.fromEntries(LEAD_STATES.map((k) => [k, rows.find((r) => r._id === k)?.count ?? 0]));
      const total = LEAD_STATES.reduce((n, k) => n + c[k], 0);
      parts.push(`Leads: ${total} total, ${c.converted} converted, ${c.callback} callback, ${c.interested} interested, ${c.untouched} untouched, ${c.not_interested} not interested.`);
    }
    if (allowed(user, "tasks")) {
      const today = dayKey();
      const rows = await d
        .collection("tasks")
        .aggregate(
          [
            { $match: { ...scope(user), ownerId: person.id } },
            {
              $group: {
                _id: "$status",
                count: { $sum: 1 },
                overdue: { $sum: { $cond: [{ $and: [{ $ne: ["$status", "completed"] }, { $lt: ["$dueDate", today] }] }, 1, 0] } },
              },
            },
          ],
          { maxTimeMS: 1800 },
        )
        .toArray();
      const c = Object.fromEntries(TASK_STATES.map((k) => [k, rows.find((r) => r._id === k)?.count ?? 0]));
      const overdue = rows.reduce((n, r) => n + (r.overdue || 0), 0);
      const total = TASK_STATES.reduce((n, k) => n + c[k], 0);
      parts.push(`Tasks: ${total} total, ${c.open} open, ${c.in_progress} in progress, ${c.completed} completed, ${overdue} overdue.`);
    }
    if (parts.length) lines.push(`${who} (${person.role}):\n` + parts.join("\n"));
    else lines.push(`No enabled lead/task data is available for ${who}.`);
  }

  return lines.join("\n");
}

export function questionPlan(user, input) {
  check(user, "chat");
  const q = textField(input, 320);
  const rank =
    /\b(prioriti\w*|priority|recommend\w*|focus|urgent|suggest\w*|next steps?|do first|do next)\b/i.test(
      q,
    );
  const owners = /\b(workload|busiest|owners?|overloaded)\b/i.test(q);
  const areas = topics.filter(([, test]) => test.test(q)).map(([k]) => k);
  if (owners && !areas.length) areas.push("tasks");
  if (
    !areas.length &&
    (rank ||
      /\b(summari[sz]e|summary|everything|overview|brief|dashboard|update|report)\b/i.test(q))
  )
    areas.push(...topics.map(([k]) => k));
  const enabled = areas.filter((k) => allowed(user, k));
  const details = /\b(who|show|list|which|names?)\b/i.test(q);
  const attendance =
    details && allowed(user, "team")
      ? /\babsen/i.test(q)
        ? "absent"
        : /\bleave/i.test(q)
          ? "leave"
          : /\b(present|checked in)/i.test(q)
            ? "present"
            : "unmarked"
      : null;
  const list = details && enabled.includes("tasks") && !owners;
  const due = /\b(late|overdue|past due)\b/i.test(q)
    ? "overdue"
    : /\bdue today\b/i.test(q)
      ? "today"
      : /\b(done|completed)\b/i.test(q)
        ? "completed"
        : "unfinished";
  return {
    rank,
    enabled,
    attendance,
    list,
    due,
    owners: owners && enabled.includes("tasks") && allowed(user, "team"),
  };
}

async function readArea(d, user, area, signal, date, plan) {
  switch (area) {
    case "attendance":
      return attendanceToday(d, user, signal, date, !!plan.attendance);
    case "items": {
      check(user, "tasks");
      const match = {
        ...scope(user),
        status: plan.due === "completed" ? "completed" : { $in: ["open", "in_progress"] },
      };
      if (plan.due === "today") match.dueDate = date;
      if (plan.due === "overdue") match.dueDate = { $lt: date };
      return d
        .collection("tasks")
        .find(match, { projection: { title: 1, dueDate: 1 }, maxTimeMS: 1800, signal })
        .sort({ dueDate: 1, _id: 1 })
        .limit(5)
        .toArray();
    }
    case "referrals":
      return (await hiring(d, user, signal)).counts;
    case "owners":
      return workload(d, user, signal, date);
    case "team": {
      check(user, "team");
      const rows = await d
        .collection("users")
        .aggregate(
          [
            { $match: { ...scope(user), active: true } },
            { $group: { _id: "$role", count: { $sum: 1 } } },
          ],
          { maxTimeMS: 1800, signal },
        )
        .toArray();
      return Object.fromEntries(
        ["admin", "manager", "employee", "student"].map((r) => [
          r,
          rows.find((x) => x._id === r)?.count ?? 0,
        ]),
      );
    }
    case "tasks":
    case "leads":
      return panelMetrics(
        { tasks: "tasks", leads: "sales" }[area],
        user,
        signal,
        date,
        async () => d,
      );
    default:
      throw Error("Unknown topic");
  }
}
const messages = {
  tasks: (s) =>
    "Tasks · " +
    (s.completed + s.open + s.in_progress) +
    " total, " +
    s.open +
    " to do, " +
    s.in_progress +
    " in progress and " +
    s.completed +
    " done. " +
    s.overdue +
    " overdue.",
  leads: (s) =>
    "Leads · " +
    (s.untouched + s.callback + s.interested + s.not_interested + s.converted) +
    " total, " +
    s.untouched +
    " new, " +
    s.callback +
    " callbacks, " +
    s.interested +
    " interested, " +
    s.not_interested +
    " not interested and " +
    s.converted +
    " converted.",
  attendance: (s) =>
    "Attendance today · " +
    s.present +
    " present, " +
    s.absent +
    " absent, " +
    s.leave +
    " on leave and " +
    s.unmarked +
    " unmarked.",
  referrals: (s) =>
    "Referrals · " +
    s.pending +
    " pending, " +
    s.contacted +
    " contacted, " +
    s.interview_scheduled +
    (s.interview_scheduled === 1 ? " interview" : " interviews") +
    " scheduled and " +
    s.closed +
    " closed.",
  team: (s) =>
    "Active accounts · " +
    (s.admin + s.manager + s.employee + s.student) +
    " total. Admins " +
    s.admin +
    ", managers " +
    s.manager +
    ", employees " +
    s.employee +
    ", students " +
    s.student +
    ".",
  owners: (rows) =>
    rows.length
      ? "Workload by owner, up to five with overdue work first\n" +
        rows
          .map((r) => r.name + " · " + r.count + " unfinished, " + r.overdue + " overdue")
          .join("\n")
      : "No unfinished tasks.",
};
export async function answerQuestion({ d, user, input, rateLimit, env, request }) {
  const plan = questionPlan(user, input),
    date = dayKey(),
    stats = {},
    links = [];
  const local = { source: "CRM · " + date + " IST", links };

  // Person-specific question: answer from exact DB counts.
  try {
    const person = await findPerson(d, user, input);
    const asksPersonMetric =
      /\b(sales?|sold|deals?|converted|conversions?|leads?|tasks?|overdue|late|completed|done|in progress|open|callback|interested|untouched|not interested|performance|how many|count|total|did|does|has|have)\b/i.test(
        String(input),
      );
    const pronoun = /\b(he|she|they|him|her|them|his|her|their)\b/i.test(norm(input));
    if (person && (asksPersonMetric || /\b(show|summary|report|status)\b/i.test(String(input)))) {
      const text = await personAnswer(d, user, input, person);
      const personLinks = [];
      if (allowed(user, "leads")) personLinks.push({ href: "/leads", label: "Leads" });
      if (allowed(user, "tasks")) personLinks.push({ href: "/tasks", label: "Tasks" });
      return { source: local.source, links: personLinks, text };
    }
    if (!person && pronoun && asksPersonMetric) {
      return {
        ...local,
        text:
          "Please specify the person's name (or email) so I can give the exact count. For example: \"How many sales did Rahul make?\"",
      };
    }
  } catch {
    securityEvent("chat.person_lookup_failed", user);
    // fall through to general answer
  }

  if (!plan.enabled.length)
    return {
      ...local,
      text: "Ask for a current summary, an enabled dashboard metric, or a person-specific question like \"How many sales did Priya make?\". I can only read data available to your account.",
    };
  const keys = [
    ...plan.enabled,
    ...(plan.list ? ["items"] : []),
    ...(plan.owners ? ["owners"] : []),
  ];
  const results = await Promise.allSettled(
    keys.map((area) => bounded((signal) => readArea(d, user, area, signal, date, plan), 2600)),
  );
  const lines = results.map((result, i) => {
    const area = keys[i];
    if (result.status === "rejected") {
      securityEvent("chat.data_unavailable", user);
      return "Could not load " + area + " right now.";
    }
    const data = result.value;
    if (area === "items")
      return data.length
        ? "Tasks · " +
            plan.due +
            " (up to five)\n" +
            data.map((r) => r.title + " · " + r.dueDate).join("\n")
        : "No matching tasks.";
    if (area !== "owners") {
      stats[area] = area === "attendance" ? data.counts : data;
      links.push({
        href: "/" + area,
        label: area === "referrals" ? "HR referrals" : area[0].toUpperCase() + area.slice(1),
      });
    }
    if (area === "attendance") {
      const names = data.names[plan.attendance];
      return (
        messages.attendance(data.counts) +
        (names?.length ? "\n" + plan.attendance + " (up to five) · " + names.join(", ") : "")
      );
    }
    return messages[area](data);
  });
  if (plan.rank) {
    const result = await rankChat({
      user,
      stats,
      date,
      summaries: d.collection("summaries"),
      rateLimit,
      env,
      request,
    });
    local.source = result.source + " · " + date + " IST";
    if (result.picks.length) lines.unshift(result.picks.map((s, i) => i + 1 + ". " + s).join("\n"));
  }
  return { ...local, text: lines.join("\n\n") };
}
