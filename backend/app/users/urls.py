from django.urls import path
from .views import (
    CurrentUserView,
    LoginView,
    LogoutView,
    RegisterView,
    TokenRefreshView,
    UserActivateView,
    UserDeactivateView,
    UserDeleteView,
    UserSelfDeleteView,
    UserDetailView,
    UserListView,
    UserSearchView,
    CurrentUserProfilePictureView,
    UserProfilePictureView,
    UserNotificationsView,
    DismissNotificationView,
    PasswordResetRequestView,
    PasswordResetConfirmView,
    UserNotificationHistoryView,
    PushDeviceView

)

urlpatterns = [
    path('users/', UserListView.as_view(), name='user-list'),
    path('users/search/', UserSearchView.as_view(), name='user-search'),
    path('users/<int:pk>/', UserDetailView.as_view(), name='user-detail'),
    path('users/register/', RegisterView.as_view(), name='user-register'),
    path('auth/login/', LoginView.as_view(), name='auth-login'),
    path('auth/token/refresh/', TokenRefreshView.as_view(), name='auth-token-refresh'),
    path('auth/me/', CurrentUserView.as_view(), name='auth-me'),
    path('auth/logout/', LogoutView.as_view(), name='auth-logout'),
    path("users/<int:pk>/delete/", UserDeleteView.as_view(), name="user-delete"),
    path("auth/me/delete/", UserSelfDeleteView.as_view(), name="user-self-delete"),
    path("users/<int:pk>/deactivate/", UserDeactivateView.as_view(), name="user-deactivate"),
    path("users/<int:pk>/activate/", UserActivateView.as_view(), name="user-activate"),

    path("auth/me/avatar/", CurrentUserProfilePictureView.as_view(), name="auth-me-avatar"),
    path("users/<int:pk>/avatar/", UserProfilePictureView.as_view(), name="user-avatar"),
    path('notifications/', UserNotificationsView.as_view(), name='user-notifications'),
    path('notifications/dismiss/', DismissNotificationView.as_view(), name='notification-dismiss'),
    path("notifications/history/", UserNotificationHistoryView.as_view(), name="user-notifications-history"),
    path("notifications/devices/", PushDeviceView.as_view(), name="push-device"),
    path("auth/password-reset/", PasswordResetRequestView.as_view(), name="auth-password-reset"),
    path("auth/password-reset/confirm/", PasswordResetConfirmView.as_view(), name="auth-password-reset-confirm")
]
