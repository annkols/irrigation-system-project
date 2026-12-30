from django.contrib.auth import get_user_model

import logging
from datetime import timedelta

import requests
from django.db import transaction
from django.utils import timezone

from .models import PushDelivery, PushDevice, PushAlertState, Notification
from .notification_service import (collect_notifications, save_notification_snapshots)
from .push_text import push_text

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts"

MIN_GAP = timedelta(hours=4)

# "experiment_starting_soon", "experiment_ending_soon", "experiment_started", "experiment_ended", "sensor_error", "measurement_anomaly"
def alert_key(item):

    params = item.get("params", {})

    if item["type"] == "measurement_anomaly":
        return (
            f"anomaly:{item['experiment_id']}:"
            f"{params.get('pot', 'experiment')}:"
            f"{params.get('metric_key')}:"
            f"{params.get('condition')}"
        )

    if item["type"] == "sensor_error":
        pots = params.get("missing_pots") or []
        if len(pots) == 1:
            return f"sensor_error:{item['experiment_id']}:{pots[0]}"
        return f"sensor_error:{item['experiment_id']}"

    return f"event:{item['id']}"



def send_to_expo(devices, item):
    title, body = push_text(item)

    params = item.get("params", {})

    payload = [
        {
            "to": device.token,
            "title": title,
            "body": body,
            "sound": "default",
            "channelId": "alerts",
            "data": {
                "notification_id": item["id"],
                "type": item["type"],
                "experiment_id": item.get("experiment_id"),
                "pot_id": params.get("pot")
            }
        }
        for device in devices
    ]

    try:
        response = requests.post(
            EXPO_PUSH_URL,
            json=payload,
            timeout=10,
        )

        response.raise_for_status()
        entries = response.json().get("data", [])

        if isinstance(entries, dict):
            entries = [entries]

        if not isinstance(entries, list):
            logger.warning("Unexpected Expo response: %s", entries)
            return []

    except (requests.RequestException, ValueError) as exc:
        logger.warning("Expo push request failed: %s", exc)
        return []



    accepted_tickets = []

    for device, ticket in zip(devices, entries):
        if not isinstance(ticket, dict):
            continue

        if ticket.get("status") == "ok":
            ticket_id = ticket.get("id")

            if ticket_id:
                accepted_tickets.append((device, ticket_id))

        else:
            logger.warning("Expo rejected device %s: %s", device.pk, ticket,)

            if ((ticket.get("details") or {}).get("error")=="DeviceNotRegistered"):
                device.is_active = False
                device.save(update_fields=["is_active"])

    return accepted_tickets


def dispatch_user_pushes(user):

    notifications = collect_notifications(
        user,
        include_dismissed=True
    )

    save_notification_snapshots(user, notifications)

    dismissed_ids = set(
        Notification.objects.filter(
            user=user,
            dismissed_at__isnull=False
        ).values_list("notification_id", flat=True)
    )

    by_key = {
        alert_key(item): item
        for item in notifications
    }

    active_keys = set(by_key)

    # dezaktywacja rozwiązanych alertów
    PushAlertState.objects.filter(
        user=user,
        active=True
    ).exclude(
        alert_key__in=active_keys
    ).update(active=False)

    # aktywne urządzenia użytkownika
    devices = list(
        PushDevice.objects.filter(
            user=user,
            is_active=True
        )
    )

    if not devices:
        return 0

    now = timezone.now()
    sent_count = 0

    for key, item in by_key.items():

        # pomijanie odrzuconych powiadomień
        if item["id"] in dismissed_ids:
            continue

        is_sensor_alert = item["type"] in (
            "sensor_error",
            "measurement_anomaly"
        )

        # pomijanie starych zdarzeń
        if not is_sensor_alert:
            if item["created_at"] < now - timedelta(hours=24):
                continue

        with transaction.atomic():

            get_user_model().objects.select_for_update().get(
                pk=user.pk
            )

            state, _ = (
                PushAlertState.objects
                .select_for_update()
                .get_or_create(
                    user=user,
                    alert_key=key
                )
            )

            # ograniczenia częstotliwości alertów pomiarowych
            if is_sensor_alert:

                if (state.last_sent_at and now - state.last_sent_at < MIN_GAP):
                    continue

            # zdarzenia jednorazowe
            else:
                if state.last_sent_at:
                    continue

            # wysyłanie powiadomienia
            accepted_tickets = send_to_expo(devices, item)

            if not accepted_tickets:
                continue

            # zapisywanie informacji o wysyłce
            PushDelivery.objects.bulk_create([
                PushDelivery(
                    user=user,
                    device=device,
                    ticket_id=ticket_id,
                    alert_key=key,
                    notification_id=item["id"]
                )
                for device, ticket_id in accepted_tickets
            ])

            # aktualizacja stanu alertu
            state.active = True
            state.last_sent_at = timezone.now()

            state.save(
                update_fields=["active", "last_sent_at"]
            )

            sent_count += 1

    return sent_count


def check_push_receipts():
    now = timezone.now()

    pending_tickets = list(
        PushDelivery.objects.filter(
            checked_at__isnull=True,
            ticket_id__isnull=False,
            sent_at__lte=now - timedelta(minutes=15)
        ).order_by("sent_at")[:100]
    )

    if not pending_tickets:
        return 0

    ticket_ids = [
        ticket.ticket_id
        for ticket in pending_tickets
    ]

    try:
        response = requests.post(
            EXPO_RECEIPTS_URL,
            json={"ids": ticket_ids},
            timeout=10,
        )

        response.raise_for_status()
        receipts = response.json().get("data", {})

        if not isinstance(receipts, dict):
            logger.warning("Unexpected Expo receipt response")
            return 0

    except (requests.RequestException, ValueError) as exc:
        logger.warning("Expo receipt request failed: %s", exc)
        return 0

    checked_count = 0

    for ticket in pending_tickets:
        receipt = receipts.get(ticket.ticket_id)

        if not isinstance(receipt, dict):
            continue

        status = receipt.get("status")

        if status not in ("ok", "error"):
            continue

        ticket.status = status
        ticket.checked_at = now

        if status == "error":

            error_code = (
                (receipt.get("details") or {}).get("error", "")
            )

            if error_code == "DeviceNotRegistered" and ticket.device_id:
                PushDevice.objects.filter(
                    pk=ticket.device_id
                ).update(is_active=False)


        ticket.save(update_fields=[
            "status",
            "checked_at"
        ])

        checked_count += 1

    return checked_count
