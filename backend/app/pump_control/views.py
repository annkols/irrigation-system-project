import secrets

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import PumpCommand
from .serializers import PumpCommandSerializer

from experiments.models import Experiment, Pot
from experiments.permissions import CanControlPump, CanViewExperiment


def is_valid_pump_device(request):
    expected = getattr(settings, 'PUMP_DEVICE_API_KEY', '')
    provided = request.headers.get('X-Pump-Device-Key', '')

    return bool(
        expected
        and provided
        and secrets.compare_digest(expected, provided)
    )

class IsAuthenticatedOrPumpDevice(BasePermission):
    def has_permission(self, request, view):
        return (
            bool(request.user and request.user.is_authenticated)
            or is_valid_pump_device(request)
        )


def get_experiment_for_pump_command(command):
    experiments = Experiment.objects.filter(
        sensor_set_id=command.station_number,
        started_at__lte=command.created_at,
    ).filter(
        Q(finished_at__isnull=True)
        | Q(finished_at__gte=command.created_at)
    )

    matching_experiment = None

    for experiment in experiments:
        pot_exists = Pot.objects.filter(
            experiment=experiment,
            position=command.pot_number,
        ).exists()

        if pot_exists:
            if matching_experiment is not None:
                return None

            matching_experiment = experiment

    return matching_experiment


def can_user_view_pump_command(request, view, command):
    experiment = get_experiment_for_pump_command(command)

    if experiment is None:
        return False

    permission = CanViewExperiment()

    return permission.has_object_permission(
        request,
        view,
        experiment,
    )


class PumpCommandListCreateView(generics.ListCreateAPIView):
    queryset = PumpCommand.objects.all()
    serializer_class = PumpCommandSerializer

    def perform_create(self, serializer):
        station_number = serializer.validated_data.get("station_number", 1)
        pot_number = serializer.validated_data.get("pot_number", 1)

        experiment = (
            Experiment.objects.filter(
                sensor_set_id=station_number,
                started_at__lte=timezone.now(),
                finished_at__isnull=True,
            )
            .order_by("-started_at")
            .first()
        )

        if experiment is None:
            raise ValidationError({
                "station_number": "Dla danego zestawu czujników nie istnieje aktywny eksperyment"
            })

        if not Pot.objects.filter(
            experiment=experiment,
            position=pot_number,
        ).exists():
            raise ValidationError({
                "pot_number": "Doniczka nie należy do aktywnego eksperymentu."
            })

        self.check_object_permissions(self.request, experiment)

        serializer.save()

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), CanControlPump()]

        return [IsAuthenticated()]

    def get_queryset(self):
        queryset = super().get_queryset()
        station_number = self.request.query_params.get('station_number')
        pot_number = self.request.query_params.get('pot_number')
        if station_number:
            queryset = queryset.filter(station_number=station_number)
        if pot_number:
            queryset = queryset.filter(pot_number=pot_number)

        if self.request.method in ("GET", "HEAD"):
            visible_command_ids = []

            for command in queryset.iterator():
                if can_user_view_pump_command(
                    self.request,
                    self,
                    command,
                ):
                    visible_command_ids.append(command.pk)

            queryset = queryset.filter(pk__in=visible_command_ids)

        return queryset


class PumpCommandLatestView(APIView):
    permission_classes = [IsAuthenticatedOrPumpDevice]

    def get(self, request):
        queryset = PumpCommand.objects.all()
        station_number = request.query_params.get('station_number')
        pot_number = request.query_params.get('pot_number')
        if station_number:
            queryset = queryset.filter(station_number=station_number)
        if pot_number:
            queryset = queryset.filter(pot_number=pot_number)
        latest_command = queryset.first()

        if not latest_command:
            return Response(
                {'detail': 'Brak komend sterowania pompa.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not is_valid_pump_device(request):
            if not can_user_view_pump_command(
                request,
                self,
                latest_command,
            ):
                raise PermissionDenied(
                    "Nie masz uprawnień do wyświetlenia tej komendy."
                )

        serializer = PumpCommandSerializer(latest_command)

        return Response(
            serializer.data,
            status=status.HTTP_200_OK,
        )