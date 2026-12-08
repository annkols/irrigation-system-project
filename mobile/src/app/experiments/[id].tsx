
import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

import { getExperiment } from "@/api/experiments";
import { getLatestMeasurement } from "@/api/measurements";

import type { Measurement } from "@/types/measurements";
import type { Experiment } from "@/types/experiments";

import ExperimentMeasurementCard, { type MeasurementItem } from "@/components/experiment_detail_card";
import ExperimentOverviewCard from "@/components/experiment_overview_card";
import { experimentDetailStyles } from "@/styles/experiment-detail"

function toMeasurementItems(measurement: Measurement): MeasurementItem[] {

    const date = new Date(measurement.created_at);

    const lastMeasurement =
        `${date.toLocaleDateString("pl-PL")} ${date.toLocaleTimeString("pl-PL", {
            hour: "2-digit",
            minute: "2-digit",
        })}`;

    function item(
        id: string,
        name: string,
        icon: string,
        value: number | null,
        unit: string
    ): MeasurementItem {
        return {
            id,
            name,
            icon,
            value: value === null ? null : `${value} ${unit}`,
            lastMeasurement: value === null ? null : lastMeasurement,
        };
    }

    return [
        item("1", "Temperatura powietrza", "thermometer",
            measurement.air_temperature, "°C"),

        item("2", "Wilgotność gleby", "water-outline",
            measurement.moisture_percent, "%"),

        item("3", "Wilgotność powietrza", "cloud-outline",
            measurement.air_humidity, "%"),

        item("4", "Natężenie światła", "white-balance-sunny",
            measurement.light_lux, "lx"),

        item("5", "Temperatura gleby", "thermometer-lines",
            measurement.soil_temperature, "°C"),

        item("6", "Ciśnienie", "gauge",
            measurement.pressure_hpa, "hPa"),
    ];
}

export default function ExperimentDetails() {

    const { id } = useLocalSearchParams<{ id: string }>();

    const [experiment, setExperiment] = useState<Experiment | null>(null);
    const [measurement, setMeasurement] = useState<Measurement | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const router= useRouter()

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

    const measurementItems = measurement
        ? toMeasurementItems(measurement)
        : [];

    return (
         <ScrollView style={experimentDetailStyles.container}>
            
            <View style={experimentDetailStyles.content}>                
                <ExperimentOverviewCard
                    name={experiment.name}
                    plantName={experiment.plant_name || "-"}
                    progress={21}
                    collaborators={[
                        "user1@example.com",
                        "user2@example.com",
                        "user3@example.com",
                        "user4@example.com",
                    ]}
                />

                {measurement ? (
                    <ExperimentMeasurementCard
                        measurements={measurementItems}
                    />
                ) : (
                    <Text>Brak dostępnych pomiarów.</Text>
                )}
            </View>
        </ScrollView>
    );
}