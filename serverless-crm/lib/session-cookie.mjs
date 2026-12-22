// Session cookie policy lives outside the Next.js request modules so it can be tested directly.
export function sessionCookieName(env = process.env) {
  return env.NODE_ENV === "production" ? "__Host-exora_session" : "exora_session";
}

export function sessionCookieOptions(expiresAt, env = process.env) {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    // Strict prevents the browser from attaching the session to any cross-site request.
    sameSite: "strict",
    path: "/",
    expires: expiresAt,
  };
}

export function clearSessionCookieOptions(env = process.env) {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  };
}
