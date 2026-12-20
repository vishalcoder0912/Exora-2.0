import { MongoClient } from "mongodb";
import { Resolver } from "node:dns/promises";

export function databaseName(env) {
  const name = env.MONGODB_DB || "exora_crm";
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,62}$/.test(name) || /^(admin|local|config)$/i.test(name)) {
    throw new Error("Choose a dedicated CRM database");
  }
  return name;
}

function assertSafeUri(uri, { production = process.env.NODE_ENV === "production" } = {}) {
  if (!uri) throw new Error("Database not configured");
  for (const [key, value] of new URLSearchParams(uri.split("?").slice(1).join("?"))) {
    if (
      /^(tlsinsecure|tlsallowinvalidcertificates|tlsallowinvalidhostnames|tlsdisablecertificaterevocationcheck|tlsdisableocspendpointcheck)$/i.test(
        key,
      ) &&
      value.toLowerCase() !== "false"
    )
      throw new Error("MongoDB requires verified TLS");
  }
  let client;
  try {
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 1 });
  } catch {
    throw new Error("Invalid database configuration");
  }
  const opts = client.options;
  const loopback =
    !opts.srvHost &&
    opts.hosts.length > 0 &&
    opts.hosts.every(({ host }) => ["localhost", "127.0.0.1", "::1"].includes(host));
  if (
    opts.tlsInsecure ||
    opts.tlsAllowInvalidCertificates ||
    opts.tlsAllowInvalidHostnames ||
    opts.rejectUnauthorized === false ||
    ((!loopback || production) && !opts.tls)
  ) {
    throw new Error("MongoDB requires verified TLS outside local development");
  }
}

export function databaseClient(
  uri,
  { production = process.env.NODE_ENV === "production", pool = 5 } = {},
) {
  assertSafeUri(uri, { production });
  return new MongoClient(uri, {
    maxPoolSize: pool,
    minPoolSize: 0,
    maxIdleTimeMS: 30000,
    serverSelectionTimeoutMS: 5000,
    waitQueueTimeoutMS: 5000,
  });
}

async function resolveSrvUri(uri) {
  const u = new URL(uri);
  if (u.protocol !== "mongodb+srv:") return uri;
  const host = u.hostname;
  const resolver = new Resolver();
  resolver.setServers(["1.1.1.1", "8.8.8.8"]);
  const [srv, txtRecords] = await Promise.all([
    resolver.resolveSrv(`_mongodb._tcp.${host}`),
    resolver.resolveTxt(host).catch(() => []),
  ]);
  if (!srv.length) return uri;
  const hosts = srv.map((s) => `${s.name}:${s.port || 27017}`).join(",");
  const params = new URLSearchParams(u.search);
  const txt = txtRecords.map((r) => r.join("")).join("");
  if (txt) {
    for (const part of txt.split("&")) {
      const [k, v] = part.split("=");
      if (k && v && !params.has(k)) params.set(k, v);
    }
  }
  if (!params.has("tls")) params.set("tls", "true");
  const auth = u.username ? `${encodeURIComponent(decodeURIComponent(u.username))}:${encodeURIComponent(decodeURIComponent(u.password))}@` : "";
  const dbPath = u.pathname && u.pathname !== "/" ? u.pathname : "";
  return `mongodb://${auth}${hosts}${dbPath}?${params.toString()}`;
}

export async function openDatabaseClient(uri, options = {}) {
  const direct = await resolveSrvUri(uri).catch(() => uri);
  const client = databaseClient(direct, options);
  try {
    await client.connect();
    return client;
  } catch (err) {
    await client.close().catch(() => {});
    // fallback: if original was srv and direct wasn't tried/failed differently, try original
    if (direct !== uri) {
      const fallback = databaseClient(uri, options);
      try {
        await fallback.connect();
        return fallback;
      } catch {
        await fallback.close().catch(() => {});
      }
    }
    throw err;
  }
}
