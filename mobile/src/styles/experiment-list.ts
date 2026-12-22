import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const experimentListStyles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: theme.colors.surface,
    },

    content: {
        paddingHorizontal: 16,
        paddingVertical: 24,
        gap: 12,
    },
})