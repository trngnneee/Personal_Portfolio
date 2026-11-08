/**
 * Thin client for portfolio-api's admin routes. It forwards the caller's own API key, so this
 * service holds no credentials: the API decides on every call whether the key is still valid.
 */

export class PortfolioApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  token: string;
  timeoutMs: number;
  fetch?: typeof fetch;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export function createApiClient({
  baseUrl,
  token,
  timeoutMs,
  fetch = globalThis.fetch,
}: ApiClientOptions) {
  const root = baseUrl.replace(/\/$/, "");

  async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${root}/api/v1/admin${path}`, {
        method,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "TimeoutError") {
        throw new PortfolioApiError(
          504,
          "api_timeout",
          `portfolio-api did not answer within ${Math.round(timeoutMs / 1000)}s. ` +
            "On Render's free plan it sleeps when idle and takes about a minute to wake up: retry shortly.",
        );
      }
      throw new PortfolioApiError(
        502,
        "api_unreachable",
        "portfolio-api is unreachable right now.",
      );
    }

    if (res.status === 204) return undefined as T;
    const data: unknown = await res.json().catch(() => null);
    if (res.ok) return data as T;

    const err = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)
      ?.error;
    if (res.status === 401) {
      throw new PortfolioApiError(
        401,
        "invalid_api_key",
        "The API key was rejected: it is invalid, expired or revoked. Create a new key in the admin " +
          "(System → API keys) and update the MCP client's Authorization header.",
      );
    }
    throw new PortfolioApiError(
      res.status,
      err?.code ?? "http_error",
      err?.message ?? res.statusText,
      err?.details,
    );
  }

  return {
    get: <T>(path: string) => request<T>("GET", path),
    post: <T>(path: string, body?: unknown) => request<T>("POST", path, body),
    put: <T>(path: string, body: unknown) => request<T>("PUT", path, body),
    patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
    delete: (path: string) => request<void>("DELETE", path),
    /** Fire-and-forget /healthz so a sleeping API starts waking before the first tool call. */
    warmUp(): void {
      fetch(`${root}/healthz`, { signal: AbortSignal.timeout(timeoutMs) }).catch(() => undefined);
    },
  };
}

export type PortfolioApi = ReturnType<typeof createApiClient>;
