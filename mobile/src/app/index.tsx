
import { useState } from "react";
import { View, Text, Pressable, KeyboardAvoidingView, Platform, ScrollView, Image } from "react-native";
import { Button, TextInput} from "react-native-paper";

import { useRouter } from "expo-router";

import { ApiError } from "@/api/access";

import { useAuth } from "@/context/auth_context";


import { loginScreenStyles } from "@/styles/login-screen";
import { theme } from "@/styles/theme";
import { globalStyles } from "@/styles/global-styles";

import PasswordResetDialog from "@/components/password_reset_popup";

const logoSource = require("../../assets/images/logo-color.png");
const nameSource = require("../../assets/images/name-color.png");

export default function Index() {

    const { signIn } = useAuth();
    const router = useRouter()

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [passwordResetVisible, setPasswordResetVisible] =useState(false);
    
    async function handleLogin() {
        if (loading) return;

        const normalizedEmail = email.trim();

        setError("");

        if (!normalizedEmail || !password) {
            setError("Uzupełnij adres e-mail i hasło.");
            return;
        }

        setLoading(true);
        
        try {
            await signIn(normalizedEmail, password);
        } catch (error) {

        if (error instanceof ApiError) {

            if (error.status === 0) {
                setError(
                    "Nie udało się połączyć z serwerem."
                );

            } else if (error.status >= 500) {
                setError(
                    "Wystąpił błąd serwera. Spróbuj ponownie później."
                );

            } else if (error.status === 429) {
                setError(
                    "Zbyt wiele prób logowania. Spróbuj ponownie później."
                );

            } else if (
                error.message ===
                "Account is waiting for administrator approval."
            ) {
                setError(
                    "Konto oczekuje na aktywację przez administratora."
                );

            } else if (
                error.status === 401 ||
                error.message === "Invalid email or password."
            ) {
                setError(
                    "Nieprawidłowy adres e-mail lub hasło."
                );

            } else if (error.status === 400) {
                setError(
                    "Sprawdź poprawność wprowadzonych danych."
                );

            } else {
                setError("Nie udało się zalogować.");
            }

            } else {
                setError("Nie udało się zalogować.");
            }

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
                            mode="outlined"
                            label="Email"
                            value={email}
                            onChangeText={setEmail}
                            editable={!loading}
                            autoCapitalize="none"
                            keyboardType="email-address"
                            autoComplete="email"
                            style={loginScreenStyles.inputField}
                            error={Boolean(error)}
                            textColor={theme.colors.onSurface}
                        />

                        <TextInput
                            mode="outlined"
                            label="Hasło"
                            value={password}
                            onChangeText={setPassword}
                            editable={!loading}
                            autoCapitalize="none"
                            secureTextEntry
                            autoComplete="current-password"
                            style={loginScreenStyles.inputField}
                            textColor={theme.colors.onSurface}
                            onSubmitEditing={() => void handleLogin()}
                        />
                    </View>

                    {error ? (
                        <View style={loginScreenStyles.errorContainer}>
                            <Text style={loginScreenStyles.errorText}>
                                {error}
                            </Text>
                        </View>
                    ) : null}
                    <Pressable
                        onPress={() => setPasswordResetVisible(true)}
                        disabled={loading}
                        accessibilityRole="button"
                    >
                        <Text style={globalStyles.secondaryText}>
                            Nie pamiętasz hasła?
                        </Text>
                    </Pressable>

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


            {passwordResetVisible && (
                <PasswordResetDialog
                    initialEmail={email}
                    onClose={() => setPasswordResetVisible(false)}
                />
            )}
        </KeyboardAvoidingView>
    );
}