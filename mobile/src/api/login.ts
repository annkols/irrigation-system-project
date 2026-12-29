import { getApiUrl } from "./config";
import { saveTokens } from "./auth";
import { ApiError } from "./access";

import { LoginResponse } from "@/types/loginResponse";

import { requestTimeout } from "./request_timer";

// POST z danymi do zalogowania i zapisanie tokenu sesji
export async function login(email: string, password: string) {

    const url = `${getApiUrl()}/auth/login/`;

    let response: Response;

    try {
        response = await requestTimeout(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                email, password,
            }),
        });
    } catch (error) {
        throw new ApiError("Nie udało połączyć się z serwerem.", 0);
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        throw new ApiError(data?.detail || "Logowanie się nie powiodło", response.status);
    }

    if (
        typeof data?.access !== "string" ||
        typeof data?.refresh !== "string"
    ) {
        throw new ApiError(
            "Nieprawidłowa odpowiedź serwera.",
            response.status
        );
    }

    try {
        await saveTokens(data.access, data.refresh);

    } catch (error) {

        throw error;
    }

    return data as LoginResponse;
}