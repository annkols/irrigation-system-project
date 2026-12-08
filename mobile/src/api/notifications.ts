
import { apiGet, apiRequest } from "./access";
import type { PlantNotification } from "@/types/notifications";

async function authorizedRequest(
    path: string,
    method: "POST" | "DELETE",
    body: object
) {
    await apiRequest(path, {
        method,
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
    });
}

export const getNotifications = () =>
    apiGet<PlantNotification[]>("/notifications/");

export const getNotificationHistory = () =>
    apiGet<PlantNotification[]>("/notifications/history/");

export const dismissNotification = (id: string) =>
    authorizedRequest(
        "/notifications/dismiss/",
        "POST",
        { notification_id: id }
    );

export const registerPushDevice = (
    token: string,
    platform: "ios" | "android"
) =>
    authorizedRequest(
        "/notifications/devices/",
        "POST",
        { token, platform }
    );

export const unregisterPushDevice = (token: string) =>
    authorizedRequest(
        "/notifications/devices/",
        "DELETE",
        { token }
    );
