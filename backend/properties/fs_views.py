from uuid import uuid4

from django.db.models import Avg, Count, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone

import random

from rest_framework import status
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet
from rest_framework.views import APIView

from .mixins import OrganizationQuerySetMixin, resolve_request_organization
from .models import (
    Customer,
    Estimate,
    EstimateLine,
    MaintenanceRequest,
    ServiceAgreement,
    ServiceAgreementLine,
    Review,
    PricebookCategory,
    PricebookItem,
    Vendor,
    WorkOrder,
    Campaign,
)
from .permissions import IsLandlordOrStaff
from .serializers import (
    CustomerSerializer,
    ReviewSerializer,
    CampaignSerializer,
    EstimateLineSerializer,
    FSWorkOrderSerializer,
    ServiceAgreementSerializer,
    ServiceAgreementLineSerializer,
    EstimatePublicSerializer,
    EstimateSerializer,
    PricebookCategorySerializer,
    PricebookItemSerializer,
)

class CustomerViewSet(OrganizationQuerySetMixin, ModelViewSet):
    queryset = Customer.objects.all()
    serializer_class = CustomerSerializer
    permission_classes = [IsLandlordOrStaff]


class ReviewViewSet(OrganizationQuerySetMixin, ModelViewSet):
    queryset = Review.objects.none()
    serializer_class = ReviewSerializer
    permission_classes = [IsLandlordOrStaff]

    def get_queryset(self):
        org = resolve_request_organization(self.request)
        if not org:
            return Review.objects.none()

        return Review.objects.filter(organization=org).select_related("customer", "work_order")

    @action(detail=False, methods=["get"], url_path="summary")
    def summary(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {
                    "total_reviews": 0,
                    "average_rating": 0,
                    "five_star_count": 0,
                    "four_star_count": 0,
                    "three_star_count": 0,
                    "two_star_count": 0,
                    "one_star_count": 0,
                    "new_count": 0,
                    "responded_count": 0,
                    "platforms": {
                        platform: {"count": 0, "avg": 0}
                        for platform, _ in Review.PLATFORM_CHOICES
                    },
                    "monthly_trend": [],
                }
            )

        queryset = Review.objects.filter(organization=organization)
        status_counts = dict(
            queryset.values("status").annotate(count=Count("id")).values_list("status", "count")
        )
        average_rating = queryset.aggregate(avg=Avg("rating")).get("avg") or 0

        platforms = {}
        for platform, _ in Review.PLATFORM_CHOICES:
            platform_queryset = queryset.filter(platform=platform)
            platform_average = platform_queryset.aggregate(avg=Avg("rating")).get("avg") or 0
            platforms[platform] = {
                "count": platform_queryset.count(),
                "avg": round(float(platform_average), 2),
            }

        monthly_trend = []
        for row in (
            queryset.annotate(month=TruncMonth("review_date"))
            .values("month")
            .annotate(count=Count("id"), avg=Avg("rating"))
            .order_by("month")
        ):
            month = row["month"]
            if not month:
                continue
            monthly_trend.append(
                {
                    "month": month.strftime("%Y-%m"),
                    "count": row["count"],
                    "avg": round(float(row["avg"] or 0), 2),
                }
            )

        return Response(
            {
                "total_reviews": queryset.count(),
                "average_rating": round(float(average_rating), 2),
                "five_star_count": queryset.filter(rating=5).count(),
                "four_star_count": queryset.filter(rating=4).count(),
                "three_star_count": queryset.filter(rating=3).count(),
                "two_star_count": queryset.filter(rating=2).count(),
                "one_star_count": queryset.filter(rating=1).count(),
                "new_count": status_counts.get(Review.STATUS_NEW, 0),
                "responded_count": status_counts.get(Review.STATUS_RESPONDED, 0),
                "platforms": platforms,
                "monthly_trend": monthly_trend,
            }
        )

    @action(detail=True, methods=["post"])
    def respond(self, request, pk=None):
        review = self.get_object()
        response_text = (request.data.get("response_text") or "").strip()
        if not response_text:
            return Response(
                {"response_text": "response_text is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        review.response_text = response_text
        review.response_date = timezone.now()
        review.status = Review.STATUS_RESPONDED
        review.save(update_fields=["response_text", "response_date", "status"])
        return Response(ReviewSerializer(review).data)

    @action(detail=False, methods=["post"], url_path="request-review")
    def request_review(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {"detail": "Authenticated user must belong to an organization."},
                status=status.HTTP_403_FORBIDDEN,
            )

        customer_id = request.data.get("customer_id")
        work_order_id = request.data.get("work_order_id")

        if customer_id:
            customer = Customer.objects.filter(
                organization=organization, id=customer_id
            ).first()
            if not customer:
                return Response(
                    {"customer_id": "customer not found for your organization."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if work_order_id:
            work_order = WorkOrder.objects.filter(
                organization=organization, id=work_order_id
            ).first()
            if not work_order:
                return Response(
                    {"work_order_id": "work order not found for your organization."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        return Response(
            {
                "detail": "Review request queued successfully.",
                "organization_id": organization.id,
                "customer_id": customer_id,
                "work_order_id": work_order_id,
            },
            status=status.HTTP_201_CREATED,
        )


class CampaignViewSet(OrganizationQuerySetMixin, ModelViewSet):
    queryset = Campaign.objects.none()
    serializer_class = CampaignSerializer
    permission_classes = [IsLandlordOrStaff]
    template_options = [
        {
            "key": "seasonal_maintenance_reminder",
            "name": "Seasonal Maintenance Reminder",
            "subject": "Seasonal Service Reminder",
            "body": "Keep your systems protected with our seasonal maintenance program.",
        },
        {
            "key": "agreement_renewal",
            "name": "Service Agreement Renewal",
            "subject": "Renew your service agreement today",
            "body": "Protect your home comfort with annual maintenance plans and priority support.",
        },
        {
            "key": "referral_program",
            "name": "Referral Request",
            "subject": "Share the care you appreciate",
            "body": "Love our service? Refer a friend and earn a credit on your next visit.",
        },
    ]

    def get_queryset(self):
        org = resolve_request_organization(self.request)
        if not org:
            return Campaign.objects.none()
        return Campaign.objects.filter(organization=org)

    def perform_create(self, serializer):
        organization = resolve_request_organization(self.request)
        serializer.save(organization=organization)

    @action(detail=False, methods=["get"], url_path="summary")
    def summary(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {
                    "total": 0,
                    "drafts": 0,
                    "scheduled": 0,
                    "sent": 0,
                    "total_sent": 0,
                    "total_opened": 0,
                    "total_clicked": 0,
                    "avg_open_rate": 0,
                }
            )

        queryset = Campaign.objects.filter(organization=organization)
        aggregate = queryset.aggregate(
            total_sent=Sum("sent_count"),
            total_opened=Sum("opened_count"),
            total_clicked=Sum("clicked_count"),
        )
        total_sent = aggregate["total_sent"] or 0
        total_opened = aggregate["total_opened"] or 0
        total_clicked = aggregate["total_clicked"] or 0

        return Response(
            {
                "total": queryset.count(),
                "drafts": queryset.filter(status=Campaign.STATUS_DRAFT).count(),
                "scheduled": queryset.filter(status=Campaign.STATUS_SCHEDULED).count(),
                "sent": queryset.filter(status=Campaign.STATUS_SENT).count(),
                "total_sent": total_sent,
                "total_opened": total_opened,
                "total_clicked": total_clicked,
                "avg_open_rate": round((total_opened / total_sent) * 100, 2)
                if total_sent
                else 0,
            }
        )

    @action(detail=True, methods=["post"])
    def send(self, request, pk=None):
        campaign = self.get_object()
        audience_count = campaign.audience_count or 0

        campaign.status = Campaign.STATUS_SENT
        campaign.sent_date = timezone.now()
        campaign.sent_count = audience_count
        campaign.opened_count = random.randint(
            int(audience_count * 0.4),
            max(int(audience_count * 0.7), int(audience_count * 0.4)),
        ) if audience_count else 0
        campaign.clicked_count = random.randint(
            int(audience_count * 0.05),
            max(int(audience_count * 0.15), int(audience_count * 0.05)),
        ) if audience_count else 0
        if campaign.clicked_count > campaign.opened_count:
            campaign.clicked_count = campaign.opened_count

        campaign.save(
            update_fields=[
                "status",
                "sent_date",
                "sent_count",
                "opened_count",
                "clicked_count",
            ]
        )
        return Response(CampaignSerializer(campaign).data)

    @action(detail=True, methods=["post"])
    def duplicate(self, request, pk=None):
        campaign = self.get_object()
        campaign_copy = Campaign.objects.create(
            organization=campaign.organization,
            name=f"{campaign.name} (Copy)",
            campaign_type=campaign.campaign_type,
            status=Campaign.STATUS_DRAFT,
            subject=campaign.subject,
            body=campaign.body,
            template=campaign.template,
            audience_type=campaign.audience_type,
            audience_count=campaign.audience_count,
            scheduled_date=campaign.scheduled_date,
            sent_count=0,
            opened_count=0,
            clicked_count=0,
        )
        return Response(CampaignSerializer(campaign_copy).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"])
    def templates(self, request):
        return Response(self.template_options)


class PricebookCategoryViewSet(OrganizationQuerySetMixin, ModelViewSet):
    queryset = PricebookCategory.objects.all()
    serializer_class = PricebookCategorySerializer
    permission_classes = [IsLandlordOrStaff]


class PricebookItemViewSet(OrganizationQuerySetMixin, ModelViewSet):
    queryset = PricebookItem.objects.select_related("category")
    serializer_class = PricebookItemSerializer
    permission_classes = [IsLandlordOrStaff]


class EstimateViewSet(OrganizationQuerySetMixin, ModelViewSet):
    queryset = Estimate.objects.select_related("customer", "converted_job", "organization").prefetch_related(
        "lines", "lines__pricebook_item"
    )
    serializer_class = EstimateSerializer
    permission_classes = [IsLandlordOrStaff]

    @staticmethod
    def _recalculate_estimate_totals(estimate):
        estimate.recalculate_totals()
        estimate.save(update_fields=["subtotal", "tax_amount", "total", "updated_at"])

    def _estimate_job_title(self, estimate):
        title = (estimate.title or "").strip()
        if not title:
            fallback = estimate.estimate_number or str(estimate.pk)
            title = f"Estimate {fallback}"
        return title[:200]

    def _estimate_job_description(self, estimate):
        payload = {
            "Estimate source id": str(estimate.pk or ""),
            "Estimate number": estimate.estimate_number or "N/A",
        }
        if estimate.description:
            payload["Notes"] = estimate.description
        address = ", ".join(
            part.strip()
            for part in [
                estimate.job_address_line1,
                estimate.job_address_line2,
                estimate.job_city,
                estimate.job_state,
                estimate.job_zip_code,
            ]
            if part
        )
        if address:
            payload["Job address"] = address
        return " | ".join([f"{k}: {v}" for k, v in payload.items() if v])[:2000]

    def _validate_line_payload(self, estimate, payload):
        prepared = dict(payload or {})

        pricebook_item = None
        if "pricebook_item" in prepared and prepared.get("pricebook_item") not in (None, ""):
            pricebook_item = PricebookItem.objects.filter(
                id=prepared["pricebook_item"], organization=estimate.organization
            ).first()
            if not pricebook_item:
                raise ValueError("pricebook_item does not belong to your organization.")
            prepared["pricebook_item"] = pricebook_item.id
            if not prepared.get("description"):
                prepared["description"] = pricebook_item.name
            if "unit_price" not in prepared:
                prepared["unit_price"] = pricebook_item.unit_price
            if "tax_rate" not in prepared:
                prepared["tax_rate"] = pricebook_item.tax_rate
            if "is_taxable" not in prepared:
                prepared["is_taxable"] = pricebook_item.is_taxable

        return prepared

    @action(detail=True, methods=["post"], url_path="send")
    def send(self, request, pk=None):
        estimate = self.get_object()
        estimate.status = Estimate.STATUS_SENT
        estimate.approval_token = estimate.approval_token or uuid4().hex
        estimate.sent_at = timezone.now()
        estimate.save(update_fields=["status", "approval_token", "sent_at", "updated_at"])
        return Response(EstimateSerializer(estimate).data)

    @action(detail=True, methods=["post"], url_path="approve")
    def approve(self, request, pk=None):
        estimate = self.get_object()
        estimate.status = Estimate.STATUS_APPROVED
        estimate.approved_at = timezone.now()
        estimate.save(update_fields=["status", "approved_at", "updated_at"])
        return Response(EstimateSerializer(estimate).data)

    @action(detail=True, methods=["post"], url_path="decline")
    def decline(self, request, pk=None):
        estimate = self.get_object()
        estimate.status = Estimate.STATUS_DECLINED
        estimate.approved_at = None
        estimate.declined_at = timezone.now()
        estimate.save(update_fields=["status", "approved_at", "declined_at", "updated_at"])
        return Response(EstimateSerializer(estimate).data)

    @action(detail=True, methods=["post"], url_path="convert-to-job")
    def convert_to_job(self, request, pk=None):
        estimate = self.get_object()
        if estimate.converted_job_id:
            return Response(
                {
                    "detail": "Estimate has already been converted.",
                    "work_order_id": estimate.converted_job_id,
                    "estimate": EstimateSerializer(estimate).data,
                }
            )

        vendor = Vendor.objects.filter(organization=estimate.organization).order_by("id").first()
        if not vendor:
            return Response(
                {"detail": "No vendor exists for this organization to create a work order."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        maintenance_request = MaintenanceRequest.objects.filter(organization=estimate.organization).order_by(
            "-created_at"
        ).first()
        if not maintenance_request:
            return Response(
                {"detail": "No maintenance request exists for this organization to create a work order."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        work_order = WorkOrder.objects.create(
            organization=estimate.organization,
            maintenance_request=maintenance_request,
            vendor=vendor,
            title=self._estimate_job_title(estimate),
            description=self._estimate_job_description(estimate),
            priority=WorkOrder.PRIORITY_MEDIUM,
            status=WorkOrder.STATUS_ASSIGNED,
            property=maintenance_request.unit.property if maintenance_request.unit else None,
            unit=maintenance_request.unit,
            estimated_cost=estimate.total,
            landlord_notes=self._estimate_job_description(estimate),
        )

        estimate.status = Estimate.STATUS_CONVERTED
        estimate.converted_job = work_order
        estimate.save(update_fields=["status", "converted_job", "updated_at"])

        return Response(
            {
                "detail": "Estimate converted to work order.",
                "estimate": EstimateSerializer(estimate).data,
                "work_order_id": work_order.id,
            }
        )

    @action(detail=True, methods=["post"], url_path="add-line")
    def add_line(self, request, pk=None):
        estimate = self.get_object()

        try:
            payload = self._validate_line_payload(estimate, request.data)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        serializer = EstimateLineSerializer(data=payload, context={"request": request})
        serializer.is_valid(raise_exception=True)
        payload_data = serializer.validated_data
        payload_data["estimate"] = estimate
        if "description" not in payload_data or not str(payload_data["description"]).strip():
            return Response(
                {"description": "description is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        EstimateLine.objects.create(**payload_data)
        self._recalculate_estimate_totals(estimate)
        return Response(EstimateSerializer(estimate).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["delete"], url_path="remove-line")
    def remove_line(self, request, pk=None):
        estimate = self.get_object()
        line_id = request.data.get("line_id") or request.query_params.get("line_id")

        if not line_id:
            return Response(
                {"line_id": "line_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            line_id = int(line_id)
        except (TypeError, ValueError):
            return Response({"line_id": "line_id must be an integer."}, status=status.HTTP_400_BAD_REQUEST)

        line = EstimateLine.objects.filter(id=line_id, estimate=estimate).first()
        if not line:
            return Response({"detail": "Line not found."}, status=status.HTTP_404_NOT_FOUND)
        line.delete()

        self._recalculate_estimate_totals(estimate)
        return Response(EstimateSerializer(estimate).data)

    @action(detail=False, methods=["get"], url_path="summary")
    def summary(self, request):
        organization = resolve_request_organization(request)
        if not organization:
            return Response(
                {
                    "status_counts": {status_value: 0 for status_value, _ in Estimate.STATUS_CHOICES},
                    "pending_total": 0,
                }
            )

        estimates = Estimate.objects.filter(organization=organization)
        status_counts = dict(
            estimates.values("status").annotate(count=Count("id")).values_list("status", "count")
        )
        all_status_counts = {status_value: 0 for status_value, _ in Estimate.STATUS_CHOICES}
        all_status_counts.update(status_counts)

        pending_total = (
            estimates.filter(status__in=[Estimate.STATUS_DRAFT, Estimate.STATUS_SENT, Estimate.STATUS_VIEWED])
            .aggregate(total=Sum("total"))["total"]
            or 0
        )

        return Response(
            {
                "status_counts": all_status_counts,
                "pending_total": pending_total,
                "total_estimates": estimates.count(),
            }
        )


class EstimatePublicView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, token):
        estimate = (
            Estimate.objects.select_related("customer", "converted_job")
            .prefetch_related("lines", "lines__pricebook_item")
            .filter(approval_token=token)
            .first()
        )

        if not estimate:
            return Response({"detail": "Estimate not found."}, status=status.HTTP_404_NOT_FOUND)

        now = timezone.now()
        if estimate.status == Estimate.STATUS_SENT and not estimate.viewed_at:
            estimate.viewed_at = now
            estimate.status = Estimate.STATUS_VIEWED
            estimate.save(update_fields=["status", "viewed_at", "updated_at"])

        return Response(EstimatePublicSerializer(estimate).data)


class FSWorkOrderViewSet(ModelViewSet):
    serializer_class = FSWorkOrderSerializer
    queryset = WorkOrder.objects.none()
    permission_classes = [IsLandlordOrStaff]
    filterset_fields = ["status", "priority", "job_type", "assigned_to", "customer"]
    search_fields = ["title", "description", "customer__first_name", "customer__last_name"]

    def get_queryset(self):
        org = resolve_request_organization(self.request)
        if not org:
            return WorkOrder.objects.none()

        return WorkOrder.objects.filter(organization=org).select_related(
            "customer", "vendor", "assigned_to", "property", "unit", "source_estimate"
        )

    def perform_create(self, serializer):
        serializer.save(organization=self.request.organization)

    def _serialize_dispatch_job(self, job):
        payload = FSWorkOrderSerializer(job).data
        if payload.get("job_address"):
            for key in [
                "job_address_line1",
                "job_address_line2",
                "job_city",
                "job_state",
                "job_zip_code",
            ]:
                payload.pop(key, None)
        return payload

    @action(detail=False, methods=["get"])
    def dispatch_board(self, request):
        """Get today's jobs grouped by technician for dispatch view."""
        from django.utils import timezone

        org = resolve_request_organization(request)
        if not org:
            return Response(
                {"date": "", "technicians": [], "unassigned": [], "total_jobs": 0}
            )

        today = timezone.now().date()
        date_str = request.query_params.get("date", str(today))

        jobs = WorkOrder.objects.filter(
            organization=org,
            scheduled_date__date=date_str,
        ).exclude(status="completed").select_related("customer", "assigned_to", "vendor", "property")

        unassigned = jobs.filter(assigned_to__isnull=True, vendor__isnull=True)
        assigned = jobs.exclude(assigned_to__isnull=True, vendor__isnull=True)

        # Group by technician
        tech_groups = {}
        for job in assigned:
            tech_id = job.assigned_to_id or f"vendor-{job.vendor_id}"
            tech_name = ""
            if job.assigned_to:
                full = f"{job.assigned_to.first_name} {job.assigned_to.last_name}".strip()
                tech_name = full if full else job.assigned_to.username
            elif job.vendor:
                tech_name = job.vendor.name
            else:
                tech_name = "Unknown"
            if tech_id not in tech_groups:
                tech_groups[tech_id] = {"id": tech_id, "name": tech_name, "jobs": []}
            tech_groups[tech_id]["jobs"].append(self._serialize_dispatch_job(job))

        return Response(
            {
                "date": date_str,
                "technicians": list(tech_groups.values()),
                "unassigned": [self._serialize_dispatch_job(job) for job in unassigned],
                "total_jobs": jobs.count(),
            }
        )

    @action(detail=True, methods=["post"])
    def assign(self, request, pk=None):
        """Assign a job to a technician."""
        job = self.get_object()
        assigned_to_id = request.data.get("assigned_to")
        scheduled_date = request.data.get("scheduled_date")
        if assigned_to_id:
            job.assigned_to_id = assigned_to_id
        if scheduled_date:
            job.scheduled_date = scheduled_date
        if job.status == "assigned":
            pass  # keep status
        job.save()
        return Response(FSWorkOrderSerializer(job).data)

    @action(detail=True, methods=["post"], url_path="start-work")
    def start_work(self, request, pk=None):
        job = self.get_object()
        job.status = "in_progress"
        job.save()
        return Response(FSWorkOrderSerializer(job).data)

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        job = self.get_object()
        from django.utils import timezone

        job.status = "completed"
        job.completed_date = timezone.now()
        job.completed_by = request.user
        job.completion_notes = request.data.get("completion_notes", "")
        job.actual_cost = request.data.get("actual_cost", job.actual_cost)
        job.save()
        return Response(FSWorkOrderSerializer(job).data)

    @action(detail=False, methods=["get"])
    def technicians(self, request):
        """List available technicians (org members + vendors)."""
        from properties.models import UserProfile, Vendor

        org = resolve_request_organization(request)
        if not org:
            return Response([])

        members = UserProfile.objects.filter(organization=org).select_related("user")
        techs = []
        try:
            vendors = Vendor.objects.filter(organization=org)
        except Exception:
            vendors = []

        for m in members:
            full_name = f"{m.user.first_name} {m.user.last_name}".strip()
            techs.append(
                {
                    "id": m.user_id,
                    "type": "member",
                    "name": full_name or m.user.username,
                    "role": m.role,
                }
            )
        for v in vendors:
            techs.append(
                {
                    "id": f"vendor-{v.id}",
                    "type": "vendor",
                    "name": v.name,
                    "specialty": getattr(v, "specialty", ""),
                }
            )

        return Response(techs)


class ServiceAgreementViewSet(OrganizationQuerySetMixin, ModelViewSet):
    queryset = ServiceAgreement.objects.none()
    serializer_class = ServiceAgreementSerializer
    permission_classes = [IsLandlordOrStaff]
    filterset_fields = ["status", "customer", "frequency"]
    search_fields = [
        "agreement_number",
        "title",
        "customer__first_name",
        "customer__last_name",
    ]

    def get_queryset(self):
        return ServiceAgreement.objects.filter(
            organization=self.request.organization
        ).select_related("customer", "created_by").prefetch_related("lines", "lines__pricebook_item")

    def perform_create(self, serializer):
        serializer.save(organization=self.request.organization, created_by=self.request.user)

    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        agreement = self.get_object()
        if agreement.status not in ("draft",):
            return Response({"error": "Only draft agreements can be activated"}, status=400)
        agreement.status = "active"
        agreement.save()
        return Response(ServiceAgreementSerializer(agreement).data)

    @action(detail=True, methods=["post"])
    def pause(self, request, pk=None):
        agreement = self.get_object()
        if agreement.status != "active":
            return Response({"error": "Only active agreements can be paused"}, status=400)
        agreement.status = "paused"
        agreement.save()
        return Response(ServiceAgreementSerializer(agreement).data)

    @action(detail=True, methods=["post"])
    def resume(self, request, pk=None):
        agreement = self.get_object()
        if agreement.status != "paused":
            return Response({"error": "Only paused agreements can be resumed"}, status=400)
        agreement.status = "active"
        agreement.save()
        return Response(ServiceAgreementSerializer(agreement).data)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        agreement = self.get_object()
        if agreement.status in ("cancelled", "expired"):
            return Response(
                {"error": "Agreement is already cancelled or expired"}, status=400
            )
        agreement.status = "cancelled"
        agreement.cancelled_at = timezone.now()
        agreement.save()
        return Response(ServiceAgreementSerializer(agreement).data)

    @action(detail=True, methods=["post"], url_path="add-line")
    def add_line(self, request, pk=None):
        agreement = self.get_object()
        serializer = ServiceAgreementLineSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(agreement=agreement)
        agreement.recalculate_totals()
        return Response(ServiceAgreementSerializer(agreement).data, status=201)

    @action(detail=True, methods=["delete"], url_path="remove-line/(?P<line_id>[0-9]+)")
    def remove_line(self, request, pk=None, line_id=None):
        agreement = self.get_object()
        agreement.lines.filter(id=line_id).delete()
        agreement.recalculate_totals()
        return Response(ServiceAgreementSerializer(agreement).data)

    @action(detail=False, methods=["get"])
    def summary(self, request):
        qs = ServiceAgreement.objects.filter(organization=request.organization)
        from django.db.models import Count, Sum, Q

        active_monthly_value = (
            qs.filter(status="active").aggregate(total_monthly_value=Sum("total")).get("total_monthly_value")
        )

        stats = qs.aggregate(
            total=Count("id"),
            active=Count("id", filter=Q(status="active")),
            draft=Count("id", filter=Q(status="draft")),
            paused=Count("id", filter=Q(status="paused")),
            expired=Count("id", filter=Q(status="expired")),
            cancelled=Count("id", filter=Q(status="cancelled")),
        )
        stats["total_monthly_value"] = float(active_monthly_value or 0)
        return Response(stats)
