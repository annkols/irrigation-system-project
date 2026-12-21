import re
import tempfile
import zipfile
from pathlib import PurePosixPath
from uuid import uuid4
import io
from PIL import Image, UnidentifiedImageError

from django.core.files.base import ContentFile
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from experiments.models import Experiment, ExperimentCameraAssignment
from experiments.permissions import CanManageFrames, CanViewExperiment
from notes.models import NoteImage
from .models import CameraDevice, CameraFrame
from .serializers import CameraFrameSerializer


MAX_FRAME_SIZE = 5 * 1024 * 1024

def _validate_camera_image_bytes(image_bytes):
    if not image_bytes:
        return "The camera returned an empty image."
    if len(image_bytes) > MAX_FRAME_SIZE:
        return "The camera image is too large."
    
    try:
        bio = io.BytesIO(image_bytes)
        img = Image.open(bio)
        
        if not img.format or img.format.lower() != 'jpeg':
            return f"Invalid image format ({img.format}). JPEG required."
            
        img.verify()
    except (UnidentifiedImageError, SyntaxError, Exception):
        return "The camera image is not a valid image file or is corrupted."
    
    return None

class CameraFrameUploadView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        try:
            sensor_set_id = int(request.headers.get("X-Sensor-Set-ID", ""))
        except ValueError:
            return Response(
                {"detail": "X-Sensor-Set-ID must be an integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        supplied_token = request.headers.get("X-Camera-Token", "")
        devices = CameraDevice.objects.filter(
            sensor_set_id=sensor_set_id,
            is_active=True,
        )
        device = next(
            (candidate for candidate in devices if candidate.token_matches(supplied_token)),
            None,
        )
        if device is None:
            return Response(
                {"detail": "Invalid camera credentials."},
                status=status.HTTP_403_FORBIDDEN,
            )

        content_type = request.content_type or ""
        if content_type.split(";", 1)[0].strip().lower() != "image/jpeg":
            return Response(
                {"detail": "The request body must contain a JPEG image."},
                status=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            )

        content_length = request.META.get("CONTENT_LENGTH")
        if content_length:
            try:
                if int(content_length) > MAX_FRAME_SIZE:
                    return Response(
                        {"detail": "The camera image is too large."},
                        status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    )
            except ValueError:
                return Response(
                    {"detail": "Invalid Content-Length header."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        image_bytes = request.body

        validation_error = _validate_camera_image_bytes(image_bytes)
        if validation_error:
            status_code = (
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE 
                if "too large" in validation_error 
                else status.HTTP_400_BAD_REQUEST
            )
            return Response({"detail": validation_error}, status=status_code)

        experiment = (
            Experiment.objects.filter(
                sensor_set_id=sensor_set_id,
                started_at__lte=timezone.now(),
                finished_at__isnull=True,
            )
            .order_by("-started_at")
            .first()
        )
        if experiment is None:
            return Response(
                {"detail": "There is no active experiment for this sensor set."},
                status=status.HTTP_409_CONFLICT,
            )

        assignment = ExperimentCameraAssignment.objects.filter(
            experiment=experiment,
            camera=device,
        ).select_related("pot").first()
        if assignment is None:
            return Response(
                {"detail": "This camera is not assigned to a pot in the active experiment."},
                status=status.HTTP_409_CONFLICT,
            )

        frame = CameraFrame(
            experiment=experiment,
            camera=device,
            pot=assignment.pot,
            note="Automatic camera upload",
        )
        frame.image.save(f"{uuid4()}.jpg", ContentFile(image_bytes), save=True)

        # Keep one rolling preview per camera/pot. Manually saved frames are
        # intentionally excluded and remain available in the gallery.
        stale_previews = CameraFrame.objects.filter(
            experiment=experiment,
            camera=device,
            pot=assignment.pot,
            is_saved=False,
        ).exclude(pk=frame.pk)
        for stale_frame in stale_previews:
            stale_frame.delete()

        serializer = CameraFrameSerializer(frame, context={"request": request})
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class CameraDeviceValidationView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            sensor_set_id = int(request.query_params.get("sensor_set_id", ""))
        except (TypeError, ValueError):
            return Response(
                {"code": "invalid_sensor_set", "detail": "sensor_set_id must be an integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        camera = CameraDevice.objects.filter(
            pk=pk,
            sensor_set_id=sensor_set_id,
            is_active=True,
        ).first()
        if camera is None:
            return Response(
                {"code": "camera_unavailable", "detail": "Camera not found for this hardware set."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response({
            "id": camera.pk,
            "name": camera.name,
            "sensor_set_id": camera.sensor_set_id,
            "is_active": camera.is_active,
        })


class CameraDeviceListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        try:
            sensor_set_id = int(request.query_params.get("sensor_set_id", ""))
            if sensor_set_id < 1:
                raise ValueError
        except (TypeError, ValueError):
            return Response(
                {"code": "invalid_sensor_set", "detail": "sensor_set_id must be a positive integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        cameras = CameraDevice.objects.filter(
            sensor_set_id=sensor_set_id,
            is_active=True,
        ).order_by("name", "id")

        return Response([
            {
                "id": camera.pk,
                "name": camera.name,
            }
            for camera in cameras
        ])


class LatestExperimentFrameImageView(APIView):
    permission_classes = [IsAuthenticated, CanViewExperiment]

    def get(self, request, experiment_id):
        experiment = get_object_or_404(Experiment, pk=experiment_id)
        self.check_object_permissions(request, experiment)
        frames = CameraFrame.objects.filter(experiment_id=experiment_id)
        pot_number = request.query_params.get("pot_number")
        if pot_number:
            try:
                pot_number = int(pot_number)
            except (TypeError, ValueError):
                return Response(
                    {"detail": "pot_number must be an integer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            frames = frames.filter(pot__position=pot_number)

        frame = frames.first()
        if frame is None:
            return Response(
                {"detail": "No camera frame has been uploaded for this experiment."},
                status=status.HTTP_404_NOT_FOUND,
            )

        response = FileResponse(
            frame.image.open("rb"),
            content_type="image/jpeg",
        )
        response["Cache-Control"] = "no-store"
        return response


class CameraFrameImageView(APIView):
    permission_classes = [IsAuthenticated, CanViewExperiment]

    def get(self, request, pk):
        frame = get_object_or_404(CameraFrame, pk=pk)
        self.check_object_permissions(request, frame.experiment)
        response = FileResponse(frame.image.open("rb"), content_type="image/jpeg")
        response["Cache-Control"] = "private, max-age=300"
        return response


class ExperimentFrameListView(generics.ListAPIView):
    serializer_class = CameraFrameSerializer
    permission_classes = [IsAuthenticated, CanViewExperiment]

    def get_queryset(self):
        experiment = get_object_or_404(Experiment, pk=self.kwargs["experiment_id"])
        self.check_object_permissions(self.request, experiment)
        return CameraFrame.objects.filter(
            experiment_id=self.kwargs["experiment_id"],
            is_saved=True,
        )


def _safe_name(value, fallback):
    return re.sub(r"[^\w-]+", "_", value or "").strip("_")[:50] or fallback


def _parse_range_param(request, name):
    value = request.query_params.get(name)
    if not value:
        return None
    parsed = parse_datetime(value)
    if parsed is None:
        raise ValueError(name)
    return parsed


class ExperimentPhotoArchiveView(APIView):
    permission_classes = [IsAuthenticated, CanViewExperiment]

    def get(self, request, experiment_id):
        experiment = get_object_or_404(Experiment, pk=experiment_id)
        self.check_object_permissions(request, experiment)

        try:
            date_from = _parse_range_param(request, "date_from")
            date_to = _parse_range_param(request, "date_to")
        except ValueError as error:
            return Response(
                {"detail": f"{error} must be an ISO 8601 date-time."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        frames = CameraFrame.objects.filter(experiment=experiment).select_related("pot")
        note_images = NoteImage.objects.filter(note__experiment=experiment).select_related("note")
        if date_from:
            frames = frames.filter(captured_at__gte=date_from)
            note_images = note_images.filter(note__created_at__gte=date_from)
        if date_to:
            frames = frames.filter(captured_at__lte=date_to)
            note_images = note_images.filter(note__created_at__lte=date_to)

        archive = tempfile.SpooledTemporaryFile(max_size=50 * 1024 * 1024)
        added = 0
        
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_STORED) as zf:
            for frame in frames.order_by("captured_at", "id"):
                pot_folder = f"pot_{frame.pot.position}" if frame.pot_id else "pot_unassigned"
                captured = timezone.localtime(frame.captured_at)
                name = f"camera/{pot_folder}/{captured:%Y-%m-%d_%H-%M-%S}_{frame.pk}.jpg"
                try:
                    with frame.image.open("rb") as image_file:
                        zf.writestr(name, image_file.read())
                    added += 1
                except (FileNotFoundError, OSError):
                    continue

            for note_image in note_images.order_by("note__created_at", "uploaded_at", "id"):
                note = note_image.note
                created = timezone.localtime(note.created_at)
                folder = f"notes/{created:%Y-%m-%d_%H-%M}_{_safe_name(note.title, f'note_{note.pk}')}"
                suffix = PurePosixPath(note_image.image.name).suffix or ".jpg"
                try:
                    with note_image.image.open("rb") as image_file:
                        zf.writestr(f"{folder}/{note_image.pk}{suffix}", image_file.read())
                    added += 1
                except (FileNotFoundError, OSError):
                    continue

        if not added:
            archive.close()
            return Response(
                {"detail": "No photos found for this experiment in the selected range."},
                status=status.HTTP_404_NOT_FOUND,
            )

        archive.seek(0)
        filename = (
            f"photos_{_safe_name(experiment.name, f'experiment_{experiment.pk}').lower()}"
            f"_{timezone.localdate():%Y-%m-%d}.zip"
        )
        response = FileResponse(
            archive,
            content_type="application/zip",
            as_attachment=True,
            filename=filename,
        )
        response["Cache-Control"] = "no-store"
        return response


class SaveLatestExperimentFrameView(APIView):
    permission_classes = [IsAuthenticated, CanManageFrames]

    def post(self, request, experiment_id):
        experiment = get_object_or_404(Experiment, pk=experiment_id)
        self.check_object_permissions(request, experiment)

        try:
            pot_number = int(request.data.get("pot_number", ""))
        except (TypeError, ValueError):
            return Response(
                {"detail": "pot_number must be an integer."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        frame = CameraFrame.objects.filter(
            experiment=experiment,
            pot__position=pot_number,
        ).first()
        if frame is None:
            return Response(
                {"detail": "No camera frame has been uploaded for this pot."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not frame.is_saved:
            frame.is_saved = True
            frame.saved_at = timezone.now()
            frame.captured_by = request.user
            frame.save(update_fields=["is_saved", "saved_at", "captured_by"])

        return Response(
            CameraFrameSerializer(frame, context={"request": request}).data,
            status=status.HTTP_200_OK,
        )


class CameraFrameDeleteView(generics.DestroyAPIView):
    queryset = CameraFrame.objects.all()
    permission_classes = [IsAuthenticated, CanManageFrames]
