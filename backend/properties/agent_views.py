import json
import re
from datetime import timedelta

from django.db.models import Count
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .agent_service import get_openai_response, run_skill_scan
from .agent_executors import execute_task
from .agent_utils import ensure_agent_skills
from .mixins import OrganizationQuerySetMixin, resolve_request_organization
from .models import AgentChatMessage, AgentSkill, AgentTask
from .permissions import IsLandlord
from .serializers import AgentChatMessageSerializer, AgentSkillSerializer, AgentTaskSerializer


def _parse_limit(request, default=50, max_limit=200):
    try:
        limit = int(request.query_params.get("limit", default))
    except (TypeError, ValueError):
        return default
    if limit < 1:
        return 1
    return min(limit, max_limit)


def _normalize_action_payload(payload):
    if not isinstance(payload, dict):
        return None
    normalized = dict(payload)
    if "action_type" not in normalized and "action" in normalized:
        normalized["action_type"] = normalized["action"]
    return normalized


def _build_action_description(action_type, action_data):
    action_name = action_type.replace("_", " ")
    target = action_data.get("tenant_name") or action_data.get("tenant_id")
    if target:
        return f"{action_name} for {target}".strip()
    request_id = action_data.get("request_id")
    lease_id = action_data.get("lease_id")
    if request_id:
        return f"{action_name} for maintenance request #{request_id}".strip()
    if lease_id:
        return f"{action_name} for lease #{lease_id}".strip()
    return action_name


def _map_action_to_skill(action_type):
    mapping = {
        "send_late_notice": "accounting",
        "send_reminder": "accounting",
        "apply_late_fee": "accounting",
        "create_journal_entry": "accounting",
        "create_notification": "accounting",
        "send_lease_renewal_notice": "leasing",
        "update_maintenance_priority": "maintenance",
        "update_maintenance_status": "maintenance",
        "flag_for_review": "leasing",
        "create_task": "leasing",
    }
    return mapping.get(action_type, "leasing")


def format_execution_result(result):
    """Convert raw execution result into a human-readable message."""
    action = str(result.get("action", "unknown") or "unknown")
    status = str(result.get("status", "unknown") or "unknown").lower()
    if isinstance(result.get("result"), dict):
        message = result.get("result").get("message", "")
    else:
        message = str(result.get("result", ""))
    error = result.get("error", "")

    if status == "completed" or status == "created":
        friendly = {
            "flag_for_review": "Flagged for your review",
            "send_late_notice": "Late payment notice sent",
            "send_reminder": "Payment reminder sent",
            "apply_late_fee": "Late fee applied",
            "update_maintenance_priority": "Maintenance priority updated",
            "update_maintenance_status": "Maintenance status updated",
            "send_lease_renewal_notice": "Lease renewal notice sent",
            "create_journal_entry": "Journal entry created",
            "create_notification": "Notification created",
            "create_task": "Task created for review",
        }
        desc = friendly.get(action, action.replace("_", " ").title())
        if message:
            return f"{desc} - {message}"
        return desc

    if status == "failed":
        return f"Failed to {action.replace('_', ' ')}: {error or message or 'Unknown error'}"

    return f"{action.replace('_', ' ').title()}: {status}"


class AgentChatView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request):
        message = (request.data or {}).get("message", "").strip()
        if not message:
            return Response({"detail": "message is required."}, status=status.HTTP_400_BAD_REQUEST)

        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        reply, created_tasks, raw_reply = get_openai_response(
            organization,
            request.user,
            message,
            source="chat",
            return_raw=True,
        )

        action_blocks = re.findall(
            r"```action\s*\n(.*?)\n```",
            raw_reply or "",
            flags=re.DOTALL | re.IGNORECASE,
        )

        execution_results = []
        for block in action_blocks:
            try:
                action_data = _normalize_action_payload(json.loads(block))
            except Exception:
                execution_results.append({
                    "status": "failed",
                    "error": "Could not parse action block.",
                })
                continue

            action_type = (action_data.get("action_type") or "").strip()
            action_type = action_type.lower()
            normalized_reply = (
                action_data.get("description")
                or action_data.get("details")
                or _build_action_description(action_type or "action", action_data)
            )

            if action_type == "create_task":
                skill = None
                skill_type = _map_action_to_skill(action_type)
                if skill_type:
                    skill = AgentSkill.objects.filter(
                        organization=organization,
                        skill_type=skill_type,
                    ).first()

                task = AgentTask.objects.create(
                    organization=organization,
                    skill=skill,
                    title=action_type or "Create task request",
                    description=normalized_reply,
                    status="pending",
                    priority=(action_data.get("priority") or "medium"),
                    proposed_action=action_data,
                    input_prompt=message,
                    related_object_type=action_data.get("related_type", ""),
                    related_object_id=action_data.get("related_id"),
                    created_by=request.user,
                    source="chat",
                )
                execution_results.append(
                    {
                        "task_id": task.id,
                        "action": action_type,
                        "status": "created",
                        "result": {
                            "message": "Task created for manual review.",
                            "task": AgentTaskSerializer(task).data,
                        },
                    }
                )
                created_tasks.append(task)
                continue

            if not action_type:
                execution_results.append(
                    {
                        "status": "failed",
                        "error": "Missing action type.",
                    }
                )
                continue

            skill = None
            skill_type = _map_action_to_skill(action_type)
            if skill_type:
                skill = AgentSkill.objects.filter(
                    organization=organization,
                    skill_type=skill_type,
                ).first()

            task = AgentTask.objects.create(
                organization=organization,
                skill=skill,
                title=f"Chat action: {action_type}",
                description=normalized_reply,
                status="executing",
                priority=(action_data.get("priority") or "medium"),
                proposed_action=action_data,
                input_prompt=message,
                related_object_type=action_data.get("related_type", ""),
                related_object_id=action_data.get("related_id"),
                created_by=request.user,
                source="chat",
            )

            task.result = {}
            try:
                success, result = execute_task(task)
            except Exception as exc:
                success = False
                result = {"error": str(exc)}

            task.result = result or {}
            task.status = "completed" if success else "failed"
            task.completed_at = timezone.now()
            task.save(update_fields=["status", "result", "completed_at", "updated_at"])

            execution_results.append(
                {
                    "task_id": task.id,
                    "action": action_type,
                    "status": task.status,
                    "result": result,
                    "action_data": action_data,
                }
            )

            created_tasks.append(task)

            if isinstance(task.result, dict) and task.result.get("error"):
                try:
                    AgentTask.objects.filter(pk=task.id).update(status="failed")
                except Exception:
                    pass

        cleaned_reply = re.sub(
            r"```action\s*\n.*?\n```",
            "",
            reply,
            flags=re.DOTALL | re.IGNORECASE,
        ).strip()
        execution_summaries = [format_execution_result(r) for r in execution_results]
        clean_response = cleaned_reply
        if execution_summaries:
            summary_text = "\n".join(f"- {s}" for s in execution_summaries)
            clean_response = f"{clean_response}\n\nActions completed:\n{summary_text}"

        return Response(
            {
                "reply": clean_response,
                "message": clean_response,
                "tasks_created": AgentTaskSerializer(created_tasks, many=True).data,
                "actions_executed": execution_results,
            },
            status=status.HTTP_200_OK,
        )


class AgentChatHistoryView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        limit = _parse_limit(request, default=50, max_limit=200)
        queryset = (
            AgentChatMessage.objects.filter(
                organization=organization,
                user=request.user,
            )
            .order_by("-created_at")[:limit]
        )
        serializer = AgentChatMessageSerializer(list(reversed(list(queryset))), many=True)
        return Response({"messages": serializer.data}, status=status.HTTP_200_OK)

    def delete(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        deleted_count = AgentChatMessage.objects.filter(
            organization=organization,
            user=request.user,
        ).delete()[0]
        return Response({"deleted": deleted_count}, status=status.HTTP_200_OK)


class AgentTaskListView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        queryset = AgentTask.objects.select_related("skill").filter(
            organization=organization
        )
        status_filter = request.query_params.get("status")
        skill_type = request.query_params.get("skill_type")

        if status_filter:
            queryset = queryset.filter(status=status_filter)
        if skill_type:
            queryset = queryset.filter(skill__skill_type=skill_type)

        tasks = queryset.order_by("-created_at")
        serializer = AgentTaskSerializer(tasks, many=True)
        return Response({"results": serializer.data}, status=status.HTTP_200_OK)


class AgentTaskDetailView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request, pk):
        organization = resolve_request_organization(request)
        task = AgentTask.objects.select_related("skill").filter(
            id=pk,
            organization=organization,
        ).first()

        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)

        return Response(AgentTaskSerializer(task).data, status=status.HTTP_200_OK)


class AgentTaskApproveView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        task = AgentTask.objects.filter(id=pk, organization=organization).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)
        task.status = "approved"
        task.updated_at = timezone.now()
        task.save(update_fields=["status", "updated_at"])
        return Response({"task": AgentTaskSerializer(task).data}, status=status.HTTP_200_OK)


class AgentTaskDismissView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        task = AgentTask.objects.filter(id=pk, organization=organization).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)
        task.status = "dismissed"
        task.updated_at = timezone.now()
        task.save(update_fields=["status", "updated_at"])
        return Response({"task": AgentTaskSerializer(task).data}, status=status.HTTP_200_OK)


class AgentTaskExecuteView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        task = AgentTask.objects.filter(id=pk, organization=organization).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)

        if task.status not in ("pending", "approved"):
            return Response(
                {"error": f"Cannot execute task with status {task.status}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        task.status = "executing"
        task.updated_at = timezone.now()
        task.save(update_fields=["status", "updated_at"])

        success, result = execute_task(task)

        task.result = result
        task.status = "completed" if success else "failed"
        task.completed_at = timezone.now()
        task.save(update_fields=["status", "result", "completed_at", "updated_at"])

        return Response(AgentTaskSerializer(task).data, status=status.HTTP_200_OK)


class AgentTaskProvideInputView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        task = AgentTask.objects.filter(id=pk, organization=organization).first()
        if not task:
            return Response({"detail": "Task not found."}, status=status.HTTP_404_NOT_FOUND)

        user_input = (request.data or {}).get("input", "").strip()
        task.user_input = user_input
        task.status = "pending"
        task.updated_at = timezone.now()
        task.save(update_fields=["user_input", "status", "updated_at"])
        return Response({"task": AgentTaskSerializer(task).data}, status=status.HTTP_200_OK)


class AgentTaskSummaryView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        base_qs = AgentTask.objects.filter(organization=organization)

        pending = base_qs.filter(status="pending").count()
        awaiting_input = base_qs.filter(status="awaiting_input").count()
        completed_today = base_qs.filter(
            status="completed",
            completed_at__date=timezone.now().date(),
        ).count()

        total_active = base_qs.filter(status__in=["pending", "awaiting_input", "approved", "executing"]).count()
        by_skill = {}
        for skill_type, _label in AgentSkill.SKILL_TYPES:
            skill_qs = base_qs.filter(skill__skill_type=skill_type)
            by_skill[skill_type] = {
                "pending": skill_qs.filter(status="pending").count(),
                "awaiting_input": skill_qs.filter(status="awaiting_input").count(),
                "completed": skill_qs.filter(status="completed").count(),
                "dismissed": skill_qs.filter(status="dismissed").count(),
                "failed": skill_qs.filter(status="failed").count(),
                "approved": skill_qs.filter(status="approved").count(),
                "executing": skill_qs.filter(status="executing").count(),
                "active": skill_qs.filter(status__in=["pending", "awaiting_input", "approved", "executing"]).count(),
            }

        return Response(
            {
                "pending": pending,
                "awaiting_input": awaiting_input,
                "completed_today": completed_today,
                "total_active": total_active,
                "by_skill": by_skill,
            },
            status=status.HTTP_200_OK,
        )


class AgentSkillListView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def get(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        ensure_agent_skills(organization)
        skills = AgentSkill.objects.filter(organization=organization, is_active=True).order_by("skill_type")
        return Response(AgentSkillSerializer(skills, many=True).data, status=status.HTTP_200_OK)


class AgentSkillRunView(APIView):
    permission_classes = [IsAuthenticated, IsLandlord]

    def post(self, request, pk):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )
        skill = AgentSkill.objects.filter(id=pk, organization=organization).first()
        if not skill:
            return Response({"detail": "Skill not found."}, status=status.HTTP_404_NOT_FOUND)

        reply, tasks = run_skill_scan(organization, request.user, skill.skill_type)
        return Response(
            {
                "reply": reply,
                "tasks_created": AgentTaskSerializer(tasks, many=True).data,
                "tasks_created_count": len(tasks),
            },
            status=status.HTTP_200_OK,
        )
