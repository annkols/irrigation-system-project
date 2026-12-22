import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const experimentDetailCardStyles = StyleSheet.create({

    card: {
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.outlineVariant,
        borderRadius: 20,
    },

    content: {
        gap: 20,
        padding: 30,
        
    },

    row: {
        flexDirection: "row",
        alignItems: "center",
        gap: 16,
    },

    icon: {
        width: 32,
        alignItems: "center",
        justifyContent: "center",
    },

    information: {
        flex: 1,
        gap: 2,
    },

    name: {
        fontSize: 16,
        fontWeight: "700",
        color: theme.colors.onSurface,
    },

    date: {
        fontSize: 11,
        fontWeight: "600",
        color: theme.colors.onSurfaceVariant,
    },

    value: {
        fontSize: 22,
        fontWeight: "700",
        color: theme.colors.onSurface,
    },
});
