export type NotificationType =
    | "experiment_ended"
    | "experiment_ending_soon"
    | "experiment_starting_soon"
    | "experiment_started"
    | "sensor_error"
    | "measurement_anomaly"
    | "collaborator_added"
    | "collaborator_removed";

export type PlantNotification = {
    id: string;
    type: string;
    experiment_id: number | null;

    params: {
        name?: string;
        metric_key?: string;
        pot?: number;
        missing_pots?: number[];
        value?: number;
        limit?: number;
        condition?: "min" | "max";

        [key: string]: unknown;
    };

    created_at: string;
    read_at?: string | null;
    dismissed_at?: string | null;
};

export type NotificationContextValue = {
    unread: PlantNotification[];
    history: PlantNotification[];
    loading: boolean;
    historyLoading: boolean;
    errorUnread: string | null;
    errorHistory: string | null;
    refreshUnread: () => Promise<void>;
    refreshHistory: () => Promise<void>;
    dismiss: (id: string) => Promise<void>;
    refreshAll: () => Promise<void>;
};
