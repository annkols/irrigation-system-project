import type { PlantNotification } from "@/types/notifications";

const metricLabels: Record<string, string> = {
    air_temperature: "Temperatura powietrza",
    soil_temperature: "Temperatura gleby",
    air_humidity: "Wilgotność powietrza",
    soil_moisture: "Wilgotność gleby",
    pressure: "Ciśnienie atmosferyczne",
};

export function notificationText(n: PlantNotification): {
    title: string;
    message: string;
} {
    const name = (n.params?.name ?? "").replace(/-/g, " ");
    const value = n.params?.value ?? "-";
    const limit = n.params?.limit ?? "-";
    const metric = n.params?.metric_key ?? "";
    const metricLabel = metricLabels[metric] ?? metric;

    switch (n.type) {
        case "experiment_ended":
            return {
                title: "Koniec eksperymentu",
                message: `Doświadczenie "${name}" osiągnęło planowany czas zakończenia.`,
            };

        case "sensor_error":
            return {
                title: "Błąd odczytów",
                message: `Wstrzymano przesył danych z czujników w doświadczeniu "${name}".`,
            };

        case "experiment_ending_soon":
            return {
                title: "Zbliża się koniec eksperymentu",
                message: `Eksperyment "${name}" kończy się za 24 godziny.`,
            };

        case "experiment_starting_soon":
            return {
                title: "Planowany start",
                message: `Eksperyment "${name}" rozpocznie się za 24 godziny.`,
            };

        case "experiment_started":
            return {
                title: "Eksperyment rozpoczęty",
                message: `Eksperyment "${name}" właśnie się rozpoczął.`,
            };

        case "measurement_anomaly":
            return {
                title: "Anomalia w pomiarach",
                message: `W eksperymencie "${name}" wykryto problem: ${metricLabel} wynosi ${value} (próg: ${limit}).`,
            };

        case "collaborator_added":
            return {
                title: "Dodano do współtworzenia",
                message: `Możesz współtworzyć eksperyment "${name}".`,
            };

        case "collaborator_removed":
            return {
                title: "Usunięto ze współtworzenia",
                message: `Nie możesz już współtworzyć doświadczenia "${name}".`,
            };

        default:
            return {
                title: "Powiadomienie",
                message: name || n.type,
            };
    }
}