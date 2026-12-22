from django.urls import path

from .views import UserNotificationHistoryView, DismissNotificationView, PushDeviceView, UserNotificationsView

urlpatterns = [
    path('notifications/', UserNotificationsView.as_view(), name='user-notifications'),
    path('notifications/dismiss/', DismissNotificationView.as_view(), name='notification-dismiss'),
    path("notifications/history/", UserNotificationHistoryView.as_view(), name="user-notifications-history"),
    path("notifications/devices/", PushDeviceView.as_view(), name="push-device")
]