import { getApiUrl } from "./config";
import { saveTokens } from "./auth";
import { ApiError } from "./access";

import { LoginResponse } from "@/types/loginResponse";

// POST z danymi do zalogowania i zapisanie tokenu sesji
export async function login(email: string, password: string) {

    let response: Response;
    
    try {
         response = await fetch(`${getApiUrl()}/auth/login/`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                email, password,
            }),
        });
    } catch {
        throw new ApiError("Network connection failed", 500)
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        throw new ApiError(data?.detail || "Login failed", response.status);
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

    await saveTokens(data.access, data.refresh);

    return data as LoginResponse;
}