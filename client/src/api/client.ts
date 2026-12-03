/** An error returned by the SubTrack API, with a message we can show to the user. */
export class ApiError extends Error {
  status: number;
  code: string;
  fields: Record<string, string>;
  data: Record<string, unknown>;

  constructor(status: number, body: { code?: string; message?: string; fields?: Record<string, string> } & Record<string, unknown>) {
    super(body.message ?? "Something went wrong.");
    this.status = status;
    this.code = body.code ?? "UNKNOWN";
    this.fields = body.fields ?? {};
    this.data = body;
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Calls the API. The login cookie is sent automatically. Throws ApiError on any error response. */
export async function api<T>(path: string, options: { method?: Method; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      credentials: "include",
      // the custom header proves the request comes from our own page (CSRF protection on the server)
      headers: options.body !== undefined ? { "Content-Type": "application/json", "X-Requested-With": "subtrack" } : { "X-Requested-With": "subtrack" },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, { code: "NETWORK", message: "Cannot reach the server. Check that it is running." });
  }
  const text = await res.text();
  let json: { error?: Record<string, unknown> } & Record<string, unknown> = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    // not JSON: the answer did not come from our API
  }
  if (!res.ok) {
    if (!json.error) {
      // Empty or non-JSON error (e.g. 502 from the Vite proxy): the API server is not running or crashed.
      throw new ApiError(res.status, {
        code: "NO_API",
        message: `The API server is not responding (HTTP ${res.status}). Check the terminal running "npm run dev" for errors.`,
      });
    }
    throw new ApiError(res.status, json.error);
  }
  return json as T;
}

/** Builds a query string, leaving out empty values. */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "");
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, String(v)]))}` : "";
}
