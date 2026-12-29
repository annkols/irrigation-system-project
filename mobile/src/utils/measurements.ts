import type { Measurement, MeasurementItem } from "@/types/measurements";
import { formatDateTime } from "./date";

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


export function toMeasurementItems(
    measurements: Measurement[],
    selectedPot: number,
    sensorFrequencies: Record<string, number> = {}
): MeasurementItem[] {

    const potMeasurements = measurements.filter(
        measurement => measurement.pot_number === selectedPot
    );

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

export function keepLatestMeasurements(
    measurements: Measurement[]
): Measurement[] {

    const sortedMeasurements = [...measurements].sort(
        (a, b) =>
            Date.parse(b.created_at) -
            Date.parse(a.created_at)
            || b.id - a.id
    );

    const knownKeys = new Set<string>();

    return sortedMeasurements.filter(measurement => {

        const keys = [
            `pot:${measurement.pot_number}`
        ];

        for (const sensor of sensorFields) {

            if (measurement[sensor.field] == null) {
                continue;
            }

            const scope = sensor.shared
                ? "shared"
                : measurement.pot_number;

            keys.push(`${sensor.id}:${scope}`);
        }

        const keep = keys.some(
            key => !knownKeys.has(key)
        );

        keys.forEach(key => knownKeys.add(key));

        return keep;
    });
}