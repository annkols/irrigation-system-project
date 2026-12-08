from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand

from users.push_service import dispatch_user_pushes, check_push_receipts
    
class Command(BaseCommand):
    help = "Save notification history and send rate-limited Expo pushes."

    def handle(self, *args, **options):
        total = 0

        users = get_user_model().objects.filter(is_active=True)

        for user in users.iterator():
            total += dispatch_user_pushes(user)

        receipts_checked = check_push_receipts()

        self.stdout.write(
            self.style.SUCCESS(
                f"Push alert groups sent: {total}; "
                f"receipts checked: {receipts_checked}"
            )
        )