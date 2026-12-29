
import { createContext, useCallback, useContext, useEffect, useState} from "react";
import type { ReactNode } from "react";
import { AppState } from "react-native";

import { useAuth } from "@/context/auth_context";

import { getNotifications, getNotificationHistory, dismissNotification } from "@/api/notifications";

import type { PlantNotification, NotificationContextValue } from "@/types/notifications";

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
    const { isAuthenticated } = useAuth();

    const [unread, setUnread] = useState<PlantNotification[]>([]);
    const [history, setHistory] = useState<PlantNotification[]>([]);
    const [loading, setLoading] = useState(isAuthenticated);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [errorUnread, setErrorUnread] = useState<string | null>(null);
    const [errorHistory, setErrorHistory] = useState<string | null>(null);

    const [previousAuthentication, setPreviousAuthentication] = useState(isAuthenticated);

    if (previousAuthentication !== isAuthenticated) {

        setPreviousAuthentication(isAuthenticated);

        setUnread([]);
        setHistory([]);
        setErrorUnread(null);
        setErrorHistory(null);
        setLoading(isAuthenticated);
        setHistoryLoading(false);
    }

   const refreshUnread = useCallback(async () => {

        if (!isAuthenticated) return;

        await getNotifications()
            .then(data => {

                setUnread(
                    [...data].sort(
                        (a, b) =>
                            Date.parse(b.created_at) -
                            Date.parse(a.created_at)
                    )
                );

                setErrorUnread(null);
            })
            .catch(error => {

                setErrorUnread(
                    error instanceof Error
                        ? error.message
                        : "Błąd pobierania powiadomień."
                );
            })
            .finally(() => {
                setLoading(false);
            });

    }, [isAuthenticated]);

    const refreshHistory = useCallback(async () => {
        if (!isAuthenticated) return;

        setHistoryLoading(true);

        try {
            setHistory(await getNotificationHistory());
            setErrorHistory(null);
        } catch (e) {
            setErrorHistory(
                e instanceof Error
                    ? e.message
                    : "Błąd pobierania historii."
            );
        } finally {
            setHistoryLoading(false);
        }
    }, [isAuthenticated]);

    const refreshAll = useCallback(async () => {
        await refreshUnread();
        await refreshHistory();
    }, [refreshUnread, refreshHistory]);

    const dismiss = useCallback(async (id: string) => {
        await dismissNotification(id);
        const now = new Date().toISOString();
        
        setUnread((previous) =>
            previous.filter((item) => item.id !== id)
        );

        setHistory((previous) =>
            previous.map((item) =>
                item.id === id
                    ? {
                        ...item,
                        read_at: item.read_at ?? now,
                        dismissed_at: item.dismissed_at ?? now,
                    }
                    : item
            )
        );
        await refreshHistory()
    }, [refreshHistory]);

    useEffect(() => {
        if (!isAuthenticated) {
            return;
        }

        void refreshUnread();

        const interval = setInterval(() => {
            void refreshUnread();
        }, 60_000);

        const subscription = AppState.addEventListener(
            "change",
            (state) => {
                if (state === "active") {
                    void refreshUnread();
                }
            }
        );

        return () => {
            clearInterval(interval);
            subscription.remove();
        };
    }, [isAuthenticated, refreshUnread]);

    return (
        <NotificationContext.Provider
            value={{
                unread,
                history,
                loading,
                historyLoading,
                errorUnread,
                errorHistory,
                refreshUnread,
                refreshHistory,
                dismiss,
                refreshAll
            }}
        >
            {children}
        </NotificationContext.Provider>
    );
}

export function useNotifications() {
    const context = useContext(NotificationContext);

    if (!context) {
        throw new Error(
            "useNotifications must be inside NotificationProvider"
        );
    }

    return context;
}
