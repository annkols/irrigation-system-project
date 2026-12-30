from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone

from rest_framework.test import APITestCase

from experiments.models import Experiment, Pot, Treatment
from measurements.models import Measurement
from notifications.models import Notification

User = get_user_model()


class NotificationTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="notification-owner",
            email="notification-owner@example.com",
            password="test-password-123",
            is_active=True,
        )
        self.client.force_authenticate(user=self.user)

        self.experiment = Experiment.objects.create(
            name="Sensor test",
            owner=self.user,
            sensor_set_id=1,
            started_at=timezone.now() - timedelta(hours=2),
            measurement_frequency_seconds=60,
            sensor_frequencies={"soil_moisture": 60},
        )

        self.treatment = Treatment.objects.create(
            experiment=self.experiment,
            name="Control",
        )
        self.create_pot(1)


    def create_pot(self, number, monitored=True):
        return Pot.objects.create(
            experiment=self.experiment,
            treatment=self.treatment,
            label=f"P{number}",
            replicate_number=number,
            position=number,
            is_monitored=monitored,
        )


    def create_measurement(self, seconds_ago, pot=1, **values):
        measurement = Measurement.objects.create(
            experiment=self.experiment,
            station_number=self.experiment.sensor_set_id,
            pot_number=pot,
            **values,
        )

        Measurement.objects.filter(pk=measurement.pk).update(
            created_at=timezone.now() - timedelta(seconds=seconds_ago)
        )
        measurement.refresh_from_db()
        return measurement


    def get_notifications(self, notif_type=None):
        response = self.client.get(reverse("user-notifications"))
        self.assertEqual(response.status_code, 200)

        if notif_type is None:
            return response.data

        return [
            item for item in response.data
            if item["type"] == notif_type
        ]

    def dismiss(self, notification_id):
        response = self.client.post(
            reverse("notification-dismiss"),
            {"notification_id": notification_id},
            format="json",
        )
        self.assertEqual(response.status_code, 204)


    # Brakujące pomiary

    def test_missing_measurements_create_sensor_alert(self):
        alerts = self.get_notifications("sensor_error")

        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["experiment_id"], self.experiment.pk)
        self.assertEqual(alerts[0]["params"]["missing_count"], 1)
        self.assertEqual(alerts[0]["params"]["missing_metrics"], ["soil_moisture"])
        self.assertEqual(alerts[0]["params"]["missing_pots"], [1])

    def test_no_alert_before_two_measurement_intervals(self):
        self.experiment.started_at = timezone.now() - timedelta(seconds=60)
        self.experiment.save(update_fields=["started_at"])

        self.assertEqual(self.get_notifications("sensor_error"), [])

    def test_new_outage_reappears_after_previous_one_was_dismissed(self):
        old_alert = self.get_notifications("sensor_error")[0]
        self.dismiss(old_alert["id"])

        self.assertEqual(self.get_notifications("sensor_error"), [])

        measurement = self.create_measurement(
            seconds_ago=20,
            moisture_percent=30,
        )
        self.assertEqual(self.get_notifications("sensor_error"), [])

        Measurement.objects.filter(pk=measurement.pk).update(
            created_at=timezone.now() - timedelta(minutes=5)
        )

        alerts = self.get_notifications("sensor_error")
        self.assertEqual(len(alerts), 1)
        self.assertNotEqual(alerts[0]["id"], old_alert["id"])



    def test_sensors_are_checked_independently(self):
        self.experiment.sensor_frequencies = {
            "soil_moisture": 60,
            "air_temperature": 300,
        }
        self.experiment.save(update_fields=["sensor_frequencies"])

        self.create_measurement(
            seconds_ago=700,
            moisture_percent=30,
            air_temperature=20,
        )
        self.create_measurement(
            seconds_ago=20,
            moisture_percent=30,
            air_temperature=None,
        )

        alerts = self.get_notifications("sensor_error")
        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["params"]["missing_metrics"], ["air_temperature"])



    def test_sensor_uses_its_own_frequency(self):
        self.experiment.sensor_frequencies = {
            "soil_moisture": 60,
            "air_temperature": 300,
        }
        self.experiment.save(update_fields=["sensor_frequencies"])

        self.create_measurement(
            seconds_ago=180,
            moisture_percent=30,
            air_temperature=20,
        )

        alerts = self.get_notifications("sensor_error")
        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["params"]["missing_metrics"], ["soil_moisture"])



    def test_pots_are_checked_independently(self):
        self.create_pot(2)
        self.create_measurement(seconds_ago=20, pot=1, moisture_percent=30)

        alerts = self.get_notifications("sensor_error")

        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["params"]["missing_pots"], [2])

    def test_missing_soil_sensors_are_grouped_per_pot(self):
        self.experiment.sensor_frequencies = {
            "soil_moisture": 60,
            "soil_temperature": 60,
        }
        self.experiment.save(update_fields=["sensor_frequencies"])
        self.create_pot(2)

        alerts = self.get_notifications("sensor_error")

        self.assertEqual(len(alerts), 2)
        self.assertCountEqual([item["params"]["missing_pots"] for item in alerts], [[1], [2]])
        for item in alerts:
            self.assertEqual(item["params"]["missing_count"], 2)
            self.assertEqual(item["params"]["missing_metrics"], ["soil_moisture", "soil_temperature"])

    def test_missing_shared_readings_are_counted_once_per_experiment(self):
        self.experiment.sensor_frequencies = {"pressure": 60, "light": 60, "soil_moisture": 60}
        self.experiment.save(update_fields=["sensor_frequencies"])
        self.create_pot(2)
        self.create_measurement(seconds_ago=20, pot=1, moisture_percent=30, light_lux=90)

        alerts = self.get_notifications("sensor_error")
        self.assertEqual(len(alerts), 2)
        by_metric = {item["params"]["missing_metrics"][0]: item["params"] for item in alerts}
        self.assertEqual(by_metric["pressure"]["missing_pots"], [])
        self.assertEqual(by_metric["pressure"]["missing_count"], 1)
        self.assertEqual(by_metric["soil_moisture"]["missing_pots"], [2])

    def test_shared_anomalies_use_latest_reading_across_monitored_pots(self):
        self.experiment.sensor_frequencies = {
            "pressure": 60, "air_temperature": 60, "air_humidity": 60, "light": 60,
            "soil_temperature": 60, "soil_moisture": 60,
        }
        self.experiment.save(update_fields=["sensor_frequencies"])
        self.create_pot(2)
        self.create_pot(3)
        self.create_pot(4, monitored=False)
        for pot in (1, 2, 3):
            self.create_measurement(
                seconds_ago=30 - pot * 7, pot=pot, pressure_hpa=717.98,
                air_temperature=50, air_humidity=95, light_lux=90,
                moisture_percent=65, soil_temperature=50,
            )
        self.create_measurement(seconds_ago=1, pot=4, pressure_hpa=990)
        alerts = self.get_notifications("measurement_anomaly")
        self.assertCountEqual(
            [(item["params"]["metric_key"], item["params"].get("pot")) for item in alerts],
            [("pressure", None), ("air_temperature", None), ("air_humidity", None)]
            + [(metric, pot) for metric in ("soil_moisture", "soil_temperature") for pot in (1, 2, 3)],
        )
        pressure = next(item for item in alerts if item["params"]["metric_key"] == "pressure")
        self.assertNotIn("pot", pressure["params"])
        self.assertEqual(pressure["params"]["value"], 717.98)
        self.assertEqual(self.get_notifications("sensor_error"), [])
        self.dismiss(pressure["id"])
        self.assertEqual(len(self.get_notifications("measurement_anomaly")), 8)
        self.create_measurement(seconds_ago=0, pot=1, pressure_hpa=995)
        self.assertEqual(len(self.get_notifications("measurement_anomaly")), 8)

    def test_unmonitored_pot_is_ignored(self):
        self.create_pot(2, monitored=False)
        self.create_measurement(seconds_ago=20, pot=1, moisture_percent=30)

        self.assertEqual(self.get_notifications("sensor_error"), [])



    # Anomalie

    def test_normal_measurement_does_not_create_anomaly(self):
        self.create_measurement(seconds_ago=20, moisture_percent=30)

        self.assertEqual(self.get_notifications("measurement_anomaly"), [])
        self.assertEqual(self.get_notifications("sensor_error"), [])

    def test_anomalies_are_checked_independently_per_pot(self):
        self.create_pot(2)
        self.create_measurement(seconds_ago=20, pot=1, moisture_percent=65)
        self.create_measurement(seconds_ago=20, pot=2, moisture_percent=1)

        alerts = self.get_notifications("measurement_anomaly")
        self.assertEqual(len(alerts), 2)

        by_pot = {item["params"]["pot"]: item for item in alerts}

        self.assertEqual(by_pot[1]["params"]["condition"], "max")
        self.assertEqual(by_pot[1]["params"]["limit"], 50)
        self.assertEqual(by_pot[1]["params"]["value"], 65)

        self.assertEqual(by_pot[2]["params"]["condition"], "min")
        self.assertEqual(by_pot[2]["params"]["limit"], 2)
        self.assertEqual(by_pot[2]["params"]["value"], 1)

        self.assertNotEqual(by_pot[1]["id"], by_pot[2]["id"])

    def test_stale_anomaly_is_reported_as_missing_measurement(self):
        self.create_measurement(seconds_ago=180, moisture_percent=65)

        self.assertEqual(self.get_notifications("measurement_anomaly"), [])
        self.assertEqual(len(self.get_notifications("sensor_error")), 1)



    # Cykl życia eksperymentu

    def test_starting_soon_notification(self):
        self.experiment.started_at = timezone.now() + timedelta(hours=12)
        self.experiment.save(update_fields=["started_at"])

        alerts = self.get_notifications("experiment_starting_soon")

        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["experiment_id"], self.experiment.pk)
        self.assertEqual(self.get_notifications("experiment_started"), [])
        self.assertEqual(self.get_notifications("sensor_error"), [])



    def test_started_notification(self):
        alerts = self.get_notifications("experiment_started")
        self.assertEqual(len(alerts), 1)
        self.assertEqual(alerts[0]["experiment_id"], self.experiment.pk)



    def test_ending_soon_notification(self):
        self.experiment.planned_end_at = timezone.now() + timedelta(hours=12)
        self.experiment.save(update_fields=["planned_end_at"])

        self.assertEqual(len(self.get_notifications("experiment_ending_soon")), 1)
        self.assertEqual(self.get_notifications("experiment_ended"), [])



    def test_planned_end_has_passed(self):
        self.experiment.planned_end_at = timezone.now() - timedelta(minutes=10)
        self.experiment.save(update_fields=["planned_end_at"])

        self.assertEqual(len(self.get_notifications("experiment_ended")), 1)
        self.assertEqual(self.get_notifications("experiment_ending_soon"), [])



    def test_finished_experiment_does_not_generate_sensor_alerts(self):
        self.experiment.finished_at = timezone.now()
        self.experiment.planned_end_at = timezone.now() - timedelta(minutes=5)
        self.experiment.save(update_fields=["finished_at", "planned_end_at"])

        self.assertEqual(self.get_notifications("sensor_error"), [])
        self.assertEqual(self.get_notifications("measurement_anomaly"), [])
        self.assertEqual(self.get_notifications("experiment_ended"), [])



    # Historia i odrzucanie powiadomień

    def test_notification_history_does_not_create_duplicates(self):
        alert = self.get_notifications("sensor_error")[0]
        self.get_notifications()

        records = Notification.objects.filter(
            user=self.user, notification_id=alert["id"]
        )
        self.assertEqual(records.count(), 1)



    def test_dismissed_notification_is_preserved_in_history(self):
        alert = self.get_notifications("sensor_error")[0]

        self.dismiss(alert["id"])
        self.assertEqual(self.get_notifications("sensor_error"), [])

        record = Notification.objects.get(
            user=self.user, notification_id=alert["id"]
        )
        self.assertIsNotNone(record.dismissed_at)
        self.assertIsNotNone(record.read_at)

        response = self.client.get(reverse("user-notifications-history"))
        self.assertEqual(response.status_code, 200)
        self.assertIn(alert["id"], [item["id"] for item in response.data])



    def test_user_cannot_dismiss_another_users_notification(self):
        other = User.objects.create_user(
            username="other", email="other@example.com"
        )
        record = Notification.objects.create(
            user=other,
            notification_id="private-event",
            type="experiment_started",
            created_at=timezone.now(),
        )

        self.dismiss(record.notification_id)
        record.refresh_from_db()

        self.assertIsNone(record.dismissed_at)
        self.assertIsNone(record.read_at)

    def test_recent_pump_only_record_does_not_hide_sensor_outage(self):
    
            sensor_measurement = Measurement.objects.create(
                experiment=self.experiment,
                station_number=1,
                pot_number=1,
                moisture_percent=24.0,
            )
            Measurement.objects.filter(pk=sensor_measurement.pk).update(
                created_at=timezone.now() - timedelta(minutes=10)
            )
    
            Measurement.objects.create(
                experiment=self.experiment,
                station_number=1,
                pot_number=1,
                pump_on=True,
            )
    
            alerts = self.get_notifications("sensor_error")

            self.assertEqual(len(alerts), 1)
            self.assertEqual(alerts[0]["params"]["missing_count"], 1)
            self.assertEqual(
                alerts[0]["params"]["missing_metrics"],
                ["soil_moisture"],
            )


    def test_newer_other_sensor_reading_does_not_hide_soil_temperature_anomaly(self):

        self.experiment.sensor_frequencies = {
            "soil_temperature": 60,
            "light": 80
        }

        self.experiment.save(
            update_fields=["sensor_frequencies"]
        )

        high_temperature = self.create_measurement(
            seconds_ago=30,
            soil_temperature=80.0
        )

        self.create_measurement(
            seconds_ago=10,
            light_lux=120.0
        )

        alerts = self.get_notifications("measurement_anomaly")

        self.assertEqual(len(alerts), 1)

        anomaly = alerts[0]

        self.assertEqual(
            anomaly["id"],
            f"anomaly_{self.experiment.pk}_1_soil_temperature_{high_temperature.pk}"
        )

        self.assertEqual(
            anomaly["params"]["metric_key"],
            "soil_temperature"
        )

        self.assertEqual(anomaly["params"]["pot"], 1)
        self.assertEqual(anomaly["params"]["value"], 80.0)
        self.assertEqual(anomaly["params"]["limit"], 45.0)
        self.assertEqual(anomaly["params"]["condition"], "max")

    def test_notifications_are_sorted_from_newest_to_oldest(self):

        self.create_measurement(
            seconds_ago=20,
            moisture_percent=65.0
        )

        notifications = self.get_notifications()

        self.assertGreaterEqual(len(notifications), 2)

        self.assertEqual(
            notifications[0]["type"],
            "measurement_anomaly"
        )

        created_at_values = [
            item["created_at"]
            for item in notifications
        ]

        self.assertEqual(
            created_at_values,
            sorted(created_at_values, reverse=True)
        )
