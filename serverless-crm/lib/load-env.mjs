import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const roots = [
  process.cwd(),
  resolve(here, ".."),      // serverless-crm/
  resolve(here, "../.."),   // repo root
  resolve(process.cwd(), "serverless-crm"),
];
const names = [".env.credentials", ".env.local", ".env"];

let loaded = false;
export function loadLocalEnv() {
  if (loaded) return;
  loaded = true;
  const seen = new Set();
  for (const root of roots) {
    for (const name of names) {
      const path = resolve(root, name);
      if (seen.has(path)) continue;
      seen.add(path);
      if (existsSync(/*turbopackIgnore: true*/ path)) {
        try { process.loadEnvFile(path); } catch { /* ignore unreadable env file */ }
      }
    }
  }
}

loadLocalEnv();
