import { useEffect, useState, useMemo } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, Text, View, Pressable } from "react-native";
import { Chip } from "react-native-paper";

import { getExperiment } from "@/api/experiments";
import { getMeasurements } from "@/api/measurements";

import type { Measurement } from "@/types/measurements";
import type { Experiment } from "@/types/experiments";

import ExperimentMeasurementCard from "@/components/experiment_detail_card";
import ExperimentOverviewCard from "@/components/experiment_overview_card";

import { calculateExperimentProgress } from "@/utils/experiment";

import { toMeasurementItems, keepLatestMeasurements } from "@/utils/measurements";

import { experimentDetailStyles } from "@/styles/experiment-detail"

const MEASUREMENT_REFRESH_MS = 10000;

export default function ExperimentDetails() {

    const { id, pot } = useLocalSearchParams<{
        id: string;
        pot?: string;
    }>();

    const [experiment, setExperiment] = useState<Experiment | null>(null);
    const [measurements, setMeasurements] = useState<Measurement[]>([]);
    const [measurementLoading, setMeasurementLoading] = useState(false);
    const [measurementError, setMeasurementError] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [selectedPot, setSelectedPot] = useState<number | undefined>(undefined);

    const router= useRouter()

    useEffect(() => {

        let active = true;

        async function loadExperimentDetails() {

            setLoading(true);
            setError("");
            setExperiment(null);
            setMeasurements([]);
            setSelectedPot(undefined)

            try {
                if (!id || !/^\d+$/.test(id)) {
                    throw new Error("Nieprawidłowe ID eksperymentu.");
                }

                const experimentId = Number(id);

                const experimentData = await getExperiment(experimentId);

                const requestedPot = Number(pot);

                const initialPot = experimentData.pot_numbers.includes(requestedPot)
                    ? requestedPot
                    : experimentData.pot_numbers[0];

                if (active) {
                    setExperiment(experimentData);
                    setSelectedPot(initialPot);
                }

            } catch (error) {
                if (active) {
                    setError(
                        error instanceof Error
                            ? error.message
                            : "Nie udało się pobrać danych."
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

    }, [id, pot]);

    const experimentId = experiment?.id;

    const potNumbers = useMemo(() => {

        const planned = experiment?.pot_numbers ?? [];

        const measured = measurements
            .filter(measurement =>
                measurement.experiment_id === experiment?.id
            )
            .map(measurement => measurement.pot_number);

        const available = planned.length > 0
            ? planned
            : measured;

        return [...new Set(available)]
            .sort((a, b) => a - b);

    }, [experiment, measurements]);

    useEffect(() => {

        if (potNumbers.length === 0) {
            setSelectedPot(undefined);
            return;
        }

        setSelectedPot(currentPot => {

            if (
                currentPot !== undefined &&
                potNumbers.includes(currentPot)
            ) {
                return currentPot;
            }

            const requestedPot = Number(pot);

            if (potNumbers.includes(requestedPot)) {
                return requestedPot;
            }

            return potNumbers[0];
        });

    }, [potNumbers, pot]);

    useEffect(() => {

        if (experimentId === undefined) {
            return;
        }

        const currentExperimentId = experimentId;

        let active = true;
        let latestMeasurementId: number | undefined;
        let refreshTimer: ReturnType<typeof setTimeout> | undefined;

        setMeasurements([]);
        setMeasurementLoading(true);
        setMeasurementError("");

        async function loadMeasurements() {

            try {

                const data = await getMeasurements(
                    currentExperimentId,
                    latestMeasurementId
                );

                if (!active) {
                    return;
                }

                setMeasurementError("");

                if (data.length === 0) {
                    return;
                }

                latestMeasurementId = Math.max(
                    latestMeasurementId ?? 0,
                    ...data.map(measurement => measurement.id)
                );

                setMeasurements(previous => {

                    const knownIds = new Set(
                        previous.map(measurement => measurement.id)
                    );

                    const newMeasurements = data.filter(
                        measurement => !knownIds.has(measurement.id)
                    );

                    return newMeasurements.length
                        ? keepLatestMeasurements([...newMeasurements, ...previous])
                        : previous;
                });

            } catch (error) {

                if (active) {
                    setMeasurementError(
                        error instanceof Error
                            ? error.message
                            : "Nie udało się pobrać pomiarów."
                    );
                }

            } finally {

                if (active) {
                    setMeasurementLoading(false);

                    refreshTimer = setTimeout(
                        loadMeasurements,
                        MEASUREMENT_REFRESH_MS
                    );
                }
            }
        }


        void loadMeasurements();


        return () => {
            active = false;
            clearTimeout(refreshTimer);
        };

    }, [experimentId]);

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

    const measurementItems = selectedPot !== undefined
        ? toMeasurementItems(
            measurements,
            selectedPot,
            experiment.sensor_frequencies
        )
        : [];

    return (
         <ScrollView style={experimentDetailStyles.container}>
            
            <View style={experimentDetailStyles.content}>                
                <ExperimentOverviewCard
                    name={experiment.name}
                    plantName={experiment.plant_name || "-"}
                    progress={calculateExperimentProgress(experiment)}
                    collaborators={
                        experiment.collaborators.map(collaborator => {
                            const user = collaborator.user;

                            return `${user.first_name} ${user.last_name}`.trim()
                                || user.username
                                || user.email;
                        })
                    }
                />

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={experimentDetailStyles.potSelector}
                >
                    {potNumbers.map(potNumber => (
                        <Chip
                            key={potNumber}
                            selected={selectedPot === potNumber}
                            onPress={() => setSelectedPot(potNumber)}
                        >
                            Doniczka {potNumber}
                        </Chip>
                    ))}
                </ScrollView>

                {measurementLoading ? (
                    <ActivityIndicator size="large" />
                ):
                selectedPot === undefined ? (

                    <Text>Brak monitorowanych doniczek.</Text>


                ) : measurements.length === 0 ? (

                    <Text>Brak dostępnych pomiarów.</Text>

                ) : measurementError ? (

                    <Text>{measurementError}</Text>
                
                ) : (

                    <ExperimentMeasurementCard
                        measurements={measurementItems}
                    />

                )}

                
            </View>
        </ScrollView>
    );
}