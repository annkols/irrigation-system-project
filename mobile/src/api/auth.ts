
import * as SecureStore from "expo-secure-store";

const API_URL = process.env.EXPO_PUBLIC_API_URL;

let refreshPromise: Promise<string> | null = null;
let sessionExpiredHandler: (() => void) | null = null;

export function setSessionExpiredHandler(
    handler: (() => void) | null
) {
    sessionExpiredHandler = handler;
}

export async function clearTokens() {
    await SecureStore.deleteItemAsync("access_token");
    await SecureStore.deleteItemAsync("refresh_token");
}

export async function expireSession() {
    await clearTokens();
    sessionExpiredHandler?.();
}

async function performRefresh(): Promise<string> {
    const refresh = await SecureStore.getItemAsync("refresh_token");

    if (!refresh) {
        await expireSession();
        throw new Error("Session expired");
    }

    if (!API_URL) {
        throw new Error("Configure EXPO_PUBLIC_API_URL");
    }

    const response = await fetch(`${API_URL}/auth/token/refresh/`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ refresh }),
    });

    if (response.status === 401) {
        await expireSession();
        throw new Error("Session expired");
    }

    if (!response.ok) {
        throw new Error(`Token refresh failed: ${response.status}`);
    }

    const data = await response.json();

    if (typeof data.access !== "string") {
        throw new Error("Invalid refresh response");
    }

    await SecureStore.setItemAsync("access_token", data.access);

    // For backends with refresh-token rotation enabled
    if (typeof data.refresh === "string") {
        await SecureStore.setItemAsync("refresh_token", data.refresh);
    }

    return data.access;
}

export function refreshAccessToken(): Promise<string> {
    if (!refreshPromise) {
        refreshPromise = performRefresh().finally(() => {
            refreshPromise = null;
        });
    }

    return refreshPromise;
}
