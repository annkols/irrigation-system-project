from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone

from datetime import timedelta

from rest_framework import status
from rest_framework.test import APITestCase

from pump_control.models import PumpCommand

from experiments.models import Experiment, Pot, Treatment

User = get_user_model()

class PumpCommandApiTests(APITestCase):
        
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="Owner",
            password="TestPass123!",
        )

        self.experiment = Experiment.objects.create(
            name="Pump test",
            plant_name="Soy",
            owner=self.user,
            sensor_set_id=1,
            started_at=timezone.now(),
        )

        treatment = Treatment.objects.create(
            experiment=self.experiment,
            name="Control",
        )

        Pot.objects.create(
            experiment=self.experiment,
            treatment=treatment,
            label="P1",
            replicate_number=1,
            position=1,
        )
        Pot.objects.create(
            experiment=self.experiment,
            treatment=treatment,
            label="P2",
            replicate_number=2,
            position=2,
        )

        self.client.force_authenticate(user=self.user)


    def test_create_pump_command(self):
        response = self.client.post(
            reverse('pump-command-list-create'),
            {'command': 'ON'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(PumpCommand.objects.count(), 1)
        self.assertEqual(response.data['command'], 'ON')
        self.assertEqual(response.data['arduino_command'], 'PUMP_ON')

    def test_create_timed_pump_command(self):
        response = self.client.post(
            reverse('pump-command-list-create'),
            {'command': 'ON', 'duration_seconds': 15},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['duration_seconds'], 15)
        self.assertEqual(response.data['arduino_command'], 'PUMP_ON:15')

    def test_rejects_timed_command_outside_allowed_range(self):
        for duration in (0, 61):
            response = self.client.post(
                reverse('pump-command-list-create'),
                {'command': 'ON', 'duration_seconds': duration},
                format='json',
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('duration_seconds', response.data)

    def test_rejects_duration_for_command_other_than_on(self):
        response = self.client.post(
            reverse('pump-command-list-create'),
            {'command': 'OFF', 'duration_seconds': 10},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('duration_seconds', response.data)

    def test_rejects_invalid_pump_command(self):
        response = self.client.post(
            reverse('pump-command-list-create'),
            {'command': 'START'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('command', response.data)
        self.assertEqual(PumpCommand.objects.count(), 0)

    def test_latest_returns_newest_pump_command(self):
        older = PumpCommand.objects.create(command=PumpCommand.Command.ON)
        newest = PumpCommand.objects.create(command=PumpCommand.Command.AUTO)

        response = self.client.get(reverse('pump-command-latest'))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], newest.id)
        self.assertNotEqual(response.data['id'], older.id)
        self.assertEqual(response.data['command'], 'AUTO')
        self.assertEqual(response.data['arduino_command'], 'PUMP_AUTO')

    def test_latest_returns_404_when_no_command_exists(self):
        response = self.client.get(reverse('pump-command-latest'))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertIn('detail', response.data)

    def test_latest_is_filtered_by_station_and_pot(self):
        PumpCommand.objects.create(command='AUTO', station_number=1, pot_number=2)
        PumpCommand.objects.create(command='OFF', station_number=1, pot_number=1)

        response = self.client.get(
            reverse('pump-command-latest'),
            {'station_number': 1, 'pot_number': 2},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['command'], 'AUTO')
        self.assertEqual(response.data['station_number'], 1)
        self.assertEqual(response.data['pot_number'], 2)

    @override_settings(PUMP_DEVICE_API_KEY='test-pump-device-key')
    def test_device_key_can_read_latest_command(self):
        PumpCommand.objects.create(
            command=PumpCommand.Command.AUTO,
            station_number=1,
            pot_number=1,
        )
        self.client.force_authenticate(user=None)

        response = self.client.get(
            reverse('pump-command-latest'),
            HTTP_X_PUMP_DEVICE_KEY='test-pump-device-key',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['command'], 'AUTO')

    @override_settings(PUMP_DEVICE_API_KEY='test-pump-device-key')
    def test_device_key_is_required_for_anonymous_request(self):
        PumpCommand.objects.create(
            command=PumpCommand.Command.AUTO,
            station_number=1,
            pot_number=1,
        )
        self.client.force_authenticate(user=None)

        response = self.client.get(reverse('pump-command-latest'))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
