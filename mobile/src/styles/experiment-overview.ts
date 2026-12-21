import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const experimentOverviewStyles = StyleSheet.create({
    container: {
        gap: 16,
        flex: 1,
        backgroundColor: theme.colors.surface,
    },

    content: {
        paddingHorizontal: 16,
        paddingVertical: 24,
        gap: 12,
    },

    header: {
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
    },

    backButton: {
        width: 40,
        height: 40,

        alignItems: "center",
        justifyContent: "center",

        padding: 0,
        margin: 0,

        borderWidth: 1,
        borderRadius: 12,
        borderColor: theme.colors.outlineVariant,
    },

    title: {
        flex: 1,
        fontSize: 18,
        lineHeight: 24,
        fontWeight: "700",
        color: theme.colors.onSurface,
    },

    progressRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
    },

    progressContainer: {
        flex: 1,
        minWidth: 0,
    },

    progressBar: {
        height: 8,
        borderRadius: 8,
        backgroundColor: "#C5C5C5",
    },

    progressText: {
        fontSize: 12,
        fontWeight: "700",
        color: theme.colors.onSurface,
    },

    card: {
        backgroundColor: theme.colors.surface,
        borderColor: theme.colors.outlineVariant,
        borderRadius: 20,
    },

    cardContent: {
        paddingHorizontal: 0,
        paddingVertical: 0,
    },

    section: {
        padding: 14,
        gap: 12,
    },

    label: {
        fontSize: 12,
        fontWeight: "700",
        color: theme.colors.onSurfaceVariant,
    },

    plantName: {
        fontSize: 14,
        color: theme.colors.onSurface,
    },

    collaborators: {
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 6,
    },

    chip: {
        borderWidth: 1,
        borderColor: theme.colors.primary,
        borderRadius: 20,
        paddingHorizontal: 10,
        paddingVertical: 4,
        maxWidth: "100%",
    },

    chipText: {
        color: theme.colors.primary,
        fontSize: 11,
        fontWeight: "600",
    },
})