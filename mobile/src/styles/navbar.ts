import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const navbarStyles = StyleSheet.create({
    container: {
        backgroundColor: theme.colors.surface,
        paddingHorizontal: 12,
        justifyContent: "space-between",
    },

    logo: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        minWidth: 0,
    },

    logoImage: {
        width: 48,
        height: 48,
        resizeMode: "contain",
    },

    nameImage: {
        width: 124,
        height: 48,
        resizeMode: "contain",
    },

    notificationButton: {
        position: "relative",
    },

    notificationBadge: {
        position: "absolute",
        right: 0,
        top: 0,
    }
});
