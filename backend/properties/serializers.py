from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Sum, Count
from django.db.models import Min
from django.utils import timezone
from datetime import timedelta
from decimal import Decimal
from datetime import date
from rest_framework import serializers

from .models import (
    Budget,
    BudgetLine,
    Lease,
    MaintenanceRequest,
    Message,
    Notification,
    Organization,
    OrganizationInvitation,
    Payment,
    Property,
    ScreeningRequest,
    RentalApplication,
    Tenant,
    Unit,
    UserProfile,
    Vendor,
    VendorInvoice,
    VendorInvitation,
    Bill,
    BillPayment,
    Document,
    DocumentTemplate,
    Expense,
    RentLedgerEntry,
    Transaction,
    TransactionImport,
    ImportedTransaction,
    BankAccount,
    LateFeeRule,
    OwnerStatement,
    ClassificationRule,
    AccountingCategory,
    JournalEntry,
    JournalEntryLine,
    JournalEntryTemplate,
    BankReconciliation,
    ReconciliationMatch,
     AccountingPeriod,
     RecurringTransaction,
     SecurityDepositLedger,
    SecurityDepositDisposition,
    SecurityDepositDispositionLine,
     BlogPost,
    Lead,
    LeadActivity,
    WorkOrder,
    WorkOrderNote,
    AgentSkill,
    AgentProfile,
    AgentChannelDefinition,
    CustomSkill,
    AgentTask,
    AgentChatMessage,
    AgentActivityLog,
    ManagementFeeRule,
    AutoPayEnrollment,
    Customer,
    Review,
    Campaign,
    PricebookCategory,
    PricebookItem,
    Estimate,
    EstimateLine,
    ServiceAgreement,
    ServiceAgreementLine,
    ListingSyndication,
    ListingPhoto,
    PropertyPhoto,
    LeaseEscalationRule,
    LeaseRentHistory,
    OwnerDistribution,
    Workflow,
    WorkflowStep,
    WorkflowRun,
    StepRun,
)
from .mixins import resolve_request_organization
from .utils import extract_template_placeholders
from .skills_catalog import normalize_agent_profile_skills


class UserSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "first_name", "last_name", "email"]


class OrganizationSerializer(serializers.ModelSerializer):
    owner_detail = UserSummarySerializer(source="owner", read_only=True)
    member_count = serializers.SerializerMethodField()
    default_from_name = serializers.CharField(required=False, allow_blank=True, max_length=120)
    default_from_email = serializers.EmailField(required=False, allow_blank=True)
    default_reply_to_email = serializers.EmailField(required=False, allow_blank=True)

    class Meta:
        model = Organization
        fields = [
            "id",
            "name",
            "slug",
            "owner",
            "owner_detail",
            "plan",
            "vertical",
            "max_units",
            "is_active",
            "stripe_connect_account_id",
            "stripe_connect_onboarding_complete",
            "stripe_customer_id",
            "stripe_subscription_id",
            "stripe_subscription_status",
            "stripe_payment_method_id",
            "stripe_payment_method_last4",
            "stripe_payment_method_brand",
            "plan_interval",
            "ai_token_budget",
            "ai_tokens_used",
            "ai_token_reset_date",
            "max_staff_users",
            "absorb_payment_fees",
            "convenience_fee_percentage",
            "convenience_fee_flat",
            "screening_fee_amount",
            "onboarding_completed",
            "property_count_range",
            "property_types",
            "default_from_name",
            "default_from_email",
            "default_reply_to_email",
            "member_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["owner", "slug", "owner_detail", "member_count", "vertical"]

    def get_member_count(self, obj):
        return obj.members.count()


class StripeFeeSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = [
            "absorb_payment_fees",
            "convenience_fee_percentage",
            "convenience_fee_flat",
            "screening_fee_amount",
            "onboarding_completed",
        ]

    def validate_convenience_fee_percentage(self, value):
        if value < 0 or value > 10:
            raise serializers.ValidationError("Convenience fee percentage must be between 0 and 10.")
        return value

    def validate_convenience_fee_flat(self, value):
        if value < 0 or value > 5:
            raise serializers.ValidationError("Convenience fee flat amount must be between 0 and 5.")
        return value

    def validate_screening_fee_amount(self, value):
        if value < 0 or value > 100:
            raise serializers.ValidationError("Screening fee amount must be between 0 and 100.")
        return value


class OrganizationInvitationSerializer(serializers.ModelSerializer):
    invited_by_detail = UserSummarySerializer(source="invited_by", read_only=True)
    tenant_detail = serializers.SerializerMethodField()

    class Meta:
        model = OrganizationInvitation
        fields = [
            "id",
            "organization",
            "email",
            "role",
            "invited_by",
            "invited_by_detail",
            "tenant",
            "tenant_detail",
            "status",
            "created_at",
            "updated_at",
        ]

    def get_tenant_detail(self, obj):
        if not obj.tenant:
            return None
        return {
            "id": obj.tenant.id,
            "first_name": obj.tenant.first_name,
            "last_name": obj.tenant.last_name,
        }


class PropertySerializer(serializers.ModelSerializer):
    class Meta:
        model = Property
        fields = [
            "id",
            "name",
            "address_line1",
            "address_line2",
            "city",
            "state",
            "zip_code",
            "property_type",
            "organization",
            "description",
            "year_built",
            "lot_size_sqft",
            "total_building_sqft",
            "stories",
            "parking_spaces",
            "amenities",
            "owner_name",
            "owner_entity_type",
            "owner_email",
            "owner_phone",
            "management_fee_pct",
            "management_start_date",
            "management_end_date",
            "insurance_provider",
            "insurance_policy_number",
            "insurance_expiration",
            "insurance_coverage_amount",
            "insurance_annual_premium",
            "tax_parcel_number",
            "tax_assessed_value",
            "tax_annual_amount",
            "utilities_config",
            "internal_notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["organization"]


class UnitSerializer(serializers.ModelSerializer):
    property_photos = serializers.SerializerMethodField()
    property_name = serializers.CharField(source="property.name", read_only=True)
    property_address_line1 = serializers.CharField(source="property.address_line1", read_only=True, default="")
    property_address_line2 = serializers.CharField(source="property.address_line2", read_only=True, default="")
    property_city = serializers.CharField(source="property.city", read_only=True, default="")
    property_state = serializers.CharField(source="property.state", read_only=True, default="")
    property_zip_code = serializers.CharField(source="property.zip_code", read_only=True, default="")
    full_address = serializers.SerializerMethodField()

    class Meta:
        model = Unit
        fields = "__all__"
        read_only_fields = ["organization"]

    def get_full_address(self, obj):
        if not obj.property:
            return ""
        parts = [obj.property.address_line1]
        line2 = (obj.property.address_line2 or "").strip()
        if line2:
            parts.append(line2)
        city_state_zip = f"{obj.property.city}, {obj.property.state} {obj.property.zip_code}".strip()
        if city_state_zip.strip(", "):
            parts.append(city_state_zip)
        return ", ".join([p for p in parts if p])

    def get_property_photos(self, obj):
        if not obj.property:
            return []
        photos = obj.property.photos.all()[:10]
        request = self.context.get("request")
        result = []
        for photo in photos:
            url = ""
            if photo.image and request:
                url = request.build_absolute_uri(photo.image.url)
            elif photo.image:
                url = photo.image.url
            result.append({"id": photo.id, "url": url, "caption": photo.caption, "is_primary": photo.is_primary})
        return result


class ListingSyndicationSerializer(serializers.ModelSerializer):
    unit_id = serializers.PrimaryKeyRelatedField(
        source="unit",
        queryset=Unit.objects.all(),
        write_only=True,
        required=False,
    )
    unit = serializers.IntegerField(source="unit.id", read_only=True)
    property_id = serializers.IntegerField(source="unit.property_id", read_only=True)
    property_name = serializers.CharField(source="unit.property.name", read_only=True)
    unit_number = serializers.CharField(source="unit.unit_number", read_only=True)
    unit_rent = serializers.DecimalField(
        source="unit.rent_amount",
        max_digits=10,
        decimal_places=2,
        read_only=True,
    )
    listing_slug = serializers.CharField(source="unit.listing_slug", read_only=True)
    platform_label = serializers.CharField(source="get_platform_display", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    unit_detail = UnitSerializer(source="unit", read_only=True)
    vacancy_status = serializers.SerializerMethodField()
    is_listed = serializers.SerializerMethodField()
    property_address = serializers.SerializerMethodField()

    def get_vacancy_status(self, obj):
        if not obj.unit:
            return "Unknown"
        return "Vacant" if obj.unit.is_available else "Occupied"

    def get_is_listed(self, obj):
        if not obj.unit:
            return False
        return obj.unit.is_listed

    def get_property_address(self, obj):
        if not obj.unit or not obj.unit.property:
            return ""
        line2 = (obj.unit.property.address_line2 or "").strip()
        parts = [obj.unit.property.address_line1]
        if line2:
            parts.append(line2)
        city_state_zip = (
            f"{obj.unit.property.city}, {obj.unit.property.state} {obj.unit.property.zip_code}"
        ).strip()
        parts.append(city_state_zip)
        return ", ".join([part for part in parts if part]).replace(", ,", ",")

    def update(self, instance, validated_data):
        if "is_active" in validated_data:
            is_active = validated_data["is_active"]
            requested_status = validated_data.get("status")

            if is_active:
                if requested_status in {
                    ListingSyndication.STATUS_DRAFT,
                    ListingSyndication.STATUS_PAUSED,
                    ListingSyndication.STATUS_EXPIRED,
                }:
                    validated_data["status"] = ListingSyndication.STATUS_PENDING
                elif not requested_status:
                    validated_data["status"] = ListingSyndication.STATUS_PENDING
                if validated_data.get("status") != ListingSyndication.STATUS_ERROR:
                    validated_data["error_message"] = ""
            elif requested_status is None:
                validated_data["status"] = ListingSyndication.STATUS_PAUSED

        return super().update(instance, validated_data)

    class Meta:
        model = ListingSyndication
        fields = [
            "id",
            "organization",
            "unit",
            "unit_id",
            "unit_detail",
            "property_id",
            "property_name",
            "unit_number",
            "unit_rent",
            "listing_slug",
            "platform",
            "platform_label",
            "status",
            "is_active",
            "status_label",
            "external_listing_id",
            "external_url",
            "error_message",
            "last_synced",
            "auto_sync",
            "views",
            "inquiries",
            "applications",
            "vacancy_status",
            "is_listed",
            "property_address",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "organization",
            "last_synced",
            "created_at",
            "updated_at",
            "platform_label",
            "status_label",
            "property_id",
            "property_name",
            "unit_number",
            "unit_rent",
            "listing_slug",
            "unit_detail",
            "vacancy_status",
            "is_listed",
            "property_address",
        ]

    def validate(self, attrs):
        request = self.context.get("request")
        organization = resolve_request_organization(request) if request else None
        unit = attrs.get("unit") or getattr(self.instance, "unit", None)
        platform = attrs.get("platform") or getattr(self.instance, "platform", None)

        if request and request.method == "POST" and not unit:
            raise serializers.ValidationError({"unit_id": "This field is required."})

        if organization and unit and unit.organization_id != organization.id:
            raise serializers.ValidationError(
                {"unit_id": "Unit does not belong to your organization."}
            )

        if unit and platform:
            existing = ListingSyndication.objects.filter(unit=unit, platform=platform)
            if self.instance:
                existing = existing.exclude(pk=self.instance.pk)
            if existing.exists():
                raise serializers.ValidationError(
                    {
                        "non_field_errors": [
                            "This unit is already syndicated to the selected platform."
                        ]
                    }
                )
        return attrs


class ListingPhotoSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = ListingPhoto
        fields = ["id", "unit", "image", "url", "caption", "sort_order", "created_at"]
        read_only_fields = ["id", "organization", "created_at"]

    def get_url(self, obj):
        request = self.context.get("request")
        if obj.image and request:
            return request.build_absolute_uri(obj.image.url)
        elif obj.image:
            return obj.image.url
        return None


class PropertyPhotoSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = PropertyPhoto
        fields = ["id", "property", "image", "url", "caption", "sort_order", "is_primary", "created_at"]
        read_only_fields = ["id", "organization", "created_at"]

    def get_url(self, obj):
        request = self.context.get("request")
        if obj.image and request:
            return request.build_absolute_uri(obj.image.url)
        elif obj.image:
            return obj.image.url
        return None


class PublicUnitListingSerializer(serializers.ModelSerializer):
    property_name = serializers.CharField(source="property.name", read_only=True)
    property_address_line1 = serializers.CharField(source="property.address_line1", read_only=True)
    property_address_line2 = serializers.CharField(source="property.address_line2", read_only=True)
    property_city = serializers.CharField(source="property.city", read_only=True)
    property_state = serializers.CharField(source="property.state", read_only=True)
    property_zip_code = serializers.CharField(source="property.zip_code", read_only=True)
    full_address = serializers.SerializerMethodField()

    class Meta:
        model = Unit
        fields = [
            "id",
            "property",
            "property_name",
            "property_address_line1",
            "property_address_line2",
            "property_city",
            "property_state",
            "property_zip_code",
            "full_address",
            "unit_number",
            "bedrooms",
            "bathrooms",
            "square_feet",
            "rent_amount",
            "listing_title",
            "listing_description",
            "listing_photos",
            "listing_amenities",
            "listing_available_date",
            "listing_lease_term",
            "listing_deposit",
            "listing_slug",
            "listing_contact_email",
            "listing_contact_phone",
        ]
        read_only_fields = fields

    def get_full_address(self, obj):
        line2 = obj.property.address_line2.strip()
        parts = [obj.property.address_line1, line2] if line2 else [obj.property.address_line1]
        city_state_zip = f"{obj.property.city}, {obj.property.state} {obj.property.zip_code}".strip()
        parts.append(city_state_zip)
        return ", ".join([part for part in parts if part]).replace(", ,", ",")


class TenantSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tenant
        fields = "__all__"
        read_only_fields = ["organization"]


class UserProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserProfile
        fields = [
            "id",
            "role",
            "tenant",
            "tenant_id",
            "organization",
            "is_org_admin",
            "phone",
            "referral_source",
        ]
        read_only_fields = ["organization", "is_org_admin"]


class LeaseSerializer(serializers.ModelSerializer):
    tenant_detail = TenantSerializer(source="tenant", read_only=True)
    unit_detail = UnitSerializer(source="unit", read_only=True)

    class Meta:
        model = Lease
        fields = "__all__"
        read_only_fields = [
            "organization",
            "renewal_requested_at",
            "renewal_offered_at",
        ]


class PaymentSerializer(serializers.ModelSerializer):
    lease_detail = LeaseSerializer(source="lease", read_only=True)

    class Meta:
        model = Payment
        fields = "__all__"
        read_only_fields = ["organization"]


class MaintenanceWorkOrderSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source="vendor.name", read_only=True)
    maintenance_request_title = serializers.CharField(source="maintenance_request.title", read_only=True)

    class Meta:
        model = WorkOrder
        fields = [
            "id",
            "maintenance_request",
            "maintenance_request_title",
            "vendor",
            "vendor_name",
            "title",
            "description",
            "status",
            "priority",
            "scheduled_date",
            "completed_date",
            "estimated_cost",
            "actual_cost",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class MaintenanceRequestSerializer(serializers.ModelSerializer):
    unit_detail = UnitSerializer(source="unit", read_only=True)
    tenant_detail = TenantSerializer(source="tenant", read_only=True)
    assigned_vendor_name = serializers.CharField(source="assigned_vendor.name", read_only=True)
    assigned_vendor_company = serializers.CharField(source="assigned_vendor.company", read_only=True)
    latest_work_order_status = serializers.SerializerMethodField(read_only=True)
    work_orders = MaintenanceWorkOrderSerializer(many=True, read_only=True)

    class Meta:
        model = MaintenanceRequest
        fields = "__all__"
        read_only_fields = [
            "organization",
            "assigned_vendor_name",
            "assigned_vendor_company",
            "latest_work_order_status",
            "work_orders",
        ]

    def get_latest_work_order_status(self, obj):
        cached_work_orders = getattr(obj, "_prefetched_objects_cache", {}).get("work_orders")
        if cached_work_orders is not None:
            latest_status = None
            latest_status_at = None
            for work_order in cached_work_orders:
                sort_value = work_order.updated_at or work_order.created_at
                if sort_value is None:
                    continue

                if latest_status_at is None or sort_value > latest_status_at:
                    latest_status_at = sort_value
                    latest_status = work_order.status

            if latest_status_at is not None:
                return latest_status
            if cached_work_orders:
                return getattr(cached_work_orders[0], "status", None)

        latest_status = (
            obj.work_orders.order_by("-updated_at", "-created_at", "-id")
            .values_list("status", flat=True)
            .first()
        )
        return latest_status or None


class NotificationSerializer(serializers.ModelSerializer):
    recipient_detail = UserSummarySerializer(source="recipient", read_only=True)

    class Meta:
        model = Notification
        fields = "__all__"
        read_only_fields = ["organization"]


class MessageSerializer(serializers.ModelSerializer):
    recipient = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(), required=False, allow_null=True
    )
    recipient_tenant = serializers.PrimaryKeyRelatedField(
        queryset=Tenant.objects.all(), required=False, allow_null=True
    )
    sender_detail = UserSummarySerializer(source="sender", read_only=True)
    recipient_detail = UserSummarySerializer(source="recipient", read_only=True)
    recipient_tenant_detail = TenantSerializer(source="recipient_tenant", read_only=True)
    recipient_name = serializers.SerializerMethodField()
    recipient_tenant_has_account = serializers.SerializerMethodField()

    def get_recipient_name(self, obj):
        if obj.recipient:
            user = obj.recipient
            full_name = f"{user.first_name} {user.last_name}".strip()
            return full_name or user.username
        if obj.recipient_tenant:
            return f"{obj.recipient_tenant.first_name} {obj.recipient_tenant.last_name}".strip()
        return None

    def get_recipient_tenant_has_account(self, obj):
        if not obj.recipient_tenant_id:
            return None
        annotated = getattr(obj, "recipient_tenant_has_account", None)
        if annotated is not None:
            return bool(annotated)
        return UserProfile.objects.filter(tenant=obj.recipient_tenant).exists()

    def validate(self, attrs):
        recipient = attrs.get("recipient")
        recipient_tenant = attrs.get("recipient_tenant")
        has_recipient_field = "recipient" in attrs
        has_tenant_field = "recipient_tenant" in attrs
        if not (has_recipient_field or has_tenant_field):
            return attrs

        if bool(recipient) == bool(recipient_tenant):
            raise serializers.ValidationError(
                "Message must include either recipient or recipient_tenant, but not both."
            )
        return attrs

    class Meta:
        model = Message
        fields = "__all__"
        read_only_fields = ["organization", "sender", "is_read"]


class ScreeningRequestSerializer(serializers.ModelSerializer):
    tenant_detail = TenantSerializer(source="tenant", read_only=True)
    requested_by_detail = UserSummarySerializer(source="requested_by", read_only=True)
    property_name = serializers.SerializerMethodField()
    landlord_name = serializers.SerializerMethodField()

    class Meta:
        model = ScreeningRequest
        fields = "__all__"
        read_only_fields = ["organization"]

    def get_property_name(self, obj):
        try:
            lease = obj.tenant.leases.filter(is_active=True).order_by("-created_at").first()
            if lease and lease.unit and lease.unit.property:
                return lease.unit.property.name
        except Exception:
            return None
        return None

    def get_landlord_name(self, obj):
        try:
            return obj.requested_by.get_full_name() or obj.requested_by.username
        except Exception:
            return None


class TenantConsentSerializer(serializers.Serializer):
    tenant_name = serializers.CharField(read_only=True)
    property_name = serializers.CharField(read_only=True)
    landlord_name = serializers.CharField(read_only=True)
    consent_status = serializers.CharField(read_only=True)
    consent = serializers.BooleanField(write_only=True)
    ssn_last4 = serializers.CharField(write_only=True, allow_blank=False, required=False)
    date_of_birth = serializers.DateField(write_only=True, required=False)

    def validate_ssn_last4(self, value):
        if value is None:
            raise serializers.ValidationError("ssn_last4 is required.")
        if not value.isdigit() or len(value) != 4:
            raise serializers.ValidationError("ssn_last4 must be exactly 4 digits.")
        return value

    def validate(self, attrs):
        if attrs.get("consent"):
            if not attrs.get("ssn_last4"):
                raise serializers.ValidationError({"ssn_last4": "SSN last 4 is required."})
            if not attrs.get("date_of_birth"):
                raise serializers.ValidationError({"date_of_birth": "Date of birth is required."})
        return attrs


class DocumentSerializer(serializers.ModelSerializer):
    uploaded_by_detail = UserSummarySerializer(source="uploaded_by", read_only=True)
    property_detail = PropertySerializer(source="property", read_only=True)
    unit_detail = UnitSerializer(source="unit", read_only=True)
    tenant_detail = TenantSerializer(source="tenant", read_only=True)
    lease_detail = LeaseSerializer(source="lease", read_only=True)

    class Meta:
        model = Document
        fields = "__all__"
        read_only_fields = ["uploaded_by", "file_size", "file_type", "organization"]

    def create(self, validated_data):
        request = self.context.get("request")
        file_obj = validated_data.get("file")
        if file_obj is not None:
            validated_data["file_size"] = getattr(file_obj, "size", None)
            filename = getattr(file_obj, "name", "")
            file_type = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
            validated_data["file_type"] = file_type or None
        if request and request.user and request.user.is_authenticated:
            validated_data["uploaded_by"] = request.user
        return super().create(validated_data)


class DocumentTemplateSerializer(serializers.ModelSerializer):
    template_type_display = serializers.CharField(source="get_template_type_display", read_only=True)
    placeholder_fields = serializers.SerializerMethodField()

    class Meta:
        model = DocumentTemplate
        fields = [
            "id",
            "organization",
            "name",
            "template_type",
            "template_type_display",
            "content",
            "is_default",
            "placeholder_fields",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["organization", "is_default", "created_at", "updated_at"]

    def get_placeholder_fields(self, obj):
        return extract_template_placeholders(obj.content)


class RentalApplicationSerializer(serializers.ModelSerializer):
    unit_detail = UnitSerializer(source="unit", read_only=True)
    reviewed_by_name = serializers.SerializerMethodField()
    screening = serializers.SerializerMethodField()
    screening_id = serializers.SerializerMethodField()
    lease_id = serializers.SerializerMethodField()

    class Meta:
        model = RentalApplication
        fields = "__all__"
        read_only_fields = ["organization", "created_at", "updated_at"]

    def get_reviewed_by_name(self, obj):
        if not obj.reviewed_by:
            return None
        return f"{obj.reviewed_by.first_name} {obj.reviewed_by.last_name}".strip() or obj.reviewed_by.username

    def get_screening(self, obj):
        latest = obj.screening_requests.order_by("-created_at").first()
        if not latest:
            return None
        return ScreeningRequestSerializer(latest, context=self.context).data

    def get_screening_id(self, obj):
        latest = obj.screening_requests.order_by("-created_at").first()
        return latest.id if latest else None

    def get_lease_id(self, obj):
        lease = obj.leases.first()
        return lease.id if lease else None


class RentalApplicationPublicSerializer(serializers.ModelSerializer):
    unit_detail = UnitSerializer(source="unit", read_only=True)
    references = serializers.ListField(
        child=serializers.DictField(), required=False, default=list
    )

    class Meta:
        model = RentalApplication
        fields = [
            "id",
            "unit_detail",
            "listing_slug",
            "status",
            "first_name",
            "last_name",
            "email",
            "phone",
            "date_of_birth",
            "ssn_last4",
            "current_address",
            "current_city",
            "current_state",
            "current_zip",
            "current_landlord_name",
            "current_landlord_phone",
            "current_rent",
            "reason_for_moving",
            "employer_name",
            "employer_phone",
            "job_title",
            "monthly_income",
            "employment_length",
            "num_occupants",
            "has_pets",
            "pet_description",
            "has_been_evicted",
            "has_criminal_history",
            "additional_notes",
            "references",
            "consent_background_check",
            "consent_credit_check",
            "electronic_signature",
            "signature_date",
            "created_at",
        ]
        read_only_fields = ["status", "signature_date", "created_at", "listing_slug"]

    def validate(self, attrs):
        errors = {}
        if not attrs.get("first_name"):
            errors["first_name"] = "First name is required."
        if not attrs.get("last_name"):
            errors["last_name"] = "Last name is required."
        if not attrs.get("email"):
            errors["email"] = "Email is required."
        if not attrs.get("phone"):
            errors["phone"] = "Phone is required."
        if not attrs.get("date_of_birth"):
            errors["date_of_birth"] = "Date of birth is required."
        if not attrs.get("current_address"):
            errors["current_address"] = "Current address is required."
        if not attrs.get("current_city"):
            errors["current_city"] = "Current city is required."
        if not attrs.get("current_state"):
            errors["current_state"] = "Current state is required."
        if not attrs.get("current_zip"):
            errors["current_zip"] = "Current zip is required."
        if attrs.get("consent_background_check") is not True:
            errors["consent_background_check"] = "Background check consent is required."
        if attrs.get("consent_credit_check") is not True:
            errors["consent_credit_check"] = "Credit check consent is required."
        if not attrs.get("electronic_signature"):
            errors["electronic_signature"] = "Electronic signature is required."
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

class ExpenseSerializer(serializers.ModelSerializer):
    created_by_detail = UserSummarySerializer(source="created_by", read_only=True)
    property_detail = PropertySerializer(source="property", read_only=True)
    unit_detail = UnitSerializer(source="unit", read_only=True)
    receipt_detail = DocumentSerializer(source="receipt", read_only=True)

    class Meta:
        model = Expense
        fields = "__all__"
        read_only_fields = ["created_by", "organization"]


class BillPaymentSerializer(serializers.ModelSerializer):
    bill_vendor_name = serializers.CharField(source="bill.vendor.name", read_only=True)
    bill_description = serializers.CharField(source="bill.description", read_only=True)

    class Meta:
        model = BillPayment
        fields = [
            "id",
            "organization",
            "bill",
            "bill_vendor_name",
            "bill_description",
            "amount",
            "payment_date",
            "payment_method",
            "check_number",
            "reference",
            "notes",
            "journal_entry",
            "created_at",
        ]
        read_only_fields = ["organization", "journal_entry", "bill_vendor_name", "bill_description"]


class BillSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source="vendor.name", read_only=True)
    property_name = serializers.CharField(source="property.name", read_only=True)
    unit_number = serializers.CharField(source="unit.unit_number", read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    expense_account = serializers.SerializerMethodField(read_only=True)
    payments = BillPaymentSerializer(source="payments", many=True, read_only=True)

    class Meta:
        model = Bill
        fields = [
            "id",
            "organization",
            "vendor",
            "vendor_name",
            "property",
            "property_name",
            "unit",
            "unit_number",
            "bill_number",
            "description",
            "category",
            "category_name",
            "amount",
            "tax_amount",
            "total_amount",
            "amount_paid",
            "balance_due",
            "bill_date",
            "due_date",
            "status",
            "is_recurring",
            "recurring_frequency",
            "journal_entry",
            "notes",
            "created_at",
            "updated_at",
            "payments",
            "expense_account",
        ]
        read_only_fields = [
            "organization",
            "total_amount",
            "amount_paid",
            "balance_due",
            "updated_at",
            "journal_entry",
            "expense_account",
        ]

    def get_expense_account(self, obj):
        return obj.category_id


class BillListSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source="vendor.name", read_only=True)
    property_name = serializers.CharField(source="property.name", read_only=True)
    unit_number = serializers.CharField(source="unit.unit_number", read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)

    class Meta:
        model = Bill
        fields = [
            "id",
            "vendor",
            "vendor_name",
            "bill_number",
            "description",
            "total_amount",
            "amount_paid",
            "balance_due",
            "bill_date",
            "due_date",
            "status",
            "property_name",
            "unit_number",
            "category_name",
        ]


class BillPaymentCreateSerializer(serializers.ModelSerializer):
    bill = serializers.PrimaryKeyRelatedField(queryset=Bill.objects.all())

    class Meta:
        model = BillPayment
        fields = [
            "bill",
            "amount",
            "payment_date",
            "payment_method",
            "check_number",
            "reference",
            "notes",
        ]

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than 0.")
        return value

    def validate(self, attrs):
        bill = attrs.get("bill")
        amount = attrs.get("amount")
        if bill and bill.balance_due < amount:
            raise serializers.ValidationError({"amount": "Payment amount exceeds outstanding balance."})
        return attrs

    def create(self, validated_data):
        request = self.context.get("request")
        organization = resolve_request_organization(request)
        if not organization:
            raise serializers.ValidationError("Authenticated user must belong to an organization.")
        validated_data["organization"] = organization
        return super().create(validated_data)


class BillCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Bill
        fields = [
            "vendor",
            "property",
            "unit",
            "bill_number",
            "description",
            "category",
            "amount",
            "tax_amount",
            "bill_date",
            "due_date",
            "is_recurring",
            "recurring_frequency",
            "notes",
        ]

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than 0.")
        return value

    def validate(self, attrs):
        bill_date = attrs.get("bill_date")
        due_date = attrs.get("due_date")
        if bill_date and due_date and due_date < bill_date:
            raise serializers.ValidationError({"due_date": "due_date must be greater than or equal to bill_date."})
        return attrs

    def create(self, validated_data):
        request = self.context.get("request")
        organization = resolve_request_organization(request)
        if not organization:
            raise serializers.ValidationError("Authenticated user must belong to an organization.")
        if not validated_data.get("category"):
            vendor = validated_data.get("vendor")
            vendor_default_expense_account = None
            if vendor:
                if hasattr(vendor, "default_expense_account"):
                    if getattr(vendor, "organization_id", None) == organization.id:
                        vendor_default_expense_account = vendor.default_expense_account
                else:
                    vendor_default_expense_account_id = Vendor.objects.filter(
                        id=vendor,
                        organization=organization,
                    ).values_list("default_expense_account_id", flat=True).first()
                    if vendor_default_expense_account_id:
                        vendor_default_expense_account = AccountingCategory.objects.filter(
                            id=vendor_default_expense_account_id
                        ).first()
            if vendor_default_expense_account:
                validated_data["category"] = vendor_default_expense_account
        bill = Bill(organization=organization, **validated_data)
        bill.total_amount = bill.amount + bill.tax_amount
        bill.balance_due = bill.total_amount - bill.amount_paid
        bill.save()
        return bill


class VendorListSerializer(serializers.ModelSerializer):
    total_bills = serializers.SerializerMethodField(read_only=True)
    outstanding_balance = serializers.SerializerMethodField(read_only=True)
    active_work_orders = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Vendor
        fields = [
            "id",
            "name",
            "company",
            "contact_name",
            "email",
            "phone",
            "category",
            "specialty",
            "hourly_rate",
            "payment_terms",
            "default_expense_account",
            "insurance_expiry",
            "insurance_provider",
            "insurance_policy_number",
            "is_1099_eligible",
            "is_active",
            "total_bills",
            "outstanding_balance",
            "active_work_orders",
        ]
        read_only_fields = ["organization"]

    def get_total_bills(self, obj):
        return obj.bills.count()

    def get_outstanding_balance(self, obj):
        return obj.bills.filter(
            status__in=[Bill.STATUS_PENDING, Bill.STATUS_APPROVED, Bill.STATUS_PARTIAL, Bill.STATUS_OVERDUE]
        ).aggregate(
            total=Sum("balance_due")
        )["total"] or 0

    def get_active_work_orders(self, obj):
        return obj.work_orders.filter(
            status__in=[
                WorkOrder.STATUS_ASSIGNED,
                WorkOrder.STATUS_ACCEPTED,
                WorkOrder.STATUS_IN_PROGRESS,
            ]
        ).count()


class VendorSerializer(serializers.ModelSerializer):
    total_bills = serializers.SerializerMethodField(read_only=True)
    total_paid = serializers.SerializerMethodField(read_only=True)
    outstanding_balance = serializers.SerializerMethodField(read_only=True)
    bill_count_by_status = serializers.SerializerMethodField(read_only=True)
    active_work_orders = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Vendor
        fields = [
            "id",
            "organization",
            "name",
            "company",
            "contact_name",
            "email",
            "phone",
            "address",
            "category",
            "specialty",
            "hourly_rate",
            "payment_terms",
            "default_expense_account",
            "tax_id",
            "is_1099_eligible",
            "insurance_expiry",
            "insurance_provider",
            "insurance_policy_number",
            "notes",
            "is_active",
            "created_at",
            "updated_at",
            "total_bills",
            "total_paid",
            "outstanding_balance",
            "bill_count_by_status",
            "active_work_orders",
        ]
        read_only_fields = ["organization"]

    def get_total_bills(self, obj):
        return obj.bills.count()

    def get_total_paid(self, obj):
        return obj.bills.aggregate(
            total=Sum("payments__amount")
        )["total"] or 0

    def get_outstanding_balance(self, obj):
        return obj.bills.filter(
            status__in=[Bill.STATUS_PENDING, Bill.STATUS_APPROVED, Bill.STATUS_PARTIAL, Bill.STATUS_OVERDUE]
        ).aggregate(total=Sum("balance_due"))["total"] or 0

    def get_bill_count_by_status(self, obj):
        counts = dict(
            obj.bills.values("status").annotate(count=Count("id")).values_list("status", "count")
        )
        return {
            Bill.STATUS_DRAFT: counts.get(Bill.STATUS_DRAFT, 0),
            Bill.STATUS_PENDING: counts.get(Bill.STATUS_PENDING, 0),
            Bill.STATUS_APPROVED: counts.get(Bill.STATUS_APPROVED, 0),
            Bill.STATUS_PARTIAL: counts.get(Bill.STATUS_PARTIAL, 0),
            Bill.STATUS_PAID: counts.get(Bill.STATUS_PAID, 0),
            Bill.STATUS_OVERDUE: counts.get(Bill.STATUS_OVERDUE, 0),
            Bill.STATUS_CANCELLED: counts.get(Bill.STATUS_CANCELLED, 0),
        }

    def get_active_work_orders(self, obj):
        return obj.work_orders.filter(
            status__in=[
                WorkOrder.STATUS_ASSIGNED,
                WorkOrder.STATUS_ACCEPTED,
                WorkOrder.STATUS_IN_PROGRESS,
            ]
        ).count()


class WorkOrderNoteSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkOrderNote
        fields = [
            "id",
            "work_order",
            "author",
            "author_name",
            "is_vendor",
            "message",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "work_order",
            "author",
            "author_name",
            "is_vendor",
            "message",
            "created_at",
        ]


class WorkOrderSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source="vendor.name", read_only=True)
    property_name = serializers.CharField(source="property.name", read_only=True)
    unit_number = serializers.CharField(source="unit.unit_number", read_only=True)
    maintenance_title = serializers.CharField(source="maintenance_request.title", read_only=True)
    maintenance_request_title = serializers.CharField(source="maintenance_request.title", read_only=True)
    notes = WorkOrderNoteSerializer(many=True, read_only=True)

    class Meta:
        model = WorkOrder
        fields = "__all__"
        read_only_fields = [
            "vendor_name",
            "property_name",
            "unit_number",
            "maintenance_title",
            "maintenance_request_title",
            "notes",
            "id",
            "created_at",
            "updated_at",
        ]


class FSWorkOrderSerializer(serializers.ModelSerializer):
    customer_name = serializers.CharField(source="customer.full_name", read_only=True, default="")
    assigned_to_name = serializers.SerializerMethodField()
    vendor_name = serializers.CharField(source="vendor.business_name", read_only=True, default="")
    job_address = serializers.ReadOnlyField()
    notes_count = serializers.SerializerMethodField()

    class Meta:
        model = WorkOrder
        fields = "__all__"
        read_only_fields = ["organization", "created_at", "updated_at"]

    def get_assigned_to_name(self, obj):
        if obj.assigned_to:
            return f"{obj.assigned_to.first_name} {obj.assigned_to.last_name}".strip() or obj.assigned_to.username
        return ""

    def get_notes_count(self, obj):
        return obj.notes.count() if hasattr(obj, "notes") else 0


class WorkOrderListSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source="vendor.name", read_only=True)
    vendor_id = serializers.IntegerField(read_only=True)
    property_name = serializers.CharField(source="property.name", read_only=True)
    property_id = serializers.IntegerField(read_only=True)
    unit_number = serializers.CharField(source="unit.unit_number", read_only=True)
    maintenance_title = serializers.CharField(source="maintenance_request.title", read_only=True)
    assigned_to_name = serializers.SerializerMethodField()
    customer_name = serializers.SerializerMethodField()

    class Meta:
        model = WorkOrder
        fields = [
            "id",
            "maintenance_request",
            "maintenance_title",
            "title",
            "vendor_name",
            "vendor_id",
            "assigned_to_name",
            "customer_name",
            "property_id",
            "status",
            "priority",
            "property_name",
            "unit_number",
            "scheduled_date",
            "scheduled_end",
            "estimated_cost",
            "actual_cost",
            "created_at",
        ]

    def get_assigned_to_name(self, obj):
        if not obj.assigned_to:
            return ""
        name = f"{obj.assigned_to.first_name} {obj.assigned_to.last_name}".strip()
        return name or getattr(obj.assigned_to, "username", "")

    def get_customer_name(self, obj):
        customer = getattr(obj, "customer", None)
        if not customer:
            return ""
        full_name = f"{getattr(customer, 'first_name', '')} {getattr(customer, 'last_name', '')}".strip()
        if full_name:
            return full_name
        return getattr(customer, "email", "")


class ScheduleItemSerializer(serializers.Serializer):
    id = serializers.CharField()
    kind = serializers.CharField()
    source_id = serializers.IntegerField()
    title = serializers.CharField()
    start_at = serializers.DateTimeField()
    end_at = serializers.DateTimeField(allow_null=True, required=False)
    status = serializers.CharField(allow_blank=True, allow_null=True, required=False)
    priority = serializers.CharField(allow_blank=True, allow_null=True, required=False)
    property_id = serializers.IntegerField(allow_null=True, required=False)
    property_name = serializers.CharField(allow_blank=True, allow_null=True, required=False)
    assignee_name = serializers.CharField(allow_blank=True, allow_null=True, required=False)
    vendor_name = serializers.CharField(allow_blank=True, allow_null=True, required=False)
    notes = serializers.CharField(allow_blank=True, allow_null=True, required=False)
    contact_name = serializers.CharField(allow_blank=True, allow_null=True, required=False)
    unit = serializers.CharField(allow_blank=True, allow_null=True, required=False)
    action_urls = serializers.DictField(required=False)


class WorkOrderCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkOrder
        fields = [
            "maintenance_request",
            "vendor",
            "title",
            "description",
            "priority",
            "scheduled_date",
            "estimated_cost",
            "landlord_notes",
        ]

    def create(self, validated_data):
        request = self.context.get("request")
        maintenance_request = validated_data.get("maintenance_request")
        if not maintenance_request:
            raise serializers.ValidationError({"maintenance_request": "maintenance_request is required."})
        user_profile = getattr(request.user, "profile", None)
        if user_profile and user_profile.organization_id != maintenance_request.organization_id:
            raise serializers.ValidationError(
                {"maintenance_request": "maintenance_request does not belong to your organization."}
            )
        vendor = validated_data.get("vendor")
        if vendor and vendor.organization_id != maintenance_request.organization_id:
            raise serializers.ValidationError({"vendor": "vendor does not belong to your organization."})

        if not validated_data.get("title"):
            validated_data["title"] = maintenance_request.title
        if not validated_data.get("description"):
            validated_data["description"] = maintenance_request.description

        validated_data["organization"] = maintenance_request.organization
        if maintenance_request.unit_id:
            validated_data["property"] = maintenance_request.unit.property
            validated_data["unit"] = maintenance_request.unit
        else:
            validated_data["property"] = None
            validated_data["unit"] = None
        work_order = super().create(validated_data)

        maintenance_updates = []
        if work_order.vendor_id and maintenance_request.assigned_vendor_id != work_order.vendor_id:
            maintenance_request.assigned_vendor_id = work_order.vendor_id
            maintenance_updates.append("assigned_vendor")
        if work_order.estimated_cost is not None:
            maintenance_request.estimated_cost = work_order.estimated_cost
            maintenance_updates.append("estimated_cost")
        if work_order.scheduled_date:
            scheduled_value = work_order.scheduled_date
            if hasattr(scheduled_value, "date"):
                scheduled_value = scheduled_value.date()
            maintenance_request.scheduled_date = scheduled_value
            maintenance_updates.append("scheduled_date")
        if maintenance_request.status != MaintenanceRequest.STATUS_IN_PROGRESS:
            maintenance_request.status = MaintenanceRequest.STATUS_IN_PROGRESS
            maintenance_updates.append("status")

        if maintenance_updates:
            maintenance_request.save(update_fields=[*set(maintenance_updates), "updated_at"])

        return work_order


class VendorWorkOrderSerializer(serializers.ModelSerializer):
    property_name = serializers.CharField(source="property.name", read_only=True)
    unit_number = serializers.CharField(source="unit.unit_number", read_only=True)
    notes = WorkOrderNoteSerializer(many=True, read_only=True)

    class Meta:
        model = WorkOrder
        fields = [
            "id",
            "title",
            "description",
            "priority",
            "status",
            "property_name",
            "unit_number",
            "scheduled_date",
            "estimated_cost",
            "actual_cost",
            "vendor_notes",
            "landlord_notes",
            "notes",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "title",
            "description",
            "priority",
            "property_name",
            "unit_number",
            "scheduled_date",
            "estimated_cost",
            "landlord_notes",
            "notes",
            "created_at",
        ]

    def update(self, instance, validated_data):
        if not validated_data:
            return instance
        for field, value in validated_data.items():
            if field not in {"status", "vendor_notes", "actual_cost"}:
                raise serializers.ValidationError(
                    {"fields": "Only status, vendor_notes, and actual_cost can be updated."}
                )
            setattr(instance, field, value)
        instance.save(update_fields=[*validated_data.keys(), "updated_at"])
        return instance


class VendorInvitationSerializer(serializers.ModelSerializer):
    invited_by_detail = UserSummarySerializer(source="invited_by", read_only=True)
    vendor_name = serializers.CharField(source="vendor.name", read_only=True)
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    is_expired = serializers.SerializerMethodField()

    class Meta:
        model = VendorInvitation
        fields = "__all__"
        read_only_fields = [
            "token",
            "status",
            "created_at",
            "expires_at",
            "invited_by",
            "organization",
        ]

    def get_is_expired(self, obj):
        if not obj.expires_at:
            return False
        return timezone.now() > obj.expires_at


class VendorInvoiceSerializer(serializers.ModelSerializer):
    organization_name = serializers.CharField(source="organization.name", read_only=True)
    vendor_name = serializers.CharField(source="vendor.name", read_only=True)
    work_order_title = serializers.CharField(source="work_order.title", read_only=True)

    class Meta:
        model = VendorInvoice
        fields = "__all__"
        read_only_fields = [
            "submitted_at",
            "approved_at",
            "paid_at",
            "organization",
        ]


class VendorInvoiceCreateSerializer(serializers.ModelSerializer):
    work_order = serializers.PrimaryKeyRelatedField(queryset=WorkOrder.objects.all())

    class Meta:
        model = VendorInvoice
        fields = ["work_order", "invoice_number", "amount", "description"]

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("amount must be greater than 0.")
        return value

    def validate_work_order(self, value):
        request = self.context.get("request")
        vendor = getattr(request.user, "vendor_profile", None) if request else None
        if vendor and value.vendor_id != vendor.id:
            raise serializers.ValidationError("You can only submit invoices for your assigned work orders.")
        return value


class LegacyVendorInvoiceSerializer(serializers.Serializer):
    work_order = serializers.PrimaryKeyRelatedField(queryset=WorkOrder.objects.all())
    amount = serializers.DecimalField(max_digits=12, decimal_places=2)
    description = serializers.CharField(required=False, allow_blank=True, default="")
    notes = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("amount must be greater than 0.")
        return value

    def create(self, validated_data):
        request = self.context.get("request")
        work_order = validated_data["work_order"]
        vendor = request.user.vendor_profile
        if work_order.vendor_id != vendor.id:
            raise serializers.ValidationError({"work_order": "You can only submit invoices for your assigned work orders."})

        bill_date = timezone.now().date()
        amount = validated_data["amount"]
        description = validated_data.get("description") or f"Work order invoice for {work_order.title}"
        notes = validated_data.get("notes", "")
        bill = Bill.objects.create(
            organization=vendor.organization,
            vendor=vendor,
            property=work_order.property,
            unit=work_order.unit,
            bill_number=f"WO-{work_order.id}-{bill_date:%Y%m%d}",
            description=description,
            amount=amount,
            tax_amount=Decimal("0.00"),
            total_amount=amount,
            amount_paid=Decimal("0.00"),
            balance_due=amount,
            bill_date=bill_date,
            due_date=bill_date + timedelta(days=14),
            notes=notes,
            status=Bill.STATUS_PENDING,
        )
        work_order.bill = bill
        work_order.save(update_fields=["bill"])
        return bill


class RentLedgerEntrySerializer(serializers.ModelSerializer):
    lease_detail = LeaseSerializer(source="lease", read_only=True)
    payment_detail = PaymentSerializer(source="payment", read_only=True)

    class Meta:
        model = RentLedgerEntry
        fields = "__all__"
        read_only_fields = ["organization"]


class LateFeeRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = LateFeeRule
        fields = "__all__"
        read_only_fields = ["organization"]


class ManagementFeeRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = ManagementFeeRule
        fields = "__all__"
        read_only_fields = ["organization"]


class SecurityDepositLedgerSerializer(serializers.ModelSerializer):
    lease_detail = LeaseSerializer(source="lease", read_only=True)

    class Meta:
        model = SecurityDepositLedger
        fields = "__all__"
        read_only_fields = ["organization", "journal_entry", "balance", "created_at"]


class SecurityDepositDispositionLineSerializer(serializers.ModelSerializer):
    class Meta:
        model = SecurityDepositDispositionLine
        fields = ["id", "category", "description", "amount"]

    def validate_amount(self, value):
        if value is None:
            return value
        if value <= Decimal("0.00"):
            raise serializers.ValidationError("Amount must be greater than 0.")
        return value


class SecurityDepositDispositionSerializer(serializers.ModelSerializer):
    lines = SecurityDepositDispositionLineSerializer(many=True, read_only=True)

    class Meta:
        model = SecurityDepositDisposition
        fields = "__all__"
        read_only_fields = [
            "organization",
            "total_deposits_held",
            "total_deductions",
            "refund_amount",
            "forfeit_amount",
            "journal_entry",
            "posting_date",
            "created_at",
            "updated_at",
        ]


class SecurityDepositReceiveSerializer(serializers.Serializer):
    lease_id = serializers.IntegerField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.00"))
    source_id = serializers.IntegerField()
    entry_date = serializers.DateField()
    source_type = serializers.CharField(required=False, allow_blank=True, default="security_deposit_receipt")
    description = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_amount(self, value):
        if value is None:
            return value
        if value <= Decimal("0.00"):
            raise serializers.ValidationError("Amount must be greater than 0.")
        return value

    def validate_lease_id(self, value):
        if value <= 0:
            raise serializers.ValidationError("lease_id must be positive.")
        return value


class SecurityDepositReturnSerializer(serializers.Serializer):
    lease_id = serializers.IntegerField()
    return_amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0.00"))
    rent_deduction = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        default=Decimal("0.00"),
    )
    damage_deduction = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        default=Decimal("0.00"),
    )
    other_deduction = serializers.DecimalField(
        max_digits=12,
        decimal_places=2,
        min_value=Decimal("0.00"),
        required=False,
        default=Decimal("0.00"),
    )
    source_id = serializers.IntegerField()
    entry_date = serializers.DateField()
    source_type = serializers.CharField(required=False, allow_blank=True, default="security_deposit_return")
    description = serializers.CharField(required=False, allow_blank=True, default="")

    def validate(self, attrs):
        return_amount = attrs.get("return_amount") or Decimal("0.00")
        rent_deduction = attrs.get("rent_deduction") or Decimal("0.00")
        damage_deduction = attrs.get("damage_deduction") or Decimal("0.00")
        other_deduction = attrs.get("other_deduction") or Decimal("0.00")
        if (return_amount + rent_deduction + damage_deduction + other_deduction) <= Decimal("0.00"):
            raise serializers.ValidationError("At least one return or deduction amount must be greater than 0.")
        if return_amount < 0 or rent_deduction < 0 or damage_deduction < 0 or other_deduction < 0:
            raise serializers.ValidationError("Return and deduction amounts must be non-negative.")
        return attrs

    def validate_lease_id(self, value):
        if value <= 0:
            raise serializers.ValidationError("lease_id must be positive.")
        return value


class AccountingCategorySerializer(serializers.ModelSerializer):
    parent_account = serializers.PrimaryKeyRelatedField(
        queryset=AccountingCategory.objects.all(),
        allow_null=True,
        required=False,
    )
    parent = serializers.SerializerMethodField(read_only=True)
    balance = serializers.SerializerMethodField(read_only=True)
    children_count = serializers.SerializerMethodField(read_only=True)
    journal_lines_count = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = AccountingCategory
        fields = [
            "id",
            "name",
            "category_type",
            "parent",
            "is_system",
            "parent_account",
            "account_code",
            "account_type",
            "normal_balance",
            "is_header",
            "is_active",
            "organization",
            "tax_deductible",
            "tax_category",
            "pnl_section",
            "pnl_sort_order",
            "include_in_noi",
            "description",
            "children_count",
            "journal_lines_count",
            "balance",
        ]
        read_only_fields = ["organization"]

    def validate(self, attrs):
        attrs = super().validate(attrs)
        account_type = attrs.get("account_type", getattr(self.instance, "account_type", ""))
        account_code = attrs.get("account_code", getattr(self.instance, "account_code", ""))
        account_name = attrs.get("name", getattr(self.instance, "name", ""))
        current_pnl_section = attrs.get("pnl_section", getattr(self.instance, "pnl_section", ""))
        provided_keys = set(getattr(self, "initial_data", {}) or {})

        if not AccountingCategory.is_valid_pnl_section_for_account_type(account_type, current_pnl_section):
            raise serializers.ValidationError(
                {
                    "pnl_section": (
                        "pnl_section is incompatible with account_type. "
                        "Use revenue/non_operating_income for revenue accounts and "
                        "operating_expense/non_operating_expense for expense accounts."
                    )
                }
            )

        defaults = AccountingCategory.default_pnl_mapping(
            account_type=account_type,
            account_code=account_code,
            account_name=account_name,
        )
        normalized_type = str(account_type or "").strip().lower()
        is_pnl_account = normalized_type in {
            AccountingCategory.ACCOUNT_TYPE_REVENUE,
            AccountingCategory.ACCOUNT_TYPE_EXPENSE,
        }
        if is_pnl_account:
            if not current_pnl_section:
                attrs["pnl_section"] = defaults["pnl_section"]
                current_pnl_section = attrs["pnl_section"]
            if "include_in_noi" not in attrs and "include_in_noi" not in provided_keys:
                default_include_by_section = {
                    AccountingCategory.PNL_SECTION_REVENUE: True,
                    AccountingCategory.PNL_SECTION_OPERATING_EXPENSE: True,
                    AccountingCategory.PNL_SECTION_NON_OPERATING_INCOME: False,
                    AccountingCategory.PNL_SECTION_NON_OPERATING_EXPENSE: False,
                }
                attrs["include_in_noi"] = default_include_by_section.get(
                    current_pnl_section,
                    defaults["include_in_noi"],
                )
            if not attrs.get("pnl_sort_order", getattr(self.instance, "pnl_sort_order", 0)):
                attrs["pnl_sort_order"] = defaults["pnl_sort_order"]
        else:
            if "pnl_section" not in provided_keys:
                attrs["pnl_section"] = ""
            if "include_in_noi" not in provided_keys:
                attrs["include_in_noi"] = False
            if not attrs.get("pnl_sort_order", getattr(self.instance, "pnl_sort_order", 0)):
                attrs["pnl_sort_order"] = defaults["pnl_sort_order"]
        return attrs

    def get_parent(self, obj):
        return obj.parent_account_id

    def get_balance(self, obj):
        if obj.is_header:
            return None

        posted_lines = obj.journal_lines.filter(journal_entry__status=JournalEntry.STATUS_POSTED)
        totals = posted_lines.aggregate(
            total_debits=Sum("debit_amount"),
            total_credits=Sum("credit_amount"),
        )
        debits = Decimal(totals["total_debits"] or 0)
        credits = Decimal(totals["total_credits"] or 0)

        if obj.normal_balance == AccountingCategory.NORMAL_BALANCE_CREDIT:
            return float(credits - debits)
        return float(debits - credits)

    def get_children_count(self, obj):
        return obj.sub_accounts.count()

    def get_journal_lines_count(self, obj):
        return obj.journal_lines.count()


class JournalEntryLineSerializer(serializers.ModelSerializer):
    account_name = serializers.SerializerMethodField()
    property_name = serializers.SerializerMethodField()
    journal_entry_date = serializers.SerializerMethodField(read_only=True)
    account = serializers.PrimaryKeyRelatedField(
        queryset=AccountingCategory.objects.all()
    )
    property = serializers.PrimaryKeyRelatedField(
        queryset=Property.objects.all(),
        required=False,
        allow_null=True,
    )

    class Meta:
        model = JournalEntryLine
        fields = [
            "id",
            "journal_entry",
            "journal_entry_date",
            "account",
            "account_name",
            "debit_amount",
            "credit_amount",
            "description",
            "property",
            "property_name",
            "unit",
            "tenant",
            "lease",
            "vendor",
            "reference",
        ]
        read_only_fields = ["journal_entry", "account_name", "property_name"]

    def get_account_name(self, obj):
        if not obj.account_id:
            return None
        return obj.account.name

    def get_property_name(self, obj):
        if not obj.property_id:
            return None
        return obj.property.name if obj.property else None

    def get_journal_entry_date(self, obj):
        if not obj.journal_entry_id:
            return None
        return obj.journal_entry.entry_date


class JournalEntrySerializer(serializers.ModelSerializer):
    lines = JournalEntryLineSerializer(many=True)
    total_debits = serializers.SerializerMethodField()
    total_credits = serializers.SerializerMethodField()
    is_balanced = serializers.SerializerMethodField()
    property = serializers.PrimaryKeyRelatedField(
        queryset=Property.objects.all(),
        required=False,
        allow_null=True,
    )
    property_name = serializers.SerializerMethodField()

    class Meta:
        model = JournalEntry
        fields = [
            "id",
            "organization",
            "property",
            "property_name",
            "entry_date",
            "memo",
            "status",
            "source_type",
            "source_id",
            "is_adjusting",
            "reversed_by",
            "created_by",
            "posted_at",
            "created_at",
            "updated_at",
            "lines",
            "total_debits",
            "total_credits",
            "is_balanced",
        ]
        read_only_fields = [
            "created_at",
            "updated_at",
            "posted_at",
            "reversed_by",
            "created_by",
            "total_debits",
            "total_credits",
            "is_balanced",
        ]

    def validate_lines(self, lines):
        if not lines:
            raise serializers.ValidationError("At least one line is required.")
        return lines

    def get_total_debits(self, obj):
        return obj.lines.aggregate(total=Sum("debit_amount"))["total"] or 0

    def get_total_credits(self, obj):
        return obj.lines.aggregate(total=Sum("credit_amount"))["total"] or 0

    def get_is_balanced(self, obj):
        return self.get_total_debits(obj) == self.get_total_credits(obj)

    def get_property_name(self, obj):
        if not obj.property_id:
            return None
        return obj.property.name


class JournalEntryTemplateSerializer(serializers.ModelSerializer):
    lines_template = serializers.ListField(child=serializers.DictField(), allow_empty=True)

    class Meta:
        model = JournalEntryTemplate
        fields = [
            "id",
            "organization",
            "name",
            "description",
            "lines_template",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["organization", "created_by", "created_at", "updated_at"]


class AccountingPeriodSerializer(serializers.ModelSerializer):
    class Meta:
        model = AccountingPeriod
        fields = "__all__"
        read_only_fields = ["organization"]


class BudgetLineSerializer(serializers.ModelSerializer):
    MONTH_FIELDS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
    account_name = serializers.SerializerMethodField()
    account_code = serializers.SerializerMethodField()

    def validate(self, attrs):
        for month in self.MONTH_FIELDS:
            value = attrs.get(month, None)
            if value is None:
                continue
            try:
                numeric_value = Decimal(str(value))
            except (TypeError, ValueError, ArithmeticError):
                raise serializers.ValidationError({month: "Invalid decimal value."})
            if numeric_value < Decimal("0.00"):
                raise serializers.ValidationError({month: "Budget values cannot be negative."})
        return attrs

    class Meta:
        model = BudgetLine
        fields = [
            "id",
            "account",
            "account_name",
            "account_code",
            "jan",
            "feb",
            "mar",
            "apr",
            "may",
            "jun",
            "jul",
            "aug",
            "sep",
            "oct",
            "nov",
            "dec",
            "notes",
        ]
        read_only_fields = ["id", "account_name", "account_code"]

    def get_account_name(self, obj):
        if not obj.account_id:
            return None
        return obj.account.name

    def get_account_code(self, obj):
        if not obj.account_id:
            return None
        return obj.account.account_code


class BudgetSerializer(serializers.ModelSerializer):
    lines = BudgetLineSerializer(many=True, required=False)

    class Meta:
        model = Budget
        fields = [
            "id",
            "organization",
            "name",
            "fiscal_year",
            "property",
            "status",
            "is_active",
            "created_by",
            "created_at",
            "updated_at",
            "lines",
        ]
        read_only_fields = ["id", "organization", "created_by", "created_at", "updated_at"]

    def validate_lines(self, value):
        seen = set()
        organization = resolve_request_organization(self.context.get("request"))
        if not organization:
            raise serializers.ValidationError("Authenticated user must belong to an organization.")

        for row in value:
            account = row.get("account")
            if not account:
                continue
            if hasattr(account, "id"):
                account_id = account.id
            else:
                try:
                    account_id = int(account)
                except (TypeError, ValueError):
                    account_id = None
            if account_id is None:
                raise serializers.ValidationError("Invalid account value in budget lines.")
            if account_id in seen:
                raise serializers.ValidationError("Duplicate account found in budget lines.")
            seen.add(account_id)

            if not AccountingCategory.objects.filter(
                id=account_id,
                organization=organization,
            ).exists():
                raise serializers.ValidationError("Budget lines must reference accounts in your organization.")
        return value

    def validate(self, attrs):
        if self.instance and self.instance.status == Budget.STATUS_LOCKED:
            raise serializers.ValidationError("Cannot modify a locked budget.")
        return attrs

    def create(self, validated_data):
        request = self.context.get("request")
        organization = resolve_request_organization(request)
        if not organization:
            raise serializers.ValidationError("Authenticated user must belong to an organization.")
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            raise serializers.ValidationError("Authenticated user required.")

        lines = validated_data.pop("lines", [])
        # Organization is injected by the viewset mixin; drop any stale payload value.
        validated_data.pop("organization", None)
        budget = Budget.objects.create(
            organization=organization,
            created_by=user,
            **validated_data,
        )
        if lines:
            BudgetLine.objects.bulk_create(
                [BudgetLine(budget=budget, **line) for line in lines]
            )
        return budget

    def update(self, instance, validated_data):
        lines = validated_data.pop("lines", None)
        budget = super().update(instance, validated_data)

        if lines is None:
            return budget

        provided_line_ids = set()
        existing_lines = {line.id: line for line in budget.lines.all()}
        for line_data in lines:
            line_data = dict(line_data)
            line_id = line_data.pop("id", None)
            if line_id and line_id in existing_lines:
                line = existing_lines[line_id]
                for key, value in line_data.items():
                    setattr(line, key, value)
                line.save()
                provided_line_ids.add(line_id)
            elif line_id is not None:
                raise serializers.ValidationError("Unable to update this budget line.")
            else:
                BudgetLine.objects.create(budget=budget, **line_data)

        for line_id, line in existing_lines.items():
            if line_id not in provided_line_ids:
                line.delete()

        return budget


class RecurringTransactionSerializer(serializers.ModelSerializer):
    account = serializers.PrimaryKeyRelatedField(
        queryset=AccountingCategory.objects.all(),
        source="debit_account",
    )
    offset_account = serializers.PrimaryKeyRelatedField(
        queryset=AccountingCategory.objects.all(),
        source="credit_account",
    )
    last_run_at = serializers.SerializerMethodField(read_only=True)
    property = serializers.PrimaryKeyRelatedField(
        queryset=Property.objects.all(),
        required=False,
        allow_null=True,
    )
    account_name = serializers.SerializerMethodField(read_only=True)
    account_code = serializers.SerializerMethodField(read_only=True)
    offset_account_name = serializers.SerializerMethodField(read_only=True)
    property_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = RecurringTransaction
        fields = [
            "id",
            "organization",
            "name",
            "description",
            "frequency",
            "amount",
            "account",
            "account_name",
            "account_code",
            "offset_account",
            "offset_account_name",
            "property",
            "property_name",
            "start_date",
            "next_run_date",
            "last_run_at",
            "is_active",
            "created_at",
            "end_date",
            "last_run_date",
        ]
        read_only_fields = [
            "organization",
            "created_by",
            "created_at",
            "account_name",
            "account_code",
            "offset_account_name",
            "last_run_at",
            "property_name",
            "last_run_date",
            "end_date",
        ]

    def get_last_run_at(self, obj):
        return obj.last_run_date

    def get_account_name(self, obj):
        if not obj.debit_account_id:
            return None
        return obj.debit_account.name

    def get_account_code(self, obj):
        if not obj.debit_account_id:
            return None
        return obj.debit_account.account_code

    def get_offset_account_name(self, obj):
        if not obj.credit_account_id:
            return None
        return obj.credit_account.name

    def get_property_name(self, obj):
        if not obj.property_id:
            return None
        return obj.property.name


class BlogPostListSerializer(serializers.ModelSerializer):
    class Meta:
        model = BlogPost
        fields = [
            "id",
            "title",
            "slug",
            "excerpt",
            "author_name",
            "category",
            "tags",
            "featured_image_url",
            "published_at",
            "read_time_minutes",
        ]


class BlogPostDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = BlogPost
        fields = [
            "id",
            "title",
            "slug",
            "excerpt",
            "author_name",
            "category",
            "tags",
            "featured_image_url",
            "is_published",
            "published_at",
            "created_at",
            "updated_at",
            "read_time_minutes",
            "meta_description",
            "content",
        ]


class BankReconciliationSerializer(serializers.ModelSerializer):
    account_name = serializers.SerializerMethodField(read_only=True)
    matched_count = serializers.SerializerMethodField(read_only=True)
    unmatched_bank_count = serializers.SerializerMethodField(read_only=True)
    unmatched_book_count = serializers.SerializerMethodField(read_only=True)
    book_balance = serializers.SerializerMethodField(read_only=True)
    difference = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = BankReconciliation
        fields = [
            "id",
            "account",
            "account_name",
            "start_date",
            "end_date",
            "statement_ending_balance",
            "status",
            "created_at",
            "completed_at",
            "notes",
            "created_by",
            "matched_count",
            "unmatched_bank_count",
            "unmatched_book_count",
            "book_balance",
            "difference",
        ]
        read_only_fields = [
            "id",
            "organization",
            "created_by",
            "account_name",
            "matched_count",
            "unmatched_bank_count",
            "unmatched_book_count",
            "created_at",
            "completed_at",
            "book_balance",
            "difference",
        ]

    def get_account_name(self, obj):
        if not obj.account_id:
            return None
        return obj.account.name

    def get_matched_count(self, obj):
        return obj.matches.count()

    def get_matched_import_queryset(self, obj):
        return obj.matches.exclude(imported_transaction_id__isnull=True)

    def get_matched_book_queryset(self, obj):
        return obj.matches.exclude(journal_entry_line_id__isnull=True)

    def get_unmatched_bank_count(self, obj):
        return self._unmatched_bank_transactions(obj).count()

    def get_unmatched_book_count(self, obj):
        return self._unmatched_book_lines(obj).count()

    def get_book_balance(self, obj):
        lines = JournalEntryLine.objects.filter(
            organization=obj.organization,
            account=obj.account,
            journal_entry__status=JournalEntry.STATUS_POSTED,
            journal_entry__entry_date__lte=obj.end_date,
        )
        totals = lines.aggregate(
            total_debits=Sum("debit_amount"),
            total_credits=Sum("credit_amount"),
        )
        debits = Decimal(totals["total_debits"] or 0)
        credits = Decimal(totals["total_credits"] or 0)
        if obj.account and obj.account.normal_balance == AccountingCategory.NORMAL_BALANCE_CREDIT:
            return float(credits - debits)
        return float(debits - credits)

    def get_difference(self, obj):
        return float(Decimal(obj.statement_ending_balance or 0) - Decimal(self.get_book_balance(obj)))

    def _unmatched_bank_transactions(self, obj):
        if not obj.account_id:
            return ImportedTransaction.objects.none()
        matched_import_ids = set(
            self.get_matched_import_queryset(obj).values_list("imported_transaction_id", flat=True)
        )
        return (
            ImportedTransaction.objects.filter(
                organization=obj.organization,
                status=ImportedTransaction.STATUS_BOOKED,
                date__gte=obj.start_date,
                date__lte=obj.end_date,
                journal_entry__lines__account=obj.account,
            )
            .exclude(id__in=matched_import_ids)
            .distinct()
        )

    def _unmatched_book_lines(self, obj):
        if not obj.account_id:
            return JournalEntryLine.objects.none()
        matched_line_ids = set(
            self.get_matched_book_queryset(obj).values_list("journal_entry_line_id", flat=True)
        )
        return JournalEntryLine.objects.filter(
            organization=obj.organization,
            account=obj.account,
            journal_entry__status=JournalEntry.STATUS_POSTED,
            journal_entry__entry_date__gte=obj.start_date,
            journal_entry__entry_date__lte=obj.end_date,
        ).exclude(id__in=matched_line_ids)


class ReconciliationMatchSerializer(serializers.ModelSerializer):
    imported_transaction_detail = serializers.SerializerMethodField(read_only=True)
    journal_entry_line_detail = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = ReconciliationMatch
        fields = [
            "id",
            "imported_transaction",
            "journal_entry_line",
            "match_type",
            "created_at",
            "imported_transaction_detail",
            "journal_entry_line_detail",
        ]
        read_only_fields = [
            "id",
            "created_at",
            "imported_transaction_detail",
            "journal_entry_line_detail",
        ]

    def get_imported_transaction_detail(self, obj):
        if not obj.imported_transaction_id:
            return None
        txn = obj.imported_transaction
        return {
            "id": txn.id,
            "date": txn.date,
            "description": txn.description,
            "amount": float(txn.amount),
        }

    def get_journal_entry_line_detail(self, obj):
        if not obj.journal_entry_line_id:
            return None
        line = obj.journal_entry_line
        return {
            "id": line.id,
            "date": line.journal_entry.entry_date,
            "memo": line.journal_entry.memo,
            "debit_amount": float(line.debit_amount),
            "credit_amount": float(line.credit_amount),
        }


class ReconciliationDetailSerializer(BankReconciliationSerializer):
    matches = ReconciliationMatchSerializer(many=True, read_only=True)
    unmatched_bank_transactions = serializers.SerializerMethodField(read_only=True)
    unmatched_book_entries = serializers.SerializerMethodField(read_only=True)

    class Meta(BankReconciliationSerializer.Meta):
        fields = BankReconciliationSerializer.Meta.fields + [
            "matches",
            "unmatched_bank_transactions",
            "unmatched_book_entries",
        ]

    def get_unmatched_bank_transactions(self, obj):
        return ImportedTransactionSerializer(self._unmatched_bank_transactions(obj), many=True).data

    def get_unmatched_book_entries(self, obj):
        serializer = JournalEntryLineSerializer(self._unmatched_book_lines(obj), many=True)
        return serializer.data


class TransactionImportSerializer(serializers.ModelSerializer):
    class Meta:
        model = TransactionImport
        fields = ["id", "filename", "uploaded_at", "status", "row_count", "column_mapping"]
        read_only_fields = ["id", "uploaded_at", "row_count", "filename", "status"]


class BankAccountSerializer(serializers.ModelSerializer):
    accounting_category_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = BankAccount
        fields = [
            "id",
            "organization",
            "name",
            "institution_name",
            "account_type",
            "mask",
            "current_balance",
            "accounting_category",
            "accounting_category_name",
            "plaid_access_token",
            "plaid_item_id",
            "plaid_account_id",
            "is_connected",
            "last_synced",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "organization",
            "accounting_category_name",
            "last_synced",
            "created_at",
            "updated_at",
        ]
        extra_kwargs = {
            "plaid_access_token": {
                "write_only": True,
                "required": False,
                "allow_blank": True,
            }
        }

    def get_accounting_category_name(self, obj):
        if not obj.accounting_category_id:
            return None
        return obj.accounting_category.name


class CSVColumnMappingSerializer(serializers.Serializer):
    date_column = serializers.CharField()
    description_column = serializers.CharField()
    amount_column = serializers.CharField()
    reference_column = serializers.CharField(required=False, allow_blank=True, allow_null=True)


class ImportedTransactionSerializer(serializers.ModelSerializer):
    transaction_date = serializers.DateField(source="date", required=False)
    bank_account = serializers.PrimaryKeyRelatedField(
        queryset=BankAccount.objects.all(),
        required=False,
        allow_null=True,
    )
    category = serializers.PrimaryKeyRelatedField(
        queryset=AccountingCategory.objects.all(),
        required=False,
        allow_null=True,
    )
    property_link = serializers.PrimaryKeyRelatedField(
        queryset=Property.objects.all(),
        required=False,
        allow_null=True,
    )
    category_name = serializers.SerializerMethodField(read_only=True)
    bank_account_name = serializers.SerializerMethodField(read_only=True)
    property_name = serializers.SerializerMethodField(read_only=True)
    journal_entry = serializers.SerializerMethodField()

    class Meta:
        model = ImportedTransaction
        fields = [
            "id",
            "date",
            "transaction_date",
            "description",
            "amount",
            "reference",
            "bank_account",
            "bank_account_name",
            "category",
            "category_name",
            "property_link",
            "property_name",
            "status",
            "source",
            "raw_data",
            "transaction_hash",
            "is_duplicate",
            "journal_entry",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "category_name",
            "bank_account_name",
            "property_name",
            "is_duplicate",
            "journal_entry",
            "created_at",
        ]

    def get_category_name(self, obj):
        if not obj.category_id:
            return None
        return obj.category.name

    def get_bank_account_name(self, obj):
        if not obj.bank_account_id:
            return None
        return obj.bank_account.name

    def get_property_name(self, obj):
        if not obj.property_link_id:
            return None
        return obj.property_link.name

    def get_journal_entry(self, obj):
        if not obj.journal_entry_id:
            return None
        return obj.journal_entry_id


class ClassificationRuleSerializer(serializers.ModelSerializer):
    category_name = serializers.SerializerMethodField(read_only=True)
    property_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = ClassificationRule
        fields = [
            "id",
            "pattern",
            "match_field",
            "match_type",
            "match_value",
            "category",
            "category_name",
            "property_link",
            "property_name",
            "priority",
            "is_active",
            "times_used",
            "created_at",
        ]
        read_only_fields = ["id", "created_at", "category_name", "property_name", "times_used"]

    def get_category_name(self, obj):
        return obj.category.name if obj.category else None

    def get_property_name(self, obj):
        return obj.property_link.name if obj.property_link else None

    def validate(self, attrs):
        raw_pattern = attrs.get("pattern", "")
        raw_match_value = attrs.get("match_value", "")
        pattern = "" if raw_pattern is None else str(raw_pattern).strip()
        match_value = "" if raw_match_value is None else str(raw_match_value).strip()

        if self.instance:
            if not pattern:
                pattern = str(getattr(self.instance, "pattern", "")).strip()
            if not match_value:
                match_value = str(getattr(self.instance, "match_value", "")).strip()

        if not pattern and not match_value:
            raise serializers.ValidationError({"pattern": "A rule pattern is required."})

        if not pattern and match_value:
            attrs["pattern"] = match_value
        elif pattern and not match_value:
            attrs["match_value"] = pattern
        return attrs


class TransactionSerializer(serializers.ModelSerializer):
    category_detail = AccountingCategorySerializer(source="category", read_only=True)
    property_detail = PropertySerializer(source="property", read_only=True)
    unit_detail = UnitSerializer(source="unit", read_only=True)
    tenant_detail = TenantSerializer(source="tenant", read_only=True)
    lease_detail = LeaseSerializer(source="lease", read_only=True)
    created_by_detail = UserSummarySerializer(source="created_by", read_only=True)

    class Meta:
        model = Transaction
        fields = "__all__"
        read_only_fields = ["organization"]

    def validate(self, attrs):
        transaction_type = attrs.get("transaction_type")
        amount = attrs.get("amount")
        if amount is not None and amount < 0:
            raise serializers.ValidationError({"amount": "Amount must be positive."})
        if transaction_type in {Transaction.TYPE_EXPENSE} and amount is not None and amount < 0:
            raise serializers.ValidationError({"amount": "Expense amount must be positive."})
        return attrs


class OwnerStatementSerializer(serializers.ModelSerializer):
    property_detail = PropertySerializer(source="property", read_only=True)

    class Meta:
        model = OwnerStatement
        fields = "__all__"
        read_only_fields = ["organization", "generated_at", "generated_by"]


class OwnerDistributionSerializer(serializers.ModelSerializer):
    property_name = serializers.CharField(source="property.name", read_only=True)
    organization_name = serializers.CharField(source="organization.name", read_only=True)

    class Meta:
        model = OwnerDistribution
        fields = [
            "id",
            "organization",
            "organization_name",
            "property",
            "property_name",
            "period_start",
            "period_end",
            "gross_income",
            "total_expenses",
            "management_fees",
            "reserve_holdback",
            "distributable_amount",
            "distribution_amount",
            "method",
            "status",
            "journal_entry",
            "reference_number",
            "paid_date",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "organization",
            "organization_name",
            "gross_income",
            "total_expenses",
            "management_fees",
            "reserve_holdback",
            "distributable_amount",
            "created_at",
            "updated_at",
            "status",
            "journal_entry",
            "paid_date",
        ]
        extra_kwargs = {"distribution_amount": {"required": False}}

class LeadActivitySerializer(serializers.ModelSerializer):
    created_by_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = LeadActivity
        fields = [
            "id",
            "lead",
            "activity_type",
            "description",
            "created_by",
            "created_by_name",
            "created_at",
            "subject",
            "body",
        ]
        read_only_fields = ["id", "lead", "created_by", "created_by_name", "created_at"]

    def get_created_by_name(self, obj):
        if not obj.created_by:
            return None
        return (obj.created_by.get_full_name() or "").strip() or obj.created_by.username


class LeadListSerializer(serializers.ModelSerializer):
    property_name = serializers.CharField(source="property.name", read_only=True)
    unit_number = serializers.CharField(source="unit.unit_number", read_only=True)
    activity_count = serializers.SerializerMethodField(read_only=True)
    is_overdue = serializers.SerializerMethodField(read_only=True)
    days_since_activity = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Lead
        fields = [
            "id",
            "first_name",
            "last_name",
            "full_name",
            "email",
            "phone",
            "source",
            "stage",
            "priority",
            "property",
            "property_name",
            "unit",
            "unit_number",
            "desired_move_in",
            "tour_date",
            "days_in_pipeline",
            "next_follow_up",
            "last_activity_at",
            "last_contacted_at",
            "is_overdue",
            "days_since_activity",
            "created_at",
            "activity_count",
        ]
        read_only_fields = fields

    def get_activity_count(self, obj):
        return obj.activities.count()

    def get_is_overdue(self, obj):
        if obj.next_follow_up and obj.next_follow_up < timezone.now():
            return True
        return False

    def get_days_since_activity(self, obj):
        ref = obj.last_activity_at or obj.updated_at or obj.created_at
        if ref:
            return (timezone.now() - ref).days
        return None


class LeadDetailSerializer(LeadListSerializer):
    activities = LeadActivitySerializer(many=True, read_only=True)

    class Meta(LeadListSerializer.Meta):
        fields = LeadListSerializer.Meta.fields + [
            "budget_min",
            "budget_max",
            "bedrooms_needed",
            "application",
            "tenant",
            "tour_notes",
            "notes",
            "assigned_to",
            "lost_reason",
            "updated_at",
            "activities",
        ]


class LeadCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Lead
        fields = [
            "first_name",
            "last_name",
            "email",
            "phone",
            "source",
            "stage",
            "priority",
            "property",
            "unit",
            "desired_move_in",
            "budget_min",
            "budget_max",
            "bedrooms_needed",
            "tour_date",
            "tour_notes",
            "notes",
            "next_follow_up",
            "assigned_to",
        ]

    def create(self, validated_data):
        request = self.context.get("request")
        organization = resolve_request_organization(request)
        if not organization:
            raise serializers.ValidationError("Authenticated user must belong to an organization.")
        validated_data["organization"] = organization
        return super().create(validated_data)


class LeadActivityCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = LeadActivity
        fields = ["activity_type", "description", "subject", "body"]

    def create(self, validated_data):
        request = self.context.get("request")
        user = request.user if request and request.user and request.user.is_authenticated else None
        validated_data["created_by"] = user
        return super().create(validated_data)


class AgentSkillSerializer(serializers.ModelSerializer):
    class Meta:
        model = AgentSkill
        fields = "__all__"


class CustomSkillSerializer(serializers.ModelSerializer):
    used_by_count = serializers.SerializerMethodField()
    channels = serializers.SerializerMethodField()
    max_tasks_per_scan = serializers.SerializerMethodField()

    class Meta:
        model = CustomSkill
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "icon_color",
            "channels",
            "trigger_type",
            "trigger_conditions",
            "trigger_schedule",
            "prompt_template",
            "suggested_actions",
            "default_priority",
            "output_chips",
            "recommendation_template",
            "is_active",
            "is_stock",
            "version",
            "max_tasks_per_scan",
            "created_at",
            "updated_at",
            "used_by_count",
        ]
        read_only_fields = [
            "id",
            "slug",
            "created_at",
            "updated_at",
            "used_by_count",
        ]

    def get_used_by_count(self, obj):
        if hasattr(obj, "agent_profiles"):
            return obj.agent_profiles.count()
        if hasattr(obj, "agent_tasks"):
            return obj.agent_tasks.count()
        return 0

    def get_channels(self, obj):
        configuration = getattr(obj, "configuration", None)
        if isinstance(configuration, dict):
            return configuration.get("channels", [])
        return []

    def get_max_tasks_per_scan(self, obj):
        configuration = getattr(obj, "configuration", None)
        if isinstance(configuration, dict):
            return configuration.get("max_tasks_per_scan")
        return None

    def validate_trigger_conditions(self, value):
        if value and isinstance(value, dict):
            if "rules" in value and not isinstance(value["rules"], list):
                raise serializers.ValidationError("rules must be a list")
        return value

    def validate_suggested_actions(self, value):
        if value and not isinstance(value, list):
            raise serializers.ValidationError("suggested_actions must be a list")
        return value


class AgentActivityLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AgentActivityLog
        fields = [
            "id",
            "event_type",
            "actor",
            "target_type",
            "target_id",
            "metadata",
            "created_at",
        ]
        read_only_fields = fields


DEFAULT_AGENT_CHANNEL_DEFINITIONS = [
    {
        "channel_key": "collections",
        "domain_key": "finance",
        "label": "Collections",
        "code": "COL",
        "icon": "CollectionsBookmark",
        "color": "#3b82f6",
        "is_active": True,
        "sort_order": 1,
        "aliases": ["collections", "collection", "col", "finance"],
    },
    {
        "channel_key": "bookkeeping",
        "domain_key": "finance",
        "label": "Bookkeeping",
        "code": "ACC",
        "icon": "AccountBalance",
        "color": "#8b5cf6",
        "is_active": True,
        "sort_order": 2,
        "aliases": ["bookkeeping", "accounting", "account", "acc", "finance"],
    },
    {
        "channel_key": "leasing",
        "domain_key": "sales",
        "label": "Leasing",
        "code": "LEA",
        "icon": "Handshake",
        "color": "#6366f1",
        "is_active": True,
        "sort_order": 3,
        "aliases": ["leasing", "lease", "lea", "sales"],
    },
    {
        "channel_key": "maintenance",
        "domain_key": "operations",
        "label": "Maintenance",
        "code": "MNT",
        "icon": "Build",
        "color": "#10b981",
        "is_active": True,
        "sort_order": 4,
        "aliases": ["maintenance", "mnt", "operations", "ops"],
    },
    {
        "channel_key": "compliance",
        "domain_key": "hr",
        "label": "Compliance",
        "code": "CMP",
        "icon": "HowToReg",
        "color": "#f59e0b",
        "is_active": True,
        "sort_order": 5,
        "aliases": ["compliance", "cmp", "hr"],
    },
    {
        "channel_key": "marketing",
        "domain_key": "marketing",
        "label": "Marketing",
        "code": "MKT",
        "icon": "Campaign",
        "color": "#ec4899",
        "is_active": True,
        "sort_order": 6,
        "aliases": ["marketing", "mkt"],
    },
    {
        "channel_key": "itsm",
        "domain_key": "itsm",
        "label": "ITSM",
        "code": "IT",
        "icon": "Handyman",
        "color": "#0ea5e9",
        "is_active": False,
        "sort_order": 7,
        "aliases": ["itsm", "it"],
    },
]

LEGACY_CHANNEL_TO_CHANNEL_KEY = {
    "collections": "collections",
    "collection": "collections",
    "col": "collections",
    "bookkeeping": "bookkeeping",
    "accounting": "bookkeeping",
    "account": "bookkeeping",
    "acc": "bookkeeping",
    "leasing": "leasing",
    "lease": "leasing",
    "lea": "leasing",
    "sales": "leasing",
    "sal": "leasing",
    "maintenance": "maintenance",
    "mnt": "maintenance",
    "operations": "maintenance",
    "ops": "maintenance",
    "compliance": "compliance",
    "cmp": "compliance",
    "hr": "compliance",
    "marketing": "marketing",
    "mkt": "marketing",
    "itsm": "itsm",
    "it": "itsm",
    "finance": "bookkeeping",
    "fin": "bookkeeping",
}


def _normalize_channel_token(value):
    return f"{value or ''}".strip().lower()


def ensure_agent_channel_definitions_for_organization(organization):
    if not organization:
        return []
    created = []
    for payload in DEFAULT_AGENT_CHANNEL_DEFINITIONS:
        channel, was_created = AgentChannelDefinition.objects.get_or_create(
            organization=organization,
            channel_key=payload["channel_key"],
            defaults={
                "domain_key": payload["domain_key"],
                "label": payload["label"],
                "code": payload["code"],
                "icon": payload["icon"],
                "color": payload["color"],
                "is_active": payload["is_active"],
                "sort_order": payload["sort_order"],
                "aliases": payload["aliases"],
            },
        )
        if was_created:
            created.append(channel)
    return created


def _profile_channel_key_from_payload(channel_key, channel, name, skills):
    requested = _normalize_channel_token(channel_key) or _normalize_channel_token(channel)
    if requested in {"finance", "fin"}:
        profile_text = f"{name or ''} {' '.join([str(skill or '') for skill in skills or []])}".lower()
        if any(term in profile_text for term in ("collect", "overdue", "delinquent", "arrears", "late", "payment_plan")):
            return "collections"
        return "bookkeeping"
    return LEGACY_CHANNEL_TO_CHANNEL_KEY.get(requested, "marketing")


class AgentChannelDefinitionSerializer(serializers.ModelSerializer):
    class Meta:
        model = AgentChannelDefinition
        fields = [
            "id",
            "channel_key",
            "domain_key",
            "label",
            "code",
            "icon",
            "color",
            "is_active",
            "sort_order",
            "aliases",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]


class AgentProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = AgentProfile
        fields = [
            "id",
            "name",
            "channel",
            "channel_key",
            "description",
            "icon_color",
            "skills",
            "is_active",
            "last_scanned_at",
            "scan_frequency",
            "scan_interval",
            "ai_enhanced",
            "auto_execute",
            "trigger_mode",
            "autonomy_level",
            "thinking_level",
            "approval_threshold_amount",
            "communication_gate",
            "subscribed_events",
            "is_default",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "last_scanned_at", "is_default", "created_at", "updated_at"]

    def _normalize_scan_interval(self, scan_frequency, scan_interval):
        scan_frequency_value = f"{(scan_frequency or '')}".strip()
        if scan_frequency_value:
            return {
                "15m": "15min",
                "30m": "30m",
                "1h": "1hour",
                "4h": "4h",
                "daily": "daily",
            }.get(scan_frequency_value)

        legacy_value = f"{(scan_interval or '')}".strip()
        if not legacy_value:
            return None

        return {
            "5m": "5min",
            "5min": "5min",
            "15m": "15min",
            "15min": "15min",
            "30m": "30m",
            "1h": "1hour",
            "1hour": "1hour",
            "4h": "4h",
            "6h": "6hour",
            "6hour": "6hour",
            "daily": "daily",
            "weekly": "weekly",
            "manual": "manual",
        }.get(legacy_value)

    def validate_subscribed_events(self, value):
        if value in (None, ""):
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError("subscribed_events must be a list.")
        for item in value:
            if not isinstance(item, str):
                raise serializers.ValidationError("Each subscribed event must be a string.")
        return value

    def validate_approval_threshold_amount(self, value):
        if value in (None, ""):
            return None
        try:
            numeric = Decimal(value)
        except (TypeError, ValueError):
            raise serializers.ValidationError("approval_threshold_amount must be a decimal value.")
        if numeric < 0:
            raise serializers.ValidationError("approval_threshold_amount must be zero or greater.")
        return numeric

    def validate(self, attrs):
        scan_frequency = attrs.get("scan_frequency")
        scan_interval = attrs.get("scan_interval")
        normalized_interval = self._normalize_scan_interval(scan_frequency, scan_interval)
        if normalized_interval:
            attrs["scan_interval"] = normalized_interval

        request = self.context.get("request")
        organization = None
        if self.instance is not None:
            organization = getattr(self.instance, "organization", None)
        elif request is not None:
            organization = resolve_request_organization(request)
        ensure_agent_channel_definitions_for_organization(organization)

        channel_key = _profile_channel_key_from_payload(
            attrs.get("channel_key"),
            attrs.get("channel"),
            attrs.get("name", getattr(self.instance, "name", "")),
            attrs.get("skills", getattr(self.instance, "skills", [])),
        )
        attrs["channel_key"] = channel_key

        if organization:
            definition = AgentChannelDefinition.objects.filter(
                organization=organization,
                channel_key=channel_key,
            ).first()
            if definition:
                attrs["channel"] = definition.domain_key
            elif "channel" not in attrs:
                attrs["channel"] = getattr(self.instance, "channel", "custom")
        return attrs

    def _normalized_skills(self, skills, channel=None):
        if not isinstance(skills, list):
            skills = []
        return normalize_agent_profile_skills(skills, channel=channel)

    def create(self, validated_data):
        validated_data["skills"] = self._normalized_skills(
            validated_data.get("skills"),
            channel=validated_data.get("channel"),
        )
        return super().create(validated_data)

    def update(self, instance, validated_data):
        next_channel = validated_data.get("channel", instance.channel)
        if "skills" in validated_data:
            validated_data["skills"] = self._normalized_skills(
                validated_data.get("skills"),
                channel=next_channel,
            )
        else:
            validated_data["skills"] = self._normalized_skills(
                instance.skills if hasattr(instance, "skills") else [],
                channel=next_channel,
            )
        return super().update(instance, validated_data)


class AgentTaskSerializer(serializers.ModelSerializer):
    CHANNEL_ALIASES = {
        "collections": "collections",
        "collection": "collections",
        "col": "collections",
        "COL": "collections",
        "leasing": "leasing",
        "lease": "leasing",
        "lea": "leasing",
        "LEA": "leasing",
        "sales": "sales",
        "sale": "sales",
        "sal": "sales",
        "SAL": "sales",
        "operations": "operations",
        "operation": "operations",
        "ops": "operations",
        "OPS": "operations",
        "maintenance": "maintenance",
        "mnt": "maintenance",
        "MNT": "maintenance",
        "bookkeeping": "bookkeeping",
        "accounting": "bookkeeping",
        "account": "bookkeeping",
        "acc": "bookkeeping",
        "ACC": "bookkeeping",
        "financial": "finance",
        "finance": "finance",
        "financeChannel": "finance",
        "FIN": "finance",
        "fin": "finance",
        "hr": "hr",
        "human_resources": "hr",
        "humanresources": "hr",
        "HR": "hr",
        "marketing": "marketing",
        "mkt": "marketing",
        "MKT": "marketing",
        "itsm": "itsm",
        "ITSM": "itsm",
        "IT": "itsm",
        "it": "itsm",
        "compliance": "compliance",
        "cmp": "compliance",
        "CMP": "compliance",
        "custom": "custom",
    }

    CHANNEL_CODE_TO_VALUE = {
        "COL": "collections",
        "LEA": "leasing",
        "MNT": "maintenance",
        "ACC": "bookkeeping",
        "CMP": "compliance",
        "MKT": "marketing",
        "SAL": "sales",
        "OPS": "operations",
        "FIN": "finance",
        "HR": "hr",
        "IT": "itsm",
    }

    CHANNEL_VALUE_TO_CODE = {
        "collections": "COL",
        "leasing": "LEA",
        "maintenance": "MNT",
        "bookkeeping": "ACC",
        "compliance": "CMP",
        "marketing": "MKT",
        "sales": "SAL",
        "operations": "OPS",
        "finance": "FIN",
        "hr": "HR",
        "itsm": "IT",
        "custom": "custom",
    }
    _CHANNEL_MAP_CACHE = {}

    @classmethod
    def _normalize_task_channel(cls, raw_channel):
        if raw_channel is None:
            return None

        raw = f"{raw_channel}".strip()
        if not raw:
            return None

        exact_match = cls.CHANNEL_ALIASES.get(raw)
        if exact_match:
            return exact_match

        lowered = raw.lower()
        alias_match = cls.CHANNEL_ALIASES.get(lowered)
        if alias_match:
            return alias_match

        if lowered in cls.CHANNEL_VALUE_TO_CODE:
            return lowered

        return cls.CHANNEL_CODE_TO_VALUE.get(raw.upper())

    @classmethod
    def _resolve_task_channel(cls, obj):
        organization = getattr(obj, "organization", None)
        org_id = getattr(organization, "id", None)
        alias_map = {}
        if org_id:
            cached = cls._CHANNEL_MAP_CACHE.get(org_id)
            if cached is None:
                ensure_agent_channel_definitions_for_organization(organization)
                definitions = AgentChannelDefinition.objects.filter(organization=organization)
                next_alias_map = {}
                for definition in definitions:
                    channel_key = _normalize_channel_token(definition.channel_key)
                    if channel_key:
                        next_alias_map[channel_key] = channel_key
                    aliases = definition.aliases if isinstance(definition.aliases, list) else []
                    for alias in aliases:
                        token = _normalize_channel_token(alias)
                        if token:
                            next_alias_map[token] = channel_key
                    domain_token = _normalize_channel_token(definition.domain_key)
                    if domain_token and domain_token not in next_alias_map:
                        next_alias_map[domain_token] = channel_key
                cls._CHANNEL_MAP_CACHE[org_id] = next_alias_map
                alias_map = next_alias_map
            else:
                alias_map = cached

        proposed_action = obj.proposed_action if isinstance(obj.proposed_action, dict) else {}
        proposed_channel = proposed_action.get("channel")
        proposed_token = _normalize_channel_token(proposed_channel)
        if proposed_token and proposed_token in alias_map:
            return alias_map[proposed_token]
        normalized_channel = cls._normalize_task_channel(proposed_channel)
        if normalized_channel:
            mapped_normalized = alias_map.get(_normalize_channel_token(normalized_channel))
            if mapped_normalized:
                return mapped_normalized
            if normalized_channel == "sales":
                return "leasing"
            if normalized_channel == "operations":
                return "maintenance"
            if normalized_channel == "hr":
                return "compliance"
            if normalized_channel == "finance":
                task_text = f"{obj.title or ''} {obj.description or ''}".lower()
                if any(term in task_text for term in ("collect", "overdue", "arrears", "delinquent", "late fee", "payment plan")):
                    return "collections"
                return "bookkeeping"
            return normalized_channel

        skill_type = getattr(obj.skill, "skill_type", None) if getattr(obj, "skill", None) else None
        normalized_skill_channel = cls._normalize_task_channel(skill_type)
        if not normalized_skill_channel:
            return None
        mapped_skill = alias_map.get(_normalize_channel_token(normalized_skill_channel))
        if mapped_skill:
            return mapped_skill
        if normalized_skill_channel == "sales":
            return "leasing"
        if normalized_skill_channel == "operations":
            return "maintenance"
        if normalized_skill_channel == "hr":
            return "compliance"
        if normalized_skill_channel == "finance":
            return "bookkeeping"
        return normalized_skill_channel

    skill_name = serializers.CharField(source="skill.name", read_only=True)
    skill_type = serializers.CharField(source="skill.skill_type", read_only=True)
    agent_profile_id = serializers.IntegerField(read_only=True, allow_null=True)
    agent_profile_name = serializers.CharField(source="agent_profile.name", read_only=True, allow_null=True)
    channel = serializers.SerializerMethodField()
    channel_key = serializers.SerializerMethodField()
    task_channel_value = serializers.SerializerMethodField()
    task_channel_code = serializers.SerializerMethodField()
    task_icon_key = serializers.SerializerMethodField()
    metadata = serializers.SerializerMethodField()

    class Meta:
        model = AgentTask
        fields = [
            "id",
            "title",
            "description",
            "priority",
            "status",
            "source",
            "proposed_action",
            "suggested_actions",
            "result",
            "task_channel_value",
            "task_channel_code",
            "channel_key",
            "task_icon_key",
            "metadata",
            "input_prompt",
            "user_input",
            "related_object_type",
            "related_object_id",
            "skill",
            "skill_name",
            "skill_type",
            "agent_profile_id",
            "agent_profile_name",
            "channel",
            "organization",
            "created_by",
            "created_at",
            "updated_at",
            "completed_at",
        ]
        read_only_fields = [
            "id",
            "source",
            "skill",
            "skill_name",
            "skill_type",
            "agent_profile_id",
            "agent_profile_name",
            "channel",
            "task_channel_value",
            "task_channel_code",
            "channel_key",
            "task_icon_key",
            "organization",
            "created_by",
            "created_at",
            "updated_at",
            "completed_at",
        ]

    def get_channel(self, obj):
        channel = self._resolve_task_channel(obj)
        if not channel:
            return None
        return f"{channel}".strip().lower() or None

    def get_channel_key(self, obj):
        return self._resolve_task_channel(obj)

    def get_task_channel_value(self, obj):
        return self._resolve_task_channel(obj)

    def get_task_channel_code(self, obj):
        channel = self._resolve_task_channel(obj)
        if not channel:
            return None
        return self.CHANNEL_VALUE_TO_CODE.get(channel)

    def get_task_icon_key(self, obj):
        return self._resolve_task_channel(obj)

    def get_metadata(self, obj):
        try:
            metadata = obj.metadata
        except Exception:
            return {}
        return metadata if isinstance(metadata, dict) else {}



class AgentTaskSerializerSummary(serializers.ModelSerializer):
    skill_name = serializers.CharField(source="skill.name", read_only=True)
    skill_type = serializers.CharField(source="skill.skill_type", read_only=True)
    agent_profile_id = serializers.IntegerField(read_only=True, allow_null=True)
    agent_profile_name = serializers.CharField(source="agent_profile.name", read_only=True, allow_null=True)
    channel = serializers.SerializerMethodField()
    channel_key = serializers.SerializerMethodField()
    task_channel_value = serializers.SerializerMethodField()
    task_channel_code = serializers.SerializerMethodField()
    task_icon_key = serializers.SerializerMethodField()

    class Meta:
        model = AgentTask
        fields = [
            "id",
            "title",
            "status",
            "priority",
            "source",
            "skill",
            "skill_name",
            "skill_type",
            "agent_profile_id",
            "agent_profile_name",
            "task_channel_value",
            "task_channel_code",
            "channel_key",
            "task_icon_key",
            "channel",
            "created_at",
        ]

    CHANNEL_CODE_TO_VALUE = AgentTaskSerializer.CHANNEL_CODE_TO_VALUE
    CHANNEL_VALUE_TO_CODE = AgentTaskSerializer.CHANNEL_VALUE_TO_CODE
    CHANNEL_ALIASES = AgentTaskSerializer.CHANNEL_ALIASES
    _normalize_task_channel = AgentTaskSerializer._normalize_task_channel
    _resolve_task_channel = AgentTaskSerializer._resolve_task_channel

    def get_channel(self, obj):
        channel = self._resolve_task_channel(obj)
        if not channel:
            return None
        return f"{channel}".strip().lower() or None

    def get_task_channel_value(self, obj):
        return self._resolve_task_channel(obj)

    def get_task_channel_code(self, obj):
        channel = self._resolve_task_channel(obj)
        if not channel:
            return None
        return self.CHANNEL_VALUE_TO_CODE.get(channel)

    def get_task_icon_key(self, obj):
        return self._resolve_task_channel(obj)

    def get_channel_key(self, obj):
        return self._resolve_task_channel(obj)


class AgentTaskBatchActionSerializer(serializers.Serializer):
    ACTION_APPROVE = "approve"
    ACTION_EXECUTE = "execute"
    ACTION_DISMISS = "dismiss"

    ACTION_CHOICES = [
        (ACTION_APPROVE, "Approve"),
        (ACTION_EXECUTE, "Execute"),
        (ACTION_DISMISS, "Dismiss"),
    ]

    task_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False,
    )
    action = serializers.ChoiceField(choices=ACTION_CHOICES)
    reason = serializers.CharField(required=False, allow_blank=True, max_length=500)

    def validate(self, attrs):
        action = (attrs.get("action") or "").strip().lower()
        reason = (attrs.get("reason") or "").strip()
        attrs["action"] = action
        attrs["reason"] = reason
        return attrs


class AgentChatMessageSerializer(serializers.ModelSerializer):
    tasks_created = serializers.PrimaryKeyRelatedField(
        many=True, read_only=True
    )

    class Meta:
        model = AgentChatMessage
        fields = [
            "id",
            "role",
            "content",
            "created_at",
            "tasks_created",
        ]


class AutoPayEnrollmentSerializer(serializers.ModelSerializer):
    tenant_name = serializers.SerializerMethodField(read_only=True)
    tenant_email = serializers.CharField(source="tenant.email", read_only=True)
    unit_name = serializers.SerializerMethodField(read_only=True)
    property_name = serializers.SerializerMethodField(read_only=True)
    amount = serializers.DecimalField(max_digits=10, decimal_places=2)

    class Meta:
        model = AutoPayEnrollment
        fields = [
            "id",
            "tenant",
            "tenant_name",
            "tenant_email",
            "lease",
            "organization",
            "stripe_customer_id",
            "stripe_payment_method_id",
            "payment_method_last4",
            "payment_method_brand",
            "billing_day",
            "amount",
            "is_active",
            "last_charge_date",
            "last_charge_status",
            "next_charge_date",
            "consecutive_failures",
            "created_at",
            "updated_at",
            "unit_name",
            "property_name",
        ]
        read_only_fields = ["tenant", "lease", "organization", "created_at", "updated_at", "unit_name", "property_name"]

    def validate_billing_day(self, value):
        value = int(value)
        if value < 1 or value > 28:
            raise serializers.ValidationError("billing_day must be between 1 and 28")
        return value

    def get_unit_name(self, obj):
        if obj.lease and obj.lease.unit:
            return obj.lease.unit.unit_number
        return None

    def get_property_name(self, obj):
        if obj.lease and obj.lease.unit and obj.lease.unit.property:
            return obj.lease.unit.property.name
        return None

    def get_tenant_name(self, obj):
        if not obj.tenant:
            return None
        full_name = f"{obj.tenant.first_name or ''} {obj.tenant.last_name or ''}".strip()
        return full_name or obj.tenant.email


class MyLeaseSerializer(serializers.ModelSerializer):
    property_name = serializers.SerializerMethodField(read_only=True)
    unit_number = serializers.SerializerMethodField(read_only=True)
    unit_details = serializers.SerializerMethodField(read_only=True)
    days_remaining = serializers.SerializerMethodField(read_only=True)
    status = serializers.SerializerMethodField(read_only=True)
    lease_document_url = serializers.SerializerMethodField(read_only=True)
    landlord_name = serializers.SerializerMethodField(read_only=True)
    landlord_email = serializers.SerializerMethodField(read_only=True)
    landlord_phone = serializers.SerializerMethodField(read_only=True)
    lease_terms = serializers.SerializerMethodField(read_only=True)
    renewal_eligible = serializers.SerializerMethodField(read_only=True)
    signed_at = serializers.SerializerMethodField(read_only=True)
    renewal_new_lease_id = serializers.SerializerMethodField(read_only=True)
    renewal_new_lease_url = serializers.SerializerMethodField(read_only=True)
    renewal_new_lease_document_url = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Lease
        fields = [
            "id",
            "property_name",
            "unit_number",
            "unit_details",
            "start_date",
            "end_date",
            "monthly_rent",
            "security_deposit",
            "status",
            "days_remaining",
            "lease_document_url",
            "landlord_name",
            "landlord_email",
            "landlord_phone",
            "lease_terms",
            "renewal_eligible",
            "renewal_status",
            "renewal_rent",
            "renewal_term_months",
            "renewal_notes",
            "renewal_requested_at",
            "renewal_offered_at",
            "parent_lease",
            "renewal_new_lease_id",
            "renewal_new_lease_url",
            "renewal_new_lease_document_url",
            "signed_at",
        ]

    def get_property_name(self, obj):
        return obj.unit.property.name if obj.unit and obj.unit.property else None

    def get_unit_number(self, obj):
        return obj.unit.unit_number if obj.unit else None

    def get_unit_details(self, obj):
        if not obj.unit:
            return {"bedrooms": None, "bathrooms": None, "sqft": None}
        return {
            "bedrooms": obj.unit.bedrooms,
            "bathrooms": obj.unit.bathrooms,
            "sqft": obj.unit.square_feet,
        }

    def get_days_remaining(self, obj):
        if not obj.end_date:
            return 0
        return max((obj.end_date - date.today()).days, 0)

    def get_status(self, obj):
        return "active" if obj.is_active else "inactive"

    def get_lease_document_url(self, obj):
        if not obj.lease_document_id:
            return None
        return f"/api/leases/{obj.id}/document/download/"

    def get_landlord_name(self, obj):
        organization = obj.organization
        if organization and organization.owner:
            return organization.owner.get_full_name() or organization.owner.username
        return ""

    def get_landlord_email(self, obj):
        organization = obj.organization
        if organization and organization.owner:
            return organization.owner.email
        return ""

    def get_landlord_phone(self, obj):
        organization = obj.organization
        if organization and organization.owner:
            return getattr(organization.owner, "phone", "")
        return ""

    def get_renewal_eligible(self, obj):
        if not obj.end_date:
            return False
        return 0 <= (obj.end_date - date.today()).days <= 90

    def get_lease_terms(self, obj):
        return {
            "pet_policy": "",
            "parking": "",
            "utilities_included": "",
        }

    def get_signed_at(self, obj):
        return obj.tenant_signed_date

    def get_renewal_new_lease_id(self, obj):
        return obj.renewals.order_by("-created_at").values_list("id", flat=True).first()

    def get_renewal_new_lease_url(self, obj):
        renewal = obj.renewals.order_by("-created_at", "-id").first()
        if not renewal:
            return None
        return f"/api/leases/{renewal.id}/"

    def get_renewal_new_lease_document_url(self, obj):
        renewal = obj.renewals.order_by("-created_at", "-id").first()
        if not renewal or not renewal.lease_document_id:
            return None
        return f"/api/leases/{renewal.id}/document/download/"


class PaymentHistorySerializer(serializers.ModelSerializer):
    date = serializers.DateField(source="payment_date")
    payment_method = serializers.SerializerMethodField(read_only=True)
    description = serializers.SerializerMethodField(read_only=True)
    receipt_url = serializers.SerializerMethodField(read_only=True)
    stripe_receipt_url = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Payment
        fields = [
            "id",
            "date",
            "amount",
            "status",
            "payment_method",
            "description",
            "receipt_url",
            "stripe_receipt_url",
        ]

    def get_payment_method(self, obj):
        if obj.notes:
            notes = str(obj.notes)
            if notes.startswith("Auto-Pay"):
                return notes
        method = obj.payment_method or ""
        return method.replace("_", " ").title()

    def get_description(self, obj):
        lease = obj.lease
        if not lease:
            return None
        unit = lease.unit
        unit_name = unit.unit_number if unit else None
        property_name = unit.property.name if unit and unit.property else None
        try:
            month = obj.payment_date.strftime("%B %Y")
        except Exception:
            month = ""
        if property_name and unit_name:
            return f"{month} rent Unit {unit_name}, {property_name}"
        return f"{month} rent"

    def get_receipt_url(self, obj):
        return f"/api/my-payments/{obj.id}/receipt/"

    def get_stripe_receipt_url(self, obj):
        if not obj.stripe_payment_intent_id:
            return None
        return f"https://dashboard.stripe.com/payments/{obj.stripe_payment_intent_id}"


class MyMaintenanceSerializer(serializers.ModelSerializer):
    unit = serializers.CharField(source="unit.unit_number", read_only=True)
    property = serializers.CharField(source="unit.property.name", read_only=True)
    timeline = serializers.ListField(read_only=True)

    class Meta:
        model = MaintenanceRequest
        fields = [
            "id",
            "title",
            "description",
            "category",
            "priority",
            "status",
            "created_at",
            "updated_at",
            "unit",
            "property",
            "timeline",
        ]

    def to_representation(self, instance):
        payload = super().to_representation(instance)
        payload["can_add_comment"] = instance.status not in {"completed", "cancelled"}
        return payload


class MaintenanceCommentSerializer(serializers.Serializer):
    comment = serializers.CharField(max_length=3000, allow_blank=False)


class CustomerSerializer(serializers.ModelSerializer):
    full_name = serializers.ReadOnlyField()
    full_address = serializers.ReadOnlyField()

    class Meta:
        model = Customer
        fields = "__all__"
        read_only_fields = ["organization", "created_at", "updated_at"]


class ReviewSerializer(serializers.ModelSerializer):
    customer_name = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = "__all__"

    def get_customer_name(self, obj):
        if not obj.customer:
            return None
        return obj.customer.full_name


class CampaignSerializer(serializers.ModelSerializer):
    open_rate = serializers.SerializerMethodField()
    click_rate = serializers.SerializerMethodField()

    class Meta:
        model = Campaign
        fields = "__all__"

    def get_open_rate(self, obj):
        if not obj.sent_count:
            return 0
        return round((obj.opened_count / obj.sent_count) * 100, 2)

    def get_click_rate(self, obj):
        if not obj.sent_count:
            return 0
        return round((obj.clicked_count / obj.sent_count) * 100, 2)


class PricebookCategorySerializer(serializers.ModelSerializer):
    item_count = serializers.SerializerMethodField()

    class Meta:
        model = PricebookCategory
        fields = "__all__"
        read_only_fields = ["organization", "created_at"]

    def get_item_count(self, obj):
        return obj.items.filter(is_active=True).count() if hasattr(obj, "items") else 0


class PricebookItemSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True, default="")
    margin = serializers.ReadOnlyField()

    class Meta:
        model = PricebookItem
        fields = "__all__"
        read_only_fields = ["organization", "created_at", "updated_at"]


class EstimateLineSerializer(serializers.ModelSerializer):
    line_total = serializers.ReadOnlyField()
    tax_amount = serializers.ReadOnlyField()
    pricebook_item_name = serializers.CharField(source="pricebook_item.name", read_only=True, default="")

    class Meta:
        model = EstimateLine
        fields = "__all__"


class EstimateSerializer(serializers.ModelSerializer):
    lines = EstimateLineSerializer(many=True, read_only=True)
    customer_name = serializers.CharField(source="customer.full_name", read_only=True, default="")
    line_count = serializers.SerializerMethodField()

    class Meta:
        model = Estimate
        fields = "__all__"
        read_only_fields = [
            "organization",
            "created_at",
            "updated_at",
            "sent_at",
            "viewed_at",
            "approved_at",
            "declined_at",
            "approval_token",
            "converted_job",
        ]

    def get_line_count(self, obj):
        return obj.lines.count() if hasattr(obj, "lines") else 0


class EstimatePublicSerializer(serializers.ModelSerializer):
    lines = EstimateLineSerializer(many=True, read_only=True)
    customer_name = serializers.CharField(source="customer.full_name", read_only=True, default="")

    class Meta:
        model = Estimate
        fields = [
            "id",
            "estimate_number",
            "title",
            "description",
            "status",
            "job_address_line1",
            "job_address_line2",
            "job_city",
            "job_state",
            "job_zip_code",
            "subtotal",
            "tax_amount",
            "discount_amount",
            "total",
            "customer_message",
            "valid_until",
            "lines",
            "customer_name",
            "created_at",
        ]


class ServiceAgreementLineSerializer(serializers.ModelSerializer):
    line_total = serializers.ReadOnlyField()
    tax_amount = serializers.ReadOnlyField()
    pricebook_item_name = serializers.CharField(
        source="pricebook_item.name", read_only=True, default=""
    )

    class Meta:
        model = ServiceAgreementLine
        fields = "__all__"


class ServiceAgreementSerializer(serializers.ModelSerializer):
    lines = ServiceAgreementLineSerializer(many=True, read_only=True)
    customer_name = serializers.CharField(source="customer.full_name", read_only=True, default="")
    line_count = serializers.SerializerMethodField()
    is_active = serializers.ReadOnlyField()

    class Meta:
        model = ServiceAgreement
        fields = "__all__"
        read_only_fields = [
            "organization",
            "created_at",
            "updated_at",
            "approved_at",
            "cancelled_at",
            "approval_token",
        ]

    def get_line_count(self, obj):
        return obj.lines.count() if hasattr(obj, "lines") else 0


class LeaseEscalationRuleSerializer(serializers.ModelSerializer):
    lease = serializers.PrimaryKeyRelatedField(
        read_only=True,
    )
    effective_date = serializers.DateField()
    frequency_months = serializers.IntegerField(min_value=1)
    organization = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = LeaseEscalationRule
        fields = [
            "id",
            "lease",
            "organization",
            "escalation_type",
            "value",
            "effective_date",
            "frequency_months",
            "next_run_date",
            "end_date",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_value(self, value):
        if value is None or value <= Decimal("0.00"):
            raise serializers.ValidationError("value must be greater than 0.")
        return Decimal(value).quantize(Decimal("0.01"))


class LeaseRentHistorySerializer(serializers.ModelSerializer):
    class Meta:
        model = LeaseRentHistory
        fields = [
            "id",
            "lease",
            "organization",
            "previous_rent",
            "new_rent",
            "change_amount",
            "change_reason",
            "effective_date",
            "escalation_rule",
            "applied_by",
            "applied_at",
        ]
        read_only_fields = fields


class WorkflowStepWriteSerializer(serializers.Serializer):
    id = serializers.UUIDField(required=False)
    order = serializers.IntegerField(min_value=1)
    name = serializers.CharField(max_length=200)
    description = serializers.CharField(required=False, allow_blank=True, default="")
    skill_key = serializers.CharField(required=False, allow_blank=True, default="")
    step_type = serializers.ChoiceField(choices=WorkflowStep.STEP_TYPE_CHOICES, default=WorkflowStep.TYPE_ACTION)
    parameters = serializers.JSONField(required=False, default=dict)
    condition = serializers.JSONField(required=False, default=dict)
    delay_hours = serializers.IntegerField(required=False, min_value=0, default=0)
    delay_minutes = serializers.IntegerField(required=False, min_value=0, default=0)
    on_failure = serializers.ChoiceField(choices=WorkflowStep.ON_FAILURE_CHOICES, default=WorkflowStep.ON_FAILURE_NOTIFY)
    requires_approval = serializers.BooleanField(required=False, default=False)
    canvas_x = serializers.FloatField(required=False, default=0)
    canvas_y = serializers.FloatField(required=False, default=0)


class WorkflowStepSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkflowStep
        fields = [
            "id",
            "order",
            "name",
            "description",
            "skill_key",
            "step_type",
            "parameters",
            "condition",
            "delay_hours",
            "delay_minutes",
            "on_failure",
            "requires_approval",
            "canvas_x",
            "canvas_y",
            "is_active",
        ]
        read_only_fields = ["id", "is_active"]


class WorkflowSerializer(serializers.ModelSerializer):
    steps = WorkflowStepWriteSerializer(many=True, required=False, write_only=True)
    connected_step_count = serializers.SerializerMethodField(read_only=True)
    is_runnable = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = Workflow
        fields = [
            "id",
            "name",
            "description",
            "channel",
            "workflow_type",
            "trigger_type",
            "trigger_event_type",
            "is_active",
            "canvas_edges",
            "canvas_viewport",
            "canvas_orphans",
            "steps",
            "connected_step_count",
            "is_runnable",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "workflow_type",
            "connected_step_count",
            "is_runnable",
            "created_at",
            "updated_at",
        ]

    def to_representation(self, instance):
        payload = super().to_representation(instance)
        active_steps = instance.steps.filter(is_active=True).order_by("order")
        payload["steps"] = WorkflowStepSerializer(active_steps, many=True).data
        return payload

    def get_connected_step_count(self, obj):
        return obj.steps.filter(is_active=True).count()

    def get_is_runnable(self, obj):
        return bool(obj.is_active and obj.steps.filter(is_active=True).exists())

    def validate(self, attrs):
        steps = attrs.get("steps")
        canvas_orphans = attrs.get("canvas_orphans")
        if canvas_orphans is None and self.instance is not None:
            canvas_orphans = self.instance.canvas_orphans

        if self.instance is None and steps is None and not canvas_orphans:
            raise serializers.ValidationError(
                {"steps": "Workflow must include at least one connected step or orphan draft step."}
            )

        if steps is not None:
            self._validate_steps_payload(steps)
            if not steps and not canvas_orphans:
                raise serializers.ValidationError(
                    {"steps": "Workflow must include at least one connected step or orphan draft step."}
                )

        return attrs

    def _validate_steps_payload(self, steps_payload):
        submitted_orders = set()
        submitted_ids = set()

        for step in steps_payload:
            order = step.get("order")
            if order is None or int(order) <= 0:
                raise serializers.ValidationError({"steps": "Step order must be a positive integer."})
            if order in submitted_orders:
                raise serializers.ValidationError({"steps": f"Duplicate step order '{order}' is not allowed."})
            submitted_orders.add(order)

            step_id = step.get("id")
            if step_id:
                step_id_text = str(step_id)
                if step_id_text in submitted_ids:
                    raise serializers.ValidationError({"steps": f"Duplicate step id '{step_id_text}' is not allowed."})
                submitted_ids.add(step_id_text)

        if self.instance is not None and submitted_ids:
            existing_ids = {
                str(value)
                for value in self.instance.steps.filter(id__in=list(submitted_ids)).values_list("id", flat=True)
            }
            foreign_ids = sorted(submitted_ids - existing_ids)
            if foreign_ids:
                raise serializers.ValidationError(
                    {"steps": f"Step ids not found on this workflow: {', '.join(foreign_ids)}"}
                )

        for step in steps_payload:
            condition = step.get("condition")
            if not isinstance(condition, dict):
                continue
            for branch_key in ("on_true", "on_false"):
                branch_target = condition.get(branch_key)
                if branch_target in (None, ""):
                    continue
                try:
                    branch_order = int(branch_target)
                except (TypeError, ValueError):
                    raise serializers.ValidationError(
                        {"steps": f"Condition target '{branch_key}' must be a valid step order integer."}
                    )
                if branch_order <= 0:
                    raise serializers.ValidationError({"steps": f"Condition target '{branch_key}' must be positive."})
                if branch_order not in submitted_orders:
                    raise serializers.ValidationError(
                        {"steps": f"Condition target '{branch_key}' points to missing step order {branch_order}."}
                    )

    @staticmethod
    def _copy_step_payload(step_payload):
        return {
            "order": step_payload["order"],
            "name": step_payload.get("name", ""),
            "description": step_payload.get("description", ""),
            "skill_key": step_payload.get("skill_key", ""),
            "step_type": step_payload.get("step_type", WorkflowStep.TYPE_ACTION),
            "parameters": step_payload.get("parameters", {}),
            "condition": step_payload.get("condition", {}),
            "delay_hours": step_payload.get("delay_hours", 0),
            "delay_minutes": step_payload.get("delay_minutes", 0),
            "on_failure": step_payload.get("on_failure", WorkflowStep.ON_FAILURE_NOTIFY),
            "requires_approval": step_payload.get("requires_approval", False),
            "canvas_x": step_payload.get("canvas_x", 0),
            "canvas_y": step_payload.get("canvas_y", 0),
        }

    @transaction.atomic
    def create(self, validated_data):
        submitted_steps = validated_data.pop("steps", [])
        request = self.context.get("request")
        organization = self.context.get("organization")
        if organization is None and request is not None:
            organization = resolve_request_organization(request)
        if organization is None:
            raise serializers.ValidationError({"detail": "Unable to resolve organization for workflow creation."})

        workflow = Workflow.objects.create(
            organization=organization,
            created_by=getattr(request, "user", None),
            **validated_data,
        )

        if submitted_steps:
            self._save_steps(workflow, submitted_steps)
        return workflow

    @transaction.atomic
    def update(self, instance, validated_data):
        submitted_steps = validated_data.pop("steps", None)

        workflow = Workflow.objects.select_for_update().get(id=instance.id, organization=instance.organization)
        for attr, value in validated_data.items():
            setattr(workflow, attr, value)
        workflow.save()

        if submitted_steps is not None:
            self._save_steps(workflow, submitted_steps)

        return workflow

    def _save_steps(self, workflow, submitted_steps):
        existing_steps_qs = WorkflowStep.objects.select_for_update().filter(workflow=workflow)
        existing_steps = list(existing_steps_qs.order_by("order", "id"))
        existing_by_id = {str(step.id): step for step in existing_steps}

        upserts = []
        submitted_existing_ids = set()
        for step_payload in submitted_steps:
            copied = self._copy_step_payload(step_payload)
            step_id = step_payload.get("id")
            if step_id:
                step_id_text = str(step_id)
                submitted_existing_ids.add(step_id_text)
                upserts.append((existing_by_id[step_id_text], copied))
            else:
                upserts.append((None, copied))

        omitted_active_steps = [
            step for step in existing_steps if step.is_active and str(step.id) not in submitted_existing_ids
        ]
        if omitted_active_steps:
            current_min = existing_steps_qs.aggregate(min_order=Min("order")).get("min_order")
            current_min = 0 if current_min is None else current_min
            baseline = min(current_min, 0)
            for index, step in enumerate(omitted_active_steps):
                step.order = baseline - 1 - index
                step.is_active = False
                step.save(update_fields=["order", "is_active"])

        for existing_step, payload in upserts:
            if existing_step is not None:
                for field, value in payload.items():
                    setattr(existing_step, field, value)
                existing_step.is_active = True
                existing_step.save()
                continue

            WorkflowStep.objects.create(
                workflow=workflow,
                is_active=True,
                **payload,
            )


class StepRunSerializer(serializers.ModelSerializer):
    step_name = serializers.CharField(source="workflow_step.name", read_only=True)
    step_order = serializers.IntegerField(source="workflow_step.order", read_only=True)

    class Meta:
        model = StepRun
        fields = [
            "id",
            "workflow_step",
            "step_name",
            "step_order",
            "status",
            "input_data",
            "output_data",
            "error_message",
            "retry_attempted",
            "started_at",
            "completed_at",
            "resume_at",
            "approval_task",
            "approved_by",
            "approved_at",
        ]


class WorkflowRunListSerializer(serializers.ModelSerializer):
    workflow_name = serializers.CharField(source="workflow.name", read_only=True)

    class Meta:
        model = WorkflowRun
        fields = [
            "id",
            "workflow",
            "workflow_name",
            "organization",
            "status",
            "triggered_by",
            "current_step_order",
            "started_at",
            "completed_at",
        ]


class WorkflowRunDetailSerializer(serializers.ModelSerializer):
    workflow_name = serializers.CharField(source="workflow.name", read_only=True)
    step_runs = StepRunSerializer(many=True, read_only=True)

    class Meta:
        model = WorkflowRun
        fields = [
            "id",
            "workflow",
            "workflow_name",
            "organization",
            "status",
            "input_data",
            "triggered_by",
            "current_step_order",
            "trigger_event",
            "started_at",
            "completed_at",
            "initiated_by",
            "step_runs",
        ]
