
import { View } from "react-native";
import { Card, ProgressBar, Text } from "react-native-paper";

import { theme } from "@/styles/theme";
import { experimentCardStyles } from "@/styles/experiment-list-card";
import type { Experiment } from "@/types/experiments";

type ExperimentCardProps = {
    experiment: Experiment;
    onPress: () => void;
};

export default function ExperimentCard( {experiment, onPress}: ExperimentCardProps) {

    const lastMeasurement = "24.11.2026 15:04";
    const progress = 21;

    return (
        <Card mode="outlined" style={experimentCardStyles.card} onPress={onPress}>
            <Card.Content style={experimentCardStyles.content}>
                <Text style={experimentCardStyles.title}>
                    {experiment.name}
                </Text>

                <Text style={experimentCardStyles.lastMeasurement}>
                    Ostatni pomiar: {lastMeasurement}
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
