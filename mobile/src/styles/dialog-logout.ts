import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const dialogLogoutStyles = StyleSheet.create({
    container: {
        backgroundColor: theme.colors.surface,
        paddingHorizontal: 12,
        paddingVertical: 16,
        gap: 4
    },

    actions: {
        justifyContent: "space-between",
        width: "100%",
        gap: 4,
    },

    button: {
        flex: 1,
        borderRadius: 8,
    },
});

export const logoutDialogIconSize = 48;

export const logoutDialogIconColor = theme.colors.onSurface
