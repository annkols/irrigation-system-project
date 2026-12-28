import { useCallback, useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, View, } from "react-native";
import { ActivityIndicator, Card, Text, Icon } from "react-native-paper";

import { useFocusEffect, useRouter } from "expo-router";

import { useNotifications } from "@/context/notif_context";

import { notificationText } from "@/notifications/notification_message";

import type { PlantNotification } from "@/types/notifications";

import { theme } from "@/styles/theme";
import { experimentOverviewStyles } from "@/styles/experiment-overview";
import { experimentDetailStyles } from "@/styles/experiment-detail";
import { notificationStyles } from "@/styles/notification-screen"

import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";

type Tab = "unread" | "history";

export default function NotificationsScreen() {
    const router = useRouter();
    const [tab, setTab] = useState<Tab>("unread");
    const [refreshing, setRefreshing] = useState(false);

    const {
        unread,
        history,
        loading,
        historyLoading,
        errorUnread,
        errorHistory,
        refreshUnread,
        refreshHistory,
        refreshAll,
        dismiss,
    } = useNotifications();

    const isLoading = tab === "unread"
        ? loading
        : historyLoading;

    useFocusEffect(
        useCallback(() => {
            void refreshUnread();
            void refreshHistory();
        }, [refreshUnread, refreshHistory])
    );

    const items = tab === "unread" ? unread : history;

    async function handleRefresh() {
        setRefreshing(true);

        try {
            await refreshAll();
        } finally {
            setRefreshing(false);
        }
    }

    async function dismissBySwipe(id: string) {
        try {
            await dismiss(id);
        } catch (error) {
            Alert.alert(
                "Błąd",
                "Nie udało się odrzucić powiadomienia."
            );
        }
    }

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

                        ...(item.params?.pot != null
                            ? { pot: String(item.params.pot) }
                            : {}),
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

function renderNotification({ item }: { item: PlantNotification }) {

    const { title, message } = notificationText(item);

    const experimentName = (item.params?.name ?? "").replace(/-/g, " ");

    const quotedName = `"${experimentName}"`;

    const nameIndex = experimentName
        ? message.indexOf(quotedName)
        : -1;


    const card = (
        <Card
            style={notificationStyles.card}
            onPress={() => void openNotification(item)}
        >
            <Card.Content style={notificationStyles.cardContent}>

                <View style={notificationStyles.titleRow}>

                    <Text
                        variant="titleMedium"
                        style={notificationStyles.notificationTitle}
                    >
                        {title}
                    </Text>

                    {!item.read_at && (
                        <Text style={notificationStyles.newLabel}>
                            NOWE
                        </Text>
                    )}

                </View>


                <Text style={notificationStyles.message}>
                    {nameIndex !== -1 ? (
                        <>
                            {message.slice(0, nameIndex)}

                            <Text style={notificationStyles.experimentName}>
                                {quotedName}
                            </Text>

                            {message.slice(nameIndex + quotedName.length)}
                        </>
                    ) : (
                        message
                    )}
                </Text>


                <Text style={notificationStyles.date}>
                    {item.created_at
                        ? new Date(item.created_at).toLocaleString("pl-PL")
                        : ""}
                </Text>

            </Card.Content>
        </Card>
    );


    if (tab === "history") {
    return (
        <View style={notificationStyles.swipeContainer}>
            {card}
        </View>
    );
}


    return (
        <View style={notificationStyles.swipeContainer}>
            <Swipeable
                renderRightActions={() => (
                    <View style={notificationStyles.swipeAction}>
                        <Text style={notificationStyles.swipeActionText}>
                            Odrzuć
                        </Text>
                    </View>
                )}
                rightThreshold={60}
                overshootRight={false}
                onSwipeableOpen={() => void dismissBySwipe(item.id)}
            >
                {card}
            </Swipeable>
        </View>
    );
}

    return (
        <View style={experimentOverviewStyles.container}>

        <View style={[experimentOverviewStyles.content, notificationStyles.content]}>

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
                    Powiadomienia
                </Text>
            </View>


            <View style={notificationStyles.tabs}>
                <Pressable
                    onPress={() => setTab("unread")}
                    style={[
                        notificationStyles.tab,
                        tab === "unread" && notificationStyles.activeTab,
                    ]}
                >
                    <Text style={
                        tab === "unread"
                            ? notificationStyles.activeText
                            : notificationStyles.inactiveText
                    }>
                        Nieprzeczytane ({unread.length})
                    </Text>
                </Pressable>

                <Pressable
                    onPress={() => setTab("history")}
                    style={[
                        notificationStyles.tab,
                        tab === "history" && notificationStyles.activeTab,
                    ]}
                >
                    <Text style={
                        tab === "history"
                            ? notificationStyles.activeText
                            : notificationStyles.inactiveText
                    }>
                        Historia
                    </Text>
                </Pressable>
            </View>

            {errorUnread && (
                <Text style={notificationStyles.error}>
                    {errorUnread}
                </Text>
            )}

            {errorHistory && (
                <Text style={notificationStyles.error}>
                    {errorHistory}
                </Text>
            )}

            <FlatList
                data={items}
                keyExtractor={(item) => item.id}
                renderItem={renderNotification}
                refreshing={refreshing}
                onRefresh={handleRefresh}
                contentContainerStyle={notificationStyles.list}
                ListEmptyComponent={
                    refreshing || isLoading
                        ? undefined
                        : (
                            <Text style={notificationStyles.empty}>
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