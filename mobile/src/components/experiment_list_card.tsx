
import { View } from "react-native";
import { Card, ProgressBar, Text } from "react-native-paper";

import { formatDateTime } from "@/utils/date";

import { calculateExperimentProgress } from "@/utils/experiment";

import type { Experiment } from "@/types/experiments";

import { theme } from "@/styles/theme";
import { experimentCardStyles } from "@/styles/experiment-list-card";


type ExperimentCardProps = {
    experiment: Experiment;
    lastMeasurement: string | null;
    onPress: () => void
};

export default function ExperimentCard( {experiment, lastMeasurement, onPress}: ExperimentCardProps) {

    const lastMeasurementTime = formatDateTime(lastMeasurement);
    const progress = calculateExperimentProgress(experiment);
    
    return (
        <Card mode="outlined" style={experimentCardStyles.card} onPress={onPress}>
            <Card.Content style={experimentCardStyles.content}>
                <Text style={experimentCardStyles.title}>
                    {experiment.name}
                </Text>

                <Text style={experimentCardStyles.lastMeasurement}>
                    Ostatni pomiar: {lastMeasurementTime}
                </Text>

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
            </Card.Content>
        </Card>
    );
}
