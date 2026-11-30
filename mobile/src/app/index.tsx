
import { useState } from "react";
import {
    View,
    Text,
    TextInput,
    Pressable,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    Image } from "react-native";
import { Button } from "react-native-paper";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/auth_context";
import { loginScreenStyles } from "@/styles/login-screen";
import { theme } from "@/styles/theme";
import { globalStyles } from "@/styles/global-styles";

const logoSource = require("../../assets/images/logo-color.png");
const nameSource = require("../../assets/images/name-color.png");

export default function Index() {

    const { signIn } = useAuth();
    const router = useRouter()

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);


    async function handleLogin() {
        setError("");
        setLoading(true);

        try {
            await signIn(email.trim(), password);
        } catch (error) {
            setError(
                "Nie udało się zweryfikować użytkownika. Sprawdź e-mail i hasło, a następnie spróbuj ponownie."
            );
        } finally {
            setLoading(false);
        }
    }


    return (
        <KeyboardAvoidingView
            style={loginScreenStyles.container}
            behavior={Platform.OS === "android" ? "padding" : undefined}
        >
            <ScrollView
                contentContainerStyle={loginScreenStyles.content}
                keyboardShouldPersistTaps="handled"
            >
                <Pressable
                    onPress={() => router.replace("/")}
                    accessibilityRole="button"
                    accessibilityLabel="Plantstalker"
                    style={loginScreenStyles.logo}
                >
                    <Image
                        source={logoSource}
                        style={loginScreenStyles.logoImage}
                    />

                    <Image
                        source={nameSource}
                        style={loginScreenStyles.nameImage}
                    />
                </Pressable>

                <View style={loginScreenStyles.form}>
                    <Text style={globalStyles.loginTitle}>
                        Logowanie
                        </Text>
                    <View style={loginScreenStyles.input}>
                        <TextInput
                            placeholder="Email"
                            value={email}
                            onChangeText={setEmail}
                            autoCapitalize="none"
                            keyboardType="email-address"
                            autoComplete="email"
                            style={[loginScreenStyles.inputField, error ? loginScreenStyles.inputFieldError : null]}
                        />

                        <TextInput
                            placeholder="Password"
                            value={password}
                            onChangeText={setPassword}
                            secureTextEntry
                            autoComplete="current-password"
                            style={[loginScreenStyles.inputField, error ? loginScreenStyles.inputFieldError : null]}
                            
                        />
                    </View>

                    {error ? (
                        <View style={loginScreenStyles.errorContainer}>
                            <Text style={loginScreenStyles.errorText}>
                                {error}
                            </Text>
                        </View>
                    ) : null}
                    <Text style={globalStyles.secondaryText}>Nie pamiętasz hasła?</Text>

                    <View style={loginScreenStyles.buttonView}>
                        <Button
                            mode="contained"
                            style={[globalStyles.button, loginScreenStyles.buttonView]}
                            buttonColor={theme.colors.primary}
                            textColor={theme.colors.onPrimary}
                            loading={loading}
                            disabled={loading}
                            onPress={handleLogin}
                        >
                            {loading ? "Logowanie..." : "Zaloguj się"}
                        </Button>
                    </View>


                    <Text style={[globalStyles.tertiaryText, globalStyles.centerText]} >© Katedra Agronomii · Uniwersytet Przyrodniczy w Poznaniu</Text>
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}