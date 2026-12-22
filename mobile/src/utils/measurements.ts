import type { Measurement, MeasurementItem } from "@/types/measurements";
import { formatDateTime } from "./date";

export function toMeasurementItems(
    measurements: Measurement[],
    selectedPot: number,
    sensorFrequencies: Record<string, number> = {}
): MeasurementItem[] {

    const potMeasurements = measurements.filter(
        measurement => measurement.pot_number === selectedPot
    );

    const sensorFields = [
        {
            id: "soil_moisture",
            field: "moisture_percent",
            name: "Wilgotność gleby",
            icon: "water-outline",
            unit: "%",
            shared: false
        },
        {
            id: "air_temperature",
            field: "air_temperature",
            name: "Temperatura powietrza",
            icon: "thermometer",
            unit: "°C",
            shared: true
        },
        {
            id: "air_humidity",
            field: "air_humidity",
            name: "Wilgotność powietrza",
            icon: "cloud-outline",
            unit: "%",
            shared: true
        },
        {
            id: "light",
            field: "light_lux",
            name: "Natężenie światła",
            icon: "white-balance-sunny",
            unit: "lx",
            shared: true
        },
        {
            id: "soil_temperature",
            field: "soil_temperature",
            name: "Temperatura gleby",
            icon: "thermometer-lines",
            unit: "°C",
            shared: false
        },
        {
            id: "pressure",
            field: "pressure_hpa",
            name: "Ciśnienie atmosferyczne",
            icon: "gauge",
            unit: "hPa",
            shared: true
        }
    ] as const;

    const enabledSensors = Object.keys(sensorFrequencies);

    return sensorFields

        .filter(sensor =>
            enabledSensors.length === 0 ||
            enabledSensors.includes(sensor.id)
        )

        .map(sensor => {

            const source = sensor.shared
                ? measurements
                : potMeasurements;

            const latestMeasurement = source.find(
                measurement => measurement[sensor.field] != null
            );

            const value = latestMeasurement?.[sensor.field];

            return {
                id: sensor.id,
                name: sensor.name,
                icon: sensor.icon,
                value: value != null
                    ? `${value} ${sensor.unit}`
                    : null,

                lastMeasurement: latestMeasurement
                    ? formatDateTime(latestMeasurement.created_at)
                    : null,
            };
        });
}