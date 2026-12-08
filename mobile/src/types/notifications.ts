export type PlantNotification = {
    id: string;
    type: string;
    experiment_id: number | null;
    params: {
        name?: string;
        metric_key?: string;
        value?: number;
        limit?: number;
        [key: string]: unknown;
    };
    created_at: string;
    read_at?: string | null;
};