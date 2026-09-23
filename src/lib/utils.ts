/**
 * Base URL to prefix every /api/* call with. Empty string (the default) means
 * same-origin — correct when frontend and backend are one process (current
 * monolithic server.ts) or share a domain behind a reverse proxy. Set
 * VITE_API_BASE_URL at build time when the frontend is deployed as its own
 * service (frontend-server.ts) pointing at a separately hosted backend
 * (backend-server.ts) — e.g. "https://api.example.com".
 */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

/** Reads the saved Jira config from localStorage and returns the base URL. */
export function getJiraConfigUrl(): string {
  try {
    const saved = localStorage.getItem("jira_config");
    if (saved) {
      const parsed = JSON.parse(saved);
      return parsed.url || "";
    }
  } catch {
    // Ignore parse errors
  }
  return "";
}

/** Reads the saved email from localStorage and returns the username portion (before @). */
export function getJiraConfigUsername(): string {
  try {
    const saved = localStorage.getItem("jira_config");
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.email) {
        return parsed.email.split("@")[0].toLowerCase();
      }
    }
  } catch {
    // Ignore parse errors
  }
  return "yriahi";
}
