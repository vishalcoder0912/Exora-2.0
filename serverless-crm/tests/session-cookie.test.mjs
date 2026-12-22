import test from "node:test";
import assert from "node:assert/strict";
import {
  sessionCookieName,
  sessionCookieOptions,
  clearSessionCookieOptions,
} from "../lib/session-cookie.mjs";

const expires = new Date("2026-12-21T00:00:00Z");

test("production sessions use a host-only, secure, strict cookie", () => {
  const env = { NODE_ENV: "production" };
  assert.equal(sessionCookieName(env), "__Host-exora_session");
  assert.deepEqual(sessionCookieOptions(expires, env), {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    expires,
  });
  assert.deepEqual(clearSessionCookieOptions(env), {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
});

test("development sessions stay strict and are never sent over cross-site requests", () => {
  const env = { NODE_ENV: "development" };
  assert.equal(sessionCookieName(env), "exora_session");
  const options = sessionCookieOptions(expires, env);
  assert.equal(options.sameSite, "strict");
  assert.equal(options.httpOnly, true);
  assert.equal(options.secure, false);
  assert.equal(clearSessionCookieOptions(env).sameSite, "strict");
});
