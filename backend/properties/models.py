from django.conf import settings
from django.contrib.auth.models import User
from datetime import date
from decimal import Decimal
from django.db import models
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db.models import Q, Sum
from django.template.defaultfilters import slugify
from django.utils import timezone
from django.utils.timezone import now
from builtins import property as builtin_property
import uuid
import hashlib


class Organization(models.Model):
    PLAN_BASIC = "basic"
    PLAN_PRO = "pro"
    PLAN_ENTERPRISE = "enterprise"
    # Backward compatibility alias for older references.
    PLAN_FREE = PLAN_BASIC
    PLAN_CHOICES = [
        (PLAN_BASIC, "Basic"),
        (PLAN_PRO, "Pro"),
        (PLAN_ENTERPRISE, "Enterprise"),
    ]
    INTERVAL_MONTHLY = "monthly"
    INTERVAL_YEARLY = "yearly"
    PLAN_INTERVAL_CHOICES = [
        (INTERVAL_MONTHLY, "Monthly"),
        (INTERVAL_YEARLY, "Yearly"),
    ]
    VERTICAL_PM = "property_management"
    VERTICAL_FS = "field_services"
    VERTICAL_POS = "point_of_sale"
    VERTICAL_NP = "nonprofit"
    VERTICAL_CHOICES = [
        (VERTICAL_PM, "Property Management"),
        (VERTICAL_FS, "Service Pro"),
        (VERTICAL_POS, "Point of Sale"),
        (VERTICAL_NP, "Nonprofit"),
    ]

    name = models.CharField(max_length=255)
    slug = models.SlugField(unique=True)
    owner = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="owned_organizations"
    )
    plan = models.CharField(max_length=10, choices=PLAN_CHOICES, default=PLAN_BASIC)
    max_units = models.IntegerField(default=10)
    is_active = models.BooleanField(default=True)
    stripe_connect_account_id = models.CharField(max_length=255, blank=True)
    stripe_connect_onboarding_complete = models.BooleanField(default=False)
    stripe_customer_id = models.CharField(max_length=255, blank=True)
    stripe_subscription_id = models.CharField(max_length=255, blank=True)
    stripe_subscription_status = models.CharField(max_length=50, blank=True)
    stripe_payment_method_id = models.CharField(max_length=255, blank=True)
    stripe_payment_method_last4 = models.CharField(max_length=4, blank=True)
    stripe_payment_method_brand = models.CharField(max_length=50, blank=True)
    plan_interval = models.CharField(
        max_length=20,
        choices=PLAN_INTERVAL_CHOICES,
        default=INTERVAL_MONTHLY,
    )
    ai_token_budget = models.IntegerField(
        default=0,
        help_text=(
            "Monthly AI token budget. 0 = unlimited (Basic), "
            "500000 (Pro), 2000000 (Enterprise)"
        ),
    )
    ai_tokens_used = models.IntegerField(
        default=0,
        help_text="AI tokens consumed this billing period",
    )
    ai_token_reset_date = models.DateField(null=True, blank=True)
    max_staff_users = models.IntegerField(
        default=3,
        help_text="Max non-tenant users. 3 (Basic), unlimited (Pro/Enterprise)",
    )
    absorb_payment_fees = models.BooleanField(
        default=False,
        help_text="If True, landlord pays processing fees. If False, tenant pays convenience fee.",
    )
    convenience_fee_percentage = models.DecimalField(
        max_digits=4,
        decimal_places=2,
        default=2.90,
        help_text="Convenience fee % charged to tenant if not absorbed",
    )
    convenience_fee_flat = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=0.30,
        help_text="Flat convenience fee charged to tenant if not absorbed",
    )
    vertical = models.CharField(
        max_length=30,
        choices=VERTICAL_CHOICES,
        default=VERTICAL_PM,
    )
    screening_fee_amount = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=35.00,
        help_text="Amount charged per tenant screening",
    )
    onboarding_completed = models.BooleanField(default=False)
    property_count_range = models.CharField(max_length=20, blank=True)
    property_types = models.JSONField(
        default=list,
        blank=True,
        help_text="List of property types managed, e.g. ['multifamily', 'single_family']",
    )
    default_from_name = models.CharField(max_length=120, default="Onyx PM", blank=True)
    default_from_email = models.EmailField(blank=True, null=True)
    default_reply_to_email = models.EmailField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} ({self.slug})"

    def save(self, *args, **kwargs):
        if not self.slug:
            base_slug = slugify(self.name) or "organization"
            slug_candidate = base_slug
            idx = 2
            while Organization.objects.filter(slug=slug_candidate).exclude(pk=self.pk).exists():
                slug_candidate = f"{base_slug}-{idx}"
                idx += 1
            self.slug = slug_candidate
        super().save(*args, **kwargs)

    def staff_user_count(self):
        return (
            UserProfile.objects.filter(organization=self)
            .exclude(role=UserProfile.ROLE_TENANT)
            .exclude(role=UserProfile.ROLE_VENDOR)
            .exclude(user__vendor_profile__isnull=False)
            .count()
        )


class Property(models.Model):
    PROPERTY_TYPE_RESIDENTIAL = "residential"
    PROPERTY_TYPE_COMMERCIAL = "commercial"
    PROPERTY_TYPE_SINGLE_FAMILY = "single_family"
    PROPERTY_TYPE_MULTIFAMILY = "multifamily"
    PROPERTY_TYPE_MIXED_USE = "mixed_use"
    PROPERTY_TYPE_INDUSTRIAL = "industrial"
    PROPERTY_TYPE_SELF_STORAGE = "self_storage"
    PROPERTY_TYPE_SHORT_TERM_RENTAL = "short_term_rental"
    PROPERTY_TYPE_HOA_CONDO = "hoa_condo"
    PROPERTY_TYPE_CHOICES = [
        (PROPERTY_TYPE_SINGLE_FAMILY, "Single Family"),
        (PROPERTY_TYPE_MULTIFAMILY, "Multifamily"),
        (PROPERTY_TYPE_COMMERCIAL, "Commercial"),
        (PROPERTY_TYPE_MIXED_USE, "Mixed Use"),
        (PROPERTY_TYPE_INDUSTRIAL, "Industrial"),
        (PROPERTY_TYPE_SELF_STORAGE, "Self Storage"),
        (PROPERTY_TYPE_SHORT_TERM_RENTAL, "Short-Term Rental"),
        (PROPERTY_TYPE_HOA_CONDO, "HOA/Condo"),
    ]

    OWNER_ENTITY_TYPE_INDIVIDUAL = "individual"
    OWNER_ENTITY_TYPE_LLC = "llc"
    OWNER_ENTITY_TYPE_TRUST = "trust"
    OWNER_ENTITY_TYPE_CORPORATION = "corporation"
    OWNER_ENTITY_TYPE_PARTNERSHIP = "partnership"
    OWNER_ENTITY_TYPE_CHOICES = [
        (OWNER_ENTITY_TYPE_INDIVIDUAL, "Individual"),
        (OWNER_ENTITY_TYPE_LLC, "LLC"),
        (OWNER_ENTITY_TYPE_TRUST, "Trust"),
        (OWNER_ENTITY_TYPE_CORPORATION, "Corporation"),
        (OWNER_ENTITY_TYPE_PARTNERSHIP, "Partnership"),
    ]

    name = models.CharField(max_length=255)
    address_line1 = models.CharField(max_length=255)
    address_line2 = models.CharField(max_length=255, blank=True)
    city = models.CharField(max_length=100)
    state = models.CharField(max_length=100)
    zip_code = models.CharField(max_length=20)
    property_type = models.CharField(max_length=20, choices=PROPERTY_TYPE_CHOICES)
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="properties",
        null=True,
        blank=True,
    )
    description = models.TextField(blank=True)
    year_built = models.PositiveIntegerField(null=True, blank=True)
    lot_size_sqft = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text="Lot size in square feet",
    )
    total_building_sqft = models.PositiveIntegerField(null=True, blank=True)
    stories = models.PositiveIntegerField(null=True, blank=True)
    parking_spaces = models.PositiveIntegerField(null=True, blank=True)
    amenities = models.JSONField(default=list, blank=True, help_text="List of amenity strings")
    owner_name = models.CharField(max_length=255, blank=True, default="")
    owner_entity_type = models.CharField(
        max_length=50,
        blank=True,
        default="",
        choices=OWNER_ENTITY_TYPE_CHOICES,
    )
    owner_email = models.EmailField(blank=True, default="")
    owner_phone = models.CharField(max_length=30, blank=True, default="")
    management_fee_pct = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Management fee as a percentage of collected rent",
    )
    management_start_date = models.DateField(null=True, blank=True)
    management_end_date = models.DateField(null=True, blank=True)
    insurance_provider = models.CharField(max_length=255, blank=True, default="")
    insurance_policy_number = models.CharField(max_length=100, blank=True, default="")
    insurance_expiration = models.DateField(null=True, blank=True)
    insurance_coverage_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
    )
    insurance_annual_premium = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
    )
    tax_parcel_number = models.CharField(max_length=100, blank=True, default="")
    tax_assessed_value = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
    )
    tax_annual_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
    )
    utilities_config = models.JSONField(
        default=dict,
        blank=True,
        help_text='e.g. {"water": "landlord", "electric": "tenant", "gas": "tenant", "trash": "landlord", "internet": "tenant"}',
    )
    internal_notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "Properties"

    def __str__(self):
        return f"{self.name} ({self.city}, {self.state})"


class PropertyPhoto(models.Model):
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="property_photos",
    )
    property = models.ForeignKey(
        Property,
        on_delete=models.CASCADE,
        related_name="photos",
    )
    image = models.ImageField(upload_to="property_photos/%Y/%m/")
    caption = models.CharField(max_length=200, blank=True)
    sort_order = models.IntegerField(default=0)
    is_primary = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-is_primary", "sort_order", "created_at"]

    def __str__(self):
        return f"Photo for {self.property.name} - {self.image.name}"


class Unit(models.Model):
    property = models.ForeignKey(
        Property, on_delete=models.CASCADE, related_name="units"
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="units",
        null=True,
        blank=True,
    )
    unit_number = models.CharField(max_length=50)
    bedrooms = models.IntegerField()
    bathrooms = models.DecimalField(max_digits=3, decimal_places=1)
    square_feet = models.IntegerField()
    rent_amount = models.DecimalField(max_digits=10, decimal_places=2)
    is_available = models.BooleanField(default=True)
    is_listed = models.BooleanField(default=False)
    listing_title = models.CharField(max_length=200, blank=True)
    listing_description = models.TextField(blank=True)
    listing_photos = models.JSONField(default=list, blank=True)
    listing_amenities = models.JSONField(default=list, blank=True)
    listing_available_date = models.DateField(null=True, blank=True)
    listing_lease_term = models.CharField(max_length=50, blank=True)
    listing_deposit = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    listing_slug = models.SlugField(max_length=255, unique=True, null=True, blank=True)
    listing_contact_email = models.EmailField(blank=True)
    listing_contact_phone = models.CharField(max_length=20, blank=True)
    pet_policy = models.CharField(max_length=100, blank=True)
    amenities = models.JSONField(default=list, blank=True)
    available_date = models.DateField(null=True, blank=True)
    virtual_tour_url = models.URLField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def save(self, *args, **kwargs):
        if self.is_listed and not self.listing_slug:
            property_slug = slugify(self.property.name) if self.property else "unit"
            unit_slug = slugify(self.unit_number)
            base_slug = f"{property_slug}-{unit_slug}" if unit_slug else property_slug
            if not base_slug:
                base_slug = "unit-listing"
            while True:
                suffix = uuid.uuid4().hex[:6]
                candidate = f"{base_slug}-{suffix}"
                exists = Unit.objects.filter(
                    listing_slug=candidate
                ).exclude(pk=self.pk).exists()
                if not exists:
                    self.listing_slug = candidate
                    break

        if not self.is_listed:
            self.listing_slug = self.listing_slug or None
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.property.name} - Unit {self.unit_number}"


class ListingSyndication(models.Model):
    PLATFORM_ZILLOW = "zillow"
    PLATFORM_APARTMENTS = "apartments_com"
    PLATFORM_REALTOR = "realtor_com"
    PLATFORM_ZUMPER = "zumper"
    PLATFORM_FACEBOOK = "facebook"
    PLATFORM_CRAIGSLIST = "craigslist"
    PLATFORM_CHOICES = [
        (PLATFORM_ZILLOW, "Zillow"),
        (PLATFORM_APARTMENTS, "Apartments.com"),
        (PLATFORM_REALTOR, "Realtor.com"),
        (PLATFORM_ZUMPER, "Zumper"),
        (PLATFORM_FACEBOOK, "Facebook Marketplace"),
        (PLATFORM_CRAIGSLIST, "Craigslist"),
    ]

    STATUS_DRAFT = "draft"
    STATUS_ACTIVE = "active"
    STATUS_PENDING = "pending"
    STATUS_ERROR = "error"
    STATUS_PAUSED = "paused"
    STATUS_EXPIRED = "expired"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_ACTIVE, "Active"),
        (STATUS_PENDING, "Pending"),
        (STATUS_ERROR, "Error"),
        (STATUS_PAUSED, "Paused"),
        (STATUS_EXPIRED, "Expired"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="listing_syndications",
    )
    unit = models.ForeignKey(
        Unit,
        on_delete=models.CASCADE,
        related_name="syndications",
    )
    platform = models.CharField(max_length=30, choices=PLATFORM_CHOICES)
    is_active = models.BooleanField(default=False)
    status = models.CharField(
        max_length=20,
        default=STATUS_DRAFT,
        choices=STATUS_CHOICES,
    )
    external_listing_id = models.CharField(max_length=200, blank=True)
    external_url = models.URLField(blank=True)
    last_synced = models.DateTimeField(null=True, blank=True)
    auto_sync = models.BooleanField(default=True)
    error_message = models.TextField(blank=True)
    views = models.IntegerField(default=0)
    inquiries = models.IntegerField(default=0)
    applications = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        unique_together = ["unit", "platform"]

    def __str__(self):
        return f"{self.unit} -> {self.get_platform_display()} ({self.status})"


class ListingPhoto(models.Model):
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="listing_photos",
    )
    unit = models.ForeignKey(
        Unit,
        on_delete=models.CASCADE,
        related_name="uploaded_photos",
    )
    image = models.ImageField(upload_to="listing_photos/%Y/%m/")
    caption = models.CharField(max_length=200, blank=True)
    sort_order = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["sort_order", "created_at"]

    def __str__(self):
        return f"Photo for Unit {self.unit_id} - {self.image.name}"


class Tenant(models.Model):
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    email = models.EmailField()
    phone = models.CharField(max_length=30)
    date_of_birth = models.DateField(blank=True, null=True)
    stripe_customer_id = models.CharField(max_length=200, blank=True)
    stripe_payment_method_id = models.CharField(max_length=200, blank=True)
    auto_pay_enabled = models.BooleanField(default=False)
    auto_pay_day = models.IntegerField(default=1)
    auto_pay_enrolled_at = models.DateTimeField(null=True, blank=True)
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="tenants",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        unique_together = ["organization", "email"]

    def __str__(self):
        return f"{self.first_name} {self.last_name}"


class Lease(models.Model):
    SIGNATURE_DRAFT = "draft"
    SIGNATURE_SENT = "sent"
    SIGNATURE_VIEWED = "viewed"
    SIGNATURE_TENANT_SIGNED = "tenant_signed"
    SIGNATURE_SIGNED = "signed"
    SIGNATURE_DECLINED = "declined"
    SIGNATURE_STATUS_CHOICES = [
        (SIGNATURE_DRAFT, "Draft"),
        (SIGNATURE_SENT, "Sent"),
        (SIGNATURE_VIEWED, "Viewed"),
        (SIGNATURE_TENANT_SIGNED, "Tenant Signed"),
        (SIGNATURE_SIGNED, "Signed"),
        (SIGNATURE_DECLINED, "Declined"),
    ]
    RENEWAL_NONE = "none"
    RENEWAL_ELIGIBLE = "eligible"
    RENEWAL_REQUESTED = "requested"
    RENEWAL_OFFERED = "offered"
    RENEWAL_ACCEPTED = "accepted"
    RENEWAL_DECLINED = "declined"
    RENEWAL_RENEWED = "renewed"
    RENEWAL_STATUS_CHOICES = [
        (RENEWAL_NONE, "No Renewal"),
        (RENEWAL_ELIGIBLE, "Eligible"),
        (RENEWAL_REQUESTED, "Requested by Tenant"),
        (RENEWAL_OFFERED, "Offer Sent"),
        (RENEWAL_ACCEPTED, "Accepted"),
        (RENEWAL_DECLINED, "Declined"),
        (RENEWAL_RENEWED, "Renewed"),
    ]
    unit = models.ForeignKey(Unit, on_delete=models.CASCADE, related_name="leases")
    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="leases")
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="leases",
        null=True,
        blank=True,
    )
    application = models.ForeignKey(
        "RentalApplication",
        on_delete=models.SET_NULL,
        related_name="leases",
        null=True,
        blank=True,
    )
    lease_document = models.ForeignKey(
        "Document",
        on_delete=models.SET_NULL,
        related_name="leases",
        null=True,
        blank=True,
    )
    start_date = models.DateField()
    end_date = models.DateField()
    monthly_rent = models.DecimalField(max_digits=10, decimal_places=2)
    security_deposit = models.DecimalField(max_digits=10, decimal_places=2)
    signature_status = models.CharField(
        max_length=20,
        choices=SIGNATURE_STATUS_CHOICES,
        default=SIGNATURE_DRAFT,
    )
    tenant_signature = models.CharField(max_length=255, blank=True)
    tenant_signed_date = models.DateTimeField(null=True, blank=True)
    landlord_signature = models.CharField(max_length=255, blank=True)
    landlord_signed_date = models.DateTimeField(null=True, blank=True)
    signing_token = models.CharField(max_length=64, unique=True, null=True, blank=True)
    renewal_status = models.CharField(
        max_length=20,
        choices=RENEWAL_STATUS_CHOICES,
        default=RENEWAL_NONE,
    )
    renewal_rent = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    renewal_term_months = models.IntegerField(null=True, blank=True)
    renewal_notes = models.TextField(blank=True)
    renewal_requested_at = models.DateTimeField(null=True, blank=True)
    renewal_offered_at = models.DateTimeField(null=True, blank=True)
    parent_lease = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="renewals",
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Lease for {self.tenant} - Unit {self.unit.unit_number}"


class Payment(models.Model):
    PAYMENT_METHOD_BANK_TRANSFER = "bank_transfer"
    PAYMENT_METHOD_CREDIT_CARD = "credit_card"
    PAYMENT_METHOD_CHECK = "check"
    PAYMENT_METHOD_CASH = "cash"
    PAYMENT_METHOD_OTHER = "other"
    PAYMENT_METHOD_CHOICES = [
        (PAYMENT_METHOD_BANK_TRANSFER, "Bank Transfer"),
        (PAYMENT_METHOD_CREDIT_CARD, "Credit Card"),
        (PAYMENT_METHOD_CHECK, "Check"),
        (PAYMENT_METHOD_CASH, "Cash"),
        (PAYMENT_METHOD_OTHER, "Other"),
    ]

    STATUS_PENDING = "pending"
    STATUS_COMPLETED = "completed"
    STATUS_FAILED = "failed"
    STATUS_REFUNDED = "refunded"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_FAILED, "Failed"),
        (STATUS_REFUNDED, "Refunded"),
    ]

    lease = models.ForeignKey(Lease, on_delete=models.CASCADE, related_name="payments")
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="payments",
        null=True,
        blank=True,
    )
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    payment_date = models.DateField()
    payment_method = models.CharField(max_length=20, choices=PAYMENT_METHOD_CHOICES)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES)
    stripe_payment_intent_id = models.CharField(max_length=255, null=True, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Payment {self.amount} for Lease #{self.lease_id}"


class AutoPayEnrollment(models.Model):
    tenant = models.OneToOneField(
        Tenant, on_delete=models.CASCADE, related_name="autopay"
    )
    lease = models.ForeignKey(
        Lease, on_delete=models.CASCADE, related_name="autopay_enrollments"
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="autopay_enrollments",
        null=True,
        blank=True,
    )

    # Stripe
    stripe_customer_id = models.CharField(max_length=255, blank=True)
    stripe_payment_method_id = models.CharField(max_length=255, blank=True)
    payment_method_last4 = models.CharField(max_length=4, blank=True)
    payment_method_brand = models.CharField(max_length=50, blank=True)

    # Schedule
    billing_day = models.IntegerField(default=1)
    amount = models.DecimalField(max_digits=10, decimal_places=2, default=0)

    # Status
    is_active = models.BooleanField(default=True)

    # Tracking
    last_charge_date = models.DateField(null=True, blank=True)
    last_charge_status = models.CharField(max_length=50, blank=True)
    next_charge_date = models.DateField(null=True, blank=True)
    consecutive_failures = models.IntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def clean(self):
        if not (1 <= self.billing_day <= 28):
            raise ValidationError("billing_day must be between 1 and 28.")

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)

    def __str__(self):
        return f"AutoPay: {self.tenant} - ${self.amount}/mo on day {self.billing_day}"


class MaintenanceRequest(models.Model):
    PRIORITY_LOW = "low"
    PRIORITY_MEDIUM = "medium"
    PRIORITY_HIGH = "high"
    PRIORITY_EMERGENCY = "emergency"
    PRIORITY_CHOICES = [
        (PRIORITY_LOW, "Low"),
        (PRIORITY_MEDIUM, "Medium"),
        (PRIORITY_HIGH, "High"),
        (PRIORITY_EMERGENCY, "Emergency"),
    ]

    STATUS_SUBMITTED = "submitted"
    STATUS_ACKNOWLEDGED = "acknowledged"
    STATUS_IN_PROGRESS = "in_progress"
    STATUS_COMPLETED = "completed"
    STATUS_CANCELLED = "cancelled"
    STATUS_CHOICES = [
        (STATUS_SUBMITTED, "Submitted"),
        (STATUS_ACKNOWLEDGED, "Acknowledged"),
        (STATUS_IN_PROGRESS, "In Progress"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_CANCELLED, "Cancelled"),
    ]

    CATEGORY_GENERAL = "general"
    CATEGORY_PLUMBING = "plumbing"
    CATEGORY_ELECTRICAL = "electrical"
    CATEGORY_HVAC = "hvac"
    CATEGORY_CLEANING = "cleaning"
    CATEGORY_OTHER = "other"
    CATEGORY_CHOICES = [
        (CATEGORY_GENERAL, "General"),
        (CATEGORY_PLUMBING, "Plumbing"),
        (CATEGORY_ELECTRICAL, "Electrical"),
        (CATEGORY_HVAC, "HVAC"),
        (CATEGORY_CLEANING, "Cleaning"),
        (CATEGORY_OTHER, "Other"),
    ]

    unit = models.ForeignKey(
        Unit, on_delete=models.CASCADE, related_name="maintenance_requests"
    )
    category = models.CharField(max_length=20, choices=CATEGORY_CHOICES, default=CATEGORY_GENERAL)
    tenant = models.ForeignKey(
        Tenant, on_delete=models.CASCADE, related_name="maintenance_requests"
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="maintenance_requests",
        null=True,
        blank=True,
    )
    title = models.CharField(max_length=255)
    description = models.TextField()
    priority = models.CharField(max_length=20, choices=PRIORITY_CHOICES)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES)
    assigned_vendor = models.ForeignKey(
        "Vendor",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_maintenance_requests",
    )
    estimated_cost = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    actual_cost = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    scheduled_date = models.DateField(null=True, blank=True)
    completed_date = models.DateField(null=True, blank=True)
    timeline = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} ({self.status})"


class UserProfile(models.Model):
    ROLE_ADMIN = "admin"
    ROLE_MANAGER = "manager"
    ROLE_ACCOUNTANT = "accountant"
    ROLE_MAINTENANCE = "maintenance"
    ROLE_READONLY = "readonly"
    ROLE_TENANT = "tenant"
    ROLE_VENDOR = "vendor"
    # Backward-compatibility aliases for legacy rows and checks.
    ROLE_OWNER = "owner"
    ROLE_STAFF = "staff"
    ROLE_LANDLORD = ROLE_ADMIN
    ROLE_CHOICES = [
        (ROLE_ADMIN, "Admin"),
        (ROLE_MANAGER, "Manager"),
        (ROLE_ACCOUNTANT, "Accountant"),
        (ROLE_MAINTENANCE, "Maintenance"),
        (ROLE_READONLY, "Read Only"),
        (ROLE_TENANT, "Tenant"),
        (ROLE_VENDOR, "Vendor"),
    ]

    user = models.OneToOneField(
        User, on_delete=models.CASCADE, related_name="profile"
    )
    role = models.CharField(
        max_length=20, choices=ROLE_CHOICES, default=ROLE_ADMIN
    )
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="user_profile",
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="members",
    )
    email_verified = models.BooleanField(default=False)
    email_verification_token = models.CharField(max_length=255, blank=True)
    email_verification_sent_at = models.DateTimeField(null=True, blank=True)
    is_org_admin = models.BooleanField(default=False)
    phone = models.CharField(max_length=20, blank=True)
    referral_source = models.CharField(max_length=50, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.user.username} ({self.role})"


class OrganizationInvitation(models.Model):
    STATUS_PENDING = "pending"
    STATUS_ACCEPTED = "accepted"
    STATUS_REVOKED = "revoked"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_ACCEPTED, "Accepted"),
        (STATUS_REVOKED, "Revoked"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="invitations"
    )
    email = models.EmailField()
    role = models.CharField(
        max_length=20,
        choices=UserProfile.ROLE_CHOICES,
        default=UserProfile.ROLE_TENANT,
    )
    invited_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        related_name="organization_invitations",
    )
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="organization_invitations",
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "email", "status"],
                condition=Q(status="pending"),
                name="uniq_pending_org_invitation",
            )
        ]

    def __str__(self):
        return f"{self.email} -> {self.organization.slug} ({self.status})"


class Notification(models.Model):
    TYPE_RENT_DUE = "rent_due"
    TYPE_RENT_OVERDUE = "rent_overdue"
    TYPE_LEASE_EXPIRING = "lease_expiring"
    TYPE_MAINTENANCE_UPDATE = "maintenance_update"
    TYPE_GENERAL = "general"
    TYPE_CHOICES = [
        (TYPE_RENT_DUE, "Rent Due"),
        (TYPE_RENT_OVERDUE, "Rent Overdue"),
        (TYPE_LEASE_EXPIRING, "Lease Expiring"),
        (TYPE_MAINTENANCE_UPDATE, "Maintenance Update"),
        (TYPE_GENERAL, "General"),
    ]

    recipient = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="notifications"
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="notifications",
        null=True,
        blank=True,
    )
    title = models.CharField(max_length=255)
    message = models.TextField()
    notification_type = models.CharField(max_length=30, choices=TYPE_CHOICES)
    is_read = models.BooleanField(default=False)
    link = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} -> {self.recipient.username}"


class Message(models.Model):
    sender = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="sent_messages"
    )
    recipient = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="received_messages", null=True, blank=True
    )
    recipient_tenant = models.ForeignKey(
        Tenant,
        on_delete=models.CASCADE,
        related_name="tenant_messages",
        null=True,
        blank=True,
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="messages",
        null=True,
        blank=True,
    )
    subject = models.CharField(max_length=255)
    body = models.TextField()
    is_read = models.BooleanField(default=False)
    parent = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="replies",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def clean(self):
        has_user_recipient = self.recipient_id is not None
        has_tenant_recipient = self.recipient_tenant_id is not None

        if has_user_recipient == has_tenant_recipient:
            raise ValidationError(
                "Message must have exactly one recipient: either recipient or recipient_tenant."
            )

    def __str__(self):
        if self.recipient:
            return f"{self.subject} ({self.sender.username} -> {self.recipient.username})"
        if self.recipient_tenant:
            return f"{self.subject} ({self.sender.username} -> {self.recipient_tenant})"
        return f"{self.subject} ({self.sender.username} -> unassigned)"


class ScreeningRequest(models.Model):
    CONSENT_PENDING = "pending"
    CONSENT_CONSENTED = "consented"
    CONSENT_DECLINED = "declined"
    CONSENT_CHOICES = [
        (CONSENT_PENDING, "Pending"),
        (CONSENT_CONSENTED, "Consented"),
        (CONSENT_DECLINED, "Declined"),
    ]

    STATUS_PENDING = "pending"
    STATUS_PROCESSING = "processing"
    STATUS_COMPLETED = "completed"
    STATUS_FAILED = "failed"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_PROCESSING, "Processing"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_FAILED, "Failed"),
    ]

    CREDIT_RATING_EXCELLENT = "excellent"
    CREDIT_RATING_GOOD = "good"
    CREDIT_RATING_FAIR = "fair"
    CREDIT_RATING_POOR = "poor"
    CREDIT_RATING_CHOICES = [
        (CREDIT_RATING_EXCELLENT, "Excellent"),
        (CREDIT_RATING_GOOD, "Good"),
        (CREDIT_RATING_FAIR, "Fair"),
        (CREDIT_RATING_POOR, "Poor"),
    ]

    BACKGROUND_CLEAR = "clear"
    BACKGROUND_FLAGGED = "flagged"
    BACKGROUND_REVIEW_NEEDED = "review_needed"
    BACKGROUND_CHOICES = [
        (BACKGROUND_CLEAR, "Clear"),
        (BACKGROUND_FLAGGED, "Flagged"),
        (BACKGROUND_REVIEW_NEEDED, "Review Needed"),
    ]

    EVICTION_NONE_FOUND = "none_found"
    EVICTION_RECORDS_FOUND = "records_found"
    EVICTION_CHOICES = [
        (EVICTION_NONE_FOUND, "None Found"),
        (EVICTION_RECORDS_FOUND, "Records Found"),
    ]

    RECOMMENDATION_APPROVED = "approved"
    RECOMMENDATION_CONDITIONAL = "conditional"
    RECOMMENDATION_DENIED = "denied"
    RECOMMENDATION_CHOICES = [
        (RECOMMENDATION_APPROVED, "Approved"),
        (RECOMMENDATION_CONDITIONAL, "Conditional"),
        (RECOMMENDATION_DENIED, "Denied"),
    ]

    tenant = models.ForeignKey(
        Tenant, on_delete=models.CASCADE, related_name="screenings"
    )
    requested_by = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="screening_requests"
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="screening_requests",
        null=True,
        blank=True,
    )
    application = models.ForeignKey(
        "RentalApplication",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="screening_requests",
    )
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING
    )
    consent_status = models.CharField(
        max_length=20, choices=CONSENT_CHOICES, default=CONSENT_PENDING
    )
    consent_date = models.DateTimeField(null=True, blank=True)
    tenant_email = models.EmailField(null=True, blank=True)
    tenant_ssn_last4 = models.CharField(max_length=4, null=True, blank=True)
    tenant_dob = models.DateField(null=True, blank=True)
    consent_token = models.CharField(max_length=64, unique=True, null=True, blank=True)
    credit_score = models.IntegerField(null=True, blank=True)
    credit_rating = models.CharField(
        max_length=20, choices=CREDIT_RATING_CHOICES, null=True, blank=True
    )
    background_check = models.CharField(
        max_length=20, choices=BACKGROUND_CHOICES, null=True, blank=True
    )
    eviction_history = models.CharField(
        max_length=20, choices=EVICTION_CHOICES, null=True, blank=True
    )
    income_verified = models.BooleanField(null=True)
    monthly_income = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    recommendation = models.CharField(
        max_length=20, choices=RECOMMENDATION_CHOICES, null=True, blank=True
    )
    notes = models.TextField(blank=True)
    report_data = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"Screening #{self.id} for {self.tenant}"


class RentalApplication(models.Model):
    STATUS_SUBMITTED = "submitted"
    STATUS_UNDER_REVIEW = "under_review"
    STATUS_APPROVED = "approved"
    STATUS_DENIED = "denied"
    STATUS_WITHDRAWN = "withdrawn"
    STATUS_CHOICES = [
        (STATUS_SUBMITTED, "Submitted"),
        (STATUS_UNDER_REVIEW, "Under Review"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_DENIED, "Denied"),
        (STATUS_WITHDRAWN, "Withdrawn"),
    ]

    unit = models.ForeignKey(Unit, on_delete=models.CASCADE, related_name="rental_applications")
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="rental_applications",
        null=True,
        blank=True,
    )
    listing_slug = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_SUBMITTED)

    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    email = models.EmailField()
    phone = models.CharField(max_length=30)
    date_of_birth = models.DateField()
    ssn_last4 = models.CharField(max_length=4, blank=True)

    current_address = models.CharField(max_length=255)
    current_city = models.CharField(max_length=120)
    current_state = models.CharField(max_length=120)
    current_zip = models.CharField(max_length=20)
    current_landlord_name = models.CharField(max_length=255, blank=True)
    current_landlord_phone = models.CharField(max_length=30, blank=True)
    current_rent = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    reason_for_moving = models.TextField(blank=True)

    employer_name = models.CharField(max_length=255, blank=True)
    employer_phone = models.CharField(max_length=30, blank=True)
    job_title = models.CharField(max_length=255, blank=True)
    monthly_income = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    employment_length = models.CharField(max_length=100, blank=True)

    num_occupants = models.IntegerField(default=1)
    has_pets = models.BooleanField(default=False)
    pet_description = models.CharField(max_length=255, blank=True)
    has_been_evicted = models.BooleanField(default=False)
    has_criminal_history = models.BooleanField(default=False)
    additional_notes = models.TextField(blank=True)
    references = models.JSONField(default=list)

    consent_background_check = models.BooleanField(default=False)
    consent_credit_check = models.BooleanField(default=False)
    electronic_signature = models.CharField(max_length=255, blank=True)
    signature_date = models.DateTimeField(null=True, blank=True)

    reviewed_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_rental_applications",
    )
    review_notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"RentalApplication #{self.id} - {self.first_name} {self.last_name}"


class Document(models.Model):
    TYPE_LEASE_AGREEMENT = "lease_agreement"
    TYPE_INSPECTION_REPORT = "inspection_report"
    TYPE_INSURANCE = "insurance"
    TYPE_TAX_DOCUMENT = "tax_document"
    TYPE_NOTICE = "notice"
    TYPE_RECEIPT = "receipt"
    TYPE_PHOTO = "photo"
    TYPE_OTHER = "other"
    TYPE_CHOICES = [
        (TYPE_LEASE_AGREEMENT, "Lease Agreement"),
        (TYPE_INSPECTION_REPORT, "Inspection Report"),
        (TYPE_INSURANCE, "Insurance"),
        (TYPE_TAX_DOCUMENT, "Tax Document"),
        (TYPE_NOTICE, "Notice"),
        (TYPE_RECEIPT, "Receipt"),
        (TYPE_PHOTO, "Photo"),
        (TYPE_OTHER, "Other"),
    ]

    name = models.CharField(max_length=255)
    file = models.FileField(upload_to="documents/")
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="documents",
        null=True,
        blank=True,
    )
    document_type = models.CharField(max_length=30, choices=TYPE_CHOICES)
    description = models.TextField(blank=True)
    uploaded_by = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="documents_uploaded"
    )
    property = models.ForeignKey(
        Property,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="documents",
    )
    unit = models.ForeignKey(
        Unit,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="documents",
    )
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="documents",
    )
    lease = models.ForeignKey(
        Lease,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="documents",
    )
    is_template = models.BooleanField(default=False)
    file_size = models.IntegerField(null=True)
    file_type = models.CharField(max_length=20, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.name} ({self.document_type})"


class DocumentTemplate(models.Model):
    TYPE_MOVE_IN_CHECKLIST = "move_in_checklist"
    TYPE_NOTICE_TO_VACATE = "notice_to_vacate"
    TYPE_RENT_INCREASE_NOTICE = "rent_increase_notice"
    TYPE_LATE_RENT_NOTICE = "late_rent_notice"
    TYPE_LEASE_VIOLATION_NOTICE = "lease_violation_notice"
    TYPE_MAINTENANCE_ENTRY_NOTICE = "maintenance_entry_notice"
    TYPE_WELCOME_LETTER = "welcome_letter"
    TYPE_SECURITY_DEPOSIT_RETURN = "security_deposit_return"
    TYPE_PET_AGREEMENT = "pet_agreement"
    TYPE_CUSTOM = "custom"
    TEMPLATE_TYPES = [
        (TYPE_MOVE_IN_CHECKLIST, "Move-In/Move-Out Checklist"),
        (TYPE_NOTICE_TO_VACATE, "Notice to Vacate"),
        (TYPE_RENT_INCREASE_NOTICE, "Rent Increase Notice"),
        (TYPE_LATE_RENT_NOTICE, "Late Rent Notice"),
        (TYPE_LEASE_VIOLATION_NOTICE, "Lease Violation Notice"),
        (TYPE_MAINTENANCE_ENTRY_NOTICE, "Maintenance Entry Notice"),
        (TYPE_WELCOME_LETTER, "Welcome Letter"),
        (TYPE_SECURITY_DEPOSIT_RETURN, "Security Deposit Return Letter"),
        (TYPE_PET_AGREEMENT, "Pet Agreement Addendum"),
        (TYPE_CUSTOM, "Custom Template"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="document_templates",
    )
    name = models.CharField(max_length=200)
    template_type = models.CharField(max_length=50, choices=TEMPLATE_TYPES)
    content = models.TextField()
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name", "id"]

    def __str__(self):
        return f"{self.name} ({self.template_type})"


class Expense(models.Model):
    CATEGORY_MAINTENANCE = "maintenance"
    CATEGORY_INSURANCE = "insurance"
    CATEGORY_TAXES = "taxes"
    CATEGORY_UTILITIES = "utilities"
    CATEGORY_MANAGEMENT_FEE = "management_fee"
    CATEGORY_LEGAL = "legal"
    CATEGORY_ADVERTISING = "advertising"
    CATEGORY_SUPPLIES = "supplies"
    CATEGORY_LANDSCAPING = "landscaping"
    CATEGORY_CAPITAL_IMPROVEMENT = "capital_improvement"
    CATEGORY_OTHER = "other"
    CATEGORY_CHOICES = [
        (CATEGORY_MAINTENANCE, "Maintenance"),
        (CATEGORY_INSURANCE, "Insurance"),
        (CATEGORY_TAXES, "Taxes"),
        (CATEGORY_UTILITIES, "Utilities"),
        (CATEGORY_MANAGEMENT_FEE, "Management Fee"),
        (CATEGORY_LEGAL, "Legal"),
        (CATEGORY_ADVERTISING, "Advertising"),
        (CATEGORY_SUPPLIES, "Supplies"),
        (CATEGORY_LANDSCAPING, "Landscaping"),
        (CATEGORY_CAPITAL_IMPROVEMENT, "Capital Improvement"),
        (CATEGORY_OTHER, "Other"),
    ]

    FREQ_MONTHLY = "monthly"
    FREQ_QUARTERLY = "quarterly"
    FREQ_ANNUALLY = "annually"
    FREQ_CHOICES = [
        (FREQ_MONTHLY, "Monthly"),
        (FREQ_QUARTERLY, "Quarterly"),
        (FREQ_ANNUALLY, "Annually"),
    ]

    property = models.ForeignKey(
        Property, on_delete=models.CASCADE, related_name="expenses"
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="expenses",
        null=True,
        blank=True,
    )
    unit = models.ForeignKey(
        Unit, on_delete=models.SET_NULL, null=True, blank=True, related_name="expenses"
    )
    category = models.CharField(max_length=30, choices=CATEGORY_CHOICES)
    vendor_name = models.CharField(max_length=255, blank=True)
    description = models.TextField()
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    date = models.DateField()
    is_recurring = models.BooleanField(default=False)
    recurring_frequency = models.CharField(
        max_length=20, choices=FREQ_CHOICES, null=True, blank=True
    )
    receipt = models.ForeignKey(
        Document, on_delete=models.SET_NULL, null=True, blank=True, related_name="expenses"
    )
    created_by = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="expenses_created"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date", "-created_at"]

    def __str__(self):
        return f"{self.property.name} - {self.category} - {self.amount}"


class Vendor(models.Model):
    VENDOR_CATEGORY_CHOICES = [
        ("plumbing", "Plumbing"),
        ("electrical", "Electrical"),
        ("hvac", "HVAC"),
        ("appliance_repair", "Appliance Repair"),
        ("landscaping", "Landscaping"),
        ("cleaning", "Cleaning"),
        ("roofing", "Roofing"),
        ("painting", "Painting"),
        ("general_maintenance", "General Maintenance"),
        ("pest_control", "Pest Control"),
        ("insurance", "Insurance"),
        ("mortgage", "Mortgage/Lender"),
        ("hoa", "HOA"),
        ("utility", "Utility Company"),
        ("legal", "Legal"),
        ("accounting", "Accounting"),
        ("property_management", "Property Management"),
        ("other", "Other"),
    ]
    SPECIALTY_CHOICES = [
        ("general", "General Handyman"),
        ("plumbing", "Plumbing"),
        ("electrical", "Electrical"),
        ("hvac", "HVAC"),
        ("painting", "Painting"),
        ("landscaping", "Landscaping"),
        ("cleaning", "Cleaning"),
        ("roofing", "Roofing"),
        ("appliance", "Appliance Repair"),
        ("pest_control", "Pest Control"),
        ("other", "Other"),
    ]
    PAYMENT_TERMS_DUE_ON_RECEIPT = "due_on_receipt"
    PAYMENT_TERMS_NET_15 = "net_15"
    PAYMENT_TERMS_NET_30 = "net_30"
    PAYMENT_TERMS_NET_45 = "net_45"
    PAYMENT_TERMS_NET_60 = "net_60"
    PAYMENT_TERMS_CHOICES = [
        (PAYMENT_TERMS_DUE_ON_RECEIPT, "Due On Receipt"),
        (PAYMENT_TERMS_NET_15, "Net 15"),
        (PAYMENT_TERMS_NET_30, "Net 30"),
        (PAYMENT_TERMS_NET_45, "Net 45"),
        (PAYMENT_TERMS_NET_60, "Net 60"),
    ]

    organization = models.ForeignKey(
        "Organization", on_delete=models.CASCADE, related_name="vendors", null=True, blank=True
    )
    user = models.OneToOneField(
        "auth.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="vendor_profile",
    )
    name = models.CharField(max_length=200)
    company = models.CharField(max_length=200, blank=True, default="")
    contact_name = models.CharField(max_length=200, blank=True, default="")
    email = models.EmailField(blank=True, default="")
    phone = models.CharField(max_length=20, blank=True, default="")
    portal_enabled = models.BooleanField(default=False)
    invite_token = models.CharField(max_length=64, blank=True, default="")
    invite_sent_at = models.DateTimeField(null=True, blank=True)
    address = models.TextField(blank=True, default="")
    category = models.CharField(max_length=50, choices=VENDOR_CATEGORY_CHOICES, default="other")
    specialty = models.CharField(max_length=100, choices=SPECIALTY_CHOICES, blank=True, default="")
    hourly_rate = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    payment_terms = models.CharField(
        max_length=20, choices=PAYMENT_TERMS_CHOICES, blank=True, default=""
    )
    default_expense_account = models.ForeignKey(
        "AccountingCategory", on_delete=models.SET_NULL, null=True, blank=True, related_name="vendor_defaults"
    )
    tax_id = models.CharField(max_length=20, blank=True, default="", help_text="EIN or SSN for 1099")
    is_1099_eligible = models.BooleanField(default=False)
    insurance_expiry = models.DateField(null=True, blank=True)
    insurance_provider = models.CharField(max_length=200, blank=True, default="")
    insurance_policy_number = models.CharField(max_length=100, blank=True, default="")
    notes = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Bill(models.Model):
    STATUS_DRAFT = "draft"
    STATUS_PENDING = "pending"
    STATUS_APPROVED = "approved"
    STATUS_PARTIAL = "partial"
    STATUS_PAID = "paid"
    STATUS_OVERDUE = "overdue"
    STATUS_CANCELLED = "cancelled"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_PENDING, "Pending"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_PARTIAL, "Partially Paid"),
        (STATUS_PAID, "Paid"),
        (STATUS_OVERDUE, "Overdue"),
        (STATUS_CANCELLED, "Cancelled"),
    ]

    BILL_RECURRENCE_MONTHLY = "monthly"
    BILL_RECURRENCE_QUARTERLY = "quarterly"
    BILL_RECURRENCE_ANNUALLY = "annually"
    BILL_RECURRING_CHOICES = [
        (BILL_RECURRENCE_MONTHLY, "Monthly"),
        (BILL_RECURRENCE_QUARTERLY, "Quarterly"),
        (BILL_RECURRENCE_ANNUALLY, "Annually"),
    ]

    organization = models.ForeignKey(
        "Organization", on_delete=models.CASCADE, related_name="bills"
    )
    vendor = models.ForeignKey(Vendor, on_delete=models.CASCADE, related_name="bills")
    property = models.ForeignKey(
        "Property", on_delete=models.SET_NULL, null=True, blank=True, related_name="bills"
    )
    unit = models.ForeignKey(
        "Unit", on_delete=models.SET_NULL, null=True, blank=True, related_name="bills"
    )
    bill_number = models.CharField(max_length=50, blank=True, default="")
    description = models.TextField(blank=True, default="")
    category = models.ForeignKey(
        "AccountingCategory", on_delete=models.SET_NULL, null=True, blank=True
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    total_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        help_text="amount + tax_amount",
    )
    amount_paid = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    balance_due = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        help_text="total_amount - amount_paid",
    )
    bill_date = models.DateField()
    due_date = models.DateField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    is_recurring = models.BooleanField(default=False)
    recurring_frequency = models.CharField(
        max_length=20,
        choices=BILL_RECURRING_CHOICES,
        blank=True,
        default="",
    )
    journal_entry = models.ForeignKey(
        "JournalEntry", on_delete=models.SET_NULL, null=True, blank=True
    )
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-due_date"]

    def __str__(self):
        return f"Bill #{self.bill_number or self.id} - {self.vendor.name} - ${self.total_amount}"

    def save(self, *args, **kwargs):
        self.total_amount = self.amount + self.tax_amount
        self.balance_due = self.total_amount - self.amount_paid
        if self.balance_due <= 0 and self.status not in (self.STATUS_CANCELLED, self.STATUS_DRAFT):
            self.status = self.STATUS_PAID
        elif self.amount_paid > 0 and self.balance_due > 0:
            self.status = self.STATUS_PARTIAL
        super().save(*args, **kwargs)


class BillPayment(models.Model):
    PAYMENT_METHOD_CHECK = "check"
    PAYMENT_METHOD_BANK_TRANSFER = "bank_transfer"
    PAYMENT_METHOD_CREDIT_CARD = "credit_card"
    PAYMENT_METHOD_CASH = "cash"
    PAYMENT_METHOD_OTHER = "other"
    PAYMENT_METHOD_CHOICES = [
        (PAYMENT_METHOD_CHECK, "Check"),
        (PAYMENT_METHOD_BANK_TRANSFER, "Bank Transfer"),
        (PAYMENT_METHOD_CREDIT_CARD, "Credit Card"),
        (PAYMENT_METHOD_CASH, "Cash"),
        (PAYMENT_METHOD_OTHER, "Other"),
    ]

    organization = models.ForeignKey(
        "Organization", on_delete=models.CASCADE, related_name="bill_payments"
    )
    bill = models.ForeignKey(Bill, on_delete=models.CASCADE, related_name="payments")
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    payment_date = models.DateField()
    payment_method = models.CharField(max_length=20, choices=PAYMENT_METHOD_CHOICES, default=PAYMENT_METHOD_BANK_TRANSFER)
    check_number = models.CharField(max_length=20, blank=True, default="")
    reference = models.CharField(max_length=100, blank=True, default="")
    notes = models.TextField(blank=True, default="")
    journal_entry = models.ForeignKey(
        "JournalEntry", on_delete=models.SET_NULL, null=True, blank=True
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-payment_date"]

    def __str__(self):
        return f"Payment ${self.amount} on {self.payment_date} for Bill #{self.bill_id}"

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        bill = self.bill
        bill.amount_paid = bill.payments.aggregate(total=Sum("amount"))["total"] or 0
        bill.balance_due = bill.total_amount - bill.amount_paid
        if bill.balance_due <= 0:
            bill.status = bill.STATUS_PAID
        elif bill.amount_paid > 0:
            bill.status = bill.STATUS_PARTIAL
        bill.save(update_fields=["amount_paid", "balance_due", "status"])


class WorkOrder(models.Model):
    STATUS_ASSIGNED = "assigned"
    STATUS_ACCEPTED = "accepted"
    STATUS_IN_PROGRESS = "in_progress"
    STATUS_COMPLETED = "completed"
    STATUS_CANCELLED = "cancelled"
    STATUS_REJECTED = "rejected"

    STATUS_CHOICES = [
        (STATUS_ASSIGNED, "Assigned"),
        (STATUS_ACCEPTED, "Accepted"),
        (STATUS_IN_PROGRESS, "In Progress"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_CANCELLED, "Cancelled"),
        (STATUS_REJECTED, "Rejected"),
    ]

    PRIORITY_LOW = "low"
    PRIORITY_MEDIUM = "medium"
    PRIORITY_HIGH = "high"
    PRIORITY_EMERGENCY = "emergency"

    PRIORITY_CHOICES = [
        (PRIORITY_LOW, "Low"),
        (PRIORITY_MEDIUM, "Medium"),
        (PRIORITY_HIGH, "High"),
        (PRIORITY_EMERGENCY, "Emergency"),
    ]

    organization = models.ForeignKey(
        "Organization", on_delete=models.CASCADE, related_name="work_orders"
    )
    maintenance_request = models.ForeignKey(
        "MaintenanceRequest", on_delete=models.CASCADE, related_name="work_orders", null=True, blank=True
    )
    customer = models.ForeignKey(
        "Customer", on_delete=models.SET_NULL, null=True, blank=True, related_name="work_orders"
    )
    assigned_to = models.ForeignKey(
        "auth.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="assigned_work_orders"
    )
    vendor = models.ForeignKey(
        "Vendor", on_delete=models.SET_NULL, related_name="work_orders", null=True, blank=True
    )
    source_estimate = models.ForeignKey(
        "Estimate", on_delete=models.SET_NULL, null=True, blank=True, related_name="work_orders"
    )

    title = models.CharField(max_length=300)
    description = models.TextField(blank=True, default="")
    priority = models.CharField(max_length=20, choices=PRIORITY_CHOICES, default=PRIORITY_MEDIUM)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_ASSIGNED)

    estimated_duration_minutes = models.PositiveIntegerField(default=60)
    scheduled_date = models.DateTimeField(null=True, blank=True)
    scheduled_end = models.DateTimeField(null=True, blank=True)
    time_window_start = models.TimeField(null=True, blank=True, help_text="Earliest arrival time")
    time_window_end = models.TimeField(null=True, blank=True, help_text="Latest arrival time")
    completed_date = models.DateTimeField(null=True, blank=True)
    completed_by = models.ForeignKey(
        "auth.User", on_delete=models.SET_NULL, null=True, blank=True, related_name="completed_work_orders"
    )
    completion_notes = models.TextField(blank=True)

    JOB_TYPE_SERVICE = "service"
    JOB_TYPE_INSTALL = "install"
    JOB_TYPE_REPAIR = "repair"
    JOB_TYPE_MAINTENANCE = "maintenance"
    JOB_TYPE_INSPECTION = "inspection"
    JOB_TYPE_ESTIMATE_FOLLOWUP = "estimate_followup"

    JOB_TYPE_CHOICES = [
        (JOB_TYPE_SERVICE, "Service Call"),
        (JOB_TYPE_INSTALL, "Installation"),
        (JOB_TYPE_REPAIR, "Repair"),
        (JOB_TYPE_MAINTENANCE, "Maintenance"),
        (JOB_TYPE_INSPECTION, "Inspection"),
        (JOB_TYPE_ESTIMATE_FOLLOWUP, "Estimate Follow-up"),
    ]

    job_type = models.CharField(
        max_length=50, blank=True, default=JOB_TYPE_SERVICE, choices=JOB_TYPE_CHOICES
    )

    job_address_line1 = models.CharField(max_length=200, blank=True)
    job_address_line2 = models.CharField(max_length=200, blank=True)
    job_city = models.CharField(max_length=100, blank=True)
    job_state = models.CharField(max_length=50, blank=True)
    job_zip_code = models.CharField(max_length=20, blank=True)

    estimated_cost = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    actual_cost = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    bill = models.ForeignKey(
        "Bill", on_delete=models.SET_NULL, null=True, blank=True, related_name="work_orders"
    )

    property = models.ForeignKey(
        "Property", on_delete=models.SET_NULL, null=True, blank=True
    )
    unit = models.ForeignKey(
        "Unit", on_delete=models.SET_NULL, null=True, blank=True
    )

    vendor_notes = models.TextField(blank=True, default="")
    landlord_notes = models.TextField(blank=True, default="")

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        vendor_name = self.vendor.name if self.vendor else "No Vendor"
        return f"WO-{self.id}: {self.title} ({vendor_name})"

    @__import__("builtins").property
    def job_address(self):
        parts = [
            self.job_address_line1,
            self.job_address_line2,
            self.job_city,
            self.job_state,
            self.job_zip_code,
        ]
        return ", ".join(p for p in parts if p)


class VendorInvitation(models.Model):
    STATUS_PENDING = "pending"
    STATUS_ACCEPTED = "accepted"
    STATUS_EXPIRED = "expired"

    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_ACCEPTED, "Accepted"),
        (STATUS_EXPIRED, "Expired"),
    ]

    organization = models.ForeignKey(
        "Organization",
        on_delete=models.CASCADE,
        related_name="vendor_invitations",
    )
    email = models.EmailField()
    token = models.CharField(max_length=255, unique=True)
    invited_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    vendor = models.ForeignKey(Vendor, on_delete=models.SET_NULL, null=True, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    message = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    def __str__(self):
        return f"Vendor invite to {self.email}"


class VendorInvoice(models.Model):
    STATUS_SUBMITTED = "submitted"
    STATUS_APPROVED = "approved"
    STATUS_PAID = "paid"
    STATUS_REJECTED = "rejected"

    STATUS_CHOICES = [
        (STATUS_SUBMITTED, "Submitted"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_PAID, "Paid"),
        (STATUS_REJECTED, "Rejected"),
    ]

    organization = models.ForeignKey(
        "Organization",
        on_delete=models.CASCADE,
        related_name="vendor_invoices",
    )
    work_order = models.ForeignKey(WorkOrder, on_delete=models.CASCADE, related_name="invoices")
    vendor = models.ForeignKey(Vendor, on_delete=models.CASCADE, related_name="invoices")
    invoice_number = models.CharField(max_length=50, blank=True)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_SUBMITTED)
    submitted_at = models.DateTimeField(auto_now_add=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    paid_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.TextField(blank=True)

    class Meta:
        ordering = ["-submitted_at"]

    def __str__(self):
        return f"Invoice #{self.invoice_number} - ${self.amount}"


class WorkOrderNote(models.Model):
    work_order = models.ForeignKey(
        WorkOrder, on_delete=models.CASCADE, related_name="notes"
    )
    author = models.ForeignKey(
        "auth.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    author_name = models.CharField(max_length=200, blank=True, default="")
    is_vendor = models.BooleanField(default=False)
    message = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self):
        return f"Note on WO-{self.work_order_id} by {self.author_name}"


class RentLedgerEntry(models.Model):
    TYPE_CHARGE = "charge"
    TYPE_PAYMENT = "payment"
    TYPE_LATE_FEE = "late_fee"
    TYPE_CREDIT = "credit"
    TYPE_ADJUSTMENT = "adjustment"
    TYPE_CHOICES = [
        (TYPE_CHARGE, "Charge"),
        (TYPE_PAYMENT, "Payment"),
        (TYPE_LATE_FEE, "Late Fee"),
        (TYPE_CREDIT, "Credit"),
        (TYPE_ADJUSTMENT, "Adjustment"),
    ]

    lease = models.ForeignKey(
        Lease, on_delete=models.CASCADE, related_name="ledger_entries"
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="ledger_entries",
        null=True,
        blank=True,
    )
    entry_type = models.CharField(max_length=20, choices=TYPE_CHOICES)
    description = models.CharField(max_length=255)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    balance = models.DecimalField(max_digits=10, decimal_places=2)
    payment = models.ForeignKey(
        Payment, on_delete=models.SET_NULL, null=True, blank=True, related_name="ledger_entries"
    )
    date = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["date", "created_at", "id"]

    def __str__(self):
        return f"Ledger {self.lease_id} {self.entry_type} {self.amount}"


class SecurityDepositLedger(models.Model):
    TYPE_RECEIPT = "receipt"
    TYPE_RETURN = "return"
    TYPE_DEDUCTION_RENT = "deduction_rent"
    TYPE_DEDUCTION_DAMAGE = "deduction_damage"
    TYPE_DEDUCTION_OTHER = "deduction_other"
    TYPE_ADJUSTMENT = "adjustment"
    TYPE_CHOICES = [
        (TYPE_RECEIPT, "Receipt"),
        (TYPE_RETURN, "Return"),
        (TYPE_DEDUCTION_RENT, "Rent Deduction"),
        (TYPE_DEDUCTION_DAMAGE, "Damage Deduction"),
        (TYPE_DEDUCTION_OTHER, "Other Deduction"),
        (TYPE_ADJUSTMENT, "Adjustment"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="security_deposit_ledgers",
    )
    lease = models.ForeignKey(
        Lease,
        on_delete=models.CASCADE,
        related_name="security_deposit_ledgers",
    )
    entry_type = models.CharField(max_length=20, choices=TYPE_CHOICES)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    balance = models.DecimalField(max_digits=12, decimal_places=2)
    description = models.CharField(max_length=255)
    date = models.DateField()
    source_type = models.CharField(max_length=50, blank=True)
    source_id = models.IntegerField(blank=True, null=True)
    journal_entry = models.ForeignKey(
        "JournalEntry",
        on_delete=models.SET_NULL,
        related_name="security_deposit_ledgers",
        null=True,
        blank=True,
    )
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name="security_deposit_ledgers",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["date", "created_at", "id"]
        indexes = [
            models.Index(fields=["organization", "lease"]),
            models.Index(fields=["source_type", "source_id"]),
            models.Index(fields=["date"]),
        ]

    def __str__(self):
        return f"SecurityDepositLedger {self.lease_id} {self.entry_type} {self.amount}"


class SecurityDepositDisposition(models.Model):
    STATUS_DRAFT = "draft"
    STATUS_PENDING_APPROVAL = "pending_approval"
    STATUS_APPROVED = "approved"
    STATUS_REFUND_SENT = "refund_sent"
    STATUS_COMPLETED = "completed"
    STATUS_OVERDUE = "overdue"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_PENDING_APPROVAL, "Pending Approval"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_REFUND_SENT, "Refund Sent"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_OVERDUE, "Overdue"),
    ]

    lease = models.ForeignKey(Lease, on_delete=models.CASCADE, related_name="security_deposit_dispositions")
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="security_deposit_dispositions",
    )
    move_out_date = models.DateField()
    disposition_due_date = models.DateField()
    total_deposits_held = models.DecimalField(max_digits=12, decimal_places=2)
    total_deductions = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    refund_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    forfeit_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default=STATUS_DRAFT)
    journal_entry = models.ForeignKey(
        "JournalEntry",
        on_delete=models.SET_NULL,
        related_name="security_deposit_dispositions",
        null=True,
        blank=True,
    )
    posting_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["organization", "lease"]),
            models.Index(fields=["organization", "status"]),
            models.Index(fields=["organization", "disposition_due_date"]),
            models.Index(fields=["status", "disposition_due_date"]),
        ]

    def __str__(self):
        return f"SecurityDepositDisposition {self.lease_id} ({self.status})"


class SecurityDepositDispositionLine(models.Model):
    CATEGORY_DAMAGE_REPAIR = "damage_repair"
    CATEGORY_CLEANING = "cleaning"
    CATEGORY_UNPAID_RENT = "unpaid_rent"
    CATEGORY_UNPAID_UTILITIES = "unpaid_utilities"
    CATEGORY_LEASE_BREAK_FEE = "lease_break_fee"
    CATEGORY_OTHER = "other"
    CATEGORY_CHOICES = [
        (CATEGORY_DAMAGE_REPAIR, "Damage Repair"),
        (CATEGORY_CLEANING, "Cleaning"),
        (CATEGORY_UNPAID_RENT, "Unpaid Rent"),
        (CATEGORY_UNPAID_UTILITIES, "Unpaid Utilities"),
        (CATEGORY_LEASE_BREAK_FEE, "Lease Break Fee"),
        (CATEGORY_OTHER, "Other"),
    ]

    disposition = models.ForeignKey(
        SecurityDepositDisposition,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    category = models.CharField(max_length=40, choices=CATEGORY_CHOICES)
    description = models.CharField(max_length=255)
    amount = models.DecimalField(max_digits=12, decimal_places=2)

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return f"SecurityDepositDispositionLine {self.disposition_id} {self.category} {self.amount}"


class AccountingCategory(models.Model):
    TYPE_INCOME = "income"
    TYPE_EXPENSE = "expense"
    CATEGORY_TYPE_CHOICES = [
        (TYPE_INCOME, "Income"),
        (TYPE_EXPENSE, "Expense"),
    ]

    ACCOUNT_TYPE_ASSET = "asset"
    ACCOUNT_TYPE_LIABILITY = "liability"
    ACCOUNT_TYPE_EQUITY = "equity"
    ACCOUNT_TYPE_REVENUE = "revenue"
    ACCOUNT_TYPE_EXPENSE = "expense"
    ACCOUNT_TYPE_CHOICES = [
        (ACCOUNT_TYPE_ASSET, "Asset"),
        (ACCOUNT_TYPE_LIABILITY, "Liability"),
        (ACCOUNT_TYPE_EQUITY, "Equity"),
        (ACCOUNT_TYPE_REVENUE, "Revenue"),
        (ACCOUNT_TYPE_EXPENSE, "Expense"),
    ]

    NORMAL_BALANCE_DEBIT = "debit"
    NORMAL_BALANCE_CREDIT = "credit"
    NORMAL_BALANCE_CHOICES = [
        (NORMAL_BALANCE_DEBIT, "Debit"),
        (NORMAL_BALANCE_CREDIT, "Credit"),
    ]

    PNL_SECTION_REVENUE = "revenue"
    PNL_SECTION_OPERATING_EXPENSE = "operating_expense"
    PNL_SECTION_NON_OPERATING_INCOME = "non_operating_income"
    PNL_SECTION_NON_OPERATING_EXPENSE = "non_operating_expense"
    PNL_SECTION_CHOICES = [
        (PNL_SECTION_REVENUE, "Revenue"),
        (PNL_SECTION_OPERATING_EXPENSE, "Operating Expense"),
        (PNL_SECTION_NON_OPERATING_INCOME, "Non-Operating Income"),
        (PNL_SECTION_NON_OPERATING_EXPENSE, "Non-Operating Expense"),
    ]

    name = models.CharField(max_length=100)
    category_type = models.CharField(max_length=10, choices=CATEGORY_TYPE_CHOICES)
    is_system = models.BooleanField(default=False)
    parent_account = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sub_accounts",
    )
    account_code = models.CharField(max_length=20, blank=True)
    account_type = models.CharField(
        max_length=20,
        choices=ACCOUNT_TYPE_CHOICES,
        default=ACCOUNT_TYPE_EXPENSE,
    )
    normal_balance = models.CharField(
        max_length=10,
        choices=NORMAL_BALANCE_CHOICES,
        default=NORMAL_BALANCE_DEBIT,
    )
    is_header = models.BooleanField(default=False)
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="accounting_categories",
        null=True,
        blank=True,
    )
    is_active = models.BooleanField(default=True)
    tax_deductible = models.BooleanField(default=True)
    tax_category = models.CharField(max_length=120, blank=True)
    pnl_section = models.CharField(max_length=40, choices=PNL_SECTION_CHOICES, blank=True, default="")
    pnl_sort_order = models.IntegerField(default=0)
    include_in_noi = models.BooleanField(default=True)
    description = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.category_type})"

    @staticmethod
    def _account_code_sort_value(account_code):
        digits = "".join(ch for ch in str(account_code or "") if ch.isdigit())
        if not digits:
            return 0
        try:
            return int(digits)
        except (TypeError, ValueError):
            return 0

    @classmethod
    def default_pnl_mapping(cls, account_type, account_code="", account_name=""):
        normalized_type = str(account_type or "").strip().lower()
        normalized_code = str(account_code or "").strip()
        normalized_name = str(account_name or "").strip().lower()
        sort_order = cls._account_code_sort_value(normalized_code)

        if normalized_type == cls.ACCOUNT_TYPE_REVENUE:
            non_operating_income_codes = {"4900"}
            is_non_operating_income = (
                normalized_code in non_operating_income_codes
                or "other income" in normalized_name
            )
            if is_non_operating_income:
                return {
                    "pnl_section": cls.PNL_SECTION_NON_OPERATING_INCOME,
                    "include_in_noi": False,
                    "pnl_sort_order": sort_order,
                }
            return {
                "pnl_section": cls.PNL_SECTION_REVENUE,
                "include_in_noi": True,
                "pnl_sort_order": sort_order,
            }

        if normalized_type == cls.ACCOUNT_TYPE_EXPENSE:
            non_operating_expense_codes = {"5900", "5950"}
            is_non_operating_expense = (
                normalized_code in non_operating_expense_codes
                or "depreciation" in normalized_name
                or "mortgage interest" in normalized_name
            )
            if is_non_operating_expense:
                return {
                    "pnl_section": cls.PNL_SECTION_NON_OPERATING_EXPENSE,
                    "include_in_noi": False,
                    "pnl_sort_order": sort_order,
                }
            return {
                "pnl_section": cls.PNL_SECTION_OPERATING_EXPENSE,
                "include_in_noi": True,
                "pnl_sort_order": sort_order,
            }

        return {
            "pnl_section": "",
            "include_in_noi": False,
            "pnl_sort_order": sort_order,
        }

    @classmethod
    def is_valid_pnl_section_for_account_type(cls, account_type, pnl_section):
        normalized_type = str(account_type or "").strip().lower()
        normalized_section = str(pnl_section or "").strip()
        valid_by_type = {
            cls.ACCOUNT_TYPE_REVENUE: {cls.PNL_SECTION_REVENUE, cls.PNL_SECTION_NON_OPERATING_INCOME},
            cls.ACCOUNT_TYPE_EXPENSE: {cls.PNL_SECTION_OPERATING_EXPENSE, cls.PNL_SECTION_NON_OPERATING_EXPENSE},
        }
        if not normalized_section:
            return normalized_type not in valid_by_type
        return normalized_section in valid_by_type.get(normalized_type, set())

    def _apply_default_pnl_mapping(self):
        defaults = self.default_pnl_mapping(
            account_type=self.account_type,
            account_code=self.account_code,
            account_name=self.name,
        )
        normalized_type = str(self.account_type or "").strip().lower()
        if normalized_type in {self.ACCOUNT_TYPE_REVENUE, self.ACCOUNT_TYPE_EXPENSE}:
            if not self.pnl_section:
                self.pnl_section = defaults["pnl_section"]
                self.include_in_noi = defaults["include_in_noi"]
        else:
            self.pnl_section = ""
            self.include_in_noi = False

        if not self.pnl_sort_order:
            self.pnl_sort_order = defaults["pnl_sort_order"]

    def clean(self):
        super().clean()
        if not self.is_valid_pnl_section_for_account_type(self.account_type, self.pnl_section):
            raise ValidationError(
                {
                    "pnl_section": (
                        "pnl_section is incompatible with account_type. "
                        "Use revenue/non_operating_income for revenue accounts and "
                        "operating_expense/non_operating_expense for expense accounts."
                    )
                }
            )

    def save(self, *args, **kwargs):
        self._apply_default_pnl_mapping()
        self.clean()
        return super().save(*args, **kwargs)


class Transaction(models.Model):
    TYPE_INCOME = "income"
    TYPE_EXPENSE = "expense"
    TRANSACTION_TYPE_CHOICES = [
        (TYPE_INCOME, "Income"),
        (TYPE_EXPENSE, "Expense"),
    ]

    RECURRENCE_MONTHLY = "monthly"
    RECURRENCE_QUARTERLY = "quarterly"
    RECURRENCE_ANNUALLY = "annually"
    RECURRING_CHOICES = [
        (RECURRENCE_MONTHLY, "Monthly"),
        (RECURRENCE_QUARTERLY, "Quarterly"),
        (RECURRENCE_ANNUALLY, "Annually"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="transactions",
        null=True,
        blank=True,
    )
    transaction_type = models.CharField(max_length=20, choices=TRANSACTION_TYPE_CHOICES)
    category = models.ForeignKey(
        AccountingCategory,
        on_delete=models.SET_NULL,
        null=True,
        related_name="transactions",
    )
    journal_entry = models.ForeignKey(
        "JournalEntry",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="linked_transactions",
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    date = models.DateField()
    description = models.CharField(max_length=255)
    property = models.ForeignKey(
        Property,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="transactions",
    )
    unit = models.ForeignKey(
        Unit,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="transactions",
    )
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="transactions",
    )
    lease = models.ForeignKey(
        Lease,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="transactions",
    )
    payment = models.ForeignKey(
        Payment,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="transactions",
    )
    is_recurring = models.BooleanField(default=False)
    recurring_frequency = models.CharField(
        max_length=20,
        choices=RECURRING_CHOICES,
        null=True,
        blank=True,
    )
    vendor = models.CharField(max_length=255, blank=True)
    reference_number = models.CharField(max_length=120, blank=True)
    receipt_document = models.ForeignKey(
        "Document",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="transaction_receipts",
    )
    notes = models.TextField(blank=True)
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_transactions",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-date", "-created_at"]

    def save(self, *args, **kwargs):
        if self.amount is not None and self.amount < 0:
            self.amount = abs(self.amount)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.transaction_type.upper()} #{self.id}: {self.amount}"


class TransactionImport(models.Model):
    STATUS_PENDING = "pending_mapping"
    STATUS_MAPPED = "mapped"
    STATUS_REVIEWED = "reviewed"
    STATUS_COMPLETED = "completed"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending Mapping"),
        (STATUS_MAPPED, "Mapped"),
        (STATUS_REVIEWED, "Reviewed"),
        (STATUS_COMPLETED, "Completed"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="transaction_imports",
    )
    uploaded_by = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="uploaded_transaction_imports",
    )
    filename = models.CharField(max_length=255)
    uploaded_at = models.DateTimeField(auto_now_add=True)
    column_mapping = models.JSONField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    row_count = models.IntegerField(default=0)

    def __str__(self):
        return f"Import {self.id} ({self.filename})"

    @staticmethod
    def compute_hash(organization_id, txn_date, amount, description):
        payload = f"{organization_id}:{txn_date}:{amount}:{description.strip().lower()}"
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class BankAccount(models.Model):
    TYPE_CHECKING = "checking"
    TYPE_SAVINGS = "savings"
    TYPE_CREDIT_CARD = "credit_card"
    TYPE_LOAN = "loan"
    ACCOUNT_TYPE_CHOICES = [
        (TYPE_CHECKING, "Checking"),
        (TYPE_SAVINGS, "Savings"),
        (TYPE_CREDIT_CARD, "Credit Card"),
        (TYPE_LOAN, "Loan"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="bank_accounts",
    )
    name = models.CharField(max_length=200)
    institution_name = models.CharField(max_length=200, blank=True)
    account_type = models.CharField(max_length=50, choices=ACCOUNT_TYPE_CHOICES)
    mask = models.CharField(max_length=10, blank=True)
    current_balance = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    accounting_category = models.ForeignKey(
        "AccountingCategory",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="bank_accounts",
    )
    plaid_access_token = models.TextField(blank=True)
    plaid_item_id = models.CharField(max_length=200, blank=True)
    plaid_account_id = models.CharField(max_length=200, blank=True)
    is_connected = models.BooleanField(default=False)
    last_synced = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["institution_name", "name", "id"]

    def __str__(self):
        label = f"{self.institution_name} " if self.institution_name else ""
        return f"{label}{self.name}".strip()


class ImportedTransaction(models.Model):
    STATUS_PENDING = "pending"
    STATUS_MATCHED = "matched"
    STATUS_CATEGORIZED = "categorized"
    STATUS_EXCLUDED = "excluded"

    # Legacy statuses retained for backward compatibility with existing accounting import flows.
    STATUS_APPROVED = "approved"
    STATUS_SKIPPED = "skipped"
    STATUS_BOOKED = "booked"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending Review"),
        (STATUS_MATCHED, "Matched"),
        (STATUS_CATEGORIZED, "Categorized"),
        (STATUS_EXCLUDED, "Excluded"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_SKIPPED, "Skipped"),
        (STATUS_BOOKED, "Booked"),
    ]

    transaction_import = models.ForeignKey(
        TransactionImport,
        on_delete=models.CASCADE,
        related_name="transactions",
        null=True,
        blank=True,
    )
    bank_account = models.ForeignKey(
        "BankAccount",
        on_delete=models.CASCADE,
        related_name="imported_transactions",
        null=True,
        blank=True,
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="imported_transactions",
    )
    date = models.DateField()
    description = models.CharField(max_length=500)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    reference = models.CharField(max_length=100, blank=True, default="")
    category = models.ForeignKey(
        "AccountingCategory",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="imported_transactions",
    )
    property_link = models.ForeignKey(
        "Property",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="imported_transactions",
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    journal_entry = models.ForeignKey(
        "JournalEntry",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="imported_transactions",
    )
    transaction_hash = models.CharField(max_length=64, blank=True, default="", db_index=True)
    is_duplicate = models.BooleanField(default=False)
    raw_data = models.JSONField(default=dict, blank=True)
    source = models.CharField(
        max_length=20,
        default="manual",
        choices=[
            ("plaid", "Plaid"),
            ("csv", "CSV Import"),
            ("manual", "Manual Entry"),
        ],
    )
    created_at = models.DateTimeField(default=timezone.now, blank=True)

    class Meta:
        ordering = ["-date", "id"]

    def __str__(self):
        return f"Imported tx {self.id} ({self.amount})"

    @property
    def transaction_date(self):
        return self.date

    @transaction_date.setter
    def transaction_date(self, value):
        self.date = value


class ClassificationRule(models.Model):
    MATCH_FIELD_DESCRIPTION = "description"
    MATCH_FIELD_REFERENCE = "reference"
    MATCH_FIELD_CHOICES = [
        (MATCH_FIELD_DESCRIPTION, "Description"),
        (MATCH_FIELD_REFERENCE, "Reference"),
    ]

    MATCH_TYPE_CONTAINS = "contains"
    MATCH_TYPE_STARTS_WITH = "starts_with"
    MATCH_TYPE_EXACT = "exact"
    MATCH_TYPE_CHOICES = [
        (MATCH_TYPE_CONTAINS, "Contains"),
        (MATCH_TYPE_STARTS_WITH, "Starts With"),
        (MATCH_TYPE_EXACT, "Exact Match"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="classification_rules",
    )
    pattern = models.CharField(max_length=200, blank=True)
    match_field = models.CharField(max_length=20, choices=MATCH_FIELD_CHOICES, default=MATCH_FIELD_DESCRIPTION)
    match_type = models.CharField(max_length=20, choices=MATCH_TYPE_CHOICES, default=MATCH_TYPE_CONTAINS)
    match_value = models.CharField(max_length=255, blank=True)
    category = models.ForeignKey(
        "AccountingCategory",
        on_delete=models.CASCADE,
        related_name="classification_rules",
    )
    property_link = models.ForeignKey(
        "Property",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="classification_rules",
    )
    priority = models.IntegerField(default=0)
    is_active = models.BooleanField(default=True)
    times_used = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-priority", "match_value"]

    def __str__(self):
        rule_pattern = self.pattern or self.match_value
        return f"{self.organization_id} rule: {self.match_type} {self.match_field} '{rule_pattern}'"

    def save(self, *args, **kwargs):
        if self.pattern and not self.match_value:
            self.match_value = self.pattern
        elif self.match_value and not self.pattern:
            self.pattern = self.match_value
        super().save(*args, **kwargs)
class JournalEntry(models.Model):
    STATUS_DRAFT = "draft"
    STATUS_POSTED = "posted"
    STATUS_REVERSED = "reversed"
    STATUS_VOIDED = "voided"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_POSTED, "Posted"),
        (STATUS_REVERSED, "Reversed"),
        (STATUS_VOIDED, "Voided"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="journal_entries",
    )
    entry_date = models.DateField()
    memo = models.CharField(max_length=500)
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default=STATUS_DRAFT,
    )
    source_type = models.CharField(max_length=50, blank=True)
    source_id = models.IntegerField(null=True, blank=True)
    property = models.ForeignKey(
        Property,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="journal_entries",
    )
    is_adjusting = models.BooleanField(default=False)
    reversed_by = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reversal_of",
    )
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    posted_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Journal Entry #{self.id} ({self.entry_date})"


class JournalEntryLine(models.Model):
    journal_entry = models.ForeignKey(
        JournalEntry,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="journal_entry_lines",
    )
    account = models.ForeignKey(
        AccountingCategory,
        on_delete=models.PROTECT,
        related_name="journal_lines",
    )
    debit_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    credit_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    description = models.CharField(max_length=300, blank=True)
    property = models.ForeignKey(
        Property,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="journal_entry_lines",
    )
    unit = models.ForeignKey(
        Unit,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="journal_entry_lines",
    )
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="journal_entry_lines",
    )
    lease = models.ForeignKey(
        Lease,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="journal_entry_lines",
    )
    vendor = models.CharField(max_length=200, blank=True)
    reference = models.CharField(max_length=100, blank=True)

    def clean(self):
        super().clean()
        debit_positive = self.debit_amount > 0
        credit_positive = self.credit_amount > 0
        if debit_positive == credit_positive:
            raise ValidationError(
                "Each journal line must have exactly one of debit_amount or credit_amount greater than 0."
            )


class JournalEntryTemplate(models.Model):
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="journal_entry_templates",
    )
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    lines_template = models.JSONField(default=list)
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        related_name="journal_entry_templates",
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ["organization", "name"]
        ordering = ["name"]

    def __str__(self):
        return f"{self.organization_id}: {self.name}"


class AccountingPeriod(models.Model):
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="accounting_periods",
    )
    period_start = models.DateField()
    period_end = models.DateField()
    is_locked = models.BooleanField(default=False)
    locked_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="locked_accounting_periods",
    )
    locked_at = models.DateTimeField(null=True, blank=True)
    close_snapshot = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [
            ("organization", "period_start", "period_end"),
        ]

    def __str__(self):
        return f"Period {self.period_start} - {self.period_end} ({self.organization_id})"


class Budget(models.Model):
    STATUS_DRAFT = "draft"
    STATUS_APPROVED = "approved"
    STATUS_LOCKED = "locked"

    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_LOCKED, "Locked"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="budgets",
    )
    name = models.CharField(max_length=200)
    fiscal_year = models.IntegerField()
    property = models.ForeignKey(
        Property,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="budgets",
    )
    is_active = models.BooleanField(default=True)
    status = models.CharField(
        max_length=12,
        choices=STATUS_CHOICES,
        default=STATUS_DRAFT,
    )
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [
            ("organization", "name", "fiscal_year"),
        ]

    def __str__(self):
        scope = f" (Property {self.property_id})" if self.property_id else " (Org-wide)"
        return f"{self.name} ({self.fiscal_year}){scope}"


class BudgetLine(models.Model):
    budget = models.ForeignKey(
        Budget,
        on_delete=models.CASCADE,
        related_name="lines",
    )
    account = models.ForeignKey(
        AccountingCategory,
        on_delete=models.PROTECT,
        related_name="budget_lines",
    )
    jan = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    feb = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    mar = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    apr = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    may = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    jun = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    jul = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    aug = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    sep = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    oct = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    nov = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    dec = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    notes = models.TextField(blank=True)

    class Meta:
        unique_together = [("budget", "account")]

    @property
    def annual_total(self):
        return (
            (self.jan or Decimal("0.00"))
            + (self.feb or Decimal("0.00"))
            + (self.mar or Decimal("0.00"))
            + (self.apr or Decimal("0.00"))
            + (self.may or Decimal("0.00"))
            + (self.jun or Decimal("0.00"))
            + (self.jul or Decimal("0.00"))
            + (self.aug or Decimal("0.00"))
            + (self.sep or Decimal("0.00"))
            + (self.oct or Decimal("0.00"))
            + (self.nov or Decimal("0.00"))
            + (self.dec or Decimal("0.00"))
        )


class RecurringTransaction(models.Model):
    FREQUENCY_MONTHLY = "monthly"
    FREQUENCY_QUARTERLY = "quarterly"
    FREQUENCY_ANNUALLY = "annually"
    FREQUENCY_WEEKLY = "weekly"
    FREQUENCY_CHOICES = [
        (FREQUENCY_MONTHLY, "Monthly"),
        (FREQUENCY_QUARTERLY, "Quarterly"),
        (FREQUENCY_ANNUALLY, "Annually"),
        (FREQUENCY_WEEKLY, "Weekly"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="recurring_transactions",
    )
    name = models.CharField(max_length=200)
    description = models.CharField(max_length=255, blank=True, default="")
    amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    debit_account = models.ForeignKey(
        AccountingCategory,
        on_delete=models.PROTECT,
        related_name="recurring_debit_transactions",
        null=True,
        blank=True,
    )
    credit_account = models.ForeignKey(
        AccountingCategory,
        on_delete=models.PROTECT,
        related_name="recurring_credit_transactions",
        null=True,
        blank=True,
    )
    property = models.ForeignKey(
        Property,
        on_delete=models.SET_NULL,
        related_name="recurring_transactions",
        null=True,
        blank=True,
    )
    frequency = models.CharField(max_length=20, choices=FREQUENCY_CHOICES)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    next_run_date = models.DateField()
    last_run_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    template_data = models.JSONField(default=dict)
    auto_post = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        related_name="created_recurring_transactions",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Recurring {self.name} ({self.frequency})"


class BlogPost(models.Model):
    CATEGORY_PRODUCT_UPDATES = "product_updates"
    CATEGORY_PROPERTY_MANAGEMENT = "property_management"
    CATEGORY_ACCOUNTING = "accounting"
    CATEGORY_AI_TECHNOLOGY = "ai_technology"
    CATEGORY_TIPS_TRICKS = "tips_tricks"
    CATEGORY_INDUSTRY_NEWS = "industry_news"
    CATEGORY_CHOICES = [
        (CATEGORY_PRODUCT_UPDATES, "Product Updates"),
        (CATEGORY_PROPERTY_MANAGEMENT, "Property Management"),
        (CATEGORY_ACCOUNTING, "Accounting"),
        (CATEGORY_AI_TECHNOLOGY, "AI Technology"),
        (CATEGORY_TIPS_TRICKS, "Tips & Tricks"),
        (CATEGORY_INDUSTRY_NEWS, "Industry News"),
    ]

    title = models.CharField(max_length=200)
    slug = models.SlugField(max_length=200, unique=True)
    excerpt = models.TextField(max_length=300)
    content = models.TextField()
    author_name = models.CharField(max_length=100, default="Onyx PM Team")
    category = models.CharField(max_length=50, choices=CATEGORY_CHOICES)
    tags = models.CharField(max_length=300, blank=True, default="")
    featured_image_url = models.URLField(blank=True, default="")
    is_published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    read_time_minutes = models.IntegerField(default=5)
    meta_description = models.CharField(max_length=160, blank=True, default="")

    class Meta:
        ordering = ["-published_at"]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.title)
        if self.is_published and not self.published_at:
            self.published_at = now()
        super().save(*args, **kwargs)


class LateFeeRule(models.Model):
    TYPE_FLAT = "flat"
    TYPE_PERCENTAGE = "percentage"
    TYPE_CHOICES = [
        (TYPE_FLAT, "Flat"),
        (TYPE_PERCENTAGE, "Percentage"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="late_fee_rules",
        null=True,
        blank=True,
    )
    name = models.CharField(max_length=120)
    grace_period_days = models.IntegerField(default=5)
    fee_type = models.CharField(max_length=20, choices=TYPE_CHOICES)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    max_fee = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    is_active = models.BooleanField(default=True)
    apply_to_all = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"LateFeeRule {self.name} ({self.fee_type})"


class ManagementFeeRule(models.Model):
    TYPE_PERCENT_COLLECTED = "percent_collected"
    TYPE_PERCENT_GROSS = "percent_gross"
    TYPE_FLAT = "flat"
    TYPE_CHOICES = [
        (TYPE_PERCENT_COLLECTED, "Percent of Collected"),
        (TYPE_PERCENT_GROSS, "Percent of Gross"),
        (TYPE_FLAT, "Flat Amount"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="management_fee_rules",
    )
    property = models.ForeignKey(
        Property,
        on_delete=models.CASCADE,
        related_name="management_fee_rules",
    )
    fee_type = models.CharField(max_length=20, choices=TYPE_CHOICES)
    rate = models.DecimalField(max_digits=10, decimal_places=2, validators=[MinValueValidator(Decimal("0.00"))])
    minimum_fee = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    is_active = models.BooleanField(default=True)
    effective_start_date = models.DateField(null=True, blank=True)
    effective_end_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "property"],
                condition=Q(is_active=True),
                name="uniq_active_management_fee_rule_per_property",
            ),
        ]

    def __str__(self):
        property_name = self.property.name if self.property_id else "Global"
        return f"ManagementFeeRule #{self.id} ({self.fee_type}) for {property_name}"


class OwnerStatement(models.Model):
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="owner_statements",
    )
    property = models.ForeignKey(
        Property,
        on_delete=models.CASCADE,
        related_name="owner_statements",
    )
    period_start = models.DateField()
    period_end = models.DateField()
    total_income = models.DecimalField(max_digits=12, decimal_places=2)
    total_expenses = models.DecimalField(max_digits=12, decimal_places=2)
    net_income = models.DecimalField(max_digits=12, decimal_places=2)
    generated_at = models.DateTimeField(auto_now_add=True)
    generated_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="generated_owner_statements",
    )
    data = models.JSONField(default=dict)

    class Meta:
        ordering = ["-generated_at"]

    def __str__(self):
        return f"Statement #{self.id} for {self.property.name} ({self.period_start} to {self.period_end})"


class OwnerDistribution(models.Model):
    METHOD_CHECK = "check"
    METHOD_ACH = "ach"
    METHOD_MANUAL = "manual"
    METHOD_CHOICES = [
        (METHOD_CHECK, "Check"),
        (METHOD_ACH, "ACH"),
        (METHOD_MANUAL, "Manual"),
    ]

    STATUS_DRAFT = "draft"
    STATUS_PAID = "paid"
    STATUS_CANCELLED = "cancelled"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_PAID, "Paid"),
        (STATUS_CANCELLED, "Cancelled"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="owner_distributions",
    )
    property = models.ForeignKey(
        Property,
        on_delete=models.CASCADE,
        related_name="owner_distributions",
    )
    period_start = models.DateField()
    period_end = models.DateField()
    gross_income = models.DecimalField(max_digits=12, decimal_places=2)
    total_expenses = models.DecimalField(max_digits=12, decimal_places=2)
    management_fees = models.DecimalField(max_digits=12, decimal_places=2)
    reserve_holdback = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    distributable_amount = models.DecimalField(max_digits=12, decimal_places=2)
    distribution_amount = models.DecimalField(max_digits=12, decimal_places=2)
    method = models.CharField(max_length=10, choices=METHOD_CHOICES, default=METHOD_CHECK)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default=STATUS_DRAFT)
    journal_entry = models.ForeignKey(
        JournalEntry,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="owner_distributions",
    )
    reference_number = models.CharField(max_length=64, blank=True)
    paid_date = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["organization", "property", "status"],
                name="owner_dist_org_prop_status_idx",
            ),
        ]

    def __str__(self):
        return (
            f"Owner distribution #{self.id} for {self.property.name} "
            f"({self.period_start} to {self.period_end})"
        )


class BankReconciliation(models.Model):
    STATUS_IN_PROGRESS = "in_progress"
    STATUS_COMPLETED = "completed"
    STATUS_CHOICES = [
        (STATUS_IN_PROGRESS, "In Progress"),
        (STATUS_COMPLETED, "Completed"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="bank_reconciliations",
    )
    account = models.ForeignKey(
        AccountingCategory,
        on_delete=models.CASCADE,
        related_name="bank_reconciliations",
    )
    start_date = models.DateField()
    end_date = models.DateField()
    statement_ending_balance = models.DecimalField(max_digits=12, decimal_places=2)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_IN_PROGRESS)
    created_by = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="created_bank_reconciliations",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(default="", blank=True)

    def __str__(self):
        return (
            f"Reconciliation #{self.id} ({self.account_id}) "
            f"{self.start_date} to {self.end_date}"
        )


class ReconciliationMatch(models.Model):
    MATCH_TYPE_AUTO = "auto"
    MATCH_TYPE_MANUAL = "manual"
    MATCH_TYPE_ADJUSTMENT = "adjustment"
    MATCH_TYPE_EXCLUDED = "excluded"
    MATCH_TYPE_CHOICES = [
        (MATCH_TYPE_AUTO, "Auto-Matched"),
        (MATCH_TYPE_MANUAL, "Manually Matched"),
        (MATCH_TYPE_ADJUSTMENT, "Adjustment"),
        (MATCH_TYPE_EXCLUDED, "Excluded"),
    ]

    reconciliation = models.ForeignKey(
        BankReconciliation,
        on_delete=models.CASCADE,
        related_name="matches",
    )
    imported_transaction = models.ForeignKey(
        "ImportedTransaction",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    journal_entry_line = models.ForeignKey(
        "JournalEntryLine",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    match_type = models.CharField(max_length=20, choices=MATCH_TYPE_CHOICES, default=MATCH_TYPE_MANUAL)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return (
            f"ReconciliationMatch #{self.id} (recon={self.reconciliation_id}, "
            f"type={self.match_type})"
        )


class Lead(models.Model):
    SOURCE_LISTING = "listing"
    SOURCE_ZILLOW = "zillow"
    SOURCE_APARTMENTS_COM = "apartments_com"
    SOURCE_REALTOR_COM = "realtor_com"
    SOURCE_REFERRAL = "referral"
    SOURCE_WALK_IN = "walk_in"
    SOURCE_PHONE = "phone"
    SOURCE_EMAIL = "email"
    SOURCE_SOCIAL_MEDIA = "social_media"
    SOURCE_OTHER = "other"
    SOURCE_CHOICES = [
        (SOURCE_LISTING, "Listing Page"),
        (SOURCE_ZILLOW, "Zillow"),
        (SOURCE_APARTMENTS_COM, "Apartments.com"),
        (SOURCE_REALTOR_COM, "Realtor.com"),
        (SOURCE_REFERRAL, "Referral"),
        (SOURCE_WALK_IN, "Walk-In"),
        (SOURCE_PHONE, "Phone Call"),
        (SOURCE_EMAIL, "Email"),
        (SOURCE_SOCIAL_MEDIA, "Social Media"),
        (SOURCE_OTHER, "Other"),
    ]

    STAGE_NEW = "new"
    STAGE_CONTACTED = "contacted"
    STAGE_TOUR_SCHEDULED = "tour_scheduled"
    STAGE_TOUR_COMPLETED = "tour_completed"
    STAGE_APPLIED = "applied"
    STAGE_LEASED = "leased"
    STAGE_LOST = "lost"
    STAGE_CHOICES = [
        (STAGE_NEW, "New"),
        (STAGE_CONTACTED, "Contacted"),
        (STAGE_TOUR_SCHEDULED, "Tour Scheduled"),
        (STAGE_TOUR_COMPLETED, "Tour Completed"),
        (STAGE_APPLIED, "Applied"),
        (STAGE_LOST, "Lost"),
    ]

    PRIORITY_HOT = "hot"
    PRIORITY_WARM = "warm"
    PRIORITY_COLD = "cold"
    PRIORITY_CHOICES = [
        (PRIORITY_HOT, "Hot"),
        (PRIORITY_WARM, "Warm"),
        (PRIORITY_COLD, "Cold"),
    ]

    organization = models.ForeignKey("Organization", on_delete=models.CASCADE, related_name="leads")

    # Contact info
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    email = models.EmailField(blank=True, default="")
    phone = models.CharField(max_length=20, blank=True, default="")

    # Pipeline
    source = models.CharField(max_length=30, choices=SOURCE_CHOICES, default=SOURCE_LISTING)
    stage = models.CharField(max_length=20, choices=STAGE_CHOICES, default=STAGE_NEW)
    priority = models.CharField(max_length=10, choices=PRIORITY_CHOICES, default=PRIORITY_WARM)

    # Interest
    property = models.ForeignKey(
        "Property",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="leads",
    )
    unit = models.ForeignKey(
        "Unit",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="leads",
    )
    desired_move_in = models.DateField(null=True, blank=True)
    budget_min = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    budget_max = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    bedrooms_needed = models.IntegerField(null=True, blank=True)

    # Conversion tracking
    application = models.ForeignKey(
        "RentalApplication",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="lead",
    )
    tenant = models.ForeignKey(
        "Tenant",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="lead",
    )

    # Tour
    tour_date = models.DateTimeField(null=True, blank=True)
    tour_notes = models.TextField(blank=True, default="")

    # General
    notes = models.TextField(blank=True, default="")
    next_follow_up = models.DateTimeField(null=True, blank=True)
    last_activity_at = models.DateTimeField(null=True, blank=True)
    assigned_to = models.ForeignKey(
        "auth.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_leads",
    )
    lost_reason = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    last_contacted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.first_name} {self.last_name} ({self.stage})"

    @builtin_property
    def full_name(self):
        return f"{self.first_name} {self.last_name}"

    @builtin_property
    def days_in_pipeline(self):
        return (timezone.now() - self.created_at).days


class LeadActivity(models.Model):
    ACTIVITY_TYPE_NOTE = "note"
    ACTIVITY_TYPE_EMAIL_SENT = "email_sent"
    ACTIVITY_TYPE_EMAIL_RECEIVED = "email_received"
    ACTIVITY_TYPE_PHONE_CALL = "phone_call"
    ACTIVITY_TYPE_TOUR_SCHEDULED = "tour_scheduled"
    ACTIVITY_TYPE_TOUR_COMPLETED = "tour_completed"
    ACTIVITY_TYPE_TOUR_CANCELLED = "tour_cancelled"
    ACTIVITY_TYPE_STAGE_CHANGE = "stage_change"
    ACTIVITY_TYPE_APPLICATION_SUBMITTED = "application_submitted"
    ACTIVITY_TYPE_FOLLOW_UP = "follow_up"
    ACTIVITY_TYPE_SMS_SENT = "sms_sent"
    ACTIVITY_TYPE_CHOICES = [
        (ACTIVITY_TYPE_NOTE, "Note"),
        (ACTIVITY_TYPE_EMAIL_SENT, "Email Sent"),
        (ACTIVITY_TYPE_EMAIL_RECEIVED, "Email Received"),
        (ACTIVITY_TYPE_PHONE_CALL, "Phone Call"),
        (ACTIVITY_TYPE_TOUR_SCHEDULED, "Tour Scheduled"),
        (ACTIVITY_TYPE_TOUR_COMPLETED, "Tour Completed"),
        (ACTIVITY_TYPE_TOUR_CANCELLED, "Tour Cancelled"),
        (ACTIVITY_TYPE_STAGE_CHANGE, "Stage Changed"),
        (ACTIVITY_TYPE_APPLICATION_SUBMITTED, "Application Submitted"),
        (ACTIVITY_TYPE_FOLLOW_UP, "Follow-Up"),
        (ACTIVITY_TYPE_SMS_SENT, "SMS Sent"),
    ]

    lead = models.ForeignKey(Lead, on_delete=models.CASCADE, related_name="activities")
    activity_type = models.CharField(max_length=30, choices=ACTIVITY_TYPE_CHOICES)
    description = models.TextField()
    created_by = models.ForeignKey(
        "auth.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    # For email/message activities
    subject = models.CharField(max_length=200, blank=True, default="")
    body = models.TextField(blank=True, default="")

    class Meta:
        ordering = ["-created_at"]
        verbose_name_plural = "Lead activities"

    def __str__(self):
        return f"{self.activity_type}: {self.description[:50]}"


class AgentSkill(models.Model):
    STATUS_ACTIVE = "active"

    SKILL_TYPES = [
        ("collections", "Collections"),
        ("leasing", "Leasing"),
        ("maintenance", "Maintenance"),
        ("bookkeeping", "Bookkeeping"),
        ("compliance", "Compliance"),
        ("marketing", "Marketing"),
    ]

    name = models.CharField(max_length=100)
    skill_type = models.CharField(max_length=50, choices=SKILL_TYPES)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    organization = models.ForeignKey("Organization", on_delete=models.CASCADE, related_name="agent_skills")

    class Meta:
        unique_together = [
            ("organization", "skill_type"),
        ]

    def __str__(self):
        return self.name


class AgentChannelDefinition(models.Model):
    DOMAIN_MARKETING = "marketing"
    DOMAIN_SALES = "sales"
    DOMAIN_OPERATIONS = "operations"
    DOMAIN_FINANCE = "finance"
    DOMAIN_HR = "hr"
    DOMAIN_ITSM = "itsm"

    DOMAIN_CHOICES = [
        (DOMAIN_MARKETING, "Marketing"),
        (DOMAIN_SALES, "Sales"),
        (DOMAIN_OPERATIONS, "Operations"),
        (DOMAIN_FINANCE, "Finance"),
        (DOMAIN_HR, "HR"),
        (DOMAIN_ITSM, "ITSM"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="agent_channel_definitions",
    )
    channel_key = models.CharField(max_length=50)
    domain_key = models.CharField(max_length=50, choices=DOMAIN_CHOICES)
    label = models.CharField(max_length=100)
    code = models.CharField(max_length=12, blank=True, default="")
    icon = models.CharField(max_length=80, blank=True, default="")
    color = models.CharField(max_length=20, blank=True, default="")
    is_active = models.BooleanField(default=True)
    sort_order = models.IntegerField(default=0)
    aliases = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [
            ("organization", "channel_key"),
        ]
        ordering = ["sort_order", "label", "id"]
        indexes = [
            models.Index(fields=["organization", "is_active", "sort_order"]),
            models.Index(fields=["organization", "domain_key"]),
        ]

    def __str__(self):
        return f"{self.organization_id}:{self.channel_key}"


class AgentTask(models.Model):
    STATUS_PENDING = "pending"
    STATUS_AWAITING_INPUT = "awaiting_input"
    STATUS_APPROVED = "approved"
    STATUS_EXECUTING = "executing"
    STATUS_COMPLETED = "completed"
    STATUS_DISMISSED = "dismissed"
    STATUS_FAILED = "failed"
    STATUS_AUTO_RESOLVED = "auto_resolved"

    PRIORITY_LOW = "low"
    PRIORITY_MEDIUM = "medium"
    PRIORITY_HIGH = "high"
    PRIORITY_URGENT = "urgent"

    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_AWAITING_INPUT, "Awaiting Input"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_EXECUTING, "Executing"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_DISMISSED, "Dismissed"),
        (STATUS_FAILED, "Failed"),
    ]

    PRIORITY_CHOICES = [
        (PRIORITY_LOW, "Low"),
        (PRIORITY_MEDIUM, "Medium"),
        (PRIORITY_HIGH, "High"),
        (PRIORITY_URGENT, "Urgent"),
    ]

    SOURCE_CHOICES = [
        ("scan", "Skill Scan"),
        ("chat", "Chat"),
        ("manual", "Manual"),
        ("event", "Event-Driven"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="agent_tasks"
    )
    skill = models.ForeignKey(
        AgentSkill, on_delete=models.SET_NULL, null=True, blank=True, related_name="tasks"
    )
    custom_skill = models.ForeignKey(
        "CustomSkill",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="agent_tasks",
    )
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    priority = models.CharField(max_length=20, choices=PRIORITY_CHOICES, default="medium")
    proposed_action = models.JSONField(default=dict, blank=True)
    suggested_actions = models.JSONField(default=list, blank=True)
    skill_snapshot = models.JSONField(default=dict, blank=True)
    executed_action = models.JSONField(default=dict, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    result = models.JSONField(default=dict, blank=True)
    input_prompt = models.TextField(blank=True)
    user_input = models.TextField(blank=True)
    related_object_type = models.CharField(max_length=50, blank=True)
    related_object_id = models.IntegerField(null=True, blank=True)
    created_by = models.ForeignKey(
        User, on_delete=models.SET_NULL, null=True, blank=True, related_name="created_agent_tasks"
    )
    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default="scan")
    agent_profile = models.ForeignKey(
        "AgentProfile",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tasks",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"[{self.status}] {self.title}"


class AgentMemory(models.Model):
    MEMORY_TYPES = [
        ("interaction", "Interaction"),
        ("reasoning", "Reasoning"),
    ]

    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="agent_memories",
    )
    entity_type = models.CharField(max_length=60, db_index=True)
    entity_id = models.CharField(max_length=255, db_index=True)
    memory_type = models.CharField(max_length=30, choices=MEMORY_TYPES, default="interaction", db_index=True)
    content = models.TextField()
    summary = models.TextField(blank=True, default="")
    confidence = models.DecimalField(
        max_digits=4,
        decimal_places=3,
        default=1.0,
        validators=[MinValueValidator(0.0), MaxValueValidator(1.0)],
    )
    channel = models.CharField(max_length=80, blank=True, default="")
    source = models.CharField(max_length=80, blank=True, default="")
    payload = models.JSONField(blank=True, default=dict)
    is_active = models.BooleanField(default=True, db_index=True)
    expires_at = models.DateTimeField(blank=True, null=True, db_index=True)
    created_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="agent_memories",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["organization", "entity_type", "entity_id"]),
            models.Index(fields=["organization", "memory_type", "created_at"]),
            models.Index(fields=["organization", "channel", "created_at"]),
            models.Index(fields=["organization", "expires_at"]),
            models.Index(fields=["organization", "is_active", "created_at"]),
        ]

    def __str__(self):
        return (
            f"{self.memory_type}:{self.entity_type}:{self.entity_id} "
            f"for {self.organization_id}"
        )


class AgentEvent(models.Model):
    STATUS_EMITTED = "emitted"
    STATUS_PROCESSED = "processed"
    STATUS_NO_MATCH = "no_match"
    STATUS_DEDUPLICATED = "deduplicated"
    STATUS_FAILED = "failed"

    STATUS_CHOICES = [
        (STATUS_EMITTED, "Emitted"),
        (STATUS_PROCESSED, "Processed"),
        (STATUS_NO_MATCH, "No Matching Agent"),
        (STATUS_DEDUPLICATED, "Deduplicated"),
        (STATUS_FAILED, "Failed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    event_type = models.CharField(max_length=100, db_index=True)
    channel = models.CharField(max_length=50, blank=True, default="", db_index=True)
    payload = models.JSONField(default=dict, blank=True)
    source_model = models.CharField(max_length=100, blank=True, default="")
    source_id = models.CharField(max_length=100, blank=True, default="")
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="agent_events",
        null=True,
        blank=True,
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_EMITTED)
    tasks_created = models.IntegerField(default=0)
    error_message = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    processed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["event_type", "status"]),
            models.Index(fields=["channel", "created_at"]),
            models.Index(fields=["source_model", "source_id"]),
        ]

    def __str__(self):
        return f"{self.event_type} ({self.status}) - {self.created_at}"


class AgentActivityLog(models.Model):
    EVENT_TYPES = [
        ("scan_started", "Scan Started"),
        ("scan_completed", "Scan Completed"),
        ("task_created", "Task Created"),
        ("action_executed", "Action Executed"),
        ("action_failed", "Action Failed"),
        ("skill_triggered", "Skill Triggered"),
        ("alias_resolved", "Alias Resolved"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="agent_activity_logs"
    )
    event_type = models.CharField(max_length=50)
    actor = models.CharField(max_length=100, blank=True)
    target_type = models.CharField(max_length=50, blank=True)
    target_id = models.CharField(max_length=50, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["organization", "created_at"]),
            models.Index(fields=["organization", "event_type"]),
        ]


class AgentChatMessage(models.Model):
    ROLE_CHOICES = [
        ("user", "User"),
        ("assistant", "Assistant"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="agent_chats"
    )
    user = models.ForeignKey(
        User, on_delete=models.CASCADE, related_name="agent_chats"
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES)
    content = models.TextField()
    tasks_created = models.ManyToManyField(AgentTask, blank=True, related_name="source_messages")
    created_at = models.DateTimeField(auto_now_add=True)

class Meta:
    ordering = ["created_at"]


class AIUsageLog(models.Model):
    PROVIDER_ANTHROPIC = "anthropic"
    PROVIDER_OPENAI = "openai"
    PROVIDER_CHOICES = [
        (PROVIDER_ANTHROPIC, "Anthropic"),
        (PROVIDER_OPENAI, "OpenAI"),
    ]

    FEATURE_CHAT = "chat"
    FEATURE_SCAN_ENHANCE = "scan_enhance"
    FEATURE_SKILL_EXECUTION = "skill_execution"
    FEATURE_CHOICES = [
        (FEATURE_CHAT, "Chat"),
        (FEATURE_SCAN_ENHANCE, "Scan Enhancement"),
        (FEATURE_SKILL_EXECUTION, "Skill Execution"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="ai_usage_logs"
    )
    user = models.ForeignKey("auth.User", on_delete=models.SET_NULL, null=True, blank=True)
    provider = models.CharField(max_length=20, choices=PROVIDER_CHOICES)
    model = models.CharField(max_length=50)
    feature = models.CharField(max_length=50, choices=FEATURE_CHOICES)
    input_tokens = models.IntegerField(default=0)
    output_tokens = models.IntegerField(default=0)
    total_tokens = models.IntegerField(default=0)
    estimated_cost_usd = models.DecimalField(max_digits=10, decimal_places=6, default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class AgentProfile(models.Model):
    CHANNEL_CHOICES = [
        ("marketing", "Marketing"),
        ("sales", "Sales"),
        ("operations", "Operations"),
        ("finance", "Finance"),
        ("hr", "HR"),
        ("itsm", "ITSM"),
        ("custom", "Custom"),
    ]
    SCAN_INTERVAL_CHOICES = [
        ("manual", "Manual only"),
        ("5min", "Every 5 minutes"),
        ("15min", "Every 15 minutes"),
        ("30m", "Every 30 minutes"),
        ("1hour", "Every hour"),
        ("4h", "Every 4 hours"),
        ("6hour", "Every 6 hours"),
        ("daily", "Daily"),
        ("weekly", "Weekly"),
    ]
    SCAN_FREQUENCY_CHOICES = [
        ("manual", "Manual only"),
        ("15m", "Every 15 minutes"),
        ("30m", "Every 30 minutes"),
        ("1h", "Every hour"),
        ("4h", "Every 4 hours"),
        ("daily", "Once daily"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="agent_profiles"
    )
    name = models.CharField(max_length=100)
    channel = models.CharField(max_length=50, choices=CHANNEL_CHOICES, default="custom")
    channel_key = models.CharField(max_length=50, blank=True, default="", db_index=True)
    description = models.TextField(blank=True)
    icon_color = models.CharField(max_length=20, default="#7c3aed")
    skills = models.JSONField(
        default=list,
        blank=True,
        help_text="List of skill registry keys this agent can use, e.g. ['send_notice', 'apply_late_fee']",
    )
    is_active = models.BooleanField(default=True)
    last_scanned_at = models.DateTimeField(null=True, blank=True)
    scan_interval = models.CharField(
        max_length=20,
        choices=SCAN_INTERVAL_CHOICES,
        default="1hour",
    )
    scan_frequency = models.CharField(
        max_length=10,
        choices=SCAN_FREQUENCY_CHOICES,
        default="1h",
    )
    ai_enhanced = models.BooleanField(
        default=False,
        help_text="When enabled, scan results are processed by AI for smarter descriptions and contextual suggestions",
    )
    auto_execute = models.BooleanField(
        default=False,
    )
    TRIGGER_MODE_CHOICES = [
        ("periodic", "Periodic"),
        ("always_on", "Always On"),
        ("manual", "Manual"),
    ]
    AUTONOMY_LEVEL_CHOICES = [
        ("approval_required", "Approval Required"),
        ("semi", "Semi"),
        ("full", "Full"),
    ]
    THINKING_LEVEL_CHOICES = [
        ("fast", "Fast"),
        ("standard", "Standard"),
        ("deep", "Deep"),
    ]
    COMMUNICATION_GATE_CHOICES = [
        ("none", "None"),
        ("external_only", "External Only"),
        ("legal_only", "Legal Only"),
        ("all", "All"),
    ]
    trigger_mode = models.CharField(
        max_length=20,
        choices=TRIGGER_MODE_CHOICES,
        default="periodic",
    )
    autonomy_level = models.CharField(
        max_length=20,
        choices=AUTONOMY_LEVEL_CHOICES,
        default="approval_required",
    )
    thinking_level = models.CharField(
        max_length=20,
        choices=THINKING_LEVEL_CHOICES,
        default="standard",
    )
    approval_threshold_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    communication_gate = models.CharField(
        max_length=20,
        choices=COMMUNICATION_GATE_CHOICES,
        default="external_only",
    )
    subscribed_events = models.JSONField(default=list, blank=True)
    is_default = models.BooleanField(
        default=False, help_text="True for the 6 system agents, prevents deletion"
    )
    created_by = models.ForeignKey(
        "auth.User", on_delete=models.SET_NULL, null=True, blank=True
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.channel})"


class CustomSkill(models.Model):
    SKILL_TEMPLATES = [
        ("send_email", "Send Email"),
        ("generate_document", "Generate Document"),
        ("schedule_followup", "Schedule Follow-up"),
        ("update_status", "Update Status"),
        ("log_note", "Log Internal Note"),
        ("send_sms", "Send SMS"),
    ]

    TRIGGER_TYPES = [
        ("scan", "Scan"),
        ("schedule", "Schedule"),
        ("event", "Event"),
        ("manual", "Manual"),
    ]

    PRIORITY_CHOICES = [
        ("low", "Low"),
        ("medium", "Medium"),
        ("high", "High"),
        ("ai_decide", "AI Decide"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="custom_skills"
    )
    name = models.CharField(
        max_length=100,
        help_text="Display name, e.g. 'Send Late Rent Reminder'",
    )
    key = models.SlugField(max_length=100)
    slug = models.SlugField(max_length=120)
    template_type = models.CharField(max_length=50, choices=SKILL_TEMPLATES)
    description = models.TextField(blank=True, help_text="What this skill does")
    configuration = models.JSONField(
        default=dict,
        blank=True,
        help_text=(
            "Template-specific config like email template ID, recipient rules, "
            "delay days, target status, etc."
        ),
    )
    icon_color = models.CharField(max_length=20, default="#7C5CFC", blank=True)
    trigger_type = models.CharField(max_length=20, default="scan", choices=TRIGGER_TYPES)
    trigger_conditions = models.JSONField(default=dict, blank=True)
    trigger_schedule = models.CharField(max_length=100, blank=True, default="")
    prompt_template = models.TextField(blank=True, default="")
    suggested_actions = models.JSONField(default=list, blank=True)
    default_priority = models.CharField(
        max_length=20, default="medium", choices=PRIORITY_CHOICES
    )
    output_chips = models.JSONField(default=list, blank=True)
    recommendation_template = models.TextField(blank=True, default="")
    is_active = models.BooleanField(default=True)
    is_stock = models.BooleanField(default=False)
    version = models.PositiveIntegerField(default=1)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_skills",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [("organization", "key"), ("organization", "slug")]
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.template_type})"


class Workflow(models.Model):
    TYPE_TEMPLATE = "template"
    TYPE_CUSTOM = "custom"
    WORKFLOW_TYPE_CHOICES = [
        (TYPE_TEMPLATE, "Built-in Template"),
        (TYPE_CUSTOM, "Custom"),
    ]

    TRIGGER_EVENT = "event"
    TRIGGER_MANUAL = "manual"
    TRIGGER_SCHEDULED = "scheduled"
    TRIGGER_CHOICES = [
        (TRIGGER_EVENT, "Event-Driven"),
        (TRIGGER_MANUAL, "Manual"),
        (TRIGGER_SCHEDULED, "Scheduled"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="workflows",
    )
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    channel = models.CharField(max_length=50, blank=True, default="")
    workflow_type = models.CharField(max_length=20, choices=WORKFLOW_TYPE_CHOICES, default=TYPE_CUSTOM)
    trigger_type = models.CharField(max_length=20, choices=TRIGGER_CHOICES, default=TRIGGER_MANUAL)
    trigger_event_type = models.CharField(max_length=100, blank=True, default="")
    canvas_edges = models.JSONField(default=list, blank=True)
    canvas_viewport = models.JSONField(default=dict, blank=True)
    canvas_orphans = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        "auth.User", on_delete=models.SET_NULL, null=True, blank=True
    )

    class Meta:
        ordering = ["name"]
        indexes = [
            models.Index(
                fields=["organization", "trigger_type", "trigger_event_type", "is_active"],
                name="prop_wf_org_trig_active_idx",
            ),
            models.Index(
                fields=["organization", "channel", "is_active"],
                name="prop_wf_org_channel_act_idx",
            ),
        ]

    def clean(self):
        super().clean()
        if self.trigger_type != self.TRIGGER_EVENT:
            return

        if not self.trigger_event_type:
            raise ValidationError(
                {"trigger_event_type": "Event-triggered workflows require a trigger event type."}
            )

        from .agent_events import EVENT_TYPE_CHANNEL_MAP

        expected_channel = EVENT_TYPE_CHANNEL_MAP.get(self.trigger_event_type)
        if not expected_channel:
            raise ValidationError(
                {"trigger_event_type": f"Unknown event type '{self.trigger_event_type}'."}
            )

        if self.channel and self.channel != expected_channel:
            raise ValidationError(
                {"channel": f"Channel must be '{expected_channel}' for event '{self.trigger_event_type}'."}
            )

        if not self.channel:
            self.channel = expected_channel

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class WorkflowStep(models.Model):
    TYPE_ACTION = "action"
    TYPE_CONDITION = "condition"
    TYPE_DELAY = "delay"
    TYPE_APPROVAL = "approval"
    TYPE_NOTIFICATION = "notification"
    STEP_TYPE_CHOICES = [
        (TYPE_ACTION, "Action"),
        (TYPE_CONDITION, "Condition Check"),
        (TYPE_DELAY, "Wait/Delay"),
        (TYPE_APPROVAL, "Human Approval"),
        (TYPE_NOTIFICATION, "Notification"),
    ]

    ON_FAILURE_STOP = "stop"
    ON_FAILURE_SKIP = "skip"
    ON_FAILURE_RETRY_ONCE = "retry_once"
    ON_FAILURE_NOTIFY = "notify"
    ON_FAILURE_CHOICES = [
        (ON_FAILURE_STOP, "Stop Workflow"),
        (ON_FAILURE_SKIP, "Skip and Continue"),
        (ON_FAILURE_RETRY_ONCE, "Retry Once"),
        (ON_FAILURE_NOTIFY, "Notify and Continue"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workflow = models.ForeignKey(Workflow, on_delete=models.CASCADE, related_name="steps")
    order = models.IntegerField(default=0)
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    skill_key = models.CharField(max_length=100, blank=True, default="")
    step_type = models.CharField(max_length=20, choices=STEP_TYPE_CHOICES, default=TYPE_ACTION)
    parameters = models.JSONField(default=dict, blank=True)
    condition = models.JSONField(default=dict, blank=True)
    delay_hours = models.IntegerField(default=0)
    delay_minutes = models.IntegerField(default=0)
    canvas_x = models.FloatField(default=0)
    canvas_y = models.FloatField(default=0)
    on_failure = models.CharField(
        max_length=10,
        choices=ON_FAILURE_CHOICES,
        default=ON_FAILURE_NOTIFY,
    )
    requires_approval = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["workflow", "order"]
        unique_together = [("workflow", "order")]
        indexes = [
            models.Index(
                fields=["workflow", "is_active", "order"],
                name="prop_wfs_wf_act_order_idx",
            ),
            models.Index(fields=["workflow", "step_type"], name="prop_wfs_wf_type_idx"),
        ]

    def __str__(self):
        return f"{self.workflow.name} - Step {self.order}: {self.name}"


class WorkflowRun(models.Model):
    STATUS_RUNNING = "running"
    STATUS_PAUSED = "paused"
    STATUS_COMPLETED = "completed"
    STATUS_FAILED = "failed"
    STATUS_CANCELLED = "cancelled"
    STATUS_CHOICES = [
        (STATUS_RUNNING, "Running"),
        (STATUS_PAUSED, "Paused"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_FAILED, "Failed"),
        (STATUS_CANCELLED, "Cancelled"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workflow = models.ForeignKey(Workflow, on_delete=models.CASCADE, related_name="runs")
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="workflow_runs",
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_RUNNING)
    input_data = models.JSONField(default=dict)
    current_step_order = models.IntegerField(default=0)
    triggered_by = models.CharField(max_length=50, default="manual")
    trigger_event = models.ForeignKey("AgentEvent", on_delete=models.SET_NULL, null=True, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    initiated_by = models.ForeignKey(
        "auth.User", on_delete=models.SET_NULL, null=True, blank=True
    )

    class Meta:
        ordering = ["-started_at"]
        indexes = [
            models.Index(
                fields=["organization", "status", "started_at"],
                name="prop_wfr_org_stat_start_idx",
            ),
            models.Index(
                fields=["workflow", "status", "started_at"],
                name="prop_wfr_wf_stat_start_idx",
            ),
        ]

    def __str__(self):
        return f"{self.workflow.name} run ({self.status}) - {self.started_at}"


class StepRun(models.Model):
    STATUS_PENDING = "pending"
    STATUS_RUNNING = "running"
    STATUS_WAITING_DELAY = "waiting_delay"
    STATUS_WAITING_APPROVAL = "waiting_approval"
    STATUS_COMPLETED = "completed"
    STATUS_SKIPPED = "skipped"
    STATUS_FAILED = "failed"
    STATUS_CHOICES = [
        (STATUS_PENDING, "Pending"),
        (STATUS_RUNNING, "Running"),
        (STATUS_WAITING_DELAY, "Waiting (Delay)"),
        (STATUS_WAITING_APPROVAL, "Waiting (Approval)"),
        (STATUS_COMPLETED, "Completed"),
        (STATUS_SKIPPED, "Skipped"),
        (STATUS_FAILED, "Failed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workflow_run = models.ForeignKey(WorkflowRun, on_delete=models.CASCADE, related_name="step_runs")
    workflow_step = models.ForeignKey(WorkflowStep, on_delete=models.CASCADE)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    input_data = models.JSONField(default=dict)
    output_data = models.JSONField(default=dict)
    error_message = models.TextField(blank=True, default="")
    retry_attempted = models.BooleanField(default=False)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    resume_at = models.DateTimeField(null=True, blank=True)
    approval_task = models.ForeignKey(
        "AgentTask",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="workflow_step_runs",
    )
    approved_by = models.ForeignKey(
        "auth.User", on_delete=models.SET_NULL, null=True, blank=True
    )
    approved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["workflow_step__order"]
        unique_together = [("workflow_run", "workflow_step")]
        indexes = [
            models.Index(fields=["status", "resume_at"], name="prop_sr_status_resume_idx"),
            models.Index(fields=["workflow_run", "status"], name="prop_sr_run_status_idx"),
        ]

    def __str__(self):
        return f"Step {self.workflow_step.order}: {self.workflow_step.name} ({self.status})"


class Customer(models.Model):
    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="customers"
    )
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=30, blank=True)

    company_name = models.CharField(max_length=200, blank=True)
    address_line1 = models.CharField(max_length=200, blank=True)
    address_line2 = models.CharField(max_length=200, blank=True)
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=50, blank=True)
    zip_code = models.CharField(max_length=20, blank=True)

    notes = models.TextField(blank=True)
    tags = models.JSONField(default=list, blank=True)
    source = models.CharField(max_length=50, blank=True, default="direct")

    lead = models.ForeignKey(
        "Lead", on_delete=models.SET_NULL, null=True, blank=True, related_name="converted_customers"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.full_name

    @builtin_property
    def full_name(self):
        return f"{self.first_name} {self.last_name}".strip()

    @builtin_property
    def full_address(self):
        line2 = self.address_line2.strip()
        parts = [self.address_line1.strip(), line2] if line2 else [self.address_line1.strip()]
        city = self.city.strip()
        state = self.state.strip()
        zip_code = self.zip_code.strip()
        city_state_zip = ", ".join(part for part in [city, state, zip_code] if part).strip()
        if city_state_zip:
            parts.append(city_state_zip)
        return ", ".join(part for part in parts if part)


class Review(models.Model):
    PLATFORM_GOOGLE = "google"
    PLATFORM_YELP = "yelp"
    PLATFORM_FACEBOOK = "facebook"
    PLATFORM_CHOICES = [
        (PLATFORM_GOOGLE, "Google"),
        (PLATFORM_YELP, "Yelp"),
        (PLATFORM_FACEBOOK, "Facebook"),
    ]

    STATUS_NEW = "new"
    STATUS_RESPONDED = "responded"
    STATUS_FLAGGED = "flagged"
    STATUS_CHOICES = [
        (STATUS_NEW, "New"),
        (STATUS_RESPONDED, "Responded"),
        (STATUS_FLAGGED, "Flagged"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="reviews"
    )
    customer = models.ForeignKey(
        "Customer", on_delete=models.SET_NULL, null=True, blank=True, related_name="reviews"
    )
    work_order = models.ForeignKey(
        "WorkOrder", on_delete=models.SET_NULL, null=True, blank=True, related_name="reviews"
    )
    platform = models.CharField(max_length=20, choices=PLATFORM_CHOICES)
    rating = models.IntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    review_text = models.TextField(blank=True)
    reviewer_name = models.CharField(max_length=100)
    review_date = models.DateTimeField()
    response_text = models.TextField(blank=True)
    response_date = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_NEW)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-review_date"]

    def __str__(self):
        return f"{self.reviewer_name} ({self.platform}) - {self.rating}★"


class Campaign(models.Model):
    CAMPAIGN_TYPE_EMAIL = "email"
    CAMPAIGN_TYPE_SMS = "sms"
    CAMPAIGN_TYPE_EMAIL_SMS = "email_sms"
    CAMPAIGN_TYPE_CHOICES = [
        (CAMPAIGN_TYPE_EMAIL, "Email"),
        (CAMPAIGN_TYPE_SMS, "SMS"),
        (CAMPAIGN_TYPE_EMAIL_SMS, "Email & SMS"),
    ]

    STATUS_DRAFT = "draft"
    STATUS_SCHEDULED = "scheduled"
    STATUS_SENDING = "sending"
    STATUS_SENT = "sent"
    STATUS_PAUSED = "paused"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_SCHEDULED, "Scheduled"),
        (STATUS_SENDING, "Sending"),
        (STATUS_SENT, "Sent"),
        (STATUS_PAUSED, "Paused"),
    ]

    AUDIENCE_TYPE_ALL_CUSTOMERS = "all_customers"
    AUDIENCE_TYPE_RECENT_CUSTOMERS = "recent_customers"
    AUDIENCE_TYPE_INACTIVE_CUSTOMERS = "inactive_customers"
    AUDIENCE_TYPE_AGREEMENT_HOLDERS = "agreement_holders"
    AUDIENCE_TYPE_CUSTOM = "custom"
    AUDIENCE_TYPE_CHOICES = [
        (AUDIENCE_TYPE_ALL_CUSTOMERS, "All Customers"),
        (AUDIENCE_TYPE_RECENT_CUSTOMERS, "Recent Customers"),
        (AUDIENCE_TYPE_INACTIVE_CUSTOMERS, "Inactive Customers"),
        (AUDIENCE_TYPE_AGREEMENT_HOLDERS, "Agreement Holders"),
        (AUDIENCE_TYPE_CUSTOM, "Custom Selection"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="campaigns"
    )
    name = models.CharField(max_length=200)
    campaign_type = models.CharField(max_length=30, choices=CAMPAIGN_TYPE_CHOICES)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_DRAFT)
    subject = models.CharField(max_length=300, blank=True)
    body = models.TextField(blank=True)
    template = models.CharField(max_length=50, blank=True)
    audience_type = models.CharField(max_length=30, choices=AUDIENCE_TYPE_CHOICES, default=AUDIENCE_TYPE_ALL_CUSTOMERS)
    audience_count = models.IntegerField(default=0)
    scheduled_date = models.DateTimeField(null=True, blank=True)
    sent_date = models.DateTimeField(null=True, blank=True)
    sent_count = models.IntegerField(default=0)
    opened_count = models.IntegerField(default=0)
    clicked_count = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.name


class PricebookCategory(models.Model):
    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="pricebook_categories"
    )
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    sort_order = models.IntegerField(default=0)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["sort_order", "name"]
        verbose_name_plural = "Pricebook categories"

    def __str__(self):
        return self.name


class PricebookItem(models.Model):
    UNIT_CHOICES = [
        ("each", "Each"),
        ("hour", "Hour"),
        ("sqft", "Square Foot"),
        ("linear_ft", "Linear Foot"),
        ("flat", "Flat"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="pricebook_items"
    )
    category = models.ForeignKey(
        PricebookCategory,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="items",
    )
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    sku = models.CharField(max_length=50, blank=True)
    unit_type = models.CharField(max_length=20, choices=UNIT_CHOICES, default="each")
    unit_price = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    cost = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    margin = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.00"))
    tax_rate = models.DecimalField(
        max_digits=5, decimal_places=2, default=Decimal("0.00")
    )
    is_taxable = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["category__sort_order", "name"]

    def __str__(self):
        return self.name


class Estimate(models.Model):
    STATUS_DRAFT = "draft"
    STATUS_SENT = "sent"
    STATUS_VIEWED = "viewed"
    STATUS_APPROVED = "approved"
    STATUS_DECLINED = "declined"
    STATUS_EXPIRED = "expired"
    STATUS_CONVERTED = "converted"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_SENT, "Sent"),
        (STATUS_VIEWED, "Viewed"),
        (STATUS_APPROVED, "Approved"),
        (STATUS_DECLINED, "Declined"),
        (STATUS_EXPIRED, "Expired"),
        (STATUS_CONVERTED, "Converted"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="estimates"
    )
    customer = models.ForeignKey(
        Customer, on_delete=models.CASCADE, related_name="estimates"
    )
    estimate_number = models.CharField(max_length=50, blank=True)
    title = models.CharField(max_length=200, blank=True)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_DRAFT)
    job_address_line1 = models.CharField(max_length=200, blank=True)
    job_address_line2 = models.CharField(max_length=200, blank=True)
    job_city = models.CharField(max_length=100, blank=True)
    job_state = models.CharField(max_length=50, blank=True)
    job_zip_code = models.CharField(max_length=20, blank=True)
    subtotal = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    discount_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    total = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    notes = models.TextField(blank=True)
    customer_message = models.TextField(blank=True)
    valid_until = models.DateField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    viewed_at = models.DateTimeField(null=True, blank=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    declined_at = models.DateTimeField(null=True, blank=True)
    approval_token = models.CharField(
        max_length=64, blank=True, unique=True, null=True
    )
    converted_job = models.ForeignKey(
        "WorkOrder",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="converted_jobs",
    )
    created_by = models.ForeignKey(
        "auth.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if not self.estimate_number:
            self.estimate_number = f"EST-{self.pk:05d}"
            super().save(update_fields=["estimate_number"])

    def recalculate_totals(self):
        subtotal = Decimal("0.00")
        tax_amount = Decimal("0.00")
        for line in self.lines.all():
            subtotal += line.line_total
            if line.is_taxable:
                tax_amount += line.tax_amount
        self.subtotal = subtotal
        self.tax_amount = tax_amount
        self.total = (subtotal + tax_amount - self.discount_amount).quantize(Decimal("0.01"))
        return self.total


class EstimateLine(models.Model):
    estimate = models.ForeignKey(Estimate, on_delete=models.CASCADE, related_name="lines")
    pricebook_item = models.ForeignKey(
        PricebookItem, on_delete=models.SET_NULL, null=True, blank=True
    )
    description = models.CharField(max_length=300)
    quantity = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("1.00"))
    unit_price = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.00"))
    is_taxable = models.BooleanField(default=True)
    sort_order = models.IntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "pk"]

    @builtin_property
    def line_total(self):
        return (self.quantity * self.unit_price).quantize(Decimal("0.01"))

    @builtin_property
    def tax_amount(self):
        if not self.is_taxable:
            return Decimal("0.00")
        return (self.line_total * (self.tax_rate / Decimal("100"))).quantize(Decimal("0.01"))

    def __str__(self):
        return f"{self.description} ({self.estimate_id})"


class ServiceAgreement(models.Model):
    FREQUENCY_MONTHLY = "monthly"
    FREQUENCY_QUARTERLY = "quarterly"
    FREQUENCY_SEMI_ANNUAL = "semi_annual"
    FREQUENCY_ANNUAL = "annual"
    FREQUENCY_CUSTOM = "custom"
    FREQUENCY_CHOICES = [
        (FREQUENCY_MONTHLY, "Monthly"),
        (FREQUENCY_QUARTERLY, "Quarterly"),
        (FREQUENCY_SEMI_ANNUAL, "Semi-Annual"),
        (FREQUENCY_ANNUAL, "Annual"),
        (FREQUENCY_CUSTOM, "Custom"),
    ]

    STATUS_DRAFT = "draft"
    STATUS_ACTIVE = "active"
    STATUS_PAUSED = "paused"
    STATUS_EXPIRED = "expired"
    STATUS_CANCELLED = "cancelled"
    STATUS_CHOICES = [
        (STATUS_DRAFT, "Draft"),
        (STATUS_ACTIVE, "Active"),
        (STATUS_PAUSED, "Paused"),
        (STATUS_EXPIRED, "Expired"),
        (STATUS_CANCELLED, "Cancelled"),
    ]

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="service_agreements"
    )
    customer = models.ForeignKey(
        Customer, on_delete=models.CASCADE, related_name="service_agreements"
    )
    agreement_number = models.CharField(max_length=50, blank=True)
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_DRAFT)
    frequency = models.CharField(
        max_length=20, choices=FREQUENCY_CHOICES, default=FREQUENCY_MONTHLY
    )
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    next_service_date = models.DateField(null=True, blank=True)
    subtotal = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    total = models.DecimalField(max_digits=12, decimal_places=2, default=Decimal("0.00"))
    notes = models.TextField(blank=True)
    customer_message = models.TextField(blank=True)
    auto_renew = models.BooleanField(default=False)
    approval_token = models.CharField(
        max_length=64, blank=True, unique=True, null=True
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        "auth.User",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if not self.agreement_number:
            self.agreement_number = f"SA-{self.pk:05d}"
            super().save(update_fields=["agreement_number"])

    def recalculate_totals(self):
        subtotal = Decimal("0.00")
        tax_amount = Decimal("0.00")
        for line in self.lines.all():
            subtotal += line.line_total
            if line.is_taxable:
                tax_amount += line.tax_amount
        self.subtotal = subtotal
        self.tax_amount = tax_amount
        self.total = (subtotal + tax_amount).quantize(Decimal("0.01"))
        return self.total

    @builtin_property
    def is_active(self):
        return (
            self.status == self.STATUS_ACTIVE
            and (self.end_date is None or self.end_date >= date.today())
        )


class ServiceAgreementLine(models.Model):
    agreement = models.ForeignKey(
        ServiceAgreement, on_delete=models.CASCADE, related_name="lines"
    )
    pricebook_item = models.ForeignKey(
        PricebookItem, on_delete=models.SET_NULL, null=True, blank=True
    )
    description = models.CharField(max_length=300)
    quantity = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("1.00"))
    unit_price = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=Decimal("0.00"))
    is_taxable = models.BooleanField(default=True)
    sort_order = models.IntegerField(default=0)

    class Meta:
        ordering = ["sort_order", "pk"]

    @builtin_property
    def line_total(self):
        return (self.quantity * self.unit_price).quantize(Decimal("0.01"))

    @builtin_property
    def tax_amount(self):
        if not self.is_taxable:
            return Decimal("0.00")
        return (self.line_total * (self.tax_rate / Decimal("100"))).quantize(
            Decimal("0.01")
        )


class LeaseEscalationRule(models.Model):
    ESCALATION_TYPE_FIXED_AMOUNT = "fixed_amount"
    ESCALATION_TYPE_PERCENTAGE = "percentage"
    ESCALATION_TYPE_CPI = "cpi"
    ESCALATION_TYPE_CHOICES = [
        (ESCALATION_TYPE_FIXED_AMOUNT, "Fixed Amount"),
        (ESCALATION_TYPE_PERCENTAGE, "Percentage"),
        (ESCALATION_TYPE_CPI, "CPI"),
    ]

    lease = models.ForeignKey(
        Lease,
        on_delete=models.CASCADE,
        related_name="escalation_rules",
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="lease_escalation_rules",
    )
    escalation_type = models.CharField(
        max_length=20,
        choices=ESCALATION_TYPE_CHOICES,
        default=ESCALATION_TYPE_PERCENTAGE,
    )
    value = models.DecimalField(max_digits=12, decimal_places=4)
    effective_date = models.DateField()
    frequency_months = models.IntegerField(default=12)
    next_run_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = [("lease", "effective_date")]
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["organization", "is_active", "next_run_date"]),
            models.Index(fields=["lease", "next_run_date"]),
        ]

    def save(self, *args, **kwargs):
        if self.frequency_months < 1:
            self.frequency_months = 1
        if not self.next_run_date:
            self.next_run_date = self.effective_date
        super().save(*args, **kwargs)

    def __str__(self):
        return (
            f"Lease {self.lease_id} {self.get_escalation_type_display()} "
            f"{self.value} every {self.frequency_months} month(s)"
        )


class LeaseRentHistory(models.Model):
    CHANGE_REASON_ESCALATION = "escalation"
    CHANGE_REASON_MANUAL = "manual"
    CHANGE_REASON_RENEWAL = "renewal"
    CHANGE_REASON_CHOICES = [
        (CHANGE_REASON_ESCALATION, "Escalation Rule"),
        (CHANGE_REASON_MANUAL, "Manual"),
        (CHANGE_REASON_RENEWAL, "Renewal"),
    ]

    lease = models.ForeignKey(
        Lease,
        on_delete=models.CASCADE,
        related_name="rent_change_history",
    )
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name="lease_rent_histories",
    )
    previous_rent = models.DecimalField(max_digits=12, decimal_places=2)
    new_rent = models.DecimalField(max_digits=12, decimal_places=2)
    change_amount = models.DecimalField(max_digits=12, decimal_places=2)
    change_reason = models.CharField(
        max_length=20,
        choices=CHANGE_REASON_CHOICES,
        default=CHANGE_REASON_ESCALATION,
    )
    effective_date = models.DateField()
    escalation_rule = models.ForeignKey(
        LeaseEscalationRule,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="history_entries",
    )
    applied_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="lease_rent_history_entries",
    )
    applied_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-effective_date", "-applied_at"]
        indexes = [
            models.Index(fields=["lease", "effective_date"]),
            models.Index(fields=["organization", "effective_date"]),
        ]

    def __str__(self):
        return (
            f"{self.lease_id}: {self.previous_rent} -> {self.new_rent} "
            f"({self.effective_date})"
        )
