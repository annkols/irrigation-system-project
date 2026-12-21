import { apiGet } from "./access";
import type { Experiment } from "@/types/experiments";

// GET do odczytania listy eksperymentów
export async function getOwnedExperiments(): Promise<Experiment[]> {

    return apiGet<Experiment[]>("/experiments/owned/");
}

// GET do detalów wybranego exsperymentu
export async function getExperiment(id: number): Promise<Experiment> {

    return apiGet<Experiment>(`/experiments/${id}/`);
}
