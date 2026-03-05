import type { LoginResponse, MeResponse, ModulesResponse } from "./types";

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init.headers ?? {})
    },
    ...init
  });

  const body = (await response.json()) as T;
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return body;
}

export function fetchMe(): Promise<MeResponse> {
  return request<MeResponse>("/api/auth/me");
}

export function login(username: string, password: string): Promise<LoginResponse> {
  return request<LoginResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password })
  });
}

export function logout(): Promise<{ success: boolean }> {
  return request<{ success: boolean }>("/api/auth/logout", { method: "POST" });
}

export function fetchModules(): Promise<ModulesResponse> {
  return request<ModulesResponse>("/api/modules");
}

export function fetchMovieHealth(): Promise<{ status: string; message: string }> {
  return request<{ status: string; message: string }>("/api/proxy/movie/health");
}
