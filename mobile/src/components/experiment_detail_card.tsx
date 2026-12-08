
import { View } from "react-native";
import { Card, Icon, Text } from "react-native-paper";

import { theme } from "@/styles/theme";
import { experimentDetailCardStyles } from "@/styles/experiment-details-card"

export type MeasurementItem = {
    id: string;
    name: string;
    icon: string;
    value: string | null;
    lastMeasurement: string | null;
};

type ExperimentMeasurementCardProps = {
    measurements: MeasurementItem[];
};

export default function ExperimentMeasurementCard({measurements}: ExperimentMeasurementCardProps) {
    return (
        <Card mode="outlined" style={experimentDetailCardStyles.card}>
            <Card.Content style={experimentDetailCardStyles.content}>
                {measurements.map((measurement) => (
                    <View key={measurement.id} style={experimentDetailCardStyles.row}>

                        <View style={experimentDetailCardStyles.icon}>
                            <Icon
                                source={measurement.icon}
                                size={24}
                                color={theme.colors.primary}
                            />
                        </View>

                        <View style={experimentDetailCardStyles.information}>
                            <Text style={experimentDetailCardStyles.name}>
                                {measurement.name}
                            </Text>

                            <Text style={experimentDetailCardStyles.date}>
                                Ostatni pomiar: {measurement.lastMeasurement ?? "-"}
                            </Text>
                        </View>

                        <Text style={experimentDetailCardStyles.value}>
                            {measurement.value ?? "-"}
                        </Text>
                    </View>
                ))}
            </Card.Content>
        </Card>
    );
}
