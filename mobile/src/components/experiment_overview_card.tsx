import { View, ScrollView, Pressable } from "react-native";
import { Card, Icon, Text, Divider, ProgressBar } from "react-native-paper";

import { theme } from "@/styles/theme";
import { experimentOverviewStyles } from "@/styles/experiment-overview";
import { experimentCardStyles } from "@/styles/experiment-list-card";
import { useRouter } from "expo-router";
import { Alert } from "react-native";
export type ExperimentProps = {
    name: string;
    plantName: string;
    progress: number;
    collaborators: string[];
};

export default function ExperimentOverviewCard( {name, plantName, progress, collaborators }: ExperimentProps) {

    const router = useRouter()
    
    return (
        <View style={experimentOverviewStyles.container}>

            <View style={experimentOverviewStyles.header}>
                <Pressable
                    style={experimentOverviewStyles.backButton}
                        onPress={() => router.back()}
                    hitSlop={8}
                    
                >
                    <Icon
                        source="arrow-left"
                        size={20}
                        color={theme.colors.onSurface}
                    />
                </Pressable>

                <Text style={experimentOverviewStyles.title}>
                    {name}
                </Text>
            </View>


            <View style={experimentCardStyles.progressRow}>
                <View style={experimentCardStyles.progressContainer}>
                    <ProgressBar
                        progress={progress / 100}
                        color={theme.colors.primary}
                        style={experimentCardStyles.progressBar}
                    />
                </View>

                <Text style={experimentCardStyles.percentage}>
                    {progress}%
                </Text>
            </View>

            <Card mode="outlined" style={experimentOverviewStyles.card}>
                <Card.Content style={experimentOverviewStyles.cardContent}>

                    <View style={experimentOverviewStyles.section}>
                        <Text style={experimentOverviewStyles.label}>
                            RODZAJ ROŚLINY:
                        </Text>

                        <Text style={experimentOverviewStyles.plantName}>
                            {plantName}
                        </Text>
                    </View>

                    <Divider />

                    <View style={experimentOverviewStyles.section}>
                        <Text style={experimentOverviewStyles.label}>
                            WSPÓŁPRACOWNICY:
                        </Text>

                        <ScrollView style={experimentOverviewStyles.collaborators}>
                            {collaborators.length > 0 ? (

                                <View style={experimentOverviewStyles.collaborators}>

                                    {collaborators.map((name, index) => (
                                        <View
                                            key={`${name}-${index}`}
                                            style={experimentOverviewStyles.chip}
                                        >
                                            <Text style={experimentOverviewStyles.chipText}>
                                                {name}
                                            </Text>
                                        </View>
                                    ))}

                                </View>

                            ) : (

                                <Text style={experimentOverviewStyles.plantName}>
                                    Eksperyment nie ma jeszcze współpracowników.
                                </Text>

                            )}
                        </ScrollView>
                    </View>
                </Card.Content>
            </Card>
        </View>
    );
}