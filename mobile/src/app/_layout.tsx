
import { ActivityIndicator, View } from "react-native";
import { Stack } from "expo-router";
import { PaperProvider } from "react-native-paper";

import { AuthProvider, useAuth } from "@/context/auth_context";
import { NotificationProvider } from "@/context/notif_context";

import { theme } from "@/styles/theme";
import { globalStyles } from "@/styles/global-styles";
import NotificationManager from "@/components/notification_manager";

import { GestureHandlerRootView } from "react-native-gesture-handler";


function RootNavigator() {
    const { isAuthenticated, loading } = useAuth();

    if (loading) {
        return (
            <View style={globalStyles.container}>
                <ActivityIndicator size="large" />
            </View>
        );
    }

    return (
        <Stack>
            <Stack.Protected guard={!isAuthenticated}>
                <Stack.Screen
                    name="index"
                    options={{ headerShown: false }}
                />
            </Stack.Protected>

            <Stack.Protected guard={isAuthenticated}>
                <Stack.Screen
                    name="experiments"
                    options={{ headerShown: false }}
                />
            </Stack.Protected>
        </Stack>
    );
}

export default function RootLayout() {
    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <PaperProvider theme={theme}>
                <AuthProvider>
                    <NotificationProvider>
                        <RootNavigator />
                        <NotificationManager />
                    </NotificationProvider>
                </AuthProvider>
            </PaperProvider>
        </GestureHandlerRootView>
    );
}
