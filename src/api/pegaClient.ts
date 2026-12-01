import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

const BASE_URL = "https://s4fxh1db.pegace.net/prweb";
const TOKEN_ENDPOINT = `${BASE_URL}/PRRestService/oauth2/v1/token`;
const CLIENT_ID = "94550367931974507080";

const KEYS = {
  ACCESS_TOKEN: "pega_access_token",
  REFRESH_TOKEN: "pega_refresh_token",
};

const memoryStorage = new Map<string, string>();
const isWeb = Platform.OS === "web";

function hasLocalStorage(): boolean {
  return isWeb && typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

async function setItem(key: string, value: string): Promise<void> {
  memoryStorage.set(key, value);
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota / private mode errors; memoryStorage still holds it
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string): Promise<string | null> {
  if (memoryStorage.has(key)) {
    return memoryStorage.get(key) ?? null;
  }
  if (hasLocalStorage()) {
    try {
      const val = window.localStorage.getItem(key);
      if (val) memoryStorage.set(key, val);
      return val;
    } catch {
      return null;
    }
  }
  const val = await SecureStore.getItemAsync(key);
  if (val) memoryStorage.set(key, val);
  return val;
}

async function deleteItem(key: string): Promise<void> {
  memoryStorage.delete(key);
  if (hasLocalStorage()) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function saveTokens(accessToken: string, refreshToken?: string | null) {
  await setItem(KEYS.ACCESS_TOKEN, accessToken);
  if (refreshToken) {
    await setItem(KEYS.REFRESH_TOKEN, refreshToken);
  }
}

export async function getAccessToken(): Promise<string | null> {
  return getItem(KEYS.ACCESS_TOKEN);
}

export async function clearTokens() {
  await deleteItem(KEYS.ACCESS_TOKEN);
  await deleteItem(KEYS.REFRESH_TOKEN);
}

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = await getItem(KEYS.REFRESH_TOKEN);
  if (!refreshToken) return null;

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: CLIENT_ID,
    refresh_token: refreshToken,
  }).toString();

  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    await clearTokens();
    return null;
  }

  const data = await res.json();
  await saveTokens(data.access_token, data.refresh_token);
  return data.access_token;
}

export async function pegaFetch(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  let token = await getAccessToken();
  const headers = new Headers(init.headers);

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const url = path.startsWith("http") ? path : `${BASE_URL}${path}`;
  const response = await fetch(url, { ...init, headers });

  if (response.status === 401 && retry) {
    token = await refreshAccessToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
      return fetch(url, { ...init, headers });
    }
  }

  return response;
}