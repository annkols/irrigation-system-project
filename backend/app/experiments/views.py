from itertools import product
import secrets

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.shortcuts import get_object_or_404

from rest_framework import generics, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from experiments.permissions import CanControlPump, CanViewExperiment, IsAuthenticatedOrPumpDevice, is_valid_pump_device, IsExperimentOwnerOrCollaborator

from camera_frames.models import CameraDevice

from .models import (
    Experiment,
    ExperimentCollaborator,
    ExperimentCameraAssignment,
    ExperimentalFactor,
    FactorLevel,
    Pot,
    PotHardwareAssignment,
    Treatment,
    TreatmentFactorLevel,
)
from .serializers import (
    ALLOWED_SENSOR_FREQUENCY_KEYS,
    ExperimentSerializer,
    ExperimentWithMeasurementsSerializer,
    ExperimentDesignReadSerializer,
    ExperimentDesignWriteSerializer,
    ExperimentUpdateSerializer,
    ExperimentCollaboratorSerializer,
    ExperimentCollaboratorPermissionSerializer,
    PotCustomLabelSerializer,
    AdminExperimentScheduleSerializer,
)
from users.permissions import IsSuperUser
from .permission_sets import PERMISSION_FIELDS
from .permissions import (
    CanEditExperiment,
    CanEndExperiment,
    CanViewExperiment,
    IsExperimentOwner,
    IsExperimentOwnerOrCollaborator,
)


def visible_experiments_for(user):
    return (
        Experiment.objects
        .filter(Q(is_public=True) | Q(owner=user) | Q(collaborators=user))
        .distinct()
    )

# Create your views here.
class ExperimentCreateView(generics.CreateAPIView):
    queryset = Experiment.objects.prefetch_related('pots').all().order_by('-created_at')
    serializer_class = ExperimentSerializer
    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class PublicExperimentSearchView(generics.ListAPIView):
    serializer_class = ExperimentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = Experiment.objects.filter(is_public=True).order_by('-created_at')
        search = self.request.query_params.get('search', '').strip()
        keyword_param = self.request.query_params.get('keywords', '')
        keywords = [
            " ".join(value.split()).casefold()
            for value in keyword_param.split(',')
            if value.strip()
        ]

        if search:
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(description__icontains=search)
                | Q(plant_name__icontains=search)
                | Q(keywords__name__icontains=search)
            )

        if keywords:
            queryset = queryset.filter(keywords__name__in=keywords)

        return queryset.distinct()


class ExperimentDetailView(generics.RetrieveAPIView):
    queryset = Experiment.objects.all()
    serializer_class = ExperimentSerializer
    permission_classes = [CanViewExperiment]


class ExperimentDesignView(APIView):
    permission_classes = [IsAuthenticated]

    def get_permissions(self):
        permissions = [IsAuthenticated]
        permissions.append(CanViewExperiment if self.request.method == "GET" else CanEditExperiment)
        return [permission() for permission in permissions]

    def get_experiment(self, pk):
        try:
            return Experiment.objects.prefetch_related(
                "factors__levels",
                "treatments__levels",
                "pots__hardware_assignments",
                "camera_assignments__camera",
                "camera_assignments__pot",
            ).get(pk=pk)
        except Experiment.DoesNotExist:
            return None

    def get(self, request, pk):
        experiment = self.get_experiment(pk)
        if not experiment:
            return Response({"detail": "Nie znaleziono eksperymentu."}, status=404)
        self.check_object_permissions(request, experiment)
        return Response(ExperimentDesignReadSerializer(experiment).data)

    @transaction.atomic
    def put(self, request, pk):
        experiment = self.get_experiment(pk)
        if not experiment:
            return Response({"detail": "Nie znaleziono eksperymentu."}, status=404)
        self.check_object_permissions(request, experiment)

        serializer = ExperimentDesignWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        # Older clients may omit `camera_assignments`; in that case keep the
        # current camera-to-pot mapping instead of removing every camera.
        preserve_camera_assignments = "camera_assignments" not in data
        camera_assignments = data.get("camera_assignments", [])
        if preserve_camera_assignments:
            camera_assignments = list(
                experiment.camera_assignments.values(
                    "camera_id",
                    "pot__label",
                )
            )

        factor_definitions = data["factors"]
        repetitions = data["repetitions"]
        possible_pot_count = repetitions
        for factor in factor_definitions:
            possible_pot_count *= len(factor["levels"])
        if possible_pot_count > 500:
            raise ValidationError({
                "factors": "Plan może zawierać maksymalnie 500 doniczek."
            })

        requested_level_groups = [factor["levels"] for factor in factor_definitions]
        combinations = list(product(*requested_level_groups))
        selected = data.get("selected_combinations")
        if selected is not None:
            selected_keys = {
                tuple(
                    combination.get(factor["name"], "").strip().casefold()
                    for factor in factor_definitions
                )
                for combination in selected
            }
            invalid = [key for key in selected_keys if "" in key]
            available_keys = {
                tuple(level["label"].strip().casefold() for level in combination)
                for combination in combinations
            }
            if invalid or not selected_keys.issubset(available_keys):
                raise ValidationError({
                    "selected_combinations": "Wybrano nieistniejącą kombinację poziomów."
                })
            combinations = [
                combination
                for combination in combinations
                if tuple(level["label"].strip().casefold() for level in combination) in selected_keys
            ]

        if not combinations:
            raise ValidationError({
                "selected_combinations": "Wybierz co najmniej jedną kombinację."
            })

        total_pots = len(combinations) * repetitions
        if total_pots > 500:
            raise ValidationError({"repetitions": "Plan może zawierać maksymalnie 500 doniczek."})

        # A frequency-only (or hardware-only) edit sends the complete design
        # again. Keep the existing plan objects when its structure did not
        # change, so foreign keys from camera frames continue to point at the
        # same pots.
        existing_factors = list(experiment.factors.all().order_by("position"))
        existing_pots = list(experiment.pots.all().order_by("position"))
        requested_factor_signature = [
            (
                factor_data["name"].strip(),
                factor_data.get("unit", "").strip(),
                [
                    (
                        level_data["label"].strip(),
                        level_data.get("value", "").strip(),
                        level_data.get("is_reference", False),
                    )
                    for level_data in factor_data["levels"]
                ],
            )
            for factor_data in factor_definitions
        ]
        existing_factor_signature = [
            (
                factor.name,
                factor.unit,
                [
                    (level.label, level.value, level.is_reference)
                    for level in factor.levels.all().order_by("position")
                ],
            )
            for factor in existing_factors
        ]
        requested_combination_signature = [
            tuple(level_data["label"].strip().casefold() for level_data in combination)
            for combination in combinations
        ]
        existing_treatments = list(experiment.treatments.all().order_by("position"))
        existing_combination_signature = [
            tuple(
                level.label.casefold()
                for level in treatment.levels.all().order_by("factor__position")
            )
            for treatment in existing_treatments
        ]
        existing_repetitions_match = all(
            len([pot for pot in existing_pots if pot.treatment_id == treatment.id]) == repetitions
            for treatment in existing_treatments
        )
        preserve_existing_plan = (
            requested_factor_signature == existing_factor_signature
            and requested_combination_signature == existing_combination_signature
            and len(existing_pots) == total_pots
            and existing_repetitions_match
        )

        pots_by_label = {}
        pot_position = 1

        assignment_labels_map = {
            item["label"].casefold(): item.get("user_defined_label", "")
            for item in data.get("pot_assignments", [])
        }

        if preserve_existing_plan:
            for pot in existing_pots:
                pot.user_defined_label = assignment_labels_map.get(pot.label.casefold(), "")
                pot.is_monitored = False
                pot.save(update_fields=["user_defined_label", "is_monitored"])
                pots_by_label[pot.label.casefold()] = pot
            PotHardwareAssignment.objects.filter(pot__experiment=experiment).delete()
        else:
            # The structure really changed, so rebuild the plan.
            experiment.treatments.all().delete()
            experiment.factors.all().delete()

            ordered_levels = []
            for factor_position, factor_data in enumerate(factor_definitions, start=1):
                factor = ExperimentalFactor.objects.create(
                    experiment=experiment,
                    name=factor_data["name"].strip(),
                    unit=factor_data.get("unit", "").strip(),
                    position=factor_position,
                )
                factor_levels = []
                for level_position, level_data in enumerate(factor_data["levels"], start=1):
                    level = FactorLevel.objects.create(
                        factor=factor,
                        label=level_data["label"].strip(),
                        value=level_data.get("value", "").strip(),
                        is_reference=level_data.get("is_reference", False),
                        position=level_position,
                    )
                    factor_levels.append(level)
                ordered_levels.append(factor_levels)

            rebuilt_combinations = list(product(*ordered_levels))
            rebuilt_combinations = [
                combination
                for combination in rebuilt_combinations
                if tuple(level.label.casefold() for level in combination)
                in set(requested_combination_signature)
            ]
            for treatment_position, combination in enumerate(rebuilt_combinations, start=1):
                treatment_name = " | ".join(
                    f"{level.factor.name}: {level.label}" for level in combination
                )
                treatment = Treatment.objects.create(
                    experiment=experiment,
                    name=treatment_name,
                    position=treatment_position,
                )
                TreatmentFactorLevel.objects.bulk_create([
                    TreatmentFactorLevel(
                        treatment=treatment,
                        factor=level.factor,
                        level=level,
                    )
                    for level in combination
                ])
                for replicate_number in range(1, repetitions + 1):
                    label = f"P{pot_position}"
                    user_defined_label = assignment_labels_map.get(label.casefold(), "")
                    pot = Pot.objects.create(
                        experiment=experiment,
                        treatment=treatment,
                        label=label,
                        replicate_number=replicate_number,
                        position=pot_position,
                        user_defined_label=user_defined_label,
                    )
                    pots_by_label[label.casefold()] = pot
                    pot_position += 1

        used_components = set()
        component_fields = {
            "soil_moisture": PotHardwareAssignment.ComponentType.SOIL_MOISTURE,
            "soil_temperature": PotHardwareAssignment.ComponentType.SOIL_TEMPERATURE,
            "pump": PotHardwareAssignment.ComponentType.PUMP,
        }
        for assignment_data in data.get("pot_assignments", []):
            pot = pots_by_label.get(assignment_data["label"].casefold())
            if not pot:
                raise ValidationError({"pot_assignments": "Przypisano sprzęt do nieistniejącej doniczki."})
            pot.is_monitored = assignment_data.get("is_monitored", False)
            pot.save(update_fields=["is_monitored"])
            for field, component_type in component_fields.items():
                identifier = assignment_data.get(field, "").strip()
                if not identifier:
                    continue
                component_key = (component_type, identifier.casefold())
                if component_key in used_components:
                    raise ValidationError({
                        "pot_assignments": f"Element {identifier} został przypisany więcej niż raz."
                    })
                used_components.add(component_key)
                PotHardwareAssignment.objects.create(
                    pot=pot,
                    component_type=component_type,
                    component_identifier=identifier,
                )

        used_camera_ids = set()
        experiment.camera_assignments.all().delete()
        for assignment_data in camera_assignments:
            camera_id = assignment_data["camera_id"]
            if camera_id in used_camera_ids:
                raise ValidationError({"camera_assignments": "Jedna kamera nie może obserwować dwóch doniczek."})
            used_camera_ids.add(camera_id)
            pot_label = assignment_data.get("pot_label", assignment_data.get("pot__label", ""))
            pot = pots_by_label.get(pot_label.casefold())
            if not pot:
                # If the user changed the plan and removed a pot, an existing
                # assignment to that pot cannot be preserved. Explicit camera
                # assignments are still validated strictly.
                if preserve_camera_assignments:
                    continue
                raise ValidationError({"camera_assignments": "Przypisano kamerę do nieistniejącej doniczki."})
            try:
                camera_query = CameraDevice.objects.filter(
                    pk=camera_id,
                    sensor_set_id=experiment.sensor_set_id,
                )
                if not preserve_camera_assignments:
                    camera_query = camera_query.filter(is_active=True)
                camera = camera_query.get()
            except CameraDevice.DoesNotExist:
                raise ValidationError({
                    "camera_assignments": "Kamera nie istnieje, jest nieaktywna albo należy do innego zestawu."
                })
            ExperimentCameraAssignment.objects.create(
                experiment=experiment,
                pot=pot,
                camera=camera,
            )

        refreshed = self.get_experiment(pk)
        return Response(ExperimentDesignReadSerializer(refreshed).data)


class ExperimentStatusListView(generics.ListAPIView):
    serializer_class = ExperimentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        status = self.kwargs['status']
        now = timezone.now()
        visible_experiments = visible_experiments_for(self.request.user)

        # not started dla eksperymentu który albo nie ma daty rozpoczęcia, albo data rozpoczęcia jest w przyszłości
        if status == 'not-started':
            return visible_experiments.filter(
                Q(started_at__isnull=True) | Q(started_at__gt=now),
                finished_at__isnull=True,
            ).order_by('-created_at')

        if status == 'in-progress':
            return visible_experiments.filter(
                started_at__lte=now,
                finished_at__isnull=True,
            ).order_by('-created_at')

        if status == 'completed':
            return visible_experiments.filter(
                started_at__isnull=False,
                finished_at__isnull=False,
            ).order_by('-created_at')

        raise ValidationError({
            "status": "Wybierz z dostępnych statusów: not-started, in-progress, completed."
        })


class AdminExperimentScheduleView(generics.ListAPIView):
    serializer_class = AdminExperimentScheduleSerializer
    permission_classes = [IsSuperUser]

    def get_queryset(self):
        return (
            Experiment.objects
            .select_related("owner")
            .order_by("started_at", "sensor_set_id", "id")
        )
    
class ExperimentUpdateView(generics.RetrieveUpdateAPIView):
    queryset = Experiment.objects.all()
    serializer_class = ExperimentUpdateSerializer

    permission_classes = [IsAuthenticated,CanEditExperiment]


class ExperimentDeleteView(generics.DestroyAPIView):
    queryset = Experiment.objects.all()
    permission_classes = [IsAuthenticated, IsExperimentOwner]


class ExperimentEndView(APIView):
    permission_classes = [IsAuthenticated, CanEndExperiment]

    def post(self, request, pk):
        experiment = get_object_or_404(Experiment, pk=pk)

        self.check_object_permissions(request, experiment)

        if experiment.finished_at is not None:
            return Response(
                {"detail": "Eksperyment został już zakończony."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if experiment.started_at is None:
            return Response(
                {"detail": "Nie można zakończyć nierozpoczętego eksperymentu."},
                status=status.HTTP_400_BAD_REQUEST
            )

        experiment.finished_at = timezone.now()
        experiment.save(update_fields=["finished_at"])

        serializer = ExperimentSerializer(experiment, context={"request": request})
        return Response(serializer.data, status=status.HTTP_200_OK)

class PotCustomLabelUpdateView(generics.UpdateAPIView):
    serializer_class = PotCustomLabelSerializer
    permission_classes = [IsAuthenticated, CanEditExperiment]
    http_method_names = ["patch", "options"]

    lookup_url_kwarg = "pot_id"

    def get_queryset(self):
        return Pot.objects.filter(
            experiment_id=self.kwargs["pk"]
        )

class ActiveExperimentSensorConfigView(APIView):
    permission_classes = [IsAuthenticatedOrPumpDevice]

    HARDWARE_QUERY_PARAMS = {
        "soil_moisture_id": PotHardwareAssignment.ComponentType.SOIL_MOISTURE,
        "soil_temperature_id": PotHardwareAssignment.ComponentType.SOIL_TEMPERATURE,
        "pump_id": PotHardwareAssignment.ComponentType.PUMP,
    }

    def get(self, request):
        sensor_set_id = request.query_params.get('sensor_set_id', 1)
        try:
            sensor_set_id = int(sensor_set_id)
            if sensor_set_id < 1:
                raise ValueError
        except (TypeError, ValueError):
            return Response(
                {"detail": "sensor_set_id musi być dodatnią liczbą całkowitą."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        experiment = (
            Experiment.objects
            .filter(sensor_set_id=sensor_set_id, started_at__lte=timezone.now(), finished_at__isnull=True)
            .order_by('-created_at')
            .first()
        )

        if not experiment:
            return Response(
                {"detail": "Brak aktywnego eksperymentu dla tego zestawu czujnikow."},
                status=status.HTTP_404_NOT_FOUND
            )

        if not is_valid_pump_device(request):
            if not visible_experiments_for(request.user).filter(
                pk=experiment.pk
            ).exists():
                raise PermissionDenied(
                    "Nie masz uprawnień do tego eksperymentu."
                )

        frequencies = {
            key: 0
            for key in ALLOWED_SENSOR_FREQUENCY_KEYS
        }

        if experiment.sensor_frequencies:
            frequencies.update(experiment.sensor_frequencies)
        else:
            default_frequency = experiment.measurement_frequency_seconds
            frequencies = {
                key: default_frequency
                for key in ALLOWED_SENSOR_FREQUENCY_KEYS
            }

        response_data = {
            "experiment_id": experiment.id,
            "sensor_set_id": experiment.sensor_set_id,
            "sensor_frequencies": frequencies,
        }

        supplied_hardware = {
            component_type: request.query_params.get(param_name, "").strip()
            for param_name, component_type in self.HARDWARE_QUERY_PARAMS.items()
            if request.query_params.get(param_name, "").strip()
        }

        # Zapytania bez identyfikatorów pozostają obsługiwane dla starszego firmware.
        if not supplied_hardware:
            return Response(response_data)

        pots = experiment.pots.filter(is_monitored=True)
        for component_type, identifier in supplied_hardware.items():
            pots = pots.filter(
                hardware_assignments__component_type=component_type,
                hardware_assignments__component_identifier__iexact=identifier,
            )

        matching_pots = list(
            pots.prefetch_related("hardware_assignments").distinct()[:2]
        )
        if len(matching_pots) != 1:
            return Response(
                {
                    "detail": (
                        "Podane identyfikatory sprzętu nie wskazują jednej "
                        "monitorowanej doniczki w aktywnym doświadczeniu."
                    )
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        pot = matching_pots[0]
        hardware = {
            assignment.component_type: assignment.component_identifier
            for assignment in pot.hardware_assignments.all()
        }
        response_data.update({
            "pot_number": pot.position,
            "pot_label": pot.label,
            "hardware": hardware,
        })

        return Response(response_data)


class ExperimentWithMeasurementsListView(generics.ListAPIView):
    serializer_class = ExperimentWithMeasurementsSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (visible_experiments_for(self.request.user)
            .order_by("-created_at"))


class ExperimentWithMeasurementsDetailView(generics.RetrieveAPIView):
    serializer_class = ExperimentWithMeasurementsSerializer
    permission_classes = [CanViewExperiment]

    def get_queryset(self):
        return Experiment.objects.all()

    # READ COLABORATORS DLA DANEGO EKSPERYMENTU
class ExperimentCollaboratorsListView(generics.ListCreateAPIView):
    serializer_class = ExperimentCollaboratorSerializer

    def get_experiment(self):
        return get_object_or_404(
            Experiment,
            pk=self.kwargs["pk"],
        )

    def get_permissions(self):
        permission_classes = [IsAuthenticated]

        if self.request.method == "GET":
            permission_classes.append(
                IsExperimentOwnerOrCollaborator
            )
        else:
            permission_classes.append(
                IsExperimentOwner
            )

        return [
            permission()
            for permission in permission_classes
        ]

    def get_queryset(self):
        experiment = self.get_experiment()

        self.check_object_permissions(
            self.request,
            experiment,
        )

        return (
            ExperimentCollaborator.objects
            .filter(experiment=experiment)
            .select_related(
                "user",
                "user__profile",
            )
            .order_by("user__username")
        )

    def perform_create(self, serializer):
        with transaction.atomic():
            experiment = get_object_or_404(
                Experiment.objects.select_for_update(),
                pk=self.kwargs["pk"],
)
            self.check_object_permissions(
                self.request,
                experiment,
            )

            user = serializer.validated_data["user"]

            if user.id == experiment.owner_id:
                raise ValidationError({
                    "user_id":
                    "Właściciel nie może zostać współpracownikiem."
                })

            if ExperimentCollaborator.objects.filter(
                experiment=experiment,
                user=user,
            ).exists():
                raise ValidationError({
                    "user_id":
                    "Ten użytkownik jest już współpracownikiem."
                })

            if experiment.collaborator_memberships.count() >= 50:
                raise ValidationError({
                    "collaborators":
                    "Eksperyment może mieć maksymalnie 50 współpracowników."
                })

            serializer.save(
                experiment=experiment,
                **{field: False for field in PERMISSION_FIELDS} # domyślnie dodany collaborator nie ma uprawnień poza wglądem
            )

class ExperimentCollaboratorDetailView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [
        IsAuthenticated,
        IsExperimentOwner,
    ]

    lookup_url_kwarg = "membership_pk"

    http_method_names = [
        "get",
        "patch",
        "delete",
        "head",
        "options",
    ]

    def get_queryset(self):
        return (
            ExperimentCollaborator.objects
            .filter(
                experiment_id=self.kwargs["pk"]
            )
            .select_related(
                "experiment",
                "user",
                "user__profile",
            )
        )

    def get_serializer_class(self):
        if self.request.method == "PATCH":
            return ExperimentCollaboratorPermissionSerializer

        return ExperimentCollaboratorSerializer

# LIST EXPERIMENTS WHERE THE USER IS AN OWNER
class OwnedExperimentsListView(generics.ListAPIView):
    serializer_class = ExperimentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (
            Experiment.objects
            .filter(owner=self.request.user)
            .prefetch_related("pots", "keywords")
            .distinct()
            .order_by("-created_at")
        )

# LIST EXPERIMENTS WHERE THE USER COLLABORATES
class CollaboratedExperimentsListView(generics.ListAPIView):
    serializer_class = ExperimentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (
            Experiment.objects.filter(collaborators=self.request.user)
            .prefetch_related("pots", "keywords")
            .distinct()
            .order_by("-created_at")
        )

# Powiadomienia o collabolarors
        collab_events = CollaboratorEventNotification.objects.filter(user=user)
        for event in collab_events:
            event_notif_id = f"collab_event_{event.id}"
            
            if event_notif_id not in dismissed_ids:
                type_name = "collaborator_added" if event.event_type == "added" else "collaborator_removed"
                notifications.append({
                    "id": event_notif_id,
                    "type": type_name,
                    "experiment_id": event.experiment.id,
                    "params": {
                        "name": event.experiment.name,
                    },
                    "created_at": event.created_at
                })

