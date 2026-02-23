"""
Seed a fresh rental application for screening workflow testing.
Usage: python manage.py seed_screening_test
"""
from django.core.management.base import BaseCommand
from django.contrib.auth.models import User
from properties.models import Organization, Property, Unit, Tenant, RentalApplication


class Command(BaseCommand):
    help = "Create a fresh test application for screening workflow testing"

    def handle(self, *args, **options):
        # Get the demo organization (seeded dataset)
        org = Organization.objects.filter(slug="demo-properties").first()
        if not org:
            org = Organization.objects.filter(name="Demo Properties").first()
        if not org:
            org = Organization.objects.order_by("id").first()
        if not org:
            self.stdout.write(self.style.ERROR("No organization found. Run seed_data first."))
            return

        # Get or create a property and unit
        prop = Property.objects.filter(organization=org).first()
        if not prop:
            self.stdout.write(self.style.ERROR("No property found. Run seed_data first."))
            return

        unit = Unit.objects.filter(property=prop, is_listed=True).first()
        if not unit:
            unit = Unit.objects.filter(property=prop).first()
        if not unit:
            self.stdout.write(self.style.ERROR("No unit found. Run seed_data first."))
            return

        # Create a test tenant
        tenant, _ = Tenant.objects.get_or_create(
            email="alex.johnson.test@example.com",
            organization=org,
            defaults={
                "first_name": "Alex",
                "last_name": "Johnson",
                "phone": "555-0199",
            }
        )

        # Delete any existing test applications and their linked screenings
        existing_apps = RentalApplication.objects.filter(
            email="alex.johnson.test@example.com",
            organization=org,
        )
        for app in existing_apps:
            app.screening_requests.all().delete()
        existing_apps.delete()

        # Create a fresh application with status "submitted" (so Run Screening button appears)
        application = RentalApplication.objects.create(
            unit=unit,
            organization=org,
            first_name="Alex",
            last_name="Johnson",
            email="alex.johnson.test@example.com",
            phone="555-0199",
            status="submitted",
            monthly_income=6500,
            employer_name="Test Corp",
            job_title="Software Engineer",
            date_of_birth="1992-03-15",
            current_address="123 Test Street",
            current_city="Austin",
            current_state="TX",
            current_zip="78701",
        )

        self.stdout.write(self.style.SUCCESS(
            f"\nTest application created:"
            f"\n  Application ID: {application.id}"
            f"\n  Applicant: Alex Johnson"
            f"\n  Email: alex.johnson.test@example.com"
            f"\n  Unit: {prop.name} - Unit {unit.unit_number}"
            f"\n  Status: submitted"
            f"\n  Monthly Income: $6,500"
            f"\n"
            f"\nNext steps:"
            f"\n  1. Open Applications page in the browser"
            f"\n  2. Click on Alex Johnson's application"
            f"\n  3. Go to Screening tab"
            f"\n  4. Click 'Run Screening' button"
            f"\n  5. Copy the consent link and open it in another tab"
            f"\n  6. Submit consent as tenant"
            f"\n  7. Return to app dialog and click 'Run Screening' again"
            f"\n  8. Verify results appear"
        ))
