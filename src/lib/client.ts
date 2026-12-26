"use client";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** fetch a las rutas /api con JSON (o con un archivo, si el cuerpo es FormData). Si la sesión venció, vuelve al inicio de sesión. */
export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const isForm = init?.body instanceof FormData;
  const response = await fetch(url, {
    method: init?.method ?? (init?.body !== undefined ? "POST" : "GET"),
    // Con FormData el navegador pone el tipo de contenido.
    headers: init?.body !== undefined && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: isForm ? (init.body as FormData) : init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (response.status === 401 && !url.startsWith("/api/auth/")) {
    window.location.href = "/login";
    throw new ApiError(401, "Sesión vencida.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, (data as { error?: string }).error ?? "Algo salió mal.");
  return data as T;
}
