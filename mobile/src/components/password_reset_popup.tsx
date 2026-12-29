import { useState } from "react";
import { View, KeyboardAvoidingView } from "react-native";

import { Portal, Dialog, Text, TextInput, Button} from "react-native-paper";

import { requestPasswordReset } from "@/api/password_reset";
import { ApiError } from "@/api/access";

import { theme } from "@/styles/theme";
import { passwordResetStyles } from "@/styles/password-reset-dialog";

type PasswordResetDialogProps = {
    initialEmail: string;
    onClose: () => void;
};

export default function PasswordResetDialog({
    initialEmail,
    onClose,
}: PasswordResetDialogProps) {

    const [email, setEmail] = useState(initialEmail);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState(false);

    async function handlePasswordReset() {

        if (loading || success) {
            return;
        }

        setError("");

        if (!email.trim()) {
            setError("Podaj adres e-mail.");
            return;
        }

        setLoading(true);

        try {

            await requestPasswordReset(email);

            setSuccess(true);

        } catch (error) {

            if (error instanceof ApiError) {

                if (error.status === 0) {
                    setError(
                        "Nie udało się połączyć z serwerem."
                    );

                } else if (error.status === 400) {
                    setError(
                        "Podaj poprawny adres e-mail."
                    );

                } else if (error.status === 429) {
                    setError(
                        "Zbyt wiele prób. Spróbuj ponownie później."
                    );

                } else {
                    setError(
                        "Nie udało się wysłać linku do zmiany hasła."
                    );
                }

            } else {
                setError("Wystąpił nieoczekiwany błąd.");
            }

        } finally {
            setLoading(false);
        }
    }

    return (
        <Portal>
            <KeyboardAvoidingView
                style={passwordResetStyles.keyboardContainer}
                behavior="height"
                pointerEvents="box-none">
                <Dialog
                    visible={true}
                    dismissable={!loading}
                    onDismiss={() => {
                        if (!loading) {
                            onClose();
                        }
                    }}
                    style={passwordResetStyles.container}
                >

                    <Dialog.Title style={passwordResetStyles.title}>
                        Resetowanie hasła
                    </Dialog.Title>

                    <Dialog.Content style={passwordResetStyles.content}>

                        {success ? (

                            <View style={passwordResetStyles.successContainer}>
                                <Text style={passwordResetStyles.successText}>
                                    Jeśli podany adres e-mail jest przypisany
                                    do aktywnego konta, otrzymasz link do zmiany
                                    hasła.
                                </Text>
                            </View>

                        ) : (

                            <>
                                <Text style={passwordResetStyles.description}>
                                    Podaj adres e-mail przypisany do konta.
                                    Wyślemy na niego link do ustawienia
                                    nowego hasła.
                                </Text>

                                <TextInput
                                    mode="outlined"
                                    label="Adres e-mail"
                                    value={email}
                                    onChangeText={setEmail}
                                    keyboardType="email-address"
                                    autoCapitalize="none"
                                    autoComplete="email"
                                    editable={!loading}
                                    error={Boolean(error)}
                                    style={passwordResetStyles.input}
                                    onSubmitEditing={handlePasswordReset}
                                />

                                {error ? (
                                    <Text style={passwordResetStyles.error}>
                                        {error}
                                    </Text>
                                ) : null}
                            </>
                        )}

                    </Dialog.Content>

                    <Dialog.Actions style={passwordResetStyles.actions}>

                        {!success && (
                            <Button
                                onPress={onClose}
                                disabled={loading}
                                style={passwordResetStyles.button}
                                textColor={theme.colors.primary}
                            >
                                Anuluj
                            </Button>
                        )}

                        <Button
                            mode="contained"
                            onPress={
                                success
                                    ? onClose
                                    : handlePasswordReset
                            }
                            loading={loading}
                            disabled={loading}
                            style={passwordResetStyles.button}
                            buttonColor={theme.colors.primary}
                            textColor={theme.colors.onPrimary}
                        >
                            {success
                                ? "Wróć do logowania"
                                : loading
                                    ? "Wysyłanie..."
                                    : "Wyślij link"
                            }
                        </Button>

                    </Dialog.Actions>

                </Dialog>
            </KeyboardAvoidingView>
        </Portal>
    );
}