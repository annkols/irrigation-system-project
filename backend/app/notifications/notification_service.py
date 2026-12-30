from datetime import timedelta
from hashlib import sha256

from django.db.models import Q
from django.utils import timezone


from .models import Notification

from experiments.models import Experiment


# zbieranie powiadomien
def collect_notifications(user, *, include_dismissed=False):

    now = timezone.now()
    notifications = []

    # pomijane powiadomienia
    dismissed_ids = set() if include_dismissed else set(
        Notification.objects.filter(user=user, dismissed_at__isnull=False)
        .values_list("notification_id", flat=True)
    )

    user_experiments = Experiment.objects.filter(Q(owner=user)).distinct()



    # informacje o dodaniu i usunięciu współpracowników
    collab_notifications = Notification.objects.filter(
        user=user,
        type__in=["collaborator_added", "collaborator_removed"]
    )

    for notif in collab_notifications:
        if notif.notification_id not in dismissed_ids:
            notifications.append({
                "id": notif.notification_id,
                "type": notif.type,
                "experiment_id": notif.experiment_id,
                "params": notif.params,
                "created_at": notif.created_at
            })



    for exp in user_experiments:

        has_started = exp.started_at and exp.started_at <= now and not exp.finished_at
        is_in_progress = exp.status == "in progress"
        is_finishing = exp.planned_end_at and exp.planned_end_at <= now and not exp.finished_at
        

        # 24h przed planowanym początkiem
        if exp.started_at:
            time_left_start =  exp.started_at - timedelta(hours=24)
            notif_id = f"exp_starting_soon_{exp.id}"

            if time_left_start <= now < exp.started_at:
                if notif_id not in dismissed_ids:
                    notifications.append({
                        "id": notif_id,
                        "type": "experiment_starting_soon",
                        "experiment_id": exp.id,
                        "params": {"name": exp.name},
                        "created_at": time_left_start
                    })



        # 24h przed planowanym końcem
        if exp.planned_end_at:
            time_left_end =  exp.planned_end_at - timedelta(hours=24)
            notif_id = f"exp_ending_soon_{exp.id}"

            if time_left_end <= now < exp.planned_end_at and not exp.finished_at:
                if notif_id not in dismissed_ids:
                    notifications.append({
                        "id": notif_id,
                        "type": "experiment_ending_soon",
                        "experiment_id": exp.id,
                        "params": {"name": exp.name},
                        "created_at": time_left_end
                    })



        # start eksperymentu
        notif_id = f"exp_started_{exp.id}"

        if has_started:
            if notif_id not in dismissed_ids:
                notifications.append({
                    "id": notif_id,
                    "type": "experiment_started",
                    "experiment_id": exp.id,
                    "params": {"name": exp.name},
                    "created_at": exp.started_at
                })



        # planowany koniec eksperymentu
        notif_id = f"exp_ended_{exp.id}"

        if is_finishing:
            if notif_id not in dismissed_ids:
                notifications.append({
                    "id": notif_id,
                    "type": "experiment_ended",
                    "experiment_id": exp.id,
                    "params": {"name": exp.name},
                    "created_at": exp.planned_end_at
                })




        # błędy czujników
        if is_in_progress:
            monitored_pots = list(
                exp.pots.filter(is_monitored=True).values_list("position", flat=True)
            )
            if not monitored_pots:
                continue
            missing_by_pot = {}

            # brakujące pomiary, z jsona z konfiguracją: pola modelu
            sensor_fields = {
                "soil_moisture": "moisture_percent",
                "air_temperature": "air_temperature",
                "air_humidity": "air_humidity",
                "light": "light_lux",
                "pressure": "pressure_hpa",
                "soil_temperature": "soil_temperature"
            }

            # anomalie pomiarów
            thresholds = {
                "air_temperature": {"max": 45.0, "min": 5.0},
                "soil_temperature": {"max": 45.0, "min": 5.0},
                "air_humidity": {"max": 90.0, "min": 5.0},
                "light_lux": {"min": 0},
                "pressure_hpa": {"max": 1050.0, "min": 900.0},
                "moisture_percent": {"max": 50.0, "min": 2.0}
            }

            frequencies = exp.sensor_frequencies or {
                sensor_key: exp.measurement_frequency_seconds
                for sensor_key in sensor_fields
            }

            for sensor_key, freq_seconds in frequencies.items():
                field_name = sensor_fields.get(sensor_key)
                if not field_name:
                    continue

                # Mega kopiuje wspólny odczyt do rekordów poszczególnych doniczek.
                readings = exp.measurements.filter(
                    created_at__gte=exp.started_at,
                    pot_number__in=monitored_pots,
                    **{f"{field_name}__isnull": False},
                ).order_by("-created_at", "-pk")
                positions = monitored_pots if sensor_key in ("soil_moisture", "soil_temperature") else [None]
                for position in positions:
                    scoped_readings = readings if position is None else readings.filter(pot_number=position)

                    # brakujące pomiary
                    threshold_seconds = freq_seconds * 2

                    latest_per_sensor_measurement = scoped_readings.first()

                    last_measurement_time = (
                        latest_per_sensor_measurement.created_at
                        if latest_per_sensor_measurement
                        else exp.started_at
                    )

                    measurement_marker = (
                        latest_per_sensor_measurement.pk
                        if latest_per_sensor_measurement
                        else "no_measurements"
                    )

                    elapsed_seconds = (now - last_measurement_time).total_seconds()

                    if elapsed_seconds > threshold_seconds:
                        missing_by_pot.setdefault(position, []).append({
                            "metric_key": sensor_key,
                            "measurement_marker": measurement_marker,
                            "detected_at": (
                                last_measurement_time
                                + timedelta(seconds=threshold_seconds)
                            ),
                        })
                        # Nie sprawdzamy anomalii dla nieaktualnego odczytu.
                        continue



                    # anomalie pomiarów
                    if latest_per_sensor_measurement:
                        checks = thresholds.get(field_name)

                        value = getattr(latest_per_sensor_measurement, field_name)

                        anomaly = None

                        if "max" in checks and value > checks["max"]:
                            anomaly = "max"

                        if "min" in checks and value < checks["min"]:
                            anomaly = "min"

                        if anomaly:
                            scope = position if position is not None else "experiment"
                            notif_id = f"anomaly_{exp.id}_{scope}_{sensor_key}_{latest_per_sensor_measurement.pk}"

                            if notif_id not in dismissed_ids:
                                notifications.append({
                                    "id": notif_id,
                                    "type": "measurement_anomaly",
                                    "experiment_id": exp.id,
                                    "params": {
                                        "name": exp.name,
                                        "metric_key": sensor_key,
                                        **({"pot": position} if position is not None else {}),
                                        "value": value,
                                        "limit": checks[anomaly],
                                        "condition": anomaly},
                                    "created_at": latest_per_sensor_measurement.created_at
                                })

            # Jeden alert dla wspólnych czujników i po jednym dla każdej doniczki.
            for position, missing_readings in missing_by_pot.items():
                incident_signature = "|".join(
                    sorted(
                        f"{position}:{item['metric_key']}:{item['measurement_marker']}"
                        for item in missing_readings
                    )
                )
                incident_marker = sha256(
                    incident_signature.encode("utf-8")
                ).hexdigest()[:16]
                notif_id = f"sensor_error_{exp.id}_{incident_marker}"

                if notif_id not in dismissed_ids:
                    notifications.append({
                        "id": notif_id,
                        "type": "sensor_error",
                        "experiment_id": exp.id,
                        "params": {
                            "name": exp.name,
                            "missing_count": len(missing_readings),
                            "missing_pots": [] if position is None else [position],
                            "missing_metrics": sorted({
                                item["metric_key"] for item in missing_readings
                            }),
                        },
                        "created_at": max(
                            item["detected_at"] for item in missing_readings
                        ),
                    })

    return sorted(
        notifications,
        key=lambda notification: notification["created_at"], reverse=True
    )

# zapis powiadomień do historii
def save_notification_snapshots(user, notifications):

    for notification in notifications:
        Notification.objects.get_or_create(
            user=user,
            notification_id=notification["id"],
            defaults={
                "type": notification["type"],
                "experiment_id": notification.get("experiment_id"),
                "params": notification.get("params", {}),
                "created_at": notification["created_at"]
            }
        )
