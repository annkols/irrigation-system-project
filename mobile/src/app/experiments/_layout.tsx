import { View } from "react-native";
import { Stack } from "expo-router";

import Navbar from "@/components/navbar";

export default function ExperimentsLayout() {
    return (
        <Stack
            screenOptions={{
                headerShown: true,
                header: () => <Navbar />,
        }}
        >
            <Stack.Screen name="index" />
            <Stack.Screen name="[id]" />
            <Stack.Screen name="notifications" />
        </Stack>
    );
}