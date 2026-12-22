export type ExperimentCollaborator = {
    id: number;
    user: {
        email: string;
        username: string;
        first_name: string;
        last_name: string;
    };
}

export type ExperimentStatus =
    | "not started"
    | "in progress"
    | "completed";

export type Experiment = {
    id: number;
    name: string;
    description: string;
    plant_name: string;
    status: ExperimentStatus;

    started_at: string | null;
    planned_end_at: string | null;
    finished_at: string | null;
    created_at: string;

    collaborators: ExperimentCollaborator[];

    sensor_set_id: number;
    pot_numbers: number[];
    measurement_frequency_seconds: number;
    sensor_frequencies: Record<string, number>;
};