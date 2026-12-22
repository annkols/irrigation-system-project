import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const notificationStyles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: theme.colors.surface,
    },
    header: {
        padding: 16,
        gap: 8,
    },
    heading: {
        color: theme.colors.onSurface,
        fontWeight: "700",
    },
    tabs: {
        flexDirection: "row",
        gap: 10,
        paddingVertical: 16,
    },
    tab: {
        flex: 1,
        borderRadius: 10,
        padding: 12,
        alignItems: "center",
        backgroundColor: "#E8E8E8",
    },
    activeTab: {
        backgroundColor: theme.colors.primary,
    },
    activeText: {
        color: theme.colors.onPrimary,
        fontWeight: "700",
    },
    inactiveText: {
        color: theme.colors.onSurface,
    },
    list: {
        padding: 16,
        paddingBottom: 32,
        flexGrow: 1,
    },
    card: {
        marginBottom: 12,
        backgroundColor: theme.colors.surface,
    },
    cardContent: {
        gap: 8,
    },
    titleRow: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
    },
    notificationTitle: {
        flexShrink: 1,
        color: theme.colors.onSurface,
        fontWeight: "700",
    },
    newLabel: {
        color: theme.colors.primary,
        fontWeight: "700",
        fontSize: 11,
    },
    message: {
        color: theme.colors.onSurface,
        lineHeight: 20,
    },
    date: {
        color: theme.colors.onSurfaceVariant,
        fontSize: 12,
    },
    error: {
        paddingHorizontal: 16,
        color: theme.colors.error,
    },
    empty: {
        color: theme.colors.onSurfaceVariant,
        textAlign: "center",
        marginTop: 32,
    },

    experimentName: {
    fontWeight: "700",
    },
    
    swipeAction: {
        backgroundColor: theme.colors.primary,
        width: 90,
        borderRadius: 12,
        justifyContent: "center",
        alignItems: "center",
        marginLeft: 8,
        gap: 4,
    },

    swipeActionText: {
        color: theme.colors.onPrimary,
        fontSize: 12,
        fontWeight: "600",
    },

    swipeContainer: {
        marginBottom: 8,
        borderRadius: 12,
        overflow: "hidden",
    },
});
