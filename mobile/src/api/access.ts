
import * as SecureStore from "expo-secure-store";

import {
    expireSession,
    refreshAccessToken,
} from "./auth";

const API_URL = process.env.EXPO_PUBLIC_API_URL;

export async function apiRequest(
    endpoint: string,
    options: RequestInit = {}
): Promise<Response> {

    if (!API_URL) {
        throw new Error("Configure EXPO_PUBLIC_API_URL");
    }

    const token = await SecureStore.getItemAsync("access_token");

    if (!token) {
        await expireSession();
        throw new Error("Zaloguj się.");
    }

    async function sendRequest(accessToken: string) {
        const headers = new Headers(options.headers);

        headers.set("Authorization", `Bearer ${accessToken}`);

        return fetch(`${API_URL}${endpoint}`, {
            ...options,
            headers,
        });
    }

    let response = await sendRequest(token);

    // Access token expired
    if (response.status === 401) {

        // Another request may have already refreshed the token
        const currentToken = await SecureStore.getItemAsync(
            "access_token"
        );

        const newToken =
            currentToken && currentToken !== token
                ? currentToken
                : await refreshAccessToken();

        response = await sendRequest(newToken);

        if (response.status === 401) {
            await expireSession();
            throw new Error("Session expired");
        }
    }

    if (!response.ok) {
        throw new Error(`Request failed: ${response.status}`);
    }

    return response;
}

export async function apiGet<T>(
    endpoint: string
): Promise<T> {
    const response = await apiRequest(endpoint, {
        method: "GET",
    });

    return await response.json() as T;
}
