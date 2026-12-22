import "server-only";
import { randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { canManage } from "../policy.mjs";

const names = { hr: "Human resources", sales: "Sales pipeline", tasks: "Task progress" };

function privateAddress(value) {
  let ip = String(value).toLowerCase();
  if (ip.startsWith("::ffff:") && isIP(ip.slice(7)) === 4) ip = ip.slice(7);
  const version = isIP(ip);
  if (version === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (version === 6) return !/^[23]/.test(ip);
  return false;
}

async function assertSafeEndpoint(host, local, production) {
  if (
    !local &&
    (host === "localhost" || host.endsWith(".localhost") || host === "metadata.google.internal")
  )
    throw new Error("Invalid panel endpoint");
  const literal = isIP(host);
  if (literal && privateAddress(host) && !local) throw new Error("Invalid panel endpoint");
  // Configured endpoints must resolve publicly before a production request is attempted.
  if (!literal && production) {
    const addresses = await lookup(host, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(({ address }) => privateAddress(address)))
      throw new Error("Invalid panel endpoint");
  }
}

export async function bounded(work, ms) {
  const controller = new AbortController();
  let timer;
  const expiry = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("Panel deadline"));
    }, ms);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => work(controller.signal)), expiry]);
  } finally {
    clearTimeout(timer);
  }
}

// Remote UI protocol accepts only passive markup, never scripts, links, URLs or event attributes.
function safeFragment(name, view) {
  const html = view?.html;
  if (
    view?.version !== 1 ||
    view.panel !== name ||
    typeof html !== "string" ||
    !html.trim() ||
    html.length > 8192 ||
    !html.startsWith('<div class="headline">')
  )
    throw new Error("Invalid fragment");
  const text = html.replace(
    /<div class="(?:headline|row|due)">|<\/div>|<\/?(?:span|strong|b)>|<progress max="[0-9]{1,16}" value="[0-9]{1,16}"><\/progress>/g,
    "",
  );
  if (!/^[A-Za-z0-9 .,%-]+$/.test(text)) throw new Error("Unsafe fragment");
  return html;
}

async function remotePanel(url, token, panel, counts, signal, request, env = process.env) {
  const target = new URL(url);
  const host = target.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const local =
    env.NODE_ENV !== "production" &&
    ["127.0.0.1", "localhost", "::1"].includes(host) &&
    target.protocol === "http:";
  if (
    (target.protocol !== "https:" && !local) ||
    target.username ||
    target.password ||
    target.search ||
    target.hash ||
    !token ||
    token.length < 32
  )
    throw new Error("Invalid panel endpoint");
  await assertSafeEndpoint(host, local, env.NODE_ENV === "production");
  const response = await request(target, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ version: 1, panel, counts }),
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("application/json") ||
    !response.body
  )
    throw new Error("Panel unavailable");
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > 16384) throw new Error("Oversize response");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function frame(panel, html, status) {
  const nonce = randomBytes(18).toString("base64");
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Frame-Options": "SAMEORIGIN",
    "X-Content-Type-Options": "nosniff",
    "X-Permitted-Cross-Domain-Policies": "none",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Origin-Agent-Cluster": "?1",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'nonce-" +
      nonce +
      "'; frame-ancestors 'self'; form-action 'none'; base-uri 'none'; sandbox",
  };
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${names[panel]}</title>
  <style nonce="${nonce}">*{box-sizing:border-box}body{--accent:${panel === "hr" ? "#087e72" : panel === "sales" ? "#2966d4" : "#7854b9"};margin:0;background:white;font:14px Arial,sans-serif;color:#46576e}
  .headline{display:flex;gap:10px;align-items:center;margin:2px 0 18px;flex-wrap:wrap}.headline strong{font-size:31px;color:#12233b;letter-spacing:-1px}.row,.due{display:flex;flex-wrap:wrap;justify-content:space-between;margin:0 0 13px;gap:5px}.row b{color:#12233b}
  progress{width:100%;height:6px;border:0;overflow:hidden;border-radius:5px;appearance:none;background:#e9eef6}progress::-webkit-progress-bar{background:#e9eef6}progress::-webkit-progress-value{background:var(--accent)}progress::-moz-progress-bar{background:var(--accent)}
  .due{background:#f4f0ff;padding:10px;border-radius:6px;color:#55428a}.fallback{padding:15px;background:#fff6eb;border-radius:8px;color:#814617;line-height:1.6}p{margin:5px 0}</style></head><body>${html}</body></html>`,
    { status, headers },
  );
}

export async function servePanel(
  panel,
  { authenticate, read, load, env = process.env, request = fetch, timeout = 3200 },
) {
  if (!Object.hasOwn(names, panel)) return new Response(null, { status: 404 });
  try {
    return await bounded(async (signal) => {
      const user = await authenticate();
      if (!user || user.needsPasswordChange)
        return frame(panel, "<p>Sign in again to view this panel.</p>", 401);
      if (panel === "hr" && !canManage(user)) return frame(panel, "<p>Access restricted.</p>", 403);
      const key = panel.toUpperCase() + "_PANEL_";
      if (env[key + "DISABLED"] === "true") throw new Error("Disabled");
      const counts = await read(panel, user, signal);
      signal.throwIfAborted();
      const url = env[key + "URL"];
      const view = url
        ? await remotePanel(url, env[key + "TOKEN"], panel, counts, signal, request, env)
        : (await load()).render(counts);
      return frame(panel, safeFragment(panel, view), 200);
    }, timeout);
  } catch {
    return frame(
      panel,
      `<div class="fallback" role="status"><b>${names[panel]} unavailable</b><p>Use Refresh on this panel to try again. Other workspaces remain accessible.</p></div>`,
      503,
    );
  }
}
