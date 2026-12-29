
import * as SecureStore from "expo-secure-store";
import { getApiUrl } from "./config";

import { expireSession, refreshAccessToken } from "./auth";

import { requestTimeout } from "./request_timer";

export async function apiRequest(endpoint: string, options: RequestInit = {}): Promise<Response> {

    const token = await SecureStore.getItemAsync("access_token");

    if (!token) {
        await expireSession();
        throw new Error("Zaloguj się.");
    }

    async function sendRequest(accessToken: string) {
        const headers = new Headers(options.headers);

        headers.set("Authorization", `Bearer ${accessToken}`);

        try {
            return await requestTimeout(`${getApiUrl()}${endpoint}`, {
                ...options,
                headers,
            });
        }
        catch {
            throw new ApiError("Nie udało połączyć się z serwerem", 500)

        }
    }

    let response = await sendRequest(token);

    if (response.status === 401) {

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
        throw new ApiError(`Request failed: ${response.status}`, response.status);
    }

    return response;
}

export async function apiGet<T>(endpoint: string): Promise<T> {
    const response = await apiRequest(endpoint, {
        method: "GET"
    });

    return await response.json() as T;
}

export class ApiError extends Error {
    constructor(message: string, public readonly status: number) {
        super(message);
        this.name = "ApiError";
    }
}
