
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { useRouter } from "expo-router";
import * as SecureStore from "expo-secure-store";
import * as Notifications from "expo-notifications";

import { useAuth } from "@/context/auth_context";
import { useNotifications } from "@/context/notif_context";
import { registerForPushNotifications } from "@/notifications/notifications";
import { registerPushDevice } from "@/api/notifications";

const TOKEN_KEY = "registered_expo_push_token";

export default function NotificationManager() {
    const router = useRouter();
    const { isAuthenticated } = useAuth();

    const {
        refreshUnread,
        refreshHistory,
        dismiss,
    } = useNotifications();

    const handledResponseId = useRef<string | null>(null);

    useEffect(() => {
        if (!isAuthenticated || Platform.OS === "web") {
            return;
        }

        let active = true;

        async function register() {
            try {
                const token = await registerForPushNotifications();

                if (!active || !token) {
                    return;
                }

                await registerPushDevice(
                    token,
                    Platform.OS as "ios" | "android"
                );

                await SecureStore.setItemAsync(
                    TOKEN_KEY,
                    token
                );

            } catch (error) {
                console.warn(
                    "Push registration failed:",
                    error
                );
            }
        }

        void register();

        return () => {
            active = false;
        };

    }, [isAuthenticated]);

    useEffect(() => {
        if (!isAuthenticated || Platform.OS === "web") {
            return;
        }

        const received =
            Notifications.addNotificationReceivedListener(() => {
                void refreshUnread();
                void refreshHistory();
            });

        const handleResponse = async (
            response: Notifications.NotificationResponse
        ) => {
            const responseId =
                response.notification.request.identifier;

            if (handledResponseId.current === responseId) {
                return;
            }

            handledResponseId.current = responseId;

            const data =
                response.notification.request.content.data;

            const notificationId = data?.notification_id;
            const type = data?.type;
            const experimentId = Number(data?.experiment_id);
            const potId = Number(data?.pot_id);

            if (typeof notificationId === "string") {
                try {
                    await dismiss(notificationId);
                } catch (error) {
                    console.warn(
                        "Could not mark push as read:",
                        error
                    );
                }
            }

            void refreshUnread();
            void refreshHistory();

            await Notifications.clearLastNotificationResponseAsync();

            if (
                type !== "collaborator_removed" &&
                Number.isSafeInteger(experimentId) &&
                experimentId > 0
            ) {
                router.push({
                    pathname: "/experiments/[id]",
                    params: {
                        id: String(experimentId),
                        ...(Number.isSafeInteger(potId) && potId > 0
                            ? { pot: String(potId) }
                            : {}),
                    },
                });

            } else {
                router.push("/experiments/notifications");
            }
        };

        const responseListener =
            Notifications.addNotificationResponseReceivedListener(
                (response) => {
                    void handleResponse(response);
                }
            );

        void Notifications.getLastNotificationResponseAsync()
            .then((response) => {
                if (response) {
                    void handleResponse(response);
                }
            });

        return () => {
            received.remove();
            responseListener.remove();
        };

    }, [
        isAuthenticated,
        dismiss,
        refreshUnread,
        refreshHistory,
        router,
    ]);

    return null;
}
