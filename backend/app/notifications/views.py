from django.shortcuts import render
from django.db import transaction
from django.utils import timezone

from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from .models import Notification, PushDevice
from .notification_service import (collect_notifications, save_notification_snapshots)

# Create your views here.

class UserNotificationsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        notifications = collect_notifications(request.user)

        save_notification_snapshots(
            request.user,
            notifications,
        )

        return Response(notifications)



class DismissNotificationView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):

        notification_id = request.data.get("notification_id")

        if (
            not isinstance(notification_id, str)
            or not notification_id
            or len(notification_id) > 100
        ):
            return Response(
                {"detail": "Invalid notification_id."},
                status=status.HTTP_400_BAD_REQUEST
            )

        now = timezone.now()

        notifications = Notification.objects.filter(
            user=request.user,
            notification_id=notification_id
        )

        with transaction.atomic():

            notifications.filter(
                dismissed_at__isnull=True
            ).update(dismissed_at=now)

            notifications.filter(
                read_at__isnull=True
            ).update(read_at=now)

        return Response(
            status=status.HTTP_204_NO_CONTENT
        )



class UserNotificationHistoryView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):

        records = Notification.objects.filter(
            user=request.user
        ).order_by("-created_at")[:100]

        return Response([
            {
                "id": record.notification_id,
                "type": record.type,
                "experiment_id": record.experiment_id,
                "params": record.params,
                "created_at": record.created_at,
                "read_at": record.read_at,
                "dismissed_at": record.dismissed_at
            }
            for record in records
        ])



class PushDeviceView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        token = request.data.get("token")
        platform = request.data.get("platform")

        if (
            not isinstance(token, str)
            or not token.startswith(
                ("ExponentPushToken[", "ExpoPushToken[")
            )
            or len(token) > 255
            or not token.endswith("]")
            or platform not in ("android", "ios")
        ):
            return Response(
                {"detail": "Invalid Expo push token/platform"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        PushDevice.objects.update_or_create(
            token=token,
            defaults={
                "user": request.user,
                "platform": platform,
                "is_active": True,
            },
        )

        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request):
        token = request.data.get("token")

        if not isinstance(token, str) or not token:
            return Response(
                {"detail": "token is required"},
                status=400,
            )

        PushDevice.objects.filter(
            token=token,
            user=request.user,
        ).delete()

        return Response(status=status.HTTP_204_NO_CONTENT)