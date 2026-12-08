
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useState,
    type ReactNode,
} from "react";

import { AppState } from "react-native";

import { useAuth } from "@/context/auth_context";

import {
    getNotifications,
    getNotificationHistory,
    dismissNotification,
} from "@/api/notifications";

import type { PlantNotification } from "@/types/notifications";

type NotificationContextValue = {
    unread: PlantNotification[];
    history: PlantNotification[];
    loading: boolean;
    historyLoading: boolean;
    error: string | null;
    refreshUnread: () => Promise<void>;
    refreshHistory: () => Promise<void>;
    dismiss: (id: string) => Promise<void>;
};

const NotificationContext =
    createContext<NotificationContextValue | null>(null);

export function NotificationProvider({
    children,
}: {
    children: ReactNode;
}) {
    const { isAuthenticated } = useAuth();

    const [unread, setUnread] = useState<PlantNotification[]>([]);
    const [history, setHistory] = useState<PlantNotification[]>([]);

    const [loading, setLoading] = useState(false);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const refreshUnread = useCallback(async () => {
        if (!isAuthenticated) return;

        setLoading(true);

        try {
            const data = await getNotifications();
            setUnread(data);
            setError(null);
        } catch (e) {
            setError(
                e instanceof Error
                    ? e.message
                    : "Błąd pobierania powiadomień."
            );
        } finally {
            setLoading(false);
        }
    }, [isAuthenticated]);

    const refreshHistory = useCallback(async () => {
        if (!isAuthenticated) return;

        setHistoryLoading(true);

        try {
            setHistory(await getNotificationHistory());
            setError(null);
        } catch (e) {
            setError(
                e instanceof Error
                    ? e.message
                    : "Błąd pobierania historii."
            );
        } finally {
            setHistoryLoading(false);
        }
    }, [isAuthenticated]);

    const dismiss = useCallback(async (id: string) => {
        await dismissNotification(id);

        setUnread((previous) =>
            previous.filter((item) => item.id !== id)
        );

        setHistory((previous) =>
            previous.map((item) =>
                item.id === id
                    ? { ...item, read_at: new Date().toISOString() }
                    : item
            )
        );
    }, []);

    useEffect(() => {
        if (!isAuthenticated) {
            setUnread([]);
            setHistory([]);
            setError(null);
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
                error,
                refreshUnread,
                refreshHistory,
                dismiss,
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
