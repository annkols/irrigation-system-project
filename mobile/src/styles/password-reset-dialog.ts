import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const passwordResetStyles = StyleSheet.create({

    container: {
        backgroundColor: theme.colors.surface,
        borderRadius: 16,
        paddingVertical: 8,
        justifyContent: "center"
    },

    keyboardContainer: {
        flex: 1,
    },

    title: {
        fontSize: 22,
        fontWeight: "700",
        color: theme.colors.onSurface,
        textAlign: "center"
    },

    content: {
        gap: 16,
    },

    description: {
        fontSize: 14,
        lineHeight: 21,
        color: theme.colors.onSurfaceVariant
    },

    input: {
        backgroundColor: theme.colors.surface
    },

    error: {
        fontSize: 13,
        lineHeight: 19,
        color: theme.colors.error
    },

    successContainer: {
        backgroundColor: "#E5F3E8",
        padding: 14,
        borderRadius: 8
    },

    successText: {
        fontSize: 14,
        lineHeight: 21,
        color: theme.colors.primary
    },

    actions: {
        gap: 8,
        paddingHorizontal: 24,
        paddingBottom: 16,
    },

    button: {
        flex: 1,
        borderRadius: 8,
    },
});