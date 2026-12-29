const REQUEST_TIMEOUT_MS = 15_000;

export async function requestTimeout(url: string,options: RequestInit = {}): Promise<Response> {

    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        REQUEST_TIMEOUT_MS
    );

    try {
        return await fetch(url, {
            ...options,
            signal: controller.signal,
        });

    } finally {
        clearTimeout(timeout);
    }
}