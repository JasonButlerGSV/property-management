from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from .models import (
    AccountingPeriod,
    AgentSkill,
    ImportedTransaction,
    Lease,
    MaintenanceRequest,
    Payment,
    RentalApplication,
    RentLedgerEntry,
    ScreeningRequest,
    Unit,
    Vendor,
    WorkOrder,
    Lead,
)


def _money(value):
    try:
        return f"${Decimal(value or 0):,.2f}"
    except Exception:
        return "$0.00"


def _month_start(value):
    return value.replace(day=1)


def _month_end(value):
    if value.month == 12:
        return value.replace(year=value.year + 1, month=1, day=1) - timedelta(days=1)
    return value.replace(month=value.month + 1, day=1) - timedelta(days=1)


def _tenant_name(tenant):
    if not tenant:
        return "Unknown tenant"
    return f"{tenant.first_name} {tenant.last_name}".strip() or f"Tenant {tenant.id}"


def _lease_unit_label(lease):
    unit = getattr(lease, "unit", None)
    if not unit:
        return "Unknown unit"
    property_name = getattr(getattr(unit, "property", None), "name", "Property")
    return f"{property_name} Unit {unit.unit_number}"


def _unit_label(unit):
    if not unit:
        return "Unknown unit"
    property_name = getattr(getattr(unit, "property", None), "name", "Property")
    return f"{property_name} Unit {unit.unit_number}"


def _build_action(label, skill, params):
    return {"label": label, "skill": skill, "params": params or {}}


class AgentScanner:
    def __init__(self, organization):
        self.org = organization
        self.today = timezone.localdate()
        self.now = timezone.now()

    def _latest_balance_entries(self, lease_ids):
        if not lease_ids:
            return {}
        entries = (
            RentLedgerEntry.objects.filter(
                organization=self.org,
                lease_id__in=list(lease_ids),
            )
            .select_related("lease", "lease__tenant", "lease__unit", "lease__unit__property")
            .order_by("lease_id", "-date", "-created_at", "-id")
        )
        by_lease = {}
        for entry in entries:
            if entry.lease_id not in by_lease:
                by_lease[entry.lease_id] = entry
        return by_lease

    def scan_collections(self):
        tasks = []
        leases = list(
            Lease.objects.filter(organization=self.org, is_active=True).select_related(
                "tenant",
                "unit",
                "unit__property",
            )
        )
        if not leases:
            return tasks

        month_start = _month_start(self.today)
        month_end = _month_end(self.today)
        next_month_due = month_end + timedelta(days=1)
        lease_ids = [lease.id for lease in leases]

        payments_this_month = set(
            Payment.objects.filter(
                organization=self.org,
                lease_id__in=lease_ids,
                status=Payment.STATUS_COMPLETED,
                payment_date__gte=month_start,
                payment_date__lte=month_end,
            ).values_list("lease_id", flat=True)
        )
        latest_balance_entries = self._latest_balance_entries(lease_ids)
        latest_successful_payment_by_lease = {}
        for payment in (
            Payment.objects.filter(
                organization=self.org,
                lease_id__in=lease_ids,
                status=Payment.STATUS_COMPLETED,
            )
            .select_related("lease")
            .order_by("lease_id", "-payment_date", "-created_at")
        ):
            if payment.lease_id not in latest_successful_payment_by_lease:
                latest_successful_payment_by_lease[payment.lease_id] = payment

        seen = set()
        for lease in leases:
            if not lease.tenant_id:
                continue
            last_entry = latest_balance_entries.get(lease.id)
            outstanding = Decimal(getattr(last_entry, "balance", Decimal("0.00")) or Decimal("0.00"))
            if lease.id not in payments_this_month and self.today.day > 1 and outstanding > Decimal("0.00"):
                days_overdue = max((self.today - month_start).days, 0)
                priority = "urgent" if days_overdue > 7 else "high"
                last_payment = latest_successful_payment_by_lease.get(lease.id)
                last_payment_date = (
                    last_payment.payment_date.isoformat()
                    if last_payment and last_payment.payment_date
                    else "none"
                )
                title = f"Follow up on overdue rent - {_lease_unit_label(lease)}"
                dedupe_key = ("overdue", lease.id, month_start.isoformat())
                if dedupe_key in seen:
                    continue
                seen.add(dedupe_key)
                tasks.append(
                    {
                        "channel": "collections",
                        "title": title,
                        "description": (
                            f"{_tenant_name(lease.tenant)} owes {_money(outstanding)} for {month_start.strftime('%B %Y')}. "
                            f"Last payment: {last_payment_date}."
                        ),
                        "priority": priority,
                        "suggested_actions": [
                            _build_action(
                                "Send Late Notice",
                                "send_notice",
                                {"tenant_id": lease.tenant_id, "template": "late_rent_notice"},
                            ),
                            _build_action(
                                "Apply Late Fee",
                                "apply_late_fee",
                                {"lease_id": lease.id},
                            ),
                            _build_action(
                                "Send Message",
                                "send_message",
                                {
                                    "tenant_id": lease.tenant_id,
                                    "message": (
                                        f"Hi {_tenant_name(lease.tenant)}, your rent for "
                                        f"{month_start.strftime('%B')} is overdue. "
                                        "Please submit payment or contact us if you need a plan."
                                    ),
                                },
                            ),
                        ],
                    }
                )
                continue

            days_to_due = (next_month_due - self.today).days
            if 0 <= days_to_due <= 5 and lease.id not in payments_this_month:
                title = f"Upcoming rent due reminder - {_lease_unit_label(lease)}"
                dedupe_key = ("upcoming_due", lease.id, next_month_due.isoformat())
                if dedupe_key in seen:
                    continue
                seen.add(dedupe_key)
                tasks.append(
                    {
                        "channel": "collections",
                        "title": title,
                        "description": (
                            f"Rent is due in {days_to_due} day(s) for {_tenant_name(lease.tenant)}. "
                            "Proactively remind tenant before due date."
                        ),
                        "priority": "medium",
                        "suggested_actions": [
                            _build_action(
                                "Send Message",
                                "send_message",
                                {
                                    "tenant_id": lease.tenant_id,
                                    "message": (
                                        f"Reminder: rent for {_lease_unit_label(lease)} is due on "
                                        f"{next_month_due.isoformat()}."
                                    ),
                                },
                            )
                        ],
                    }
                )

        failed_cutoff = self.today - timedelta(days=30)
        for failed in (
            Payment.objects.filter(
                organization=self.org,
                status=Payment.STATUS_FAILED,
                payment_date__gte=failed_cutoff,
            )
            .select_related("lease", "lease__tenant", "lease__unit", "lease__unit__property")
            .order_by("-payment_date")
        ):
            if not failed.lease or not failed.lease.tenant_id:
                continue
            key = ("failed_payment", failed.id)
            if key in seen:
                continue
            seen.add(key)
            tasks.append(
                {
                    "channel": "collections",
                    "title": f"Payment failure follow-up - {_lease_unit_label(failed.lease)}",
                    "description": (
                        f"Payment of {_money(failed.amount)} failed on {failed.payment_date}. "
                        f"Contact {_tenant_name(failed.lease.tenant)}."
                    ),
                    "priority": "high",
                    "suggested_actions": [
                        _build_action(
                            "Send Message",
                            "send_message",
                            {
                                "tenant_id": failed.lease.tenant_id,
                                "message": (
                                    "We attempted to process your recent rent payment, but it failed. "
                                    "Please update payment method or submit payment manually."
                                ),
                            },
                        )
                    ],
                }
            )

        return tasks

    def scan_leasing(self):
        tasks = []
        horizon_90 = self.today + timedelta(days=90)
        expiring = (
            Lease.objects.filter(
                organization=self.org,
                is_active=True,
                end_date__gte=self.today,
                end_date__lte=horizon_90,
            )
            .exclude(renewal_status__in=[Lease.RENEWAL_OFFERED, Lease.RENEWAL_ACCEPTED, Lease.RENEWAL_RENEWED])
            .select_related("tenant", "unit", "unit__property")
            .order_by("end_date")
        )
        for lease in expiring:
            days_left = (lease.end_date - self.today).days if lease.end_date else 0
            priority = "urgent" if days_left <= 30 else ("high" if days_left <= 60 else "medium")
            tasks.append(
                {
                    "channel": "leasing",
                    "title": f"Lease expiring soon - {_lease_unit_label(lease)}",
                    "description": (
                        f"{_tenant_name(lease.tenant)} lease expires on {lease.end_date}. "
                        f"{days_left} day(s) remaining and no active renewal offer."
                    ),
                    "priority": priority,
                    "suggested_actions": [
                        _build_action(
                            "Send Renewal Offer",
                            "send_renewal_offer",
                            {
                                "lease_id": lease.id,
                                "new_rent": str(lease.monthly_rent),
                                "term_months": 12,
                            },
                        ),
                        _build_action(
                            "Send Message",
                            "send_message",
                            {
                                "tenant_id": lease.tenant_id,
                                "message": "Your lease is nearing expiration. Please review renewal options.",
                            },
                        ),
                    ],
                }
            )

        stale_pending_cutoff = self.now - timedelta(days=3)
        pending_applications = (
            RentalApplication.objects.filter(
                organization=self.org,
                status__in=[RentalApplication.STATUS_SUBMITTED, RentalApplication.STATUS_UNDER_REVIEW],
                created_at__lte=stale_pending_cutoff,
            )
            .select_related("unit", "unit__property")
            .order_by("created_at")
        )
        for application in pending_applications:
            unit_label = "Unknown unit"
            if application.unit:
                property_name = getattr(application.unit.property, "name", "Property")
                unit_label = f"{property_name} Unit {application.unit.unit_number}"
            applicant_name = f"{application.first_name} {application.last_name}".strip()
            tasks.append(
                {
                    "channel": "leasing",
                    "title": f"Pending application review - {applicant_name}",
                    "description": (
                        f"Application #{application.id} for {unit_label} has been pending more than 3 days."
                    ),
                    "priority": "high",
                    "suggested_actions": [
                        _build_action(
                            "Approve Application",
                            "approve_application",
                            {"application_id": application.id},
                        )
                    ],
                }
            )

        signature_stale_cutoff = self.now - timedelta(days=2)
        unsigned = Lease.objects.filter(
            organization=self.org,
            signature_status__in=[Lease.SIGNATURE_SENT, Lease.SIGNATURE_VIEWED],
            updated_at__lte=signature_stale_cutoff,
        ).select_related("tenant", "unit", "unit__property")
        for lease in unsigned:
            tasks.append(
                {
                    "channel": "leasing",
                    "title": f"Unsigned lease follow-up - {_lease_unit_label(lease)}",
                    "description": (
                        f"Lease signature status is '{lease.signature_status}' for {_tenant_name(lease.tenant)}. "
                        "No signature activity in over 2 days."
                    ),
                    "priority": "medium",
                    "suggested_actions": [
                        _build_action(
                            "Send Message",
                            "send_message",
                            {
                                "tenant_id": lease.tenant_id,
                                "message": "Friendly reminder: your lease is waiting for signature.",
                            },
                        )
                    ],
                }
            )

        return tasks

    def scan_maintenance(self):
        tasks = []
        open_statuses = [
            MaintenanceRequest.STATUS_SUBMITTED,
            MaintenanceRequest.STATUS_ACKNOWLEDGED,
            MaintenanceRequest.STATUS_IN_PROGRESS,
        ]
        stale_open_cutoff = self.now - timedelta(hours=24)
        first_vendor = Vendor.objects.filter(organization=self.org, is_active=True).order_by("id").first()

        open_requests = (
            MaintenanceRequest.objects.filter(
                organization=self.org,
                status__in=open_statuses,
            )
            .select_related("tenant", "unit", "unit__property", "assigned_vendor")
            .order_by("created_at")
        )
        for request in open_requests:
            base_actions = []
            if first_vendor and not request.assigned_vendor_id:
                base_actions.append(
                    _build_action(
                        "Assign Vendor",
                        "assign_vendor",
                        {"request_id": request.id, "vendor_id": first_vendor.id},
                    )
                )
            if request.tenant_id:
                base_actions.append(
                    _build_action(
                        "Contact Tenant",
                        "send_message",
                        {
                            "tenant_id": request.tenant_id,
                            "message": "We are reviewing your maintenance request and will update you shortly.",
                        },
                    )
                )

            if request.created_at <= stale_open_cutoff and not request.assigned_vendor_id:
                tasks.append(
                    {
                        "channel": "maintenance",
                        "title": f"Unassigned maintenance request - #{request.id}",
                        "description": (
                            f"{request.title} at {_unit_label(request.unit)} "
                            "has been open over 24 hours with no vendor assigned."
                        ),
                        "priority": "high" if request.priority != MaintenanceRequest.PRIORITY_EMERGENCY else "urgent",
                        "suggested_actions": base_actions,
                    }
                )

            if request.priority == MaintenanceRequest.PRIORITY_EMERGENCY and request.status != MaintenanceRequest.STATUS_COMPLETED:
                tasks.append(
                    {
                        "channel": "maintenance",
                        "title": f"Emergency request still open - #{request.id}",
                        "description": (
                            f"Emergency request '{request.title}' remains open with status {request.status}."
                        ),
                        "priority": "urgent",
                        "suggested_actions": base_actions,
                    }
                )

        stalled_cutoff = self.now - timedelta(days=7)
        stalled_work_orders = WorkOrder.objects.filter(
            organization=self.org,
            status=WorkOrder.STATUS_IN_PROGRESS,
            updated_at__lte=stalled_cutoff,
        ).select_related("maintenance_request", "maintenance_request__tenant", "maintenance_request__unit", "maintenance_request__unit__property")
        for work_order in stalled_work_orders:
            tenant_id = getattr(getattr(work_order, "maintenance_request", None), "tenant_id", None)
            actions = []
            if tenant_id:
                actions.append(
                    _build_action(
                        "Contact Tenant",
                        "send_message",
                        {
                            "tenant_id": tenant_id,
                            "message": "Your maintenance work order is still in progress. We are following up now.",
                        },
                    )
                )
            tasks.append(
                {
                    "channel": "maintenance",
                    "title": f"Stalled work order - #{work_order.id}",
                    "description": (
                        f"Work order '{work_order.title}' has been in progress for over 7 days."
                    ),
                    "priority": "high",
                    "suggested_actions": actions,
                }
            )

        return tasks

    def scan_bookkeeping(self):
        tasks = []
        month_start = _month_start(self.today)
        month_end = _month_end(self.today)
        month_label = month_start.strftime("%B %Y")
        month_iso = month_start.strftime("%Y-%m")

        active_leases = list(
            Lease.objects.filter(organization=self.org, is_active=True).select_related("tenant", "unit", "unit__property")
        )
        lease_ids = [lease.id for lease in active_leases]
        charged_lease_ids = set(
            RentLedgerEntry.objects.filter(
                organization=self.org,
                lease_id__in=lease_ids,
                entry_type=RentLedgerEntry.TYPE_CHARGE,
                date__gte=month_start,
                date__lte=month_end,
            ).values_list("lease_id", flat=True)
        )
        missing_charge_count = len([lease_id for lease_id in lease_ids if lease_id not in charged_lease_ids])
        if missing_charge_count > 0:
            tasks.append(
                {
                    "channel": "bookkeeping",
                    "title": f"Generate missing rent charges for {month_label}",
                    "description": (
                        f"{missing_charge_count} active lease(s) do not have a {month_label} rent charge entry."
                    ),
                    "priority": "high",
                    "suggested_actions": [
                        _build_action(
                            "Generate Rent Charges",
                            "generate_rent_charges",
                            {"month": month_iso},
                        ),
                        _build_action(
                            "View Revenue Summary",
                            "get_revenue_summary",
                            {"month": month_iso},
                        ),
                    ],
                }
            )

        pending_transactions = ImportedTransaction.objects.filter(
            organization=self.org,
            status=ImportedTransaction.STATUS_PENDING,
        ).count()
        if pending_transactions > 0:
            tasks.append(
                {
                    "channel": "bookkeeping",
                    "title": "Review uncategorized imported transactions",
                    "description": f"{pending_transactions} imported transaction(s) are still pending categorization.",
                    "priority": "medium",
                    "suggested_actions": [
                        _build_action(
                            "View Revenue Summary",
                            "get_revenue_summary",
                            {"month": month_iso},
                        )
                    ],
                }
            )

        stale_periods = AccountingPeriod.objects.filter(
            organization=self.org,
            is_locked=False,
            period_end__lt=self.today,
        ).order_by("period_end")
        if stale_periods.exists():
            oldest = stale_periods.first()
            tasks.append(
                {
                    "channel": "bookkeeping",
                    "title": "Unclosed accounting period detected",
                    "description": (
                        f"Accounting period {oldest.period_start} to {oldest.period_end} is still open. "
                        "Review and close/lock as needed."
                    ),
                    "priority": "medium",
                    "suggested_actions": [],
                }
            )

        return tasks

    def scan_compliance(self):
        tasks = []
        stale_cutoff = self.now - timedelta(days=2)

        unsigned_leases = Lease.objects.filter(
            organization=self.org,
            is_active=True,
            signature_status__in=[Lease.SIGNATURE_DRAFT, Lease.SIGNATURE_SENT, Lease.SIGNATURE_VIEWED],
            updated_at__lte=stale_cutoff,
        ).select_related("tenant", "unit", "unit__property")
        for lease in unsigned_leases:
            actions = []
            if lease.tenant_id:
                actions.append(
                    _build_action(
                        "Send Signature Reminder",
                        "send_message",
                        {
                            "tenant_id": lease.tenant_id,
                            "message": "Compliance follow-up: please sign your lease documents.",
                        },
                    )
                )
            tasks.append(
                {
                    "channel": "compliance",
                    "title": f"Unsigned lease document - {_lease_unit_label(lease)}",
                    "description": (
                        f"Lease for {_tenant_name(lease.tenant)} is still '{lease.signature_status}' "
                        "and may require compliance follow-up."
                    ),
                    "priority": "high",
                    "suggested_actions": actions,
                }
            )

        leases_missing_document = Lease.objects.filter(
            organization=self.org,
            is_active=True,
            lease_document__isnull=True,
        ).select_related("tenant", "unit", "unit__property")
        for lease in leases_missing_document:
            tasks.append(
                {
                    "channel": "compliance",
                    "title": f"Missing lease document - {_lease_unit_label(lease)}",
                    "description": (
                        f"Active lease for {_tenant_name(lease.tenant)} has no linked signed document."
                    ),
                    "priority": "medium",
                    "suggested_actions": [
                        _build_action(
                            "Send Notice",
                            "send_notice",
                            {"tenant_id": lease.tenant_id, "template": "lease_violation"},
                        )
                    ]
                    if lease.tenant_id
                    else [],
                }
            )

        approved_apps = RentalApplication.objects.filter(
            organization=self.org,
            status=RentalApplication.STATUS_APPROVED,
        )
        missing_screening_count = 0
        for application in approved_apps:
            has_screening = ScreeningRequest.objects.filter(
                organization=self.org,
                tenant_email__iexact=application.email,
            ).exists()
            if not has_screening:
                missing_screening_count += 1
        if missing_screening_count:
            tasks.append(
                {
                    "channel": "compliance",
                    "title": "Approved applicants missing screening records",
                    "description": (
                        f"{missing_screening_count} approved applicant(s) do not have screening records on file."
                    ),
                    "priority": "high",
                    "suggested_actions": [],
                }
            )

        return tasks

    def scan_marketing(self):
        tasks = []
        stale_lead_cutoff = self.now - timedelta(days=5)

        stale_leads = Lead.objects.filter(
            organization=self.org,
            stage__in=[Lead.STAGE_NEW, Lead.STAGE_CONTACTED, Lead.STAGE_TOUR_SCHEDULED, Lead.STAGE_TOUR_COMPLETED, Lead.STAGE_APPLIED],
        ).filter(last_activity_at__lt=stale_lead_cutoff)
        for lead in stale_leads.order_by("last_activity_at"):
            age_days = max((self.now - (lead.last_activity_at or lead.created_at)).days, 0)
            tasks.append(
                {
                    "channel": "marketing",
                    "title": f"Lead follow-up overdue - {lead.full_name}",
                    "description": (
                        f"Lead has no activity for {age_days} day(s). "
                        f"Stage: {lead.stage.replace('_', ' ')}."
                    ),
                    "priority": "high" if age_days >= 10 else "medium",
                    "suggested_actions": [],
                }
            )

        listing_cutoff = self.now - timedelta(days=14)
        listed_units = (
            Unit.objects.filter(
                organization=self.org,
                is_listed=True,
                is_available=True,
                updated_at__lte=listing_cutoff,
            )
            .select_related("property")
            .exclude(leases__is_active=True)
            .distinct()
        )
        for unit in listed_units:
            recent_apps = RentalApplication.objects.filter(
                organization=self.org,
                unit=unit,
                created_at__gte=listing_cutoff,
            ).exists()
            if recent_apps:
                continue
            property_name = unit.property.name if unit.property else "Property"
            tasks.append(
                {
                    "channel": "marketing",
                    "title": f"Stale listing - {property_name} Unit {unit.unit_number}",
                    "description": (
                        "Listed unit has no applications in the last 14 days. "
                        "Review listing quality, pricing, and campaign distribution."
                    ),
                    "priority": "medium",
                    "suggested_actions": [
                        _build_action(
                            "Get Property Summary",
                            "get_property_summary",
                            {"property_id": unit.property_id},
                        )
                    ],
                }
            )

        return tasks

    def scan_all(self):
        all_tasks = []
        for scanner in [
            self.scan_collections,
            self.scan_leasing,
            self.scan_maintenance,
            self.scan_bookkeeping,
            self.scan_compliance,
            self.scan_marketing,
        ]:
            try:
                all_tasks.extend(scanner())
            except Exception as exc:
                all_tasks.append(
                    {
                        "channel": scanner.__name__.replace("scan_", ""),
                        "title": f"Scan error: {str(exc)}",
                        "description": "Scanner failed for this channel.",
                        "priority": "low",
                        "suggested_actions": [],
                    }
                )
        return all_tasks


def channel_to_skill(organization, channel):
    channel = (channel or "").strip().lower()
    if not channel:
        return None
    if channel not in {entry[0] for entry in AgentSkill.SKILL_TYPES}:
        return None
    return AgentSkill.objects.filter(organization=organization, skill_type=channel).first()
