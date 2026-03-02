from django.contrib.auth.models import User
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from properties.models import AgentTask, Organization, UserProfile


class AgentTaskBatchActionApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="agent-owner",
            email="agent-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(
            name="Agent Task Batch Org",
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
            {"username": "agent-owner", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(token.status_code, status.HTTP_200_OK, token.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token.data['access']}")

    def _create_task(self, title, status_value):
        return AgentTask.objects.create(
            organization=self.organization,
            title=title,
            description="Generated in test",
            status=status_value,
            priority=AgentTask.PRIORITY_MEDIUM,
            source="manual",
            created_by=self.user,
        )

    def test_batch_approve_succeeds_for_pending_tasks(self):
        task_a = self._create_task("Approve A", AgentTask.STATUS_PENDING)
        task_b = self._create_task("Approve B", AgentTask.STATUS_AWAITING_INPUT)

        response = self.client.post(
            "/api/agent/tasks/batch/",
            {"task_ids": [task_a.id, task_b.id], "action": "approve"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["processed_count"], 2)
        self.assertEqual(response.data["errors"], [])
        self.assertEqual(response.data["skipped"], [])

        task_a.refresh_from_db()
        task_b.refresh_from_db()
        self.assertEqual(task_a.status, AgentTask.STATUS_APPROVED)
        self.assertEqual(task_b.status, AgentTask.STATUS_APPROVED)

    def test_batch_execute_allows_partial_success_with_invalid_state_error(self):
        pending_task = self._create_task("Execute pending", AgentTask.STATUS_PENDING)
        completed_task = self._create_task("Already done", AgentTask.STATUS_COMPLETED)

        response = self.client.post(
            "/api/agent/tasks/batch/",
            {"task_ids": [pending_task.id, completed_task.id], "action": "execute"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["requested_count"], 2)
        self.assertEqual(response.data["processed_count"], 1)
        self.assertIn(pending_task.id, response.data["processed_ids"])
        self.assertEqual(len(response.data["errors"]), 1)
        self.assertEqual(response.data["errors"][0]["id"], completed_task.id)
        self.assertEqual(response.data["errors"][0]["code"], "INVALID_STATE")

    def test_batch_dismiss_returns_not_found_in_skipped(self):
        existing_task = self._create_task("Dismiss me", AgentTask.STATUS_PENDING)
        missing_id = existing_task.id + 9999

        response = self.client.post(
            "/api/agent/tasks/batch/",
            {"task_ids": [existing_task.id, missing_id], "action": "dismiss", "reason": "No longer relevant"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(response.data["processed_count"], 1)
        self.assertIn(existing_task.id, response.data["processed_ids"])
        self.assertEqual(len(response.data["skipped"]), 1)
        self.assertEqual(response.data["skipped"][0]["id"], missing_id)
        self.assertEqual(response.data["skipped"][0]["code"], "NOT_FOUND")

    def test_batch_invalid_action_returns_400(self):
        task = self._create_task("Task", AgentTask.STATUS_PENDING)
        response = self.client.post(
            "/api/agent/tasks/batch/",
            {"task_ids": [task.id], "action": "archive"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.content)
        self.assertIn("action", response.data)

    def test_batch_empty_task_ids_returns_400(self):
        response = self.client.post(
            "/api/agent/tasks/batch/",
            {"task_ids": [], "action": "approve"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.content)
        self.assertIn("task_ids", response.data)

    def test_batch_permission_enforcement_for_tenant(self):
        tenant_user = User.objects.create_user(
            username="tenant-user",
            email="tenant-user@onyx.test",
            password="SecurePass123!",
        )
        tenant_profile, _ = UserProfile.objects.get_or_create(user=tenant_user)
        tenant_profile.role = UserProfile.ROLE_TENANT
        tenant_profile.organization = self.organization
        tenant_profile.email_verified = True
        tenant_profile.save(update_fields=["role", "organization", "email_verified"])

        tenant_token = self.client.post(
            "/api/token/",
            {"username": "tenant-user", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(tenant_token.status_code, status.HTTP_200_OK, tenant_token.content)

        tenant_client = APIClient()
        tenant_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tenant_token.data['access']}")

        task = self._create_task("Blocked for tenant", AgentTask.STATUS_PENDING)
        response = tenant_client.post(
            "/api/agent/tasks/batch/",
            {"task_ids": [task.id], "action": "approve"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN, response.content)

