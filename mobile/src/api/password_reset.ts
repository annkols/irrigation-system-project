import { getApiUrl } from "./config";
import { ApiError } from "./access";

import { requestTimeout } from "./request_timer";

export async function requestPasswordReset(
    email: string
): Promise<void> {

    let response: Response;

    try {
        response = await requestTimeout(
            `${getApiUrl()}/auth/password-reset/`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    email: email.trim(),
                    language: "pl",
                }),
            }
        );
    } catch {
        throw new ApiError(
            "Nie udało się połączyć z serwerem.",
            500
        );
    }

    if (!response.ok) {
        throw new ApiError(
            "Nie udało się wysłać linku do zmiany hasła.",
            response.status
        );
    }
}