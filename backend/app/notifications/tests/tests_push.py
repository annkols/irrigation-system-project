from datetime import timedelta

from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from rest_framework.test import APITestCase

from notifications.models import Notification, PushAlertState, PushDelivery, PushDevice
from notifications.push_text import push_text
from notifications.push_service import (
    alert_key,
    check_push_receipts,
    dispatch_user_pushes,
    send_to_expo,
)

User = get_user_model()

class PushDeviceTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="mobile-user", email="mobile@example.com", is_active=True
        )
        self.client.force_authenticate(user=self.user)
        self.url = reverse("push-device")
        self.token = "ExpoPushToken[test-device]"

    def test_register_and_unregister_device(self):
        data = {"token": self.token, "platform": "android"}

        for _ in range(2):
            response = self.client.post(self.url, data, format="json")
            self.assertEqual(response.status_code, 204)

        devices = PushDevice.objects.filter(user=self.user, token=self.token)
        self.assertEqual(devices.count(), 1)
        self.assertTrue(devices.get().is_active)

        response = self.client.delete(
            self.url, {"token": self.token}, format="json"
        )
        self.assertEqual(response.status_code, 204)
        self.assertFalse(devices.filter(is_active=True).exists())

    def test_invalid_token_is_rejected(self):
        response = self.client.post(
            self.url, {"token": "invalid", "platform": "android"}, format="json"
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(PushDevice.objects.filter(user=self.user).exists())


class PushServiceTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="push-user", email="push@example.com", is_active=True
        )
        self.device = PushDevice.objects.create(
            user=self.user, token="ExpoPushToken[push-test]", platform="android"
        )

    def make_alert(self, pot=1, metric="soil_moisture", notif_type="sensor_error"):
        params = {"name": "Sensor test", "pot": pot, "metric_key": metric}
        if notif_type == "measurement_anomaly":
            params.update(value=65, limit=50, condition="max")

        return {
            "id": f"{notif_type}_1_{pot}_{metric}_test",
            "type": notif_type,
            "experiment_id": 1,
            "params": params,
            "created_at": timezone.now(),
        }

    def test_push_scope_and_text_for_shared_and_soil_readings(self):
        shared = self.make_alert(metric="pressure", notif_type="measurement_anomaly")
        shared["params"].pop("pot")
        self.assertNotIn("doniczki", push_text(shared)[1])
        self.assertNotIn("None", push_text(shared)[1])
        soil = self.make_alert(pot=2, notif_type="measurement_anomaly")
        self.assertIn("doniczki 2", push_text(soil)[1])
        missing = [self.make_alert() for _ in range(3)]
        for item, pots in zip(missing, ([], [1], [2])):
            item["params"] = {"name": "Sensor test", "missing_pots": pots}
        self.assertEqual(len({alert_key(item) for item in missing}), 3)
        self.assertNotIn("doniczki", push_text(missing[0])[1])
        self.assertIn("doniczki 2", push_text(missing[2])[1])

    def make_event(self):
        return {
            "id": "exp_started_1",
            "type": "experiment_started",
            "experiment_id": 1,
            "params": {"name": "Sensor test"},
            "created_at": timezone.now(),
        }

    @patch("notifications.push_service.send_to_expo")
    @patch("notifications.push_service.collect_notifications")
    def test_sensor_alert_cooldown(self, collect, send):
        for notif_type in ("sensor_error", "measurement_anomaly"):
            with self.subTest(notif_type=notif_type):
                item = self.make_alert(notif_type=notif_type)
                collect.return_value = [item]
                send.side_effect = [
                    [(self.device, f"{notif_type}-ticket-1")],
                    [(self.device, f"{notif_type}-ticket-2")],
                ]

                self.assertEqual(dispatch_user_pushes(self.user), 1)
                self.assertEqual(dispatch_user_pushes(self.user), 0)

                PushAlertState.objects.filter(
                    user=self.user, alert_key=alert_key(item)
                ).update(last_sent_at=timezone.now() - timedelta(hours=5))

                self.assertEqual(dispatch_user_pushes(self.user), 1)

        self.assertEqual(send.call_count, 4)
        self.assertEqual(PushDelivery.objects.filter(user=self.user).count(), 4)

    @patch("notifications.push_service.send_to_expo")
    @patch("notifications.push_service.collect_notifications")
    def test_cooldown_is_independent_and_has_no_daily_limit(self, collect, send):
        items = [
            self.make_alert(pot=1),
            self.make_alert(pot=1, notif_type="measurement_anomaly"),
            self.make_alert(pot=2, notif_type="measurement_anomaly"),
            self.make_alert(
                pot=1,
                metric="air_temperature",
                notif_type="measurement_anomaly",
            ),
        ]
        collect.return_value = items
        send.side_effect = [
            [(self.device, f"ticket-{i}")] for i in range(len(items))
        ]

        self.assertEqual(dispatch_user_pushes(self.user), 4)
        self.assertEqual(dispatch_user_pushes(self.user), 0)
        self.assertEqual(send.call_count, 4)

    @patch("notifications.push_service.send_to_expo")
    @patch("notifications.push_service.collect_notifications")
    def test_experiment_event_is_sent_only_once(self, collect, send):
        item = self.make_event()
        collect.return_value = [item]
        send.return_value = [(self.device, "event-ticket")]

        self.assertEqual(dispatch_user_pushes(self.user), 1)

        PushAlertState.objects.filter(
            user=self.user, alert_key=alert_key(item)
        ).update(
            last_sent_at=timezone.now() - timedelta(hours=5),
            active=False,
        )

        self.assertEqual(dispatch_user_pushes(self.user), 0)
        send.assert_called_once()

    @patch("notifications.push_service.send_to_expo")
    @patch("notifications.push_service.collect_notifications")
    def test_dismissed_alert_is_not_sent(self, collect, send):
        item = self.make_alert()
        collect.return_value = [item]

        Notification.objects.create(
            user=self.user,
            notification_id=item["id"],
            type=item["type"],
            experiment_id=item["experiment_id"],
            params=item["params"],
            created_at=item["created_at"],
            dismissed_at=timezone.now(),
        )

        self.assertEqual(dispatch_user_pushes(self.user), 0)
        send.assert_not_called()

    @patch("notifications.push_service.send_to_expo")
    @patch("notifications.push_service.collect_notifications")
    def test_history_is_saved_without_active_device(self, collect, send):
        item = self.make_event()
        collect.return_value = [item]
        self.device.is_active = False
        self.device.save(update_fields=["is_active"])

        self.assertEqual(dispatch_user_pushes(self.user), 0)
        send.assert_not_called()
        self.assertTrue(Notification.objects.filter(
            user=self.user, notification_id=item["id"]
        ).exists())

    @patch("notifications.push_service.requests.post")
    def test_send_to_expo_accepts_event_without_pot(self, post):
        post.return_value.json.return_value = {
            "data": [{"status": "ok", "id": "expo-ticket"}]
        }

        tickets = send_to_expo([self.device], self.make_event())

        self.assertEqual(tickets, [(self.device, "expo-ticket")])
        payload = post.call_args.kwargs["json"]
        self.assertEqual(payload[0]["to"], self.device.token)
        self.assertEqual(payload[0]["data"]["type"], "experiment_started")

    @patch("notifications.push_service.requests.post")
    def test_receipt_updates_delivery_and_disables_invalid_device(self, post):
        delivery = PushDelivery.objects.create(
            user=self.user,
            device=self.device,
            ticket_id="receipt-ticket",
            alert_key="event:exp_started_1",
            notification_id="exp_started_1",
        )
        PushDelivery.objects.filter(pk=delivery.pk).update(
            sent_at=timezone.now() - timedelta(minutes=20)
        )

        post.return_value.json.return_value = {
            "data": {
                "receipt-ticket": {
                    "status": "error",
                    "details": {"error": "DeviceNotRegistered"},
                }
            }
        }

        self.assertEqual(check_push_receipts(), 1)

        delivery.refresh_from_db()
        self.device.refresh_from_db()

        self.assertEqual(delivery.status, "error")
        self.assertIsNotNone(delivery.checked_at)
        self.assertFalse(self.device.is_active)
