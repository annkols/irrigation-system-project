import csv
from io import BytesIO

from django.http import HttpResponse
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.exceptions import NotAuthenticated, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
import openpyxl

from experiments.models import Experiment
from experiments.permissions import CanViewExperiment, IsExperimentOwner, IsPumpDevice
from .models import Measurement
from .serializers import MeasurementSerializer

class MeasurementListCreateView(generics.ListCreateAPIView):
    serializer_class = MeasurementSerializer

    MAX_LIMIT = 5000

    def get_permissions(self):
        if self.request.method == 'POST':
            return [IsPumpDevice()]
        return [CanViewExperiment()]

    def get_queryset(self):
        queryset = Measurement.objects.all()

        experiment_id = self.request.query_params.get('experiment_id')
        station_number = self.request.query_params.get('station_number')
        pot_number = self.request.query_params.get('pot_number')
        date_from = self.request.query_params.get('date_from')
        date_to = self.request.query_params.get('date_to')
        after_id = self.request.query_params.get('after_id')
        limit = self.request.query_params.get('limit')

        if self.request.method == 'GET' and experiment_id:
            experiment = get_object_or_404(Experiment, pk=experiment_id)
            self.check_object_permissions(self.request, experiment)
            queryset = queryset.filter(experiment=experiment)
        elif self.request.method == 'GET':
            if not self.request.user.is_authenticated:
                raise NotAuthenticated()
            queryset = queryset.filter(
                Q(experiment__owner=self.request.user)
                | Q(experiment__collaborators=self.request.user)
            ).distinct()

        if station_number:
            queryset = queryset.filter(station_number=station_number)

        if pot_number:
            queryset = queryset.filter(pot_number=pot_number)

        if date_from:
            queryset = queryset.filter(created_at__gte=date_from)

        if date_to:
            queryset = queryset.filter(created_at__lte=date_to)

        if after_id:
            try:
                after_id = int(after_id)
            except (TypeError, ValueError):
                raise ValidationError({'after_id': 'after_id musi być liczbą całkowitą.'})
            if after_id < 0:
                raise ValidationError({'after_id': 'after_id nie może być ujemne.'})
            queryset = queryset.filter(id__gt=after_id)

        if limit:
            try:
                limit = int(limit)
            except (TypeError, ValueError):
                raise ValidationError({'limit': 'limit musi być liczbą całkowitą.'})
            if limit < 1 or limit > self.MAX_LIMIT:
                raise ValidationError({
                    'limit': f'limit musi być w zakresie 1-{self.MAX_LIMIT}.'
                })
            queryset = queryset[:limit]

        return queryset


class MeasurementDetailView(generics.RetrieveUpdateDestroyAPIView):
    queryset = (Measurement.objects
        .select_related("experiment")
        .filter(experiment__isnull=False)
    )
    serializer_class = MeasurementSerializer

    def get_permissions(self):
        if self.request.method in ["GET", "HEAD"]:
            return [CanViewExperiment()]

        return [IsAuthenticated(), IsExperimentOwner()]

class MeasurementLatestView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        queryset = Measurement.objects.all()

        station_number = request.query_params.get('station_number')
        pot_number = request.query_params.get('pot_number')

        if station_number:
            queryset = queryset.filter(station_number=station_number)

        if pot_number:
            queryset = queryset.filter(pot_number=pot_number)

        latest_measurement = queryset.first()

        if not latest_measurement:
            return Response(
                {"detail": "Brak pomiarów w bazie."},
                status=status.HTTP_404_NOT_FOUND
            )

        serializer = MeasurementSerializer(latest_measurement)
        return Response(serializer.data, status=status.HTTP_200_OK)
    
class MeasurementExportCSVView(APIView):
    permission_classes = [CanViewExperiment]

    def get(self, request, experiment_id):
        try:
            experiment = Experiment.objects.get(pk=experiment_id)
        except Experiment.DoesNotExist:
            return Response({"detail": "Experiment not found."}, status=404)

        self.check_object_permissions(request, experiment)

        queryset = Measurement.objects.filter(experiment=experiment).order_by('created_at')
        if experiment.started_at:
            queryset = queryset.filter(created_at__gte=experiment.started_at)
        if experiment.planned_end_at:
            queryset = queryset.filter(created_at__lte=experiment.planned_end_at)

        pot_number = request.query_params.get('pot_number')
        if pot_number:
            queryset = queryset.filter(pot_number=pot_number)

        export_format = request.query_params.get('export_format', 'csv')

        ALL_COLUMNS = {
            'moisture_percent': ('moisture_%',    lambda m: m.moisture_percent),
            'air_temperature':  ('air_temp_C',    lambda m: m.air_temperature),
            'air_humidity':     ('air_humidity_%', lambda m: m.air_humidity),
            'pressure_hpa':     ('pressure_hpa',  lambda m: m.pressure_hpa),
            'soil_temperature': ('soil_temp_C',   lambda m: m.soil_temperature),
            'light_lux':        ('light_lux',     lambda m: m.light_lux),
            'pump_on':          ('pump_on',       lambda m: m.pump_on),
        }

        columns_param = request.query_params.get('columns', '')
        selected_keys = [k for k in columns_param.split(',') if k in ALL_COLUMNS] if columns_param else list(ALL_COLUMNS.keys())

        def format_timestamp(value):
            return timezone.localtime(value).strftime('%Y-%m-%d %H:%M:%S')

        if export_format == 'excel':
            wb = openpyxl.Workbook()
            ws = wb.active
            ws.title = f"Experiment {experiment_id}"

            ws.append(['timestamp', 'station', 'pot'] + [ALL_COLUMNS[k][0] for k in selected_keys])

            for m in queryset:
                row = [format_timestamp(m.created_at), m.station_number, m.pot_number] + [ALL_COLUMNS[k][1](m) for k in selected_keys]
                ws.append(row)

            buffer = BytesIO()
            wb.save(buffer)
            buffer.seek(0)

            response = HttpResponse(
                buffer.read(),
                content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
            )
            response['Content-Disposition'] = f'attachment; filename="experiment_{experiment_id}.xlsx"'
            return response

        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = f'attachment; filename="experiment_{experiment_id}.csv"'

        writer = csv.writer(response)
        writer.writerow(['timestamp', 'station', 'pot'] + [ALL_COLUMNS[k][0] for k in selected_keys])

        for m in queryset:
            row = [format_timestamp(m.created_at), m.station_number, m.pot_number] + [ALL_COLUMNS[k][1](m) for k in selected_keys]
            writer.writerow(row)

        return response
