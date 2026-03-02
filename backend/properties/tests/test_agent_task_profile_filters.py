from io import StringIO

from django.contrib.auth.models import User
from django.core.management import call_command
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from properties.models import AgentProfile, AgentSkill, AgentTask, Organization, UserProfile


class AgentTaskProfileFilterApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="agent-profile-owner",
            email="agent-profile-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(
            name="Agent Profile Filter Org",
            owner=self.user,
        )
        profile, _ = UserProfile.objects.get_or_create(user=self.user)
        profile.role = UserProfile.ROLE_ADMIN
        profile.organization = self.organization
        profile.is_org_admin = True
        profile.email_verified = True
        profile.save(update_fields=["role", "organization", "is_org_admin", "email_verified"])

        token = self.client.post(
            "/api/token/",
            {"username": "agent-profile-owner", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(token.status_code, status.HTTP_200_OK, token.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token.data['access']}")

        self.collections_profile = AgentProfile.objects.create(
            organization=self.organization,
            name="Collections Agent",
            channel="finance",
            channel_key="collections",
            is_active=True,
        )
        self.bookkeeping_profile = AgentProfile.objects.create(
            organization=self.organization,
            name="Bookkeeping Agent",
            channel="finance",
            channel_key="bookkeeping",
            is_active=True,
        )

    def _create_task(self, title, profile=None):
        return AgentTask.objects.create(
            organization=self.organization,
            title=title,
            description="Generated in test",
            status=AgentTask.STATUS_PENDING,
            priority=AgentTask.PRIORITY_MEDIUM,
            source="manual",
            created_by=self.user,
            agent_profile=profile,
        )

    def test_task_serializer_exposes_agent_profile_fields(self):
        task = self._create_task("Collections follow-up", profile=self.collections_profile)

        response = self.client.get("/api/agent/tasks/?status=pending&page_size=20")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        results = response.data.get("results", [])
        entry = next((row for row in results if row["id"] == task.id), None)
        self.assertIsNotNone(entry)
        self.assertEqual(entry["agent_profile_id"], self.collections_profile.id)
        self.assertEqual(entry["agent_profile_name"], self.collections_profile.name)

    def test_profile_filter_returns_only_matching_profile_tasks(self):
        selected_task = self._create_task("Collections task", profile=self.collections_profile)
        self._create_task("Bookkeeping task", profile=self.bookkeeping_profile)
        self._create_task("Unassigned task", profile=None)

        response = self.client.get(
            f"/api/agent/tasks/?status=pending&page_size=20&agent_profile_id={self.collections_profile.id}"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        result_ids = {row["id"] for row in response.data.get("results", [])}
        self.assertEqual(result_ids, {selected_task.id})

    def test_unassigned_filter_returns_only_unattributed_tasks(self):
        self._create_task("Collections task", profile=self.collections_profile)
        unassigned_task = self._create_task("Unassigned task", profile=None)

        response = self.client.get("/api/agent/tasks/?status=pending&page_size=20&agent_profile_id=unassigned")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        result_ids = {row["id"] for row in response.data.get("results", [])}
        self.assertEqual(result_ids, {unassigned_task.id})


class BackfillAgentTaskProfilesCommandTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="backfill-owner",
            email="backfill-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(
            name="Backfill Org",
            owner=self.user,
        )
        self.collections_profile = AgentProfile.objects.create(
            organization=self.organization,
            name="Collections Agent",
            channel="finance",
            channel_key="collections",
            is_active=True,
        )
        self.skill = AgentSkill.objects.create(
            organization=self.organization,
            name="Collections Agent",
            skill_type="collections",
            description="Collections test skill",
        )

    def test_backfill_assigns_profile_and_is_idempotent(self):
        task = AgentTask.objects.create(
            organization=self.organization,
            skill=self.skill,
            title="Follow up overdue rent",
            description="Seeded without agent profile",
            status=AgentTask.STATUS_PENDING,
            priority=AgentTask.PRIORITY_HIGH,
            source="manual",
            created_by=self.user,
            metadata={},
        )
        self.assertIsNone(task.agent_profile_id)

        out = StringIO()
        call_command(
            "backfill_agent_task_profiles",
            organization_id=self.organization.id,
            stdout=out,
        )
        task.refresh_from_db()
        self.assertEqual(task.agent_profile_id, self.collections_profile.id)
        self.assertEqual(
            task.metadata.get("orchestration", {}).get("agent_profile_id"),
            str(self.collections_profile.id),
        )

        call_command(
            "backfill_agent_task_profiles",
            organization_id=self.organization.id,
            stdout=StringIO(),
        )
        task.refresh_from_db()
        self.assertEqual(task.agent_profile_id, self.collections_profile.id)

