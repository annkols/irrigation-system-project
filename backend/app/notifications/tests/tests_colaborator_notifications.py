from django.contrib.auth import get_user_model
from django.test import TestCase

from experiments.models import Experiment, ExperimentCollaborator
from notifications.models import Notification

User = get_user_model()

class CollaboratorNotificationTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="owner", email="owner@example.com"
        )
        self.collaborator = User.objects.create_user(
            username="collaborator", email="collaborator@example.com"
        )
        self.experiment = Experiment.objects.create(
            name="Shared experiment", sensor_set_id=1, owner=self.owner
        )

    def add_collaborator(self):
        return ExperimentCollaborator.objects.create(
            experiment=self.experiment, user=self.collaborator
        )

    def test_adding_collaborator_creates_notification(self):
        membership = self.add_collaborator()

        record = Notification.objects.get(
            user=self.collaborator, type="collaborator_added"
        )
        self.assertEqual(record.experiment_id, self.experiment.pk)

        membership.can_edit_experiment = True
        membership.save(update_fields=["can_edit_experiment"])

        self.assertEqual(Notification.objects.filter(
            user=self.collaborator, type="collaborator_added"
        ).count(), 1)

    def test_removing_collaborator_creates_notification(self):
        membership = self.add_collaborator()
        membership.delete()

        self.assertTrue(Notification.objects.filter(
            user=self.collaborator,
            experiment_id=self.experiment.pk,
            type="collaborator_removed",
        ).exists())

    def test_deleting_experiment_does_not_create_removal_notification(self):
        self.add_collaborator()
        self.experiment.delete()

        self.assertFalse(Notification.objects.filter(
            user=self.collaborator, type="collaborator_removed"
        ).exists())