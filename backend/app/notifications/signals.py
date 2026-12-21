from django.db.models.signals import post_save, pre_delete
from django.dispatch import receiver
from experiments.models import ExperimentCollaborator
from .models import Notification

from django.utils import timezone

@receiver(post_save, sender=ExperimentCollaborator)
def notify_collaborator_added(sender, instance, created, **kwargs):
    if created:
        Notification.objects.create(
            user=instance.user,
            notification_id=f"collab_added_{instance.pk}",
            type="collaborator_added",
            experiment_id=instance.experiment_id,
            params={"name": instance.experiment.name},
            created_at=timezone.now()
        )

@receiver(pre_delete, sender=ExperimentCollaborator)
def notify_collaborator_removed(sender, instance, origin, **kwargs):

    # sprawdzenie źródła operacji usuwania - aby nie wysyłać alertów w przypadku usunięcia eksperymentu
    origin_model = getattr(origin, "model", type(origin))

    if origin_model != ExperimentCollaborator:
        return
    
    Notification.objects.create(
        user=instance.user,
        notification_id=f"collaborator_removed_{instance.pk}",
        type="collaborator_removed",
        experiment_id=instance.experiment_id,
        params={"name": instance.experiment.name},
        created_at=timezone.now()
    )