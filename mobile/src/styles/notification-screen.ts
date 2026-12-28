import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const notificationStyles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: theme.colors.surface,
    },
    content: {
        flex: 1,
    },

    scrollList: {
        flex: 1,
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
        paddingBottom: 32,
        flexGrow: 1,
    },
    card: {
        backgroundColor: theme.colors.surface,
        borderRadius: 0,
        borderWidth: 0,
        elevation: 0,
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
        backgroundColor: theme.colors.error,
        width: 90,
        alignSelf: "stretch",
        justifyContent: "center",
        alignItems: "center",
    },

    swipeActionText: {
        color: theme.colors.onPrimary,
        fontSize: 12,
        fontWeight: "600",
    },

    swipeContainer: {
        marginBottom: 12,
        borderRadius: 12,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: theme.colors.outline,
        backgroundColor: theme.colors.surface,
    },
});
