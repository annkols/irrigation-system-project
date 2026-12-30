import type { PlantNotification } from "@/types/notifications";

const metricLabels: Record<string, string> = {
    air_temperature: "Temperatura powietrza",
    soil_temperature: "Temperatura gleby",
    air_humidity: "Wilgotność powietrza",
    soil_moisture: "Wilgotność gleby",
    pressure: "Ciśnienie atmosferyczne",
    light: "Natężenie światła"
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
    const missingPots = n.params?.missing_pots;
    const pot = n.params?.pot ?? (missingPots?.length === 1 ? missingPots[0] : undefined);
    const location = pot != null ? ` dla doniczki ${pot}` : "";

    const condition = n.params?.condition === "max"
        ? "górny próg"
        : "dolny próg";

    switch (n.type) {
        case "experiment_ended":
            return {
                title: "Koniec eksperymentu",
                message: `Doświadczenie "${name}" osiągnęło planowany czas zakończenia.`,
            };

        case "sensor_error":
            return {
                title: "Błąd odczytów",
                message: `Wstrzymano przesył danych z czujników w doświadczeniu "${name}"${location}.`,
            };

        case "experiment_ending_soon":
            return {
                title: "Zbliża się koniec eksperymentu",
                message: `planowane zakończenie eksperymentu "${name}" nastąpi w ciągu 24 godzin.`,
            };

        case "experiment_starting_soon":
            return {
                title: "Planowany start",
                message: `Eksperyment "${name}" rozpocznie się w ciągu 24 godziny.`,
            };

        case "experiment_started":
            return {
                title: "Eksperyment rozpoczęty",
                message: `Eksperyment "${name}" właśnie się rozpoczął.`,
            };

        case "measurement_anomaly":
            return {
                title: "Anomalia w pomiarach",
                message: `W eksperymencie "${name}"${location} wykryto problem: ${metricLabel} wynosi ${value} i przekracza ${condition} (próg: ${limit}).`,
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
