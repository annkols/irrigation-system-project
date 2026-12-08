import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const experimentCardStyles = StyleSheet.create({
    container: {
        backgroundColor: theme.colors.surface,
        paddingHorizontal: 24
    },

    card: {
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.outlineVariant,
        borderRadius: 20,
    },

    content: {
        padding: 20,
    },

    title: {
        fontSize: 18,
        lineHeight: 24,
        fontWeight: "900",
        color: theme.colors.onSurface,
    },

    lastMeasurement: {
        marginTop: 12,
        fontSize: 12,
        fontWeight: "900",
        color: theme.colors.onSurfaceVariant,
    },

    progressRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        marginTop: 6,
    },

    progressContainer: {
        flex: 1,
        minWidth: 0,
    },

    progressBar: {
        height: 10,
        borderRadius: 5,
        backgroundColor: "#C5C5C5",
        overflow: "hidden",
    },

    percentage: {
        fontSize: 14,
        fontWeight: "700",
        color: theme.colors.onSurface,
    },
});
