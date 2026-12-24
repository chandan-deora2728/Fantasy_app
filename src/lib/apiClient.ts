import { auth } from './firebase';

// In-memory session token for email/password login (never stored in localStorage/sessionStorage)
let memoryToken: string | null = null;

export function setSessionToken(token: string | null) {
  memoryToken = token;
}

export function getMemoryToken(): string | null {
  return memoryToken;
}

export async function getActiveBearerToken(): Promise<string | null> {
  if (memoryToken) return memoryToken;
  try {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (user) {
      return await user.getIdToken();
    }
  } catch {
    return null;
  }
  return null;
}

export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await getActiveBearerToken();
  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!res.ok) {
    const message =
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}
