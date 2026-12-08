# users/models.py

from django.conf import settings
from django.db import models


class UserProfile(models.Model):
    class Role(models.TextChoices):
        STUDENT = "student", "Student"
        DOCTORAL_STUDENT = "doctoral_student", "Doctoral student"
        ACADEMIC_EMPLOYEE = "academic_employee", "Academic employee"
        ADMINISTRATIVE_WORKER = "administrative_worker", "Administrative worker"
        OTHER = "other", "Other"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="profile",
    )

    university = models.CharField(max_length=150, blank=True)

    department = models.CharField(max_length=150, blank=True)

    role = models.CharField(
        max_length=30,
        choices=Role.choices,
        default=Role.OTHER,
    )

    profile_picture = models.ImageField(
        upload_to="profile_pictures/",
        blank=True,
    )

    def __str__(self):
        return (
            f"{self.user.first_name} {self.user.last_name}"
            f" | {self.department}"
        )

class DismissedNotification(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="dismissed_notifications"
    )
    notification_id = models.CharField(max_length=100)
    dismissed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "notification_id"],
                name="unique_user_dismissed_notification"
            )
        ]

    def __str__(self):
        return f"{self.user.username} dismissed {self.notification_id}"

# historia powiadomień z podziałem na typ
class NotificationRecord(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notification_records",
    )
    notification_id = models.CharField(max_length=100)
    type = models.CharField(max_length=50)
    experiment_id = models.IntegerField(null=True, blank=True)
    params = models.JSONField(default=dict)
    created_at = models.DateTimeField()
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "notification_id"],
                name="unique_user_notification_record",
            )
        ]
        ordering = ["-created_at"]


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

# dla alertów push musimy 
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
                name="unique_user_push_alert_state",
            )
        ]


class PushDeliveryLog(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="push_delivery_logs",
    )
    alert_key = models.CharField(max_length=150)
    notification_id = models.CharField(max_length=100)
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [
            models.Index(fields=["user", "sent_at"])
        ]


class PushTicket(models.Model):
    delivery = models.ForeignKey(
        PushDeliveryLog,
        on_delete=models.CASCADE,
        related_name="tickets",
    )
    device = models.ForeignKey(
        PushDevice,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    ticket_id = models.CharField(max_length=255, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    checked_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=20, default="pending")
    error_code = models.CharField(max_length=100, blank=True)
