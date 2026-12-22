import type { Experiment } from "@/types/experiments";

// obliczenie procentu czasu trwania eksperymentu (m.in dla progress barów)
export function calculateExperimentProgress(experiment: Experiment, now = Date.now()): number {
    
    if (experiment.status === "completed") {
        return 100;
    }

    if (
        !experiment.started_at ||
        !experiment.planned_end_at
    ) {
        return 0;
    }

    const start = new Date(
        experiment.started_at
    ).getTime();

    const end = new Date(
        experiment.planned_end_at
    ).getTime();

    const progress = ((now - start) / (end - start)) * 100;

    return Math.max(0, Math.min(Math.round(progress), 100))
}