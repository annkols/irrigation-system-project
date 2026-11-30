
import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { getOwnedExperiments } from "@/api/experiments";
import type { Experiment } from "@/types/experiments";
import TestNotificationButton from "@/components/test";
import { theme } from "@/styles/theme";
import ExperimentCard from "@/components/experiment_list_card";
import { experimentListStyles } from "@/styles/experiment-list";
import { globalStyles } from "@/styles/global-styles";


export default function Experiments() {

    
    const router = useRouter();

    const [experiments, setExperiments] = useState<Experiment[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {

        let active = true;

        async function loadExperiments() {

            try {
                const data = await getOwnedExperiments();

                if (active) {
                    setExperiments(data);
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

    }, []);

    function openExperiment(id: number) {

        router.push({
            pathname: "/experiments/[id]",
            params: { id: id.toString() },
        });
    }

    return (
        <View style={experimentListStyles.container}>

            <TestNotificationButton />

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
                            Wszystkie eksperymenty:
                        </Text>
                    }

                    renderItem={({ item }) => (
                        <ExperimentCard
                            experiment={item}
                            onPress={() => openExperiment(item.id)}
                        />
                    )}
                />
            )}
        </View>
    );
}