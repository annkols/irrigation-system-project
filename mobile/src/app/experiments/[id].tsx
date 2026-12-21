import { useEffect, useState } from "react";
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

import { toMeasurementItems } from "@/utils/measurements";

import { experimentDetailStyles } from "@/styles/experiment-detail"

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
            setMeasurements([]);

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

    useEffect(() => {

        if (experimentId === undefined) {
            return;
        }

        let active = true;

        async function loadMeasurements() {

            setMeasurementLoading(true);
            setMeasurementError("");

            try {
                const measurementData = await getMeasurements(
                    experimentId!
                );

                if (active) {
                    setMeasurements(measurementData);
                }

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
                }
            }
        }

        void loadMeasurements();

        return () => {
            active = false;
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
                    {experiment.pot_numbers.map(potNumber => (
                        <Chip
                            key={potNumber}
                            selected={selectedPot === potNumber}
                            onPress={() => setSelectedPot(potNumber)}
                        >
                            Doniczka {potNumber}
                        </Chip>
                    ))}
                </ScrollView>

                {selectedPot === undefined ? (

                    <Text>Brak monitorowanych doniczek.</Text>

                ) : measurementLoading ? (

                    <ActivityIndicator size="large" />

                ) : measurementError ? (

                    <Text>{measurementError}</Text>

                ) : measurements.length === 0 ? (

                    <Text>Brak dostępnych pomiarów.</Text>

                ) : (

                    <ExperimentMeasurementCard
                        measurements={measurementItems}
                    />

                )}

                
            </View>
        </ScrollView>
    );
}