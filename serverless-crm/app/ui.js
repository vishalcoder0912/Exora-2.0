import { logout } from "./actions.js";
import { FEATURES, hasFeature } from "../lib/features.mjs";
export function Brand() {
  return (
    <div className="brand">
      <div className="brand-icon">X</div>
      <div>
        <strong>EXORA</strong>
        <small>OPERATIONS</small>
      </div>
    </div>
  );
}
export function Shell({ user, active, children }) {
  const nav = [
    ["dashboard", "Overview"],
    ...FEATURES.filter(feature => hasFeature(user, feature.id)).map(feature => [feature.id, feature.label]),
    ...(hasFeature(user, "access") ? [["access", "Feature access"]] : []),
  ];
  return (
    <div className="shell">
      <aside>
        <Brand />
        <nav>
          {nav.map(([url, label]) => (
            <a key={url} className={active === url ? "active" : ""} href={"/" + url}>
              {label}
            </a>
          ))}
        </nav>
        <div className="profile">
          <strong>{user.name}</strong>
          <small>{user.role}</small>
          <small>{user.departmentName}</small>
          <a href="/password">Change password</a>
          <form action={logout}>
            <button className="quiet">Sign out / switch user</button>
          </form>
        </div>
      </aside>
      <main>{children}</main>
    </div>
  );
}
export function Header({ title, sub }) {
  return (
    <header>
      <h1>{title}</h1>
      <p>{sub}</p>
    </header>
  );
}
export function Notice({ notice }) {
  const messages = {
    saved: "Changes saved.",
    failed:
      "Request could not be completed. Check permissions, required fields or refresh for the latest version.",
    feature_denied: "This feature is disabled for your department or role. Contact your administrator.",
    invalid: "Unable to sign in. Check your email and password, or wait before retrying.",
    password: "Password updated. Sign in again.",
    password_length: "Both passwords must be 12–128 bytes long.",
    password_same: "Choose a new password that is different from your current password.",
    password_current: "The current password is incorrect. Enter the password you used to sign in.",
    password_limited: "Too many password change attempts. Try again in an hour.",
    password_conflict: "Your account session has changed. Sign out and sign in before trying again.",
    password_unavailable: "The password could not be updated. Please try again or contact your administrator.",
    generated: "Priorities are ready.",
    cached: "Showing the saved priorities.",
    limited: "Request limit reached. Your local summary is still available.",
    busy: "A brief is being prepared. Refresh shortly.",
    access:
      "OpenRouter declined the request. Ask your administrator to check the key and free model access.",
    ai_invalid: "The AI response could not be verified. Showing the local summary.",
    unavailable: "Free AI is unavailable. Showing the local summary.",
  };
  return typeof notice === "string" && Object.hasOwn(messages, notice) ? (
    <div
      role="status"
      className={"notice " + (["failed", "invalid", "feature_denied"].includes(notice) || notice.startsWith("password_") ? "warning" : "")}
    >
      {messages[notice]}
    </div>
  ) : null;
}
export function Input({ label, name, type = "text", required = true, maxLength, minLength }) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        required={required}
        maxLength={maxLength}
        minLength={minLength}
        autoComplete={type === "password" ? "new-password" : undefined}
      />
    </label>
  );
}
export function Select({ label, name, options, defaultValue }) {
  return (
    <label>
      {label}
      <select name={name} required defaultValue={defaultValue}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
export function State({ status }) {
  return <span className={"status " + status}>{status.replaceAll("_", " ")}</span>;
}
export function PageNav({ page, hasNext, path }) {
  return (
    <div className="pagination">
      {page > 1 ? <a href={path + "?page=" + (page - 1)}>← Previous</a> : <span />}
      <span>Page {page}</span>
      {hasNext ? <a href={path + "?page=" + (page + 1)}>Next →</a> : <span />}
    </div>
  );
}
export function pageNumber(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 2000 ? n : 1;
}
