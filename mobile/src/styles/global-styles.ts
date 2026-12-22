import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const globalStyles = StyleSheet.create({

    container: {
        flex: 1,
        justifyContent: "center",
        alignItems: "center",
    },

    button: {
        borderRadius: 8,
        width: "50%"
    },

    loginTitle: {
        fontSize: 24,
        lineHeight: 28,
        fontWeight: "500",
        color: theme.colors.onSurface,
        marginBottom: 8,
    },

    title: {
        fontSize: 20,
        lineHeight: 24,
        fontWeight: "800",
        color: theme.colors.onSurface,
        marginBottom: 8,
    },

    secondaryText: {
        fontSize: 14,
        lineHeight: 18,
        fontWeight: "400",
        color: theme.colors.primary,
        marginBottom: 8
    },

    tertiaryText: {
        fontSize: 12,
        lineHeight: 14,
        fontWeight: "400",
        color: theme.colors.onSurface,
        marginBottom: 4,
    },

    centerText: {
        textAlign: "center",
    },

})