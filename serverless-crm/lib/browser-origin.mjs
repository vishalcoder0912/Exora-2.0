// Browser requests must originate from this exact host, including its port.
export function permitsBrowserRequest(method, headers, url) {
  const site = headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;

  const origin = headers.get("origin");
  if (origin !== null) {
    const host = headers.get("host") || url.host;
    const protocol = process.env.VERCEL ? "https:" : url.protocol;
    if (origin !== `${protocol}//${host}`) return false;
  }

  if (method === "GET" || method === "HEAD") return true;
  // The CRM has no public or cross-origin mutation endpoints.
  return method === "POST" && origin !== null;
}
