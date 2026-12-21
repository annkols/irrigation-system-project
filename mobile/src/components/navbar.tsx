import { Alert, Image, Pressable, View } from "react-native";
import { useRouter, usePathname } from "expo-router";
import { Appbar, Text, Dialog, Portal, Button, Badge } from "react-native-paper";

import { useNotifications } from "@/context/notif_context";
import { useAuth } from "@/context/auth_context";
import { theme } from "@/styles/theme";
import { navbarStyles } from "@/styles/navbar";
import { useState } from "react";
import { globalStyles } from "@/styles/global-styles";
import { dialogLogoutStyles, logoutDialogIconSize, logoutDialogIconColor } from "@/styles/dialog-logout";

export default function Navbar() {
    const router = useRouter();
    const pathname = usePathname();
    const { signOut } = useAuth();

    const logoSource = require("../../assets/images/logo-color.png");
    const nameSource = require("../../assets/images/name-color.png");
    
    const [logoutVisible, setLogoutVisible] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);

    const { unread } = useNotifications();
    
    async function handleLogout() {
        setLoggingOut(true);

        try {
            await signOut();
            setLogoutVisible(false);
        } catch {
            Alert.alert("Błąd", "Nie udało się wylogować.");
        } finally {
            setLoggingOut(false);
        }
    }

    return (
        <>
            <Appbar.Header
                mode="small"
                style={navbarStyles.container}
            >
                <Pressable
                    style={navbarStyles.logo}
                    onPress={() => router.replace("/experiments")}
                    accessibilityRole="button"
                    accessibilityLabel="Moje eksperymenty"
                >
                    <Image
                        source={logoSource}
                        style={navbarStyles.logoImage}
                    />

                    <Image
                        source={nameSource}
                        style={navbarStyles.nameImage}
                    />
                </Pressable>

                <View style={navbarStyles.notificationButton}>
                    <Appbar.Action
                        icon="bell-outline"
                        color={theme.colors.onSurface}
                        onPress={() => {
                            if (pathname !== "/experiments/notifications") {
                                router.navigate("/experiments/notifications");
                            }
                        }}
                        accessibilityLabel="Powiadomienia"
                    />

                    {unread.length > 0 && (
                        <View
                            pointerEvents="none"
                            style={navbarStyles.notificationBadge}
                        >
                            <Badge size={18}>
                                {unread.length > 99
                                    ? "99+"
                                    : unread.length}
                            </Badge>
                        </View>
                    )}
                </View>

                <Appbar.Action
                    icon="logout"
                    color={theme.colors.onSurface}
                    onPress={() => setLogoutVisible(true)}
                    accessibilityLabel="Wyloguj"
                />
            </Appbar.Header>

            <Portal>
                <Dialog
                    visible={logoutVisible}
                    onDismiss={() => setLogoutVisible(false)}
                    style={dialogLogoutStyles.container}
                >
                    <Dialog.Icon icon="logout" size={logoutDialogIconSize} color={logoutDialogIconColor}></Dialog.Icon>

                    <Dialog.Title style={[globalStyles.loginTitle, globalStyles.centerText]}>
                        Czy na pewno chcesz się wylogować?
                    </Dialog.Title>
                    
                    <Dialog.Content>
                        <Text style={[globalStyles.tertiaryText, globalStyles.centerText]}>
                            Nie będzie możliwe otrzymywanie powiadomień do czasu ponownego zalogowania.
                        </Text>
                    </Dialog.Content>

                    <Dialog.Actions style={dialogLogoutStyles.actions}>
                        <Button
                            onPress={() => setLogoutVisible(false)}
                            disabled={loggingOut}
                            style={dialogLogoutStyles.button}
                            buttonColor={theme.colors.secondaryButton}
                            textColor={theme.colors.onSecondaryButton}
                        >
                            Anuluj
                        </Button>

                        <Button
                            onPress={handleLogout}
                            loading={loggingOut}
                            disabled={loggingOut}
                            style={dialogLogoutStyles.button}
                            buttonColor={theme.colors.primaryButton}
                            textColor={theme.colors.onPrimaryButton}
                        >
                            Wyloguj się
                        </Button>
                    </Dialog.Actions>
                </Dialog>
            </Portal>
        </>
    );
}