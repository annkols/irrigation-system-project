import { apiGet } from "./access";
import type { Measurement } from "@/types/measurements";

// najnowsze pomiary GET
export async function getLatestMeasurement(experimentId: number, potNumber?: number): Promise<Measurement | null> {

    const params = new URLSearchParams({
        experiment_id: String(experimentId),
        limit: "1",
    });

    if (potNumber !== undefined) {
        params.set("pot_number", String(potNumber));
    }

    const measurements = await apiGet<Measurement[]>(`/measurements/?${params.toString()}`);

    return measurements[0] ?? null;
}

export async function getMeasurements(
    experimentId: number,
    markId?: number,
): Promise<Measurement[]> {

    const params = new URLSearchParams({
        experiment_id: String(experimentId),
        limit: "5000",
    });

    if (markId !== undefined && markId > 0) {
        params.set("after_id", String(markId));
    }

    return apiGet<Measurement[]>(
        `/measurements/?${params.toString()}`
    );
}