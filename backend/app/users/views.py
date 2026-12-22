from django.contrib.auth import get_user_model
from django.contrib.auth.models import update_last_login
from django.db.models import Q
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.contrib.auth.forms import PasswordResetForm, SetPasswordForm
from django.contrib.auth.tokens import default_token_generator
from django.conf import settings
from django.utils.encoding import force_str
from django.utils.http import urlsafe_base64_decode
from django.db import transaction
from binascii import Error as BinasciiError

import mimetypes


from datetime import timedelta

from rest_framework.exceptions import ValidationError,AuthenticationFailed

from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView as SimpleJWTTokenRefreshView
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.throttling import ScopedRateThrottle

from .permissions import CanViewUsers, CanChangeUsers, IsSuperUser

# Create your views here.
from .serializers import (
    LoginSerializer,
    LogoutSerializer,
    RegisterSerializer,
    UserSearchSerializer,
    UserSerializer,
    ProfilePictureUploadSerializer,
    UserDeleteConfirmSerializer,
    UserEditSerializer
)

from .models import (UserProfile,LoginAttempt)

User = get_user_model()

class UserListView(generics.ListAPIView):
    queryset = User.objects.all().order_by('id')
    serializer_class = UserSerializer
    permission_classes = [CanViewUsers]

class UserDetailView(generics.RetrieveAPIView):
    queryset = User.objects.all()
    serializer_class = UserSerializer
    permission_classes = [CanViewUsers]


class UserSearchView(generics.ListAPIView):
    serializer_class = UserSearchSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        query = self.request.query_params.get("q", "").strip()

        if len(query) < 2:
            raise ValidationError({
                "q": "Wpisz co najmniej 2 znaki, aby wyszukać użytkownika."
            })

        queryset = User.objects.filter(is_active=True).select_related("profile")
        searchable_fields = (
            "username__icontains",
            "email__icontains",
            "first_name__icontains",
            "last_name__icontains",
            "profile__university__icontains",
            "profile__department__icontains",
        )

        for term in query.split():
            term_filter = Q()
            for field in searchable_fields:
                term_filter |= Q(**{field: term})
            queryset = queryset.filter(term_filter)

        return queryset.order_by("first_name", "last_name", "username")[:20]

class RegisterView(generics.CreateAPIView):
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"


class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    MAX_LOGIN_ATTEMPTS = 5
    LOCKOUT_DURATION = timedelta(minutes=30)

    def get_login_user(self, request):
        email = request.data.get("email")

        if not isinstance(email, str) or not email.strip():
            return None

        return User.objects.filter(
            email__iexact=email.strip()
        ).first()

    def check_lockout(self, user):
        with transaction.atomic():
            attempt = LoginAttempt.objects.select_for_update().filter(
                user=user
            ).first()

            if not attempt:
                return None

            now = timezone.now()

            if attempt.locked_until:
                if attempt.locked_until > now:
                    return attempt.locked_until

                attempt.failed_attempts = 0
                attempt.locked_until = None
                attempt.save(update_fields=[
                    "failed_attempts",
                    "locked_until",
                    "updated_at"
                ])

            return None

    def record_failed_login(self, user):
        with transaction.atomic():
            attempt, _ = LoginAttempt.objects.get_or_create(user=user)

            attempt = LoginAttempt.objects.select_for_update().get(
                pk=attempt.pk
            )

            now = timezone.now()

            if attempt.locked_until and attempt.locked_until > now:
                return attempt.locked_until

            if attempt.locked_until:
                attempt.failed_attempts = 0
                attempt.locked_until = None

            attempt.failed_attempts += 1

            if attempt.failed_attempts >= self.MAX_LOGIN_ATTEMPTS:
                attempt.locked_until = now + self.LOCKOUT_DURATION

            attempt.save(update_fields=[
                "failed_attempts",
                "locked_until",
                "updated_at"
            ])

            return attempt.locked_until

    def reset_failed_attempts(self, user):
        with transaction.atomic():
            attempt = LoginAttempt.objects.select_for_update().filter(
                user=user
            ).first()

            if attempt:
                attempt.failed_attempts = 0
                attempt.locked_until = None
                attempt.save(update_fields=[
                    "failed_attempts",
                    "locked_until",
                    "updated_at"
                ])

    def post(self, request):
        user_for_attempts = self.get_login_user(request)

        if user_for_attempts:
            locked_until = self.check_lockout(user_for_attempts)

            if locked_until:
                return Response(
                    {
                        "detail": (
                            "Too many failed login attempts. "
                            "Please try again later."
                        )
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS
                )

        serializer = LoginSerializer(data=request.data)

        try:
            serializer.is_valid(raise_exception=True)

        except AuthenticationFailed:
            if user_for_attempts:
                locked_until = self.record_failed_login(
                    user_for_attempts
                )

                if locked_until and locked_until > timezone.now():
                    return Response(
                        {
                            "detail": (
                                "Too many failed login attempts. "
                                "Account temporarily locked for 30 minutes."
                            )
                        },
                        status=status.HTTP_429_TOO_MANY_REQUESTS
                    )

            raise

        user = serializer.validated_data["user"]

        self.reset_failed_attempts(user)

        refresh = RefreshToken.for_user(user)
        update_last_login(None, user)

        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": UserSerializer(user, context={"request": request}).data,
        })



class TokenRefreshView(SimpleJWTTokenRefreshView):
    permission_classes = [AllowAny]
    authentication_classes = []


class CurrentUserView(generics.RetrieveAPIView):
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]

    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        return self.request.user

    def patch(self, request, *args, **kwargs):
        user = self.get_object()

        serializer = UserEditSerializer(
            user,
            data=request.data,
            partial=True,
            context={"request": request}
        )

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(
            UserSerializer(user, context={"request": request}).data, 
            status=status.HTTP_200_OK
        )

class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            refresh = RefreshToken(serializer.validated_data["refresh"])
        except TokenError as error:
            raise ValidationError({"refresh": "Invalid or expired refresh token."}) from error

        if str(refresh.get("user_id")) != str(request.user.pk):
            raise ValidationError({"refresh": "Refresh token does not belong to this user."})

        refresh.blacklist()
        return Response(status=status.HTTP_204_NO_CONTENT)

class UserDeleteView(generics.DestroyAPIView):
    queryset = User.objects.all()
    permission_classes = [IsSuperUser]

    def destroy(self, request, *args, **kwargs):
        user = self.get_object()

        if user.pk == request.user.pk:
            return Response(
                {"detail": "You cannot delete your own account."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return super().destroy(request, *args, **kwargs)

class UserSelfDeleteView(generics.DestroyAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = UserDeleteConfirmSerializer

    def get_object(self):
        return self.request.user

    def delete(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user = self.get_object()
        self.perform_destroy(user)

        return Response(
            {"detail": "Your account has been deleted, and your experiments have been preserved."},
            status=status.HTTP_200_OK
        )
    
class UserDeactivateView(generics.UpdateAPIView):
    queryset = User.objects.all()
    serializer_class = UserSerializer
    permission_classes = [CanChangeUsers]

    http_method_names = ["patch", "head", "options"]
    
    def patch(self, request, *args, **kwargs):
        user = self.get_object()

        if ((user.is_staff or user.is_superuser) and not request.user.is_superuser):
            return Response(
                {"detail": "You cannot deactivate admin users."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if user.pk == request.user.pk:
            return Response(
                {"detail": "You cannot deactivate your own account."},
                status=status.HTTP_400_BAD_REQUEST,
    )

        user.is_active = False
        user.save(update_fields=["is_active"])

        return Response({
            "detail": "User has been deactivated.",
            "user": UserSerializer(user, context={"request": request}).data})


class UserActivateView(generics.UpdateAPIView):
    queryset = User.objects.all()
    serializer_class = UserSerializer
    permission_classes = [CanChangeUsers]

    http_method_names = [
        "patch",
        "head",
        "options",
    ]

    def patch(self, request, *args, **kwargs):
        user = self.get_object()

        if ((user.is_staff or user.is_superuser) and not request.user.is_superuser):
            return Response({
                "detail": "Only a superuser can activate an administrator account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if user.is_active:
            return Response({"detail": "User is already active."})

        user.is_active = True
        user.save(update_fields=["is_active"])

        return Response({
            "detail": "User has been activated.",
            "user": UserSerializer(user, context={"request": request}).data
        })



class CurrentUserProfilePictureView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def get(self, request):
        profile, created = UserProfile.objects.get_or_create(user=request.user)

        if not profile.profile_picture:
            raise Http404("Profile picture not found")

        content_type, _ = mimetypes.guess_type(profile.profile_picture.name)
        try:
            image = profile.profile_picture.open("rb")
        except FileNotFoundError as exc:
            raise Http404("Profile picture not found") from exc

        return FileResponse(
            image,
            content_type=content_type or "application/octet-stream",
            as_attachment=False,
        )

    def patch(self, request):
        profile, created = UserProfile.objects.get_or_create(user=request.user)

        serializer = ProfilePictureUploadSerializer(profile, data=request.data, context={"request": request})

        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response({
            "detail": "Profile picture has been updated",
            "user": UserSerializer(request.user, context={"request": request}).data
            }, status=status.HTTP_200_OK)

    def delete(self, request):
        profile, created = UserProfile.objects.get_or_create(user=request.user)

        if profile.profile_picture:
            profile.profile_picture.delete(save=False)
            profile.profile_picture = ""
            profile.save(update_fields=["profile_picture"])

        return Response({
            "detail": "Profile picture has been deleted",
            "user": UserSerializer(
                request.user,
                context={"request": request}
            ).data
        }, status=status.HTTP_200_OK)


class UserProfilePictureView(APIView):
    permission_classes = [CanViewUsers]

    def get(self, request, pk):
        user = get_object_or_404(User.objects.select_related("profile"), pk=pk)
        try:
            profile = user.profile
        except UserProfile.DoesNotExist as exc:
            raise Http404("Profile picture not found") from exc

        if not profile.profile_picture:
            raise Http404("Profile picture not found")

        content_type, _ = mimetypes.guess_type(profile.profile_picture.name)
        try:
            image = profile.profile_picture.open("rb")
        except FileNotFoundError as exc:
            raise Http404("Profile picture not found") from exc

        return FileResponse(
            image,
            content_type=content_type or "application/octet-stream",
            as_attachment=False,
        )



class PasswordResetRequestView(APIView):

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):

        language = request.data.get("language", "en")

        if language not in ("en", "pl"):
            return Response(
                {"language": ["Supported languages: en, pl."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        form = PasswordResetForm(data={"email": request.data.get("email", "")})

        if not form.is_valid():
            return Response(form.errors, status=status.HTTP_400_BAD_REQUEST)

        form.save(
            request=request,
            use_https=request.is_secure(),
            from_email=settings.DEFAULT_FROM_EMAIL,
            email_template_name=f"emails/{language}_password_reset_content.txt",
            subject_template_name=f"emails/{language}_password_reset_subject.txt",
            extra_email_context={
                "frontend_reset_url": settings.PASSWORD_RESET_FRONTEND_URL
            })

        messages = {
            "en": "A password reset link has been sent to the given email.",
            "pl": "Na podany mail wysłano formularz zmiany hasła.",
        }

        return Response(
            {"detail": messages[language]},
            status=status.HTTP_200_OK,
        )

class PasswordResetConfirmView(APIView):

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset_confirm"

    def post(self, request):

        uid = request.data.get("uid")
        token = request.data.get("token")

        language = request.data.get("language", "en")

        if language not in ("en", "pl"):
            return Response(
                {"language": ["Supported languages: en, pl."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        messages = {
            "pl": "Błędny lub nieważny link do resetowania hasła.",
            "en": "Invalid or expired password reset link."
        }

        if not isinstance(uid, str) or not isinstance(token, str):

            return Response(
                {"detail": messages[language]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            user_pk = force_str(urlsafe_base64_decode(uid))
            user = User._default_manager.get(pk=user_pk)

        except (
            TypeError,
            ValueError,
            OverflowError,
            UnicodeDecodeError,
            BinasciiError,
            User.DoesNotExist,
        ):
            
            return Response(
                {"detail": messages[language]},
                status=status.HTTP_400_BAD_REQUEST,
            )


        if not user.is_active or not default_token_generator.check_token(user, token):
            return Response(
                {"detail": messages[language]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        form = SetPasswordForm(user, data=request.data)

        if not form.is_valid():
            return Response(
                form.errors,
                status=status.HTTP_400_BAD_REQUEST,
            )

        form.save()

        messages = {
            "pl": "Hasło zostało zresetowane poprawnie.",
            "en": "Password has been reset successfuly."
        }
        return Response(
            {"detail": messages[language]},
            status=status.HTTP_200_OK,
        )
