from django.db import models
from django.conf import settings

# wszystkie powiadomienia
class Notification(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    notification_id = models.CharField(max_length=100)
    type = models.CharField(max_length=50)
    experiment_id = models.IntegerField(null=True, blank=True)
    params = models.JSONField(default=dict)
    created_at = models.DateTimeField()
    read_at = models.DateTimeField(null=True, blank=True)
    dismissed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "notification_id"],
                name="user_notification_record_unique",
            )
        ]
        indexes = [
            models.Index(fields=["user", "-created_at"])
        ]
        ordering = ["-created_at"]

# urządzenia mobilne na które wysyłane są powiadomienia push
class PushDevice(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="push_devices",
    )
    token = models.CharField(max_length=255, unique=True)
    platform = models.CharField(max_length=10)
    is_active = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)


# zapobiega wysyłaniu powiadomien zbyt często z podziałem na kategorie
class PushAlertState(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
    )

    alert_key = models.CharField(max_length=150)
    active = models.BooleanField(default=False)
    last_sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "alert_key"],
                name="user_push_alert_state_unique"
            )
        ]

# wysyłane powiadomienia push
class PushDelivery(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="push_deliveries",
    )
    device = models.ForeignKey(
        PushDevice,
        on_delete=models.SET_NULL,
        null=True,
        blank=True
    )

    ticket_id = models.CharField(max_length=255, unique=True, blank=True, null=True)
    alert_key = models.CharField(max_length=150)
    notification_id = models.CharField(max_length=100)
    sent_at = models.DateTimeField(auto_now_add=True)
    checked_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=20, default="pending")

    class Meta:
        indexes = [
            models.Index(fields=["user", "sent_at"])
        ]