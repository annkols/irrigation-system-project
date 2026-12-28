
import { useCallback, useState } from "react";
import { useRouter, useFocusEffect } from "expo-router";
import { ActivityIndicator, FlatList, Text, View } from "react-native";

import { getOwnedExperiments, getCollaboratedExperiments } from "@/api/experiments";
import { getLatestMeasurement } from "@/api/measurements";

import type { Experiment } from "@/types/experiments";

import ExperimentCard from "@/components/experiment_list_card";

import { theme } from "@/styles/theme";
import { experimentListStyles } from "@/styles/experiment-list";
import { globalStyles } from "@/styles/global-styles";


export default function Experiments() {
   
    const router = useRouter();

    const [experiments, setExperiments] = useState<Experiment[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [lastMeasurements, setLastMeasurements] =useState<Record<number, string | null>>({}); // wykorzystujemy id eksperymentu jako klucz
    
    useFocusEffect(
        useCallback(() => {
            let active = true;

            async function loadExperiments() {
                setLoading(true);
                setError("");
                try {
                    // zmiana - teraz chcemy załadować wszystkie eksperymenty, również te w których jesteśmy tylko współpracownikiem
                    const [owned, collaborated] = await Promise.all([
                        getOwnedExperiments(),
                        getCollaboratedExperiments(),
                    ]);

                    const experimentData = [...owned, ...collaborated];
                    
                    const latestMeasurements = await Promise.allSettled(

                        experimentData.map(async experiment => {
                            const measurement = await getLatestMeasurement(experiment.id);

                            return {
                                experimentId: experiment.id,
                                createdAt: measurement?.created_at ?? null,
                            };
                        })
                    );

                    const measurementData: Record<number, string | null> = {};

                    latestMeasurements.forEach(result => {
                        if (result.status === "fulfilled") {
                            measurementData[result.value.experimentId] =
                                result.value.createdAt;
                        }
                    });

                    if (active) {
                        setExperiments(experimentData);
                        setLastMeasurements(measurementData)
                    }

                } catch (error) {
                    if (active) {
                        setError(
                            error instanceof Error ? error.message: "Nie udało się pobrać eksperymentów."
                        );
                    }

                } finally {
                    if (active) {
                        setLoading(false);
                    }
                }
            }

            loadExperiments();



            return () => {
                active = false;
            };

    }, []));

    function openExperiment(id: number) {

        router.push({
            pathname: "/experiments/[id]",
            params: { id: id.toString() },
        });
    }

    return (
        <View style={experimentListStyles.container}>

            {loading ? (
                <ActivityIndicator size="large" />
            ) : error ? (
                <Text>{error}</Text>
            ) : (
            
                <FlatList
                    style={experimentListStyles.container}
                    contentContainerStyle={experimentListStyles.content}

                    data={experiments}
                    keyExtractor={(item) => item.id.toString()}

                    ListHeaderComponent={
                        <Text style={globalStyles.title}>
                            Wszystkie moje eksperymenty:
                        </Text>
                    }

                    renderItem={({ item }) => (
                        <ExperimentCard
                            experiment={item}
                            lastMeasurement={lastMeasurements[item.id] ?? null}
                            onPress={() => openExperiment(item.id)}
                        />
                    )}
                    ListEmptyComponent={
                        <Text style={globalStyles.centerText}>
                            Nie masz jeszcze żadnych eksperymentów.
                        </Text>
                    }
                />
            )}
        </View>
    );
}