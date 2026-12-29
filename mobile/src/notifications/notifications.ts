import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications"
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";

export const TOKEN_KEY = "registered_expo_push_token";

Notifications.setNotificationHandler({
    handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
    }),
});

export async function registerForPushNotifications() {
    if (Platform.OS === "web") {
        return null;
    }

    if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("alerts", {
            name: "Plantstalker Alerts",
            importance: AndroidImportance.HIGH,
            sound: "default",
        });
    }

    if (!Device.isDevice) {
        return null;
    }

    const { status: existingStatus } =
        await Notifications.getPermissionsAsync();

    let finalStatus = existingStatus;

    if (existingStatus !== "granted") {
        const { status } =
            await Notifications.requestPermissionsAsync();

        finalStatus = status;
    }

    if (finalStatus !== "granted") {
        return null;
    }

    const projectId =
        Constants.expoConfig?.extra?.eas?.projectId ??
        Constants.easConfig?.projectId;

    if (!projectId) {
        return null;
    }

    const token = await Notifications.getExpoPushTokenAsync({
        projectId,
    });


    return token.data;
}