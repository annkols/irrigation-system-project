
import { apiGet, apiRequest } from "./access";
import type { PlantNotification } from "@/types/notifications";

//bazowa funkcja do wysyłania wybranego requestu POST/GET do backendu
async function authorizedRequest(path: string, method: "POST" | "DELETE", body: object) {
    
    await apiRequest(path, {
        method,
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
}

//nowe powiadomienia
export const getNotifications = () =>
    apiGet<PlantNotification[]>("/notifications/");

//historia powiadomień
export const getNotificationHistory = () =>
    apiGet<PlantNotification[]>("/notifications/history/");

//oznacz powiadomienie jako przeczytane
export const dismissNotification = (id: string) =>
    authorizedRequest(
        "/notifications/dismiss/",
        "POST",
        { notification_id: id }
    );

//rejestracja nowego urządzenia do bazy
export const registerPushDevice = (token: string, platform: "android" | "ios") =>
    authorizedRequest(
        "/notifications/devices/",
        "POST",
        { token, platform }
    );

//wyrejestrowanie urządzenia z bazy
export const unregisterPushDevice = (token: string) =>
    authorizedRequest(
        "/notifications/devices/",
        "DELETE",
        { token }
    );
