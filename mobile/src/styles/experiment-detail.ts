  import { StyleSheet } from "react-native";
  import { theme } from "./theme";
  
  export const experimentDetailStyles = StyleSheet.create({  
    
    container: {
        flex: 1,
        backgroundColor: theme.colors.surface,
    },

    content: {
        paddingHorizontal: 16,
        paddingVertical: 24,
        gap: 12,
    },

    header: {
        fontSize: 40
    },

    potSelector: {
        flexDirection: "row",
        gap: 8,
        paddingVertical: 8,
    }
})