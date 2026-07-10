/**
 * The single door to the API.
 *
 * Cookies do the auth: every request is sent with credentials, and no token is
 * ever read, written or stored by JavaScript. The only thing this layer tracks
 * is the CSRF token, which the server puts in a readable cookie and we echo in
 * a header on mutations.
 *
 * A 401 triggers one refresh attempt; if that succeeds the original request is
 * replayed once. This keeps the 15 minute access token invisible to the user.
 */

const BASE = import.meta.env.VITE_API_URL ?? "";

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

const MUTATING = new Set(["POST", "PATCH", "PUT", "DELETE"]);

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Internal: prevents the refresh-and-retry loop from recursing. */
  _retried?: boolean;
}

let refreshing: Promise<boolean> | null = null;

async function doRefresh(): Promise<boolean> {
  // Collapse concurrent 401s into a single refresh call.
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await fetch(`${BASE}/api/auth/refresh`, {
          method: "POST",
          credentials: "include",
          headers: csrfHeader(),
        });
        return res.ok;
      } catch {
        return false;
      } finally {
        // Clear on the next tick so late awaiters still read this result.
        setTimeout(() => {
          refreshing = null;
        }, 0);
      }
    })();
  }
  return refreshing;
}

function csrfHeader(): Record<string, string> {
  const token = readCookie("csrfToken");
  return token ? { "X-CSRF-Token": token } : {};
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {};

  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (MUTATING.has(method)) Object.assign(headers, csrfHeader());

  const res = await fetch(`${BASE}${path}`, {
    method,
    credentials: "include",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 401 && !options._retried && !path.includes("/auth/")) {
    if (await doRefresh()) {
      return api<T>(path, { ...options, _retried: true });
    }
  }

  if (res.status === 204) return undefined as T;

  const isJson = res.headers.get("content-type")?.includes("application/json");
  const payload = isJson ? await res.json() : null;

  if (!res.ok) {
    const message =
      (payload && typeof payload.error === "string" && payload.error) || "Request failed";
    throw new ApiError(res.status, message, payload?.details);
  }

  return payload as T;
}

/** Primes the csrfToken cookie. Called once at startup. */
export async function ensureCsrf(): Promise<void> {
  await fetch(`${BASE}/api/auth/csrf`, { credentials: "include" });
}
