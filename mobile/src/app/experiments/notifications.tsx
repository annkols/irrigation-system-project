import { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, View, } from "react-native";

import { useFocusEffect, useRouter } from "expo-router";
import { ActivityIndicator, Button, Card, Text, Icon } from "react-native-paper";

import { useNotifications } from "@/context/notif_context";
import { notificationText } from "@/notifications/notification_message";
import type { PlantNotification } from "@/types/notifications";
import { theme } from "@/styles/theme";
import { experimentOverviewStyles
    
 } from "@/styles/experiment-overview";

 import { experimentDetailStyles } from "@/styles/experiment-detail";
type Tab = "unread" | "history";

export default function NotificationsScreen() {
    const router = useRouter();
    const [tab, setTab] = useState<Tab>("unread");

    const {
        unread,
        history,
        loading,
        historyLoading,
        error,
        refreshUnread,
        refreshHistory,
        dismiss,
    } = useNotifications();

    useFocusEffect(
        useCallback(() => {
            void refreshUnread();
            void refreshHistory();
        }, [refreshUnread, refreshHistory])
    );

    const items = tab === "unread" ? unread : history;

    async function openNotification(item: PlantNotification) {
        try {
            if (!item.read_at) {
                await dismiss(item.id);
            }

            if (
                item.experiment_id != null &&
                item.type !== "collaborator_removed"
            ) {
                router.push({
                    pathname: "/experiments/[id]",
                    params: {
                        id: String(item.experiment_id),
                    },
                });
            }

        } catch (error) {
            Alert.alert(
                "Błąd",
                error instanceof Error
                    ? error.message
                    : "Nie udało się otworzyć powiadomienia."
            );
        }
    }

    function renderNotification({
        item,
    }: {
        item: PlantNotification;
    }) {
        const { title, message } = notificationText(item);

        return (
            <Card
                mode="outlined"
                style={styles.card}
                onPress={() => {
                    void openNotification(item);
                }}
            >
                <Card.Content style={styles.cardContent}>

                    <View style={styles.titleRow}>
                        <Text
                            variant="titleMedium"
                            style={styles.notificationTitle}
                        >
                            {title}
                        </Text>

                        {!item.read_at && (
                            <Text style={styles.newLabel}>
                                NOWE
                            </Text>
                        )}
                    </View>

                    <Text style={styles.message}>
                        {message}
                    </Text>

                    <Text style={styles.date}>
                        {item.created_at
                            ? new Date(item.created_at)
                                .toLocaleString("pl-PL")
                            : ""}
                    </Text>

                </Card.Content>
            </Card>
        );
    }

    return (
        <View style={experimentDetailStyles.container}>

        
        <View style={experimentOverviewStyles.container}>

            <View style={experimentOverviewStyles.header}>
                <Pressable
                    style={experimentOverviewStyles.backButton}
                        onPress={() => router.back()}
                    hitSlop={8}
                >
                    <Icon
                        source="arrow-left"
                        size={20}
                        color={theme.colors.onSurface}
                    />
                </Pressable>

                <Text style={experimentOverviewStyles.title}>
                    s
                </Text>
            </View>


            <View style={styles.tabs}>
                <Pressable
                    onPress={() => setTab("unread")}
                    style={[
                        styles.tab,
                        tab === "unread" && styles.activeTab,
                    ]}
                >
                    <Text style={
                        tab === "unread"
                            ? styles.activeText
                            : styles.inactiveText
                    }>
                        Nieprzeczytane ({unread.length})
                    </Text>
                </Pressable>

                <Pressable
                    onPress={() => setTab("history")}
                    style={[
                        styles.tab,
                        tab === "history" && styles.activeTab,
                    ]}
                >
                    <Text style={
                        tab === "history"
                            ? styles.activeText
                            : styles.inactiveText
                    }>
                        Historia
                    </Text>
                </Pressable>
            </View>

            {error && (
                <Text style={styles.error}>
                    {error}
                </Text>
            )}

            <FlatList
                data={items}
                keyExtractor={(item) => item.id}
                renderItem={renderNotification}
                refreshing={loading || historyLoading}
                onRefresh={() => {
                    void Promise.all([
                        refreshUnread(),
                        refreshHistory(),
                    ]);
                }}
                contentContainerStyle={styles.list}
                ListEmptyComponent={
                    loading || historyLoading
                        ? <ActivityIndicator />
                        : (
                            <Text style={styles.empty}>
                                {tab === "unread"
                                    ? "Brak nieprzeczytanych powiadomień."
                                    : "Brak historii powiadomień."}
                            </Text>
                        )
                }
            />
        </View>
        </View>
    );
}

const styles = StyleSheet.create({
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
        paddingHorizontal: 16,
        paddingBottom: 8,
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
});
