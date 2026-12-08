METRICS = {
    "air_temperature": "temperatura powietrza",
    "soil_temperature": "temperatura gleby",
    "air_humidity": "wilgotność powietrza",
    "soil_moisture": "wilgotność gleby",
    "pressure": "ciśnienie atmosferyczne",
}


def push_text(notification):
    params = notification.get("params", {})
    name = params.get("name", "")
    notif_type = notification["type"]

    if notif_type == "sensor_error":
        return (
            "Błąd odczytów",
            f'Wstrzymano przesył danych z czujników w doświadczeniu "{name}".',
        )

    if notif_type == "measurement_anomaly":
        metric = METRICS.get(
            params.get("metric_key"), "pomiar"
        )
        return (
            "Anomalia w pomiarach",
            f'{name}: {metric} = {params.get("value")} '
            f'(próg: {params.get("limit")}).',
        )

    if notif_type == "experiment_ended":
        return (
            "Koniec eksperymentu",
            f'Doświadczenie "{name}" osiągnęło planowany czas zakończenia.',
        )

    if notif_type == "experiment_ending_soon":
        return (
            "Zbliża się koniec eksperymentu",
            f'Eksperyment "{name}" kończy się za 24 godziny.',
        )

    if notif_type == "experiment_starting_soon":
        return (
            "Planowany start",
            f'Eksperyment "{name}" rozpocznie się za 24 godziny.',
        )

    if notif_type == "experiment_started":
        return (
            "Eksperyment rozpoczęty",
            f'Eksperyment "{name}" właśnie się rozpoczął.',
        )

    if notif_type == "collaborator_added":
        return (
            "Dodano do współtworzenia",
            f'Możesz współtworzyć eksperyment "{name}".',
        )

    if notif_type == "collaborator_removed":
        return (
            "Usunięto ze współtworzenia",
            f'Nie możesz już współtworzyć doświadczenia "{name}".',
        )

    return "Powiadomienie", str(name)