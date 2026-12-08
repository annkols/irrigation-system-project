
from datetime import timedelta

from django.db.models import Q
from django.utils import timezone

from experiments.models import Experiment, CollaboratorEventNotification
from .models import DismissedNotification, NotificationRecord


def collect_notifications(user, *, include_dismissed=False):
    now = timezone.now()
    notifications = []

    dismissed_ids = set() if include_dismissed else set(
        DismissedNotification.objects.filter(user=user)
        .values_list("notification_id", flat=True)
    )

    user_experiments = Experiment.objects.filter(
        Q(owner=user) | Q(collaborator_memberships__user=user)
    ).distinct()

    for exp in user_experiments:

        # Koniec eksperymentu (planned_end nadszedł)
        notif_id = f"exp_ended_{exp.id}"
        if exp.planned_end_at and exp.planned_end_at <= now and not exp.finished_at:
            if notif_id not in dismissed_ids:
                notifications.append({
                    "id": notif_id,
                    "type": "experiment_ended",
                    "experiment_id": exp.id,
                    "params": {"name": exp.name},
                    "created_at": exp.planned_end_at
                })

        latest_measurement = exp.measurements.order_by('-created_at').first()

        # Błąd od czujników
        is_in_progress = exp.started_at and exp.started_at <= now and not exp.finished_at

        if is_in_progress:
            freq_seconds = getattr(exp, 'measurement_frequency_seconds', 900)
            # Dopuszczalny bufor: 2x częstotliwość pomiarów, ale nie mniej niż 30 minut
            threshold_seconds = max(freq_seconds * 2, 1800)
            incident_marker = latest_measurement.pk if latest_measurement else "no_measurements"
            sensor_notif_id = f"sensor_error_{exp.id}_{incident_marker}"

            has_sensor_error = False
            if not latest_measurement:
                if (now - exp.started_at).total_seconds() > threshold_seconds:
                    has_sensor_error = True
            else:
                if (now - latest_measurement.created_at).total_seconds() > threshold_seconds:
                    has_sensor_error = True

            if has_sensor_error and sensor_notif_id not in dismissed_ids:
                notifications.append({
                    "id": sensor_notif_id,
                    "type": "sensor_error",
                    "experiment_id": exp.id,
                    "params": {"name": exp.name},
                    "created_at": latest_measurement.created_at if latest_measurement else exp.started_at
                })

        # 24h przed planowanym końcem
        if exp.planned_end_at:
            end_warning_time = exp.planned_end_at - timedelta(hours=24)
            end_notif_id = f"exp_ending_soon_{exp.id}"

            if end_warning_time <= now and not exp.finished_at:
                if end_notif_id not in dismissed_ids:
                    notifications.append({
                        "id": end_notif_id,
                        "type": "experiment_ending_soon",
                        "experiment_id": exp.id,
                        "params": {"name": exp.name},
                        "created_at": end_warning_time
                    })


        # 24h przed planowanym rozpoczęciem
        if exp.started_at:
            start_warning_time = exp.started_at - timedelta(hours=24)
            start_notif_id = f"exp_starting_soon_{exp.id}"

            if start_warning_time <= now and (not exp.started_at or exp.started_at > now):
                if start_notif_id not in dismissed_ids:
                    notifications.append({
                        "id": start_notif_id,
                        "type": "experiment_starting_soon",
                        "experiment_id": exp.id,
                        "params": {"name": exp.name},
                        "created_at": start_warning_time
                    })

        # Moment rozpoczęcia eksperymentu
        if exp.started_at and exp.started_at <= now:
            start_notif_id = f"exp_started_{exp.id}"
            if start_notif_id not in dismissed_ids:
                notifications.append({
                    "id": start_notif_id,
                    "type": "experiment_started",
                    "experiment_id": exp.id,
                    "params": {"name": exp.name},
                    "created_at": exp.started_at
                })

        # anomalie w pomiarach
        if is_in_progress and latest_measurement:
            thresholds = {
                "air_temperature": {"max": 45.0, "min": 5.0, "key": "air_temperature"},
                "soil_temperature": {"max": 45.0, "min": 5.0, "key": "soil_temperature"},
                "air_humidity": {"max": 90.0, "min": 5.0, "key": "air_humidity"},
                "moisture_percent": {"max": 50.0, "min": 2.0, "key": "soil_moisture"},
                "pressure_hpa": {"max": 1050.0, "min": 900.0, "key": "pressure"}
            }

            checks = [
                ("air_temperature", latest_measurement.air_temperature),
                ("soil_temperature", latest_measurement.soil_temperature),
                ("air_humidity", latest_measurement.air_humidity),
                ("moisture_percent", latest_measurement.moisture_percent),
                ("pressure_hpa", latest_measurement.pressure_hpa),
            ]

            for field_key, value in checks:
                if value is None:
                    continue

                cfg = thresholds.get(field_key)
                if not cfg:
                    continue

                if exp.sensor_frequencies and cfg["key"] not in exp.sensor_frequencies:
                    continue

                is_anomaly = False
                condition_type = ""

                if "max" in cfg and value > cfg["max"]:
                    is_anomaly = True
                    condition_type = "max"
                elif "min" in cfg and value < cfg["min"]:
                    is_anomaly = True
                    condition_type = "min"

                if is_anomaly:
                    anomaly_notif_id = f"anomaly_{exp.id}_{field_key}_{latest_measurement.pk}"
                    if anomaly_notif_id not in dismissed_ids:
                        notifications.append({
                            "id": anomaly_notif_id,
                            "type": "measurement_anomaly",
                            "experiment_id": exp.id,
                            "params": {
                                "name": exp.name,
                                "metric_key": cfg["key"],
                                "value": value,
                                "limit": cfg[condition_type],
                                "condition": condition_type
                            },
                            "created_at": latest_measurement.created_at
                        })

    # Powiadomienia o collabolarors
    collab_events = CollaboratorEventNotification.objects.filter(user=user)
    for event in collab_events:
        event_notif_id = f"collab_event_{event.id}"

        if event_notif_id not in dismissed_ids:
            type_name = "collaborator_added" if event.event_type == "added" else "collaborator_removed"
            notifications.append({
                "id": event_notif_id,
                "type": type_name,
                "experiment_id": event.experiment.id,
                "params": {
                    "name": event.experiment.name,
                },
                "created_at": event.created_at
            })

    return notifications


def save_notification_snapshots(user, notifications):
    dismissed_ids = set(
        DismissedNotification.objects.filter(user=user)
        .values_list("notification_id", flat=True)
    )

    for notification in notifications:
        NotificationRecord.objects.get_or_create(
            user=user,
            notification_id=notification["id"],
            defaults={
                "type": notification["type"],
                "experiment_id": notification.get("experiment_id"),
                "params": notification.get("params", {}),
                "created_at": notification["created_at"],
                "read_at": (
                    timezone.now()
                    if notification["id"] in dismissed_ids
                    else None
                ),
            },
        )
