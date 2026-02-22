from django.shortcuts import get_object_or_404
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import CustomSkill


_CUSTOM_SKILL_VARIABLES = [
    {
        "namespace": "tenant",
        "variables": [
            "tenant.id",
            "tenant.name",
            "tenant.email",
            "tenant.phone",
            "tenant.late_payment_count",
            "tenant.total_paid",
            "tenant.lease_count",
            "tenant.move_in_date",
        ],
    },
    {
        "namespace": "lease",
        "variables": [
            "lease.id",
            "lease.status",
            "lease.monthly_rent",
            "lease.start_date",
            "lease.end_date",
            "lease.days_remaining",
            "lease.security_deposit",
            "lease.renewal_status",
        ],
    },
    {
        "namespace": "property",
        "variables": [
            "property.id",
            "property.name",
            "property.address",
            "property.type",
            "property.unit_count",
            "property.vacancy_rate",
        ],
    },
    {
        "namespace": "unit",
        "variables": [
            "unit.id",
            "unit.number",
            "unit.bedrooms",
            "unit.bathrooms",
            "unit.sqft",
            "unit.rent",
            "unit.is_listed",
            "unit.status",
        ],
    },
    {
        "namespace": "payment",
        "variables": [
            "payment.amount",
            "payment.date",
            "payment.status",
            "payment.method",
            "payment.days_overdue",
        ],
    },
    {
        "namespace": "maintenance_request",
        "variables": [
            "maintenance_request.title",
            "maintenance_request.status",
            "maintenance_request.priority",
            "maintenance_request.created_at",
            "maintenance_request.days_open",
            "maintenance_request.category",
        ],
    },
    {
        "namespace": "market",
        "variables": [
            "market.avg_rent",
            "market.vacancy_rate",
            "market.comparable_units",
        ],
    },
    {
        "namespace": "ai",
        "variables": [
            "ai.recommendation",
            "ai.analysis",
            "ai.confidence",
            "ai.recommended_pct",
            "ai.risk_score",
        ],
    },
]


class AgentCustomSkillVariablesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"variables": _CUSTOM_SKILL_VARIABLES})


class AgentCustomSkillEntitiesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        entities = [
            {"entity": "lease", "label": "Lease"},
            {"entity": "tenant", "label": "Tenant"},
            {"entity": "property", "label": "Property"},
            {"entity": "unit", "label": "Unit"},
            {"entity": "payment", "label": "Payment"},
            {"entity": "maintenance_request", "label": "Maintenance Request"},
            {"entity": "market", "label": "Market"},
        ]
        return Response({"entities": entities})


class AgentCustomSkillTestView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        organization = getattr(request.user, "organization", None)
        query = {"pk": pk}
        if organization is not None:
            query["organization"] = organization

        get_object_or_404(CustomSkill, **query)
        payload = request.data or {}

        return Response({
            "ok": True,
            "message": "Skill test executed. No destructive actions were performed.",
            "payload": {
                "sample": payload.get("sample", {}),
            },
        })


class AgentActivityLogListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"results": [], "count": 0})
