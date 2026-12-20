from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from experiments.models import Experiment
from measurements.models import Measurement
from users.models import DismissedNotification

User = get_user_model()

class UserNotificationTests(APITestCase):

    def setUp(self):

        self.user = get_user_model().objects.create_user(
            username="notification-owner",
            email="notification-owner@example.com",
            password="test-password-123",
        )

        self.client.force_authenticate(user=self.user)

        self.experiment = Experiment.objects.create(
            name="Sensor test",
            owner=self.user,
            sensor_set_id=1,
            started_at=timezone.now() - timedelta(hours=2),
            measurement_frequency_seconds=60,
        )


    def test_missing_measurements_create_sensor_alert(self):

        response = self.client.get(reverse("user-notifications"))

        self.assertEqual(response.status_code, 200)

        sensor_alert = next(item for item in response.data if item["type"] == "sensor_error")

        self.assertEqual(sensor_alert["id"], f"sensor_error_{self.experiment.pk}_no_measurements",)


    def test_new_outage_reappears_after_previous_one_was_dismissed(self):

        DismissedNotification.objects.create(
            user=self.user,
            notification_id=f"sensor_error_{self.experiment.pk}_no_measurements",
        )
        
        measurement = Measurement.objects.create(
            experiment=self.experiment,
            station_number=1,
            pot_number=1,
            moisture_percent=24.0,
        )

        Measurement.objects.filter(pk=measurement.pk).update(
            created_at=timezone.now() - timedelta(hours=1)
        )

        response = self.client.get(reverse("user-notifications"))

        sensor_alert = next(item for item in response.data if item["type"] == "sensor_error")
        self.assertEqual(sensor_alert["id"], f"sensor_error_{self.experiment.pk}_{measurement.pk}")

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

        response = self.client.get(reverse("user-notifications"))

        sensor_alert = next(item for item in response.data if item["type"] == "sensor_error")
        self.assertEqual(
            sensor_alert["id"],
            f"sensor_error_{self.experiment.pk}_{sensor_measurement.pk}",
        )

    def test_sensor_outage_waits_for_frequency_and_grace_period(self):

        measurement = Measurement.objects.create(
            experiment=self.experiment,
            station_number=1,
            pot_number=1,
            moisture_percent=24.0,
        )
        Measurement.objects.filter(pk=measurement.pk).update(
            created_at=timezone.now() - timedelta(minutes=4)
        )

        response = self.client.get(reverse("user-notifications"))

        self.assertFalse(any(item["type"] == "sensor_error" for item in response.data))

    def test_newer_other_sensor_reading_does_not_hide_soil_temperature_anomaly(self):

        high_temperature = Measurement.objects.create(
            experiment=self.experiment,
            station_number=1,
            pot_number=1,
            soil_temperature=80.0,
        )
        Measurement.objects.create(
            experiment=self.experiment,
            station_number=1,
            pot_number=1,
            light_lux=120.0,
        )

        response = self.client.get(reverse("user-notifications"))

        anomaly = next(
            item
            for item in response.data
            if item["type"] == "measurement_anomaly"
            and item["params"]["metric_key"] == "soil_temperature"
        )
        self.assertEqual(
            anomaly["id"],
            f"anomaly_{self.experiment.pk}_soil_temperature_{high_temperature.pk}",
        )
        self.assertEqual(anomaly["params"]["value"], 80.0)
        self.assertEqual(anomaly["params"]["limit"], 45.0)

    def test_notifications_are_sorted_from_newest_to_oldest(self):

        Measurement.objects.create(
            experiment=self.experiment,
            station_number=1,
            pot_number=1,
            soil_temperature=80.0,
        )

        response = self.client.get(reverse("user-notifications"))

        self.assertEqual(response.status_code, 200)
        self.assertGreaterEqual(len(response.data), 2)
        self.assertEqual(response.data[0]["type"], "measurement_anomaly")
        created_at_values = [item["created_at"] for item in response.data]
        self.assertEqual(created_at_values, sorted(created_at_values, reverse=True))
