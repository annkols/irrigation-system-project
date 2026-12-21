METRICS = {
    "air_temperature": "temperatura powietrza",
    "soil_temperature": "temperatura gleby",
    "air_humidity": "wilgotność powietrza",
    "light": "Jasność w luksach",
    "soil_moisture": "wilgotność gleby",
    "pressure": "ciśnienie atmosferyczne",
}

ANOMALIE = {
    "max": "górny próg",
    "min": "dolny próg"
}



def push_text(notification):
    
    notif_type = notification["type"]
    params = notification.get("params", {})

    exp_name = params.get("name", "")

    if notif_type == "collaborator_added":
        return (
            "Dodano do współtworzenia",
            f'Możesz współtworzyć eksperyment "{exp_name}".'
        )

    if notif_type == "collaborator_removed":
        return (
            "Usunięto ze współtworzenia",
            f'Nie możesz już współtworzyć doświadczenia "{exp_name}".'
        )



    if notif_type == "experiment_starting_soon":
        return (
            "Planowany start:",
            f'Eksperyment "{exp_name}" rozpocznie się za 24 godziny.'
        )
    
    if notif_type == "experiment_ending_soon":
        return (
            "Zbliża się koniec eksperymentu:",
            f'Planowany czas zakończenia eksperymentu "{exp_name}" minie za 24 godziny.'
        )



    if notif_type == "experiment_started":
        return (
            "Eksperyment rozpoczęty:",
            f'Twój eksperyment "{exp_name}" właśnie się rozpoczął.'
        )


    if notif_type == "experiment_ended":
        return (
            "Koniec eksperymentu:",
            f'Twój eksperyment "{exp_name}" osiągnął planowany czas zakończenia.'
        )



    sensor = METRICS.get(params.get("metric_key"), "pomiar")
    
    if notif_type == "sensor_error":

        return (
            f"Błąd odczytów sensora {sensor}:",
            f'Wstrzymano przesył danych z czujnika {sensor} w doświadczeniu "{exp_name}" dla doniczki {params.get("pot")}.'
        )

    if notif_type == "measurement_anomaly":

        return (
            f"Anomalia w pomiarach {sensor}:",
            f'Ostatni pomiar {sensor} w doświadczeniu  {exp_name} dla doniczki {params.get("pot")}: {params.get("value")} przekroczył {ANOMALIE.get(params.get("condition"))}: {params.get("limit")}).'
        )

    return 