import test from "node:test";
import assert from "node:assert/strict";
import { permitsBrowserRequest } from "../lib/browser-origin.mjs";

const url = new URL("https://crm.example.test/dashboard");
const check = (method, headers) => permitsBrowserRequest(method, new Headers(headers), url);

test("only same-origin browser requests and direct reads are allowed", () => {
  assert.equal(check("GET", { "sec-fetch-site": "none" }), true);
  assert.equal(check("GET", { "sec-fetch-site": "same-origin" }), true);
  assert.equal(check("POST", { origin: url.origin, "sec-fetch-site": "same-origin" }), true);
  for (const origin of ["https://other.example.test", "https://crm.example.test:444", "http://crm.example.test", "null"]) {
    assert.equal(check("POST", { origin }), false);
    assert.equal(check("GET", { origin }), false);
  }
  for (const site of ["cross-site", "same-site"]) {
    assert.equal(check("GET", { "sec-fetch-site": site }), false);
    assert.equal(check("POST", { origin: url.origin, "sec-fetch-site": site }), false);
  }
  assert.equal(check("POST", {}), false);
  assert.equal(check("OPTIONS", { origin: url.origin }), false);
});
