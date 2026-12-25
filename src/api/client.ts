import { API_BASE_URL } from "../config";

export type FieldError = { field: string; message: string };

/** Any failed API call. `status` is the HTTP status, or 0 when no usable answer came back. */
export class ApiError extends Error {
  readonly status: number;
  /** What was wrong with the request, field by field. Only on some 400s. */
  readonly fields: FieldError[];

  constructor(status: number, message: string, fields: FieldError[] = []) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fields = fields;
  }
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError(0, error instanceof Error ? error.message : "Unknown error");
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  /** Leave out for public endpoints. Null means signed out, which fails without a request. */
  token?: string | null;
};

/** Sends one request to the API and returns its JSON. Throws an ApiError if anything goes wrong. */
export async function request<T>(path: string, { method = "GET", body, token }: RequestOptions = {}): Promise<T> {
  if (!API_BASE_URL) throw new ApiError(0, "VITE_API_BASE_URL isn't set");
  if (token === null) throw new ApiError(401, "Missing or invalid token");

  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Couldn't reach the server");
  }

  // Every answer is JSON. Anything else comes from something in between, such as a gateway.
  const json: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const { error, errors } = (json ?? {}) as { error?: string; errors?: FieldError[] };
    throw new ApiError(response.status, error ?? `The server answered with ${response.status}`, errors);
  }
  if (typeof json !== "object" || json === null) throw new ApiError(0, "The server's answer wasn't JSON");
  return json as T;
}

/** Sends a file to storage through a signed link. The link is the permission, so no token goes along. */
export async function putFile(uploadUrl: string, file: File): Promise<void> {
  let response: Response;
  try {
    // The type is part of the link's signature, so it has to be the one the link was asked for.
    response = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  } catch {
    throw new ApiError(0, "Couldn't reach the file storage");
  }
  // Storage's own statuses would mislead: its 403 means the link ran out, not that the visitor may not.
  if (!response.ok) throw new ApiError(500, `The file storage answered with ${response.status}`);
}
