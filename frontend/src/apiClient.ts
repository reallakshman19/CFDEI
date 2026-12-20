/** Explicit runtime endpoint. A Pages build starts disconnected, never fabricates API results. */
const storageKey = "ei_api_base";
export const defaultApiBase = import.meta.env.VITE_API_BASE_URL ??
  (import.meta.env.BASE_URL === "/" ? "/api/v1" : "");

export function loadApiBase(): string {
  return localStorage.getItem(storageKey) ?? defaultApiBase;
}

export function validateApiBase(value: string): string {
  const clean = value.trim().replace(/\/$/, "");
  if (!clean) return "";
  if (clean === "/api/v1" && import.meta.env.BASE_URL === "/") return clean;
  const url = new URL(clean);
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/api/v1" ||
      !["http:", "https:"].includes(url.protocol) ||
      (location.protocol === "https:" && url.protocol !== "https:")) {
    throw new Error("Enter a trusted HTTPS API URL ending in /api/v1 (HTTP only for local development).");
  }
  return url.href.replace(/\/$/, "");
}

export function saveApiBase(value: string): string {
  const validated = validateApiBase(value);
  localStorage.setItem(storageKey, validated);
  return validated;
}

export function apiUrl(base: string, route: string): string {
  if (!base) throw new Error("No API connected. Configure an authenticated backend first.");
  return base + route;
}

export async function request(base: string, route: string, token: string | null, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(apiUrl(base, route), { ...options, headers, cache: "no-store", redirect:"error" });
  if (!res.ok) {
    let detail = "";
    try {
      const data = await res.json();
      detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail ?? "");
    } catch { /* preserve HTTP status */ }
    throw new Error(`HTTP ${res.status}: ${detail || res.statusText}`);
  }
  return res;
}

export async function downloadArtifact(base: string, job: string, format: string, token: string | null) {
  const res = await request(base, `/jobs/${encodeURIComponent(job)}/export/${format}`, token);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = res.headers.get("Content-Disposition")?.match(/filename="?([^";]+)"?/)?.[1] ?? `${job}_${format}`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function websocketUrl(base: string, job: string): string {
  const url = new URL(apiUrl(base, ""), location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = `/ws/jobs/${encodeURIComponent(job)}`;
  return url.href;
}
