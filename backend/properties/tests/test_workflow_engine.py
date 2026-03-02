from unittest.mock import patch
import uuid

from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from properties.agent_events import emit_event
from properties.models import (
    AgentTask,
    Organization,
    StepRun,
    UserProfile,
    Workflow,
    WorkflowRun,
    WorkflowStep,
)
from properties.workflow_engine import approve_workflow_step, resume_delayed_steps, start_workflow
from properties.serializers import WorkflowSerializer


class WorkflowModelValidationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="workflow-owner",
            email="workflow-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(name="Workflow Org", owner=self.user)

    def test_event_trigger_rejects_unknown_event_type(self):
        workflow = Workflow(
            organization=self.organization,
            name="Invalid Workflow",
            channel="leasing",
            trigger_type=Workflow.TRIGGER_EVENT,
            trigger_event_type="invalid.event",
        )
        with self.assertRaises(ValidationError):
            workflow.full_clean()

    def test_event_trigger_rejects_channel_mismatch(self):
        workflow = Workflow(
            organization=self.organization,
            name="Mismatch Workflow",
            channel="collections",
            trigger_type=Workflow.TRIGGER_EVENT,
            trigger_event_type="lease.signed",
        )
        with self.assertRaises(ValidationError):
            workflow.full_clean()

    def test_event_trigger_sets_channel_when_blank(self):
        workflow = Workflow.objects.create(
            organization=self.organization,
            name="Autofill Workflow",
            channel="",
            trigger_type=Workflow.TRIGGER_EVENT,
            trigger_event_type="lease.signed",
        )
        self.assertEqual(workflow.channel, "leasing")


class WorkflowEngineTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="workflow-engine-owner",
            email="workflow-engine-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(name="Workflow Engine Org", owner=self.user)

    def _create_workflow(self, name, steps):
        workflow = Workflow.objects.create(
            organization=self.organization,
            name=name,
            channel="leasing",
            trigger_type=Workflow.TRIGGER_MANUAL,
        )
        for step in steps:
            WorkflowStep.objects.create(workflow=workflow, **step)
        return workflow

    def test_start_workflow_creates_step_runs_and_completes(self):
        workflow = self._create_workflow(
            "Simple Flow",
            [
                {"order": 1, "name": "A", "step_type": WorkflowStep.TYPE_ACTION},
                {"order": 2, "name": "B", "step_type": WorkflowStep.TYPE_ACTION},
            ],
        )
        run = start_workflow(workflow=workflow, input_data={"foo": "bar"}, initiated_by=self.user)
        run.refresh_from_db()
        step_runs = list(run.step_runs.order_by("workflow_step__order"))
        self.assertEqual(len(step_runs), 2)
        self.assertEqual(run.status, WorkflowRun.STATUS_COMPLETED)
        self.assertTrue(all(step_run.status == StepRun.STATUS_COMPLETED for step_run in step_runs))

    @patch("properties.agent_skills.execute_skill")
    def test_action_step_marks_failure_when_skill_response_unsuccessful(self, execute_skill_mock):
        execute_skill_mock.return_value = {"success": False, "error": "boom"}
        workflow = self._create_workflow(
            "Failure Flow",
            [
                {
                    "order": 1,
                    "name": "Skill step",
                    "step_type": WorkflowStep.TYPE_ACTION,
                    "skill_key": "pm.send_notice",
                    "on_failure": WorkflowStep.ON_FAILURE_STOP,
                }
            ],
        )
        run = start_workflow(workflow=workflow, input_data={"tenant_id": "1"}, initiated_by=self.user)
        run.refresh_from_db()
        step_run = run.step_runs.get(workflow_step__order=1)
        self.assertEqual(run.status, WorkflowRun.STATUS_FAILED)
        self.assertEqual(step_run.status, StepRun.STATUS_FAILED)
        self.assertIn("boom", step_run.error_message)

    @patch("properties.agent_skills.execute_skill")
    def test_retry_once_retries_exactly_once(self, execute_skill_mock):
        execute_skill_mock.side_effect = [
            {"success": False, "error": "first"},
            {"success": False, "error": "second"},
        ]
        workflow = self._create_workflow(
            "Retry Flow",
            [
                {
                    "order": 1,
                    "name": "Retrying step",
                    "step_type": WorkflowStep.TYPE_ACTION,
                    "skill_key": "pm.send_notice",
                    "on_failure": WorkflowStep.ON_FAILURE_RETRY_ONCE,
                }
            ],
        )
        run = start_workflow(workflow=workflow, input_data={"tenant_id": "1"}, initiated_by=self.user)
        run.refresh_from_db()
        step_run = run.step_runs.get(workflow_step__order=1)
        self.assertEqual(execute_skill_mock.call_count, 2)
        self.assertTrue(step_run.retry_attempted)
        self.assertEqual(step_run.status, StepRun.STATUS_FAILED)
        self.assertEqual(run.status, WorkflowRun.STATUS_FAILED)

    def test_delay_step_pauses_and_resume_delayed_steps_continues(self):
        workflow = self._create_workflow(
            "Delay Flow",
            [
                {"order": 1, "name": "Delay", "step_type": WorkflowStep.TYPE_DELAY, "delay_minutes": 0},
                {"order": 2, "name": "After Delay", "step_type": WorkflowStep.TYPE_ACTION},
            ],
        )
        run = start_workflow(workflow=workflow, input_data={}, initiated_by=self.user)
        run.refresh_from_db()
        first_step_run = run.step_runs.get(workflow_step__order=1)
        self.assertEqual(run.status, WorkflowRun.STATUS_PAUSED)
        self.assertEqual(first_step_run.status, StepRun.STATUS_WAITING_DELAY)

        resumed_count = resume_delayed_steps()
        self.assertGreaterEqual(resumed_count, 1)

        run.refresh_from_db()
        self.assertEqual(run.status, WorkflowRun.STATUS_COMPLETED)
        second_step_run = run.step_runs.get(workflow_step__order=2)
        self.assertEqual(second_step_run.status, StepRun.STATUS_COMPLETED)

    def test_approval_step_creates_task_and_approve_resumes(self):
        workflow = self._create_workflow(
            "Approval Flow",
            [
                {
                    "order": 1,
                    "name": "Needs Approval",
                    "step_type": WorkflowStep.TYPE_ACTION,
                    "requires_approval": True,
                },
                {"order": 2, "name": "Final", "step_type": WorkflowStep.TYPE_ACTION},
            ],
        )
        run = start_workflow(workflow=workflow, input_data={}, initiated_by=self.user)
        run.refresh_from_db()
        first_step_run = run.step_runs.get(workflow_step__order=1)
        self.assertEqual(run.status, WorkflowRun.STATUS_PAUSED)
        self.assertEqual(first_step_run.status, StepRun.STATUS_WAITING_APPROVAL)
        self.assertIsNotNone(first_step_run.approval_task_id)
        self.assertTrue(first_step_run.approval_task.metadata.get("requires_workflow_approval"))

        approve_workflow_step(step_run_id=first_step_run.id, user=self.user)
        run.refresh_from_db()
        first_step_run.refresh_from_db()
        self.assertEqual(first_step_run.status, StepRun.STATUS_COMPLETED)
        self.assertEqual(run.status, WorkflowRun.STATUS_COMPLETED)

    def test_condition_step_branches_to_on_true_target(self):
        workflow = self._create_workflow(
            "Branch Flow",
            [
                {
                    "order": 1,
                    "name": "Condition",
                    "step_type": WorkflowStep.TYPE_CONDITION,
                    "condition": {
                        "field": "{{workflow.input.flag}}",
                        "operator": "equals",
                        "value": "yes",
                        "on_true": 3,
                    },
                },
                {"order": 2, "name": "Skipped", "step_type": WorkflowStep.TYPE_ACTION},
                {"order": 3, "name": "Taken", "step_type": WorkflowStep.TYPE_ACTION},
            ],
        )
        run = start_workflow(workflow=workflow, input_data={"flag": "yes"}, initiated_by=self.user)
        run.refresh_from_db()
        skipped_step = run.step_runs.get(workflow_step__order=2)
        taken_step = run.step_runs.get(workflow_step__order=3)
        self.assertEqual(skipped_step.status, StepRun.STATUS_SKIPPED)
        self.assertEqual(taken_step.status, StepRun.STATUS_COMPLETED)


class WorkflowEventIntegrationTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="workflow-event-owner",
            email="workflow-event-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(name="Workflow Event Org", owner=self.user)
        self.workflow = Workflow.objects.create(
            organization=self.organization,
            name="Event Triggered Workflow",
            channel="leasing",
            trigger_type=Workflow.TRIGGER_EVENT,
            trigger_event_type="lease.signed",
        )
        WorkflowStep.objects.create(
            workflow=self.workflow,
            order=1,
            name="Step",
            step_type=WorkflowStep.TYPE_ACTION,
        )

    @patch("properties.agent_events._process_event")
    def test_emit_event_triggers_workflow_when_process_event_errors(self, process_event_mock):
        process_event_mock.side_effect = RuntimeError("processing failed")
        emit_event("lease.signed", {"lease_id": "L-100"}, organization=self.organization)
        self.assertEqual(WorkflowRun.objects.filter(workflow=self.workflow).count(), 1)


class WorkflowApprovalCallbackApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="workflow-api-owner",
            email="workflow-api-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(name="Workflow API Org", owner=self.user)
        profile, _ = UserProfile.objects.get_or_create(user=self.user)
        profile.role = UserProfile.ROLE_ADMIN
        profile.organization = self.organization
        profile.is_org_admin = True
        profile.email_verified = True
        profile.save(update_fields=["role", "organization", "is_org_admin", "email_verified"])

        token = self.client.post(
            "/api/token/",
            {"username": "workflow-api-owner", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(token.status_code, status.HTTP_200_OK, token.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token.data['access']}")

    def _create_task(self, metadata, status_value=AgentTask.STATUS_PENDING):
        return AgentTask.objects.create(
            organization=self.organization,
            title="Workflow approval task",
            description="Task description",
            status=status_value,
            priority=AgentTask.PRIORITY_HIGH,
            source="manual",
            created_by=self.user,
            metadata=metadata,
        )

    @patch("properties.workflow_engine.approve_workflow_step")
    def test_single_approve_endpoint_resumes_workflow_task(self, approve_workflow_step_mock):
        task = self._create_task(
            {"requires_workflow_approval": True, "step_run_id": "11111111-1111-1111-1111-111111111111"}
        )
        response = self.client.post(f"/api/agent/tasks/{task.id}/approve/", {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        approve_workflow_step_mock.assert_called_once_with(
            step_run_id="11111111-1111-1111-1111-111111111111",
            user=self.user,
        )

    @patch("properties.workflow_engine.approve_workflow_step")
    def test_batch_approve_endpoint_resumes_each_workflow_task(self, approve_workflow_step_mock):
        task_a = self._create_task(
            {"requires_workflow_approval": True, "step_run_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"},
            status_value=AgentTask.STATUS_PENDING,
        )
        task_b = self._create_task(
            {"requires_workflow_approval": True, "step_run_id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"},
            status_value=AgentTask.STATUS_AWAITING_INPUT,
        )
        response = self.client.post(
            "/api/agent/tasks/batch/",
            {"task_ids": [task_a.id, task_b.id], "action": "approve"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertEqual(approve_workflow_step_mock.call_count, 2)

    @patch("properties.workflow_engine.approve_workflow_step")
    def test_execute_endpoint_does_not_resume_workflow_approval(self, approve_workflow_step_mock):
        task = self._create_task(
            {"requires_workflow_approval": True, "step_run_id": "cccccccc-cccc-cccc-cccc-cccccccccccc"},
            status_value=AgentTask.STATUS_PENDING,
        )
        response = self.client.post(f"/api/agent/tasks/{task.id}/execute/", {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        approve_workflow_step_mock.assert_not_called()


class SeedWorkflowTemplatesCommandTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="workflow-seed-owner",
            email="workflow-seed-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(name="Workflow Seed Org", owner=self.user)
        self.other_organization = Organization.objects.create(name="Workflow Seed Org 2", owner=self.user)

    def test_seed_for_single_org_is_idempotent(self):
        call_command("seed_workflow_templates", "--org-id", str(self.organization.id))
        self.assertEqual(Workflow.objects.filter(organization=self.organization).count(), 3)
        first_steps = {
            workflow.name: workflow.steps.count()
            for workflow in Workflow.objects.filter(organization=self.organization)
        }

        call_command("seed_workflow_templates", "--org-id", str(self.organization.id))
        self.assertEqual(Workflow.objects.filter(organization=self.organization).count(), 3)
        second_steps = {
            workflow.name: workflow.steps.count()
            for workflow in Workflow.objects.filter(organization=self.organization)
        }
        self.assertEqual(first_steps, second_steps)

    def test_seed_for_all_orgs_populates_each_org(self):
        call_command("seed_workflow_templates", "--all-orgs")
        self.assertEqual(Workflow.objects.filter(organization=self.organization).count(), 3)
        self.assertEqual(Workflow.objects.filter(organization=self.other_organization).count(), 3)


class WorkflowCanvasSerializerTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="workflow-canvas-owner",
            email="workflow-canvas-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(name="Workflow Canvas Org", owner=self.user)
        self.workflow = Workflow.objects.create(
            organization=self.organization,
            name="Canvas Workflow",
            channel="leasing",
            trigger_type=Workflow.TRIGGER_MANUAL,
            canvas_orphans=[],
        )
        self.step_a = WorkflowStep.objects.create(
            workflow=self.workflow,
            order=1,
            name="Step A",
            step_type=WorkflowStep.TYPE_ACTION,
            skill_key="pm.step_a",
        )
        self.step_b = WorkflowStep.objects.create(
            workflow=self.workflow,
            order=2,
            name="Step B",
            step_type=WorkflowStep.TYPE_ACTION,
            skill_key="pm.step_b",
        )

    def _base_payload(self):
        return {
            "name": self.workflow.name,
            "description": self.workflow.description,
            "channel": self.workflow.channel,
            "trigger_type": self.workflow.trigger_type,
            "trigger_event_type": self.workflow.trigger_event_type,
            "is_active": self.workflow.is_active,
            "canvas_edges": [],
            "canvas_viewport": {},
            "canvas_orphans": [{"temp_id": "temp-1", "name": "Draft", "step_type": "action"}],
            "steps": [
                {
                    "id": str(self.step_a.id),
                    "order": 1,
                    "name": "Step A",
                    "step_type": "action",
                    "skill_key": "pm.step_a",
                }
            ],
        }

    def test_rejects_duplicate_order(self):
        payload = self._base_payload()
        payload["steps"] = [
            {
                "id": str(self.step_a.id),
                "order": 1,
                "name": "Step A",
                "step_type": "action",
            },
            {
                "id": str(self.step_b.id),
                "order": 1,
                "name": "Step B",
                "step_type": "action",
            },
        ]
        serializer = WorkflowSerializer(
            self.workflow,
            data=payload,
            context={"organization": self.organization},
        )
        self.assertFalse(serializer.is_valid())
        self.assertIn("steps", serializer.errors)

    def test_rejects_foreign_step_id(self):
        payload = self._base_payload()
        payload["steps"][0]["id"] = str(uuid.uuid4())
        serializer = WorkflowSerializer(
            self.workflow,
            data=payload,
            context={"organization": self.organization},
        )
        self.assertFalse(serializer.is_valid())
        self.assertIn("steps", serializer.errors)

    def test_rejects_bad_condition_target(self):
        payload = self._base_payload()
        payload["steps"][0]["condition"] = {"field": "x", "operator": "equals", "value": "y", "on_true": 999}
        serializer = WorkflowSerializer(
            self.workflow,
            data=payload,
            context={"organization": self.organization},
        )
        self.assertFalse(serializer.is_valid())
        self.assertIn("steps", serializer.errors)

    def test_rejects_empty_steps_and_empty_orphans(self):
        payload = self._base_payload()
        payload["steps"] = []
        payload["canvas_orphans"] = []
        serializer = WorkflowSerializer(
            self.workflow,
            data=payload,
            context={"organization": self.organization},
        )
        self.assertFalse(serializer.is_valid())
        self.assertIn("steps", serializer.errors)

    def test_omitted_steps_are_soft_deactivated_and_historical_runs_preserved(self):
        run = start_workflow(workflow=self.workflow, input_data={}, initiated_by=self.user)
        self.assertTrue(StepRun.objects.filter(workflow_run=run, workflow_step=self.step_b).exists())

        payload = self._base_payload()
        serializer = WorkflowSerializer(
            self.workflow,
            data=payload,
            context={"organization": self.organization},
        )
        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()

        self.step_b.refresh_from_db()
        self.assertFalse(self.step_b.is_active)
        self.assertLess(self.step_b.order, 0)
        self.assertTrue(StepRun.objects.filter(workflow_run=run, workflow_step=self.step_b).exists())

    def test_reactivation_path_sets_existing_step_active(self):
        deactivate_payload = self._base_payload()
        serializer = WorkflowSerializer(
            self.workflow,
            data=deactivate_payload,
            context={"organization": self.organization},
        )
        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()
        self.step_b.refresh_from_db()
        self.assertFalse(self.step_b.is_active)

        reactivate_payload = self._base_payload()
        reactivate_payload["steps"].append(
            {
                "id": str(self.step_b.id),
                "order": 2,
                "name": "Step B Reactivated",
                "step_type": "action",
                "skill_key": "pm.step_b",
            }
        )
        serializer = WorkflowSerializer(
            self.workflow,
            data=reactivate_payload,
            context={"organization": self.organization},
        )
        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()
        self.step_b.refresh_from_db()
        self.assertTrue(self.step_b.is_active)
        self.assertEqual(self.step_b.order, 2)

    def test_omitted_steps_get_unique_negative_orders(self):
        step_c = WorkflowStep.objects.create(
            workflow=self.workflow,
            order=3,
            name="Step C",
            step_type=WorkflowStep.TYPE_ACTION,
            skill_key="pm.step_c",
        )
        payload = self._base_payload()
        serializer = WorkflowSerializer(
            self.workflow,
            data=payload,
            context={"organization": self.organization},
        )
        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()

        self.step_b.refresh_from_db()
        step_c.refresh_from_db()
        self.assertFalse(self.step_b.is_active)
        self.assertFalse(step_c.is_active)
        self.assertNotEqual(self.step_b.order, step_c.order)
        self.assertLess(self.step_b.order, 0)
        self.assertLess(step_c.order, 0)


class WorkflowCanvasApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="workflow-canvas-api-owner",
            email="workflow-canvas-api-owner@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(name="Workflow Canvas API Org", owner=self.user)
        profile, _ = UserProfile.objects.get_or_create(user=self.user)
        profile.role = UserProfile.ROLE_ADMIN
        profile.organization = self.organization
        profile.is_org_admin = True
        profile.email_verified = True
        profile.save(update_fields=["role", "organization", "is_org_admin", "email_verified"])

        token = self.client.post(
            "/api/token/",
            {"username": "workflow-canvas-api-owner", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(token.status_code, status.HTTP_200_OK, token.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token.data['access']}")

    def test_run_endpoint_rejects_inactive_workflow(self):
        workflow = Workflow.objects.create(
            organization=self.organization,
            name="Inactive Workflow",
            channel="leasing",
            trigger_type=Workflow.TRIGGER_MANUAL,
            is_active=False,
        )
        WorkflowStep.objects.create(
            workflow=workflow,
            order=1,
            name="Step",
            step_type=WorkflowStep.TYPE_ACTION,
            skill_key="pm.test",
        )
        response = self.client.post(f"/api/workflows/{workflow.id}/run/", {"input_data": {}}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.content)
        self.assertEqual(response.data.get("detail"), "Cannot run an inactive workflow.")

    def test_run_endpoint_rejects_zero_connected_steps(self):
        workflow = Workflow.objects.create(
            organization=self.organization,
            name="No Steps Workflow",
            channel="leasing",
            trigger_type=Workflow.TRIGGER_MANUAL,
            is_active=True,
        )
        response = self.client.post(f"/api/workflows/{workflow.id}/run/", {"input_data": {}}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.content)
        self.assertEqual(response.data.get("detail"), "Workflow has no connected steps and cannot run.")


class WorkflowTriggerOptionsApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="workflow-trigger-options-user",
            email="workflow-trigger-options@onyx.test",
            password="SecurePass123!",
        )
        self.organization = Organization.objects.create(name="Workflow Trigger Org", owner=self.user)
        profile, _ = UserProfile.objects.get_or_create(user=self.user)
        profile.role = UserProfile.ROLE_ADMIN
        profile.organization = self.organization
        profile.is_org_admin = True
        profile.email_verified = True
        profile.save(update_fields=["role", "organization", "is_org_admin", "email_verified"])

        token = self.client.post(
            "/api/token/",
            {"username": "workflow-trigger-options-user", "password": "SecurePass123!"},
            format="json",
        )
        self.assertEqual(token.status_code, status.HTTP_200_OK, token.content)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token.data['access']}")

    def test_trigger_options_endpoint_returns_curated_and_all_events(self):
        from properties.agent_events import EVENT_TYPE_CHANNEL_MAP

        response = self.client.get("/api/workflows/trigger-options/")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.content)
        self.assertIn("curated", response.data)
        self.assertIn("all", response.data)
        self.assertTrue(len(response.data["all"]) > 0)

        all_map = {entry["event_type"]: entry.get("channel") for entry in response.data["all"]}
        for event_type, channel in EVENT_TYPE_CHANNEL_MAP.items():
            self.assertIn(event_type, all_map)
            self.assertEqual(all_map[event_type], channel)

        first_curated = response.data["curated"][0]
        self.assertIn("event_type", first_curated)
        self.assertIn("label", first_curated)
        self.assertIn("description", first_curated)
        self.assertIn("channel", first_curated)
