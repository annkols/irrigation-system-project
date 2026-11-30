
import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";

import { getExperiment } from "@/api/experiments";
import { getLatestMeasurement } from "@/api/measurements";

import type { Measurement } from "@/types/measurements";
import type { Experiment } from "@/types/experiments";

import ExperimentMeasurementCard, { type MeasurementItem } from "@/components/experiment_detail_card";
import { experimentDetailStyles } from "@/styles/experiment-detail"

const placeholderMeasurements: MeasurementItem[] = [
    {
        id: "1",
        name: "Temperatura powietrza",
        icon: "thermometer",
        value: "22°C",
        lastMeasurement: "24.11.2026 15:01",
    },
    {
        id: "2",
        name: "Wilgotność gleby",
        icon: "water-outline",
        value: "35%",
        lastMeasurement: "24.11.2026 15:01",
    },
    {
        id: "3",
        name: "Wilgotność powietrza",
        icon: "cloud-outline",
        value: "27%",
        lastMeasurement: "24.11.2026 15:01",
    },
    {
        id: "4",
        name: "Natężenie światła",
        icon: "white-balance-sunny",
        value: null,
        lastMeasurement: null,
    },
    {
        id: "5",
        name: "Temperatura gleby",
        icon: "thermometer-lines",
        value: null,
        lastMeasurement: null,
    },
    {
        id: "6",
        name: "Ciśnienie",
        icon: "gauge",
        value: null,
        lastMeasurement: null,
    },
];

function formatMeasurement(value: number | null, unit: string) {

    return value === null ? "Brak danych" : `${value} ${unit}`;
}

export default function ExperimentDetails() {

    const { id } = useLocalSearchParams<{ id: string }>();

    const [experiment, setExperiment] = useState<Experiment | null>(null);
    const [measurement, setMeasurement] = useState<Measurement | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {

        let active = true;

        async function loadExperimentDetails() {

            setLoading(true);
            setError("");

            try {
                if (!id || !/^\d+$/.test(id)) {
                    throw new Error("Nieprawidłowe ID eksperymentu.");
                }

                const experimentId = Number(id);

                const [experimentData, measurementData] = await Promise.all([
                    getExperiment(experimentId),
                    getLatestMeasurement(experimentId),
                ]);

                if (active) {
                    setExperiment(experimentData);
                    setMeasurement(measurementData);
                }

            } catch (error) {
                if (active) {
                    setError(
                        error instanceof Error ? error.message : "Nie udało się pobrać danych."
                    );
                }

            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        loadExperimentDetails();

        return () => {
            active = false;
        };

    }, [id]);

    if (loading) {
        return <ActivityIndicator size="large"/>;
    }

    if (error) {
        return (
            <View>
                <Text>{error}</Text>
            </View>
        );
    }

    if (!experiment) {
        return <Text>Nie znaleziono eksperymentu.</Text>;
    }

    return (
         <View style={experimentDetailStyles.container}>
            
            <View style={experimentDetailStyles.content}>

                <Text>{experiment.name}</Text>
                <Text>Roślina: {experiment.plant_name}</Text>
                <Text>Status: {experiment.status}</Text>
                <Text>{experiment.description}</Text>

                <Text>Ostatni pomiar</Text>
                <ExperimentMeasurementCard
                        measurements={placeholderMeasurements}
                    />
            </View>
        </View>
    );
}