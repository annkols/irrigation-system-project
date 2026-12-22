import secrets
from django.conf import settings

from rest_framework.permissions import BasePermission

from .models import ExperimentCollaborator
from notes.models import Note

# PERMISSIONS FOR EXPERIMENTS AND COLLABORATORS
def get_experiment(obj):
    return getattr(obj, "experiment", obj)


class IsExperimentOwner(BasePermission):
    def has_object_permission(self, request, view, obj):
        experiment = get_experiment(obj)

        return (
            request.user.is_authenticated
            and experiment.owner_id == request.user.id
        )


class IsExperimentOwnerOrCollaborator(BasePermission):
    def has_object_permission(self, request, view, obj):
        if not request.user.is_authenticated:
            return False

        experiment = get_experiment(obj)

        if experiment.owner_id == request.user.id:
            return True

        return ExperimentCollaborator.objects.filter(
            experiment=experiment,
            user=request.user,
        ).exists()


class CanViewExperiment(BasePermission):
    def has_object_permission(self, request, view, obj):
        experiment = get_experiment(obj)

        if experiment.is_public:
            return True

        if not request.user.is_authenticated:
            return False

        if request.user.is_superuser:
            return True

        if experiment.owner_id == request.user.id:
            return True

        return ExperimentCollaborator.objects.filter(
            experiment=experiment,
            user=request.user,
        ).exists()


class CanEditExperiment(BasePermission):
    def has_object_permission(self, request, view, obj):
        if not request.user.is_authenticated:
            return False

        experiment = get_experiment(obj)

        if experiment.owner_id == request.user.id:
            return True

        return ExperimentCollaborator.objects.filter(
            experiment=experiment,
            user=request.user,
            can_edit_experiment=True,
        ).exists()


class CanEndExperiment(BasePermission):
    def has_object_permission(self, request, view, obj):
        if not request.user.is_authenticated:
            return False

        experiment = get_experiment(obj)

        if experiment.owner_id == request.user.id:
            return True

        return ExperimentCollaborator.objects.filter(
            experiment=experiment,
            user=request.user,
            can_end_experiment=True,
        ).exists()

class CanAddNotes(BasePermission):
    def has_object_permission(self, request, view, obj):
        if not request.user.is_authenticated:
            return False

        experiment = get_experiment(obj)

        if experiment.owner_id == request.user.id:
            return True

        return ExperimentCollaborator.objects.filter(
            experiment=experiment,
            user=request.user,
            can_add_notes=True,
        ).exists()


def can_modify_note(user, obj):
    if not user.is_authenticated:
        return False

    note = getattr(obj, "note", obj)
    experiment = note.experiment

    if experiment.owner_id == user.pk:
        return True

    if note.author_id != user.pk:
        return False

    return ExperimentCollaborator.objects.filter(
        experiment=experiment,
        user=user,
    ).exists()

class CanEditNotes(BasePermission):
    def has_object_permission(self, request, view, obj):
        return can_modify_note(
            request.user,
            obj,
        )

class CanDeleteNotes(BasePermission):
    def has_object_permission(self, request, view, obj):
        return can_modify_note(
            request.user,
            obj,
        )

class CanManageFrames(BasePermission):
    def has_object_permission(self, request, view, obj):
        if not request.user.is_authenticated:
            return False

        experiment = get_experiment(obj)

        if request.user.is_superuser:
            return True

        if experiment.owner_id == request.user.id:
            return True

        return ExperimentCollaborator.objects.filter(
            experiment=experiment,
            user=request.user,
            can_manage_frames=True
        ).exists()

class CanControlPump(BasePermission):
    def has_object_permission(self, request, view, obj):
        if not request.user.is_authenticated:
            return False

        experiment = get_experiment(obj)

        if experiment.owner_id == request.user.id:
            return True

        return ExperimentCollaborator.objects.filter(
            experiment=experiment,
            user=request.user,
            can_control_pump=True
        ).exists()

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
    
class IsPumpDevice(BasePermission):
    def has_permission(self, request, view):
        return is_valid_pump_device(request)