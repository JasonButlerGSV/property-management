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

        reply, created_tasks = get_openai_response(organization, request.user, message)
        return Response(
            {
                "reply": reply,
                "tasks_created": AgentTaskSerializer(created_tasks, many=True).data,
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
            },
            status=status.HTTP_200_OK,
        )
