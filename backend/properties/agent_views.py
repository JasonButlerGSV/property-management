from django.conf import settings
import openai
from datetime import timedelta

from django.db.models import Count, Sum
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .agent_executors import execute_task
from .agent_service import run_skill_scan
from .agent_utils import ensure_agent_skills
from .mixins import resolve_request_organization
from .models import (
    AgentChatMessage,
    AgentSkill,
    AgentTask,
    Lease,
    MaintenanceRequest,
    Payment,
    Property,
    RentLedgerEntry,
    Tenant,
    Unit,
)
from .permissions import IsLandlord
from .serializers import AgentChatMessageSerializer, AgentSkillSerializer, AgentTaskSerializer

FALLBACK_CHAT_MESSAGE = "AI assistant is not configured. Add OPENAI_API_KEY to your environment to enable intelligent responses."
OPENAI_FAILURE_MESSAGE = "I'm having trouble connecting right now. Please try again in a moment."


def _parse_limit(request, default=50, max_limit=200):
    try:
        limit = int(request.query_params.get("limit", default))
    except (TypeError, ValueError):
        return default
    if limit < 1:
        return 1
    return min(limit, max_limit)


def _money(value):
    try:
        amount = float(value or 0)
        return f"${amount:,.2f}"
    except (TypeError, ValueError):
        return "$0.00"


def _resolve_user_organization(request):
    user = getattr(request, "user", None)
    if not user or not getattr(user, "is_authenticated", False):
        return None

    for relation in ("userprofile", "profile"):
        try:
            profile = getattr(user, relation)
        except Exception:
            profile = None

        if profile is not None:
            organization = getattr(profile, "organization", None)
            if organization:
                return organization

    return resolve_request_organization(request)


def _build_org_context(organization):
    properties = Property.objects.filter(organization=organization).order_by("name")
    property_names = list(properties.values_list("name", flat=True))
    total_properties = properties.count()

    units = Unit.objects.filter(property__organization=organization)
    total_units = units.count()

    active_leases = Lease.objects.filter(unit__property__organization=organization, is_active=True)
    occupied_units = active_leases.values("unit").distinct().count()
    vacant_units = total_units - occupied_units

    lease_data = []
    for lease in active_leases.select_related("unit", "unit__property", "tenant"):
        lease_data.append(
            {
                "tenant": f"{lease.tenant.first_name} {lease.tenant.last_name}" if lease.tenant else "Unknown",
                "unit": f"{lease.unit.property.name} - {lease.unit.unit_number}" if lease.unit else "Unknown",
                "rent": str(
                    getattr(
                        lease,
                        "rent_amount",
                        getattr(lease, "monthly_rent", ""),
                    )
                ),
                "start": str(lease.start_date),
                "end": str(lease.end_date),
            }
        )

    total_monthly_rent = sum(float(getattr(lease, "rent_amount", lease.monthly_rent or 0) or 0) for lease in active_leases)

    ninety_days = timezone.now().date() + timedelta(days=90)
    expiring_leases = active_leases.filter(end_date__lte=ninety_days).count()

    total_tenants = Tenant.objects.filter(organization=organization).count()

    recent_payments = Payment.objects.filter(
        lease__unit__property__organization=organization
    ).order_by("-payment_date")[:10]
    payment_summary = []
    for payment in recent_payments:
        payment_summary.append(
            {
                "amount": str(payment.amount),
                "date": str(payment.payment_date),
                "status": payment.status,
                "tenant": f"{payment.lease.tenant.first_name} {payment.lease.tenant.last_name}"
                if payment.lease and payment.lease.tenant
                else "Unknown",
            }
        )

    total_collected = (
        Payment.objects.filter(
            lease__unit__property__organization=organization,
            status=Payment.STATUS_COMPLETED,
        ).aggregate(total=Sum("amount")).get("total")
        or 0
    )

    open_maintenance = MaintenanceRequest.objects.filter(
        organization=organization,
        status__in=[
            MaintenanceRequest.STATUS_SUBMITTED,
            MaintenanceRequest.STATUS_ACKNOWLEDGED,
            MaintenanceRequest.STATUS_IN_PROGRESS,
        ],
    ).count()
    total_maintenance = MaintenanceRequest.objects.filter(
        organization=organization
    ).count()

    outstanding_entries = RentLedgerEntry.objects.filter(
        lease__unit__property__organization=organization,
        entry_type=RentLedgerEntry.TYPE_CHARGE,
        balance__gt=0,
    )
    total_outstanding = sum(float(entry.balance or 0) for entry in outstanding_entries)

    occupancy_rate = round((occupied_units / total_units) * 100) if total_units > 0 else 0
    vacancy_rate = round((vacant_units / total_units) * 100) if total_units > 0 else 0

    return (
        f"You are Onyx, an AI property management assistant. You have access to real-time business data for this organization.\n\n"
        "PORTFOLIO:\n"
        f"- Properties: {total_properties} ({', '.join(property_names)})\n"
        f"- Total units: {total_units}\n"
        f"- Occupied: {occupied_units}, Vacant: {vacant_units}\n"
        f"- Occupancy rate: {occupancy_rate}%\n"
        f"- Vacancy rate: {vacancy_rate}%\n\n"
        "LEASES:\n"
        f"- Active leases: {active_leases.count()}\n"
        f"- Total monthly rent: ${total_monthly_rent:,.2f}\n"
        f"- Expiring in next 90 days: {expiring_leases}\n"
        f"- Lease details: {lease_data}\n\n"
        "FINANCIALS:\n"
        f"- Total collected (all time): ${float(total_collected):,.2f}\n"
        f"- Total outstanding rent: ${total_outstanding:,.2f}\n"
        f"- Recent payments: {payment_summary}\n\n"
        f"TENANTS: {total_tenants} total\n\n"
        "MAINTENANCE:\n"
        f"- Open requests: {open_maintenance}\n"
        f"- Total requests: {total_maintenance}\n\n"
        "Answer questions concisely and accurately using this data. When referring to tenants, units, or properties, "
        "use their actual names. Keep responses brief — 1-3 sentences for simple questions, short paragraphs for "
        "complex ones. If asked to take an action (send reminder, approve, etc.), explain what you would do but note "
        "that action execution is coming soon."
    )


def _ask_onyx(organization, message):
    if not settings.OPENAI_API_KEY:
        return FALLBACK_CHAT_MESSAGE

    system_prompt = _build_org_context(organization)

    try:
        client = openai.OpenAI(api_key=settings.OPENAI_API_KEY)
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": message},
            ],
            max_tokens=500,
            temperature=0.7,
        )
        return (response.choices[0].message.content or "").strip()
    except Exception:
        return OPENAI_FAILURE_MESSAGE


class AgentChatView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        message = (request.data or {}).get("message", "").strip()
        if not message:
            return Response({"detail": "message is required."}, status=status.HTTP_400_BAD_REQUEST)

        organization = _resolve_user_organization(request)
        if not organization:
            return Response(
                {"detail": "Unable to resolve organization context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        reply = _ask_onyx(organization, message)

        AgentChatMessage.objects.create(organization=organization, user=request.user, role="user", content=message)
        AgentChatMessage.objects.create(
            organization=organization,
            user=request.user,
            role="assistant",
            content=reply,
        )

        if not reply:
            reply = FALLBACK_CHAT_MESSAGE
        return Response({"response": reply}, status=status.HTTP_200_OK)

class AgentChatHistoryView(APIView):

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


