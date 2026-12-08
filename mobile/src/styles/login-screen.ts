import { StyleSheet } from "react-native";
import { theme } from "./theme";

export const loginScreenStyles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: theme.colors.surface,
    },

    content: {
        flexGrow: 1,
        paddingHorizontal: 16,
        paddingVertical: 88,
        gap: 48,
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-start"
    },

    inputField: {
        borderColor: theme.colors.outlineVariant,
        borderRadius: 8,
        borderWidth: 1,
        paddingHorizontal: 20,
        paddingVertical: 12,
        fontSize: 14,
    },

    inputFieldError: {
        borderColor: "#D14343",
        borderWidth: 1,
    },

    errorContainer: {
        width: "100%",
        backgroundColor: "#F9DEDC",
        borderRadius: 6,
        paddingHorizontal: 14,
        paddingVertical: 16,
    },

    errorText: {
        color: "#932923",
        fontSize: 14,
        lineHeight: 21,
        textAlign: "left",
    },

    input: {
        width: "100%",
        maxWidth: 400,
        gap: 12
    },

    form: {
        width: "100%",
        maxWidth: 400,
        gap: 12,
        alignItems: "center",
        paddingHorizontal: 16,
    },

    logo: {
        width: "100%",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        gap: 2,
    },

    logoImage: {
        height: 80,
        resizeMode: "contain",
    },

    nameImage: {
        height: 48,
        flexShrink: 1,
        resizeMode: "contain",
    },

    buttonView: {
        width: "100%",
    }
})