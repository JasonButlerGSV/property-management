from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.db import transaction
from django.utils import timezone

from properties import utils as properties_utils
from properties.models import (
    AccountingCategory,
    Bill,
    BillPayment,
    Document,
    JournalEntry,
    JournalEntryLine,
    Lead,
    Lease,
    MaintenanceRequest,
    Message,
    Organization,
    Payment,
    Property,
    RentalApplication,
    ScreeningRequest,
    Tenant,
    Unit,
    UserProfile,
    Vendor,
    VendorInvoice,
    WorkOrder,
    WorkOrderNote,
)

DEMO_PREFIX = "DEMO"
DEMO_EMAIL_DOMAIN = "demo-onyx.pm"

_seed_depth = "standard"


def set_seed_depth(seed_depth="standard"):
    global _seed_depth
    if seed_depth not in {"minimal", "standard", "full"}:
        _seed_depth = "standard"
    else:
        _seed_depth = seed_depth


def _depth_ge(level):
    depth_order = {"minimal": 1, "standard": 2, "full": 3}
    return depth_order[_seed_depth] >= depth_order[level]


def _today():
    return timezone.localdate()


def _seed_tag(value):
    return f"{DEMO_PREFIX}: {value}"


def _seed_email(name):
    return f"{name}@{DEMO_EMAIL_DOMAIN}"


def _upsert(instance, updates):
    changed = []
    for key, value in updates.items():
        if getattr(instance, key) != value:
            setattr(instance, key, value)
            changed.append(key)
    if changed:
        instance.save(update_fields=changed)


def _ensure_profile(user_obj, role, tenant_obj=None, organization=None, *, is_org_admin=False):
    profile, _ = UserProfile.objects.get_or_create(
        user=user_obj,
        defaults={
            "role": role,
            "tenant": tenant_obj,
            "organization": organization,
            "is_org_admin": is_org_admin,
            "email_verified": True,
        },
    )
    _upsert(
        profile,
        {
            "role": role,
            "tenant": tenant_obj if role == UserProfile.ROLE_TENANT else None,
            "organization": organization,
            "is_org_admin": is_org_admin,
            "email_verified": True,
        },
    )
    return profile


def _delete_seeded(model_cls, org, field_name, value_prefix):
    if not org:
        return
    kwargs = {"organization": org, f"{field_name}__startswith": value_prefix}
    model_cls.objects.filter(**kwargs).delete()


def _get_demo_properties_payload():
    payloads = [
        {
            "name": _seed_tag("Property Riverside Apartments"),
            "address_line1": "1200 Riverside Ave",
            "address_line2": "",
            "city": "Denver",
            "state": "CO",
            "zip_code": "80220",
            "property_type": Property.PROPERTY_TYPE_RESIDENTIAL,
            "description": "Flagship Riverside demo building.",
            "units": [
                {
                    "unit_number": "101",
                    "bedrooms": 2,
                    "bathrooms": 2,
                    "square_feet": 980,
                    "rent_amount": "2450.00",
                    "is_listed": True,
                    "listing_title": "2 BR Riverside - Floor 1",
                },
                {
                    "unit_number": "102",
                    "bedrooms": 2,
                    "bathrooms": 1,
                    "square_feet": 860,
                    "rent_amount": "2280.00",
                    "is_listed": False,
                },
                {
                    "unit_number": "203",
                    "bedrooms": 3,
                    "bathrooms": 2,
                    "square_feet": 1250,
                    "rent_amount": "2950.00",
                    "is_listed": True,
                    "listing_title": "3 BR Riverside - Large",
                },
                {
                    "unit_number": "204",
                    "bedrooms": 1,
                    "bathrooms": 1,
                    "square_feet": 740,
                    "rent_amount": "2020.00",
                },
            ],
        },
        {
            "name": _seed_tag("Property Oak Street Duplex"),
            "address_line1": "410 Oak Street",
            "address_line2": "Suite 2",
            "city": "Denver",
            "state": "CO",
            "zip_code": "80203",
            "property_type": Property.PROPERTY_TYPE_RESIDENTIAL,
            "description": "Secondary Oak Street duplex listing.",
            "units": [
                {
                    "unit_number": "1A",
                    "bedrooms": 2,
                    "bathrooms": 1,
                    "square_feet": 1020,
                    "rent_amount": "2350.00",
                    "is_listed": True,
                    "listing_title": "2 BR Oak - Unit 1A",
                },
                {
                    "unit_number": "2B",
                    "bedrooms": 3,
                    "bathrooms": 2,
                    "square_feet": 1360,
                    "rent_amount": "2850.00",
                },
            ],
        },
    ]

    if _depth_ge("full"):
        payloads.append(
            {
                "name": _seed_tag("Property Pine Hill Lofts"),
                "address_line1": "901 Pine Ridge Rd",
                "city": "Denver",
                "state": "CO",
                "zip_code": "80215",
                "property_type": Property.PROPERTY_TYPE_RESIDENTIAL,
                "description": "Additional full-depth demo location.",
                "units": [
                    {
                        "unit_number": "A1",
                        "bedrooms": 1,
                        "bathrooms": 1,
                        "square_feet": 730,
                        "rent_amount": "1880.00",
                        "is_listed": True,
                        "listing_title": "Loft A1",
                    },
                    {
                        "unit_number": "B2",
                        "bedrooms": 2,
                        "bathrooms": 2,
                        "square_feet": 1220,
                        "rent_amount": "2540.00",
                    },
                ],
            }
        )
    return payloads


@transaction.atomic
def seed_demo_properties_and_units(org, user, *, force=False):
    if not org:
        return

    if force:
        _delete_seeded(Property, org, "name", _seed_tag("Property"))

    for property_payload in _get_demo_properties_payload():
        unit_payloads = property_payload.pop("units", [])
        property_obj, _ = Property.objects.get_or_create(
            organization=org,
            name=property_payload["name"],
            defaults={
                "address_line1": property_payload["address_line1"],
                "address_line2": property_payload.get("address_line2", ""),
                "city": property_payload["city"],
                "state": property_payload["state"],
                "zip_code": property_payload["zip_code"],
                "property_type": property_payload["property_type"],
                "description": property_payload["description"],
            },
        )
        _upsert(
            property_obj,
            {
                "address_line1": property_payload["address_line1"],
                "address_line2": property_payload.get("address_line2", ""),
                "city": property_payload["city"],
                "state": property_payload["state"],
                "zip_code": property_payload["zip_code"],
                "property_type": property_payload["property_type"],
                "description": property_payload["description"],
            },
        )

        for unit_payload in unit_payloads:
            unit_defaults = {
                "bedrooms": unit_payload["bedrooms"],
                "bathrooms": Decimal(f"{unit_payload['bathrooms']}.0")
                if isinstance(unit_payload["bathrooms"], int)
                else Decimal(str(unit_payload["bathrooms"])),
                "square_feet": unit_payload["square_feet"],
                "rent_amount": Decimal(unit_payload["rent_amount"]),
                "is_available": True,
                "is_listed": unit_payload.get("is_listed", False),
                "listing_title": unit_payload.get("listing_title", ""),
            }
            unit_obj, _ = Unit.objects.get_or_create(
                property=property_obj,
                organization=org,
                unit_number=unit_payload["unit_number"],
                defaults=unit_defaults,
            )
            _upsert(unit_obj, unit_defaults)


def _get_tenant_payloads():
    return [
        {
            "first_name": "Ava",
            "last_name": "Taylor",
            "email": _seed_email("tenant.ava"),
            "phone": "(555) 555-0101",
            "date_of_birth": _today().replace(year=_today().year - 28),
        },
        {
            "first_name": "Maya",
            "last_name": "Lopez",
            "email": _seed_email("tenant.maya"),
            "phone": "(555) 555-0102",
            "date_of_birth": _today().replace(year=_today().year - 32),
        },
        {
            "first_name": "Noah",
            "last_name": "Caldwell",
            "email": _seed_email("tenant.noah"),
            "phone": "(555) 555-0103",
            "date_of_birth": _today().replace(year=_today().year - 35),
        },
        {
            "first_name": "Evelyn",
            "last_name": "Park",
            "email": _seed_email("tenant.evelyn"),
            "phone": "(555) 555-0104",
            "date_of_birth": _today().replace(year=_today().year - 29),
        },
    ]


@transaction.atomic
def seed_demo_tenants_leases_payments(org, manager_user, *, force=False):
    if not org:
        return

    if force:
        _delete_seeded(Tenant, org, "email", "tenant.")
        Lease.objects.filter(organization=org, tenant__email__endswith="@" + DEMO_EMAIL_DOMAIN).delete()
        Payment.objects.filter(organization=org, notes=_seed_tag("payment")).delete()

    properties = list(Property.objects.filter(organization=org, name__startswith=_seed_tag("Property")))
    if not properties:
        return
    units = list(Unit.objects.filter(organization=org, property__in=properties).order_by("id"))

    target_tenants = _get_tenant_payloads()
    if _depth_ge("full"):
        target_tenants.append(
            {
                "first_name": "Soren",
                "last_name": "Lee",
                "email": _seed_email("tenant.soren"),
                "phone": "(555) 555-0105",
                "date_of_birth": _today().replace(year=_today().year - 33),
            }
        )
    if _depth_ge("minimal") is False:
        target_tenants = target_tenants[:2]

    for idx, payload in enumerate(target_tenants):
        tenant, _ = Tenant.objects.get_or_create(
            organization=org,
            email=payload["email"],
            defaults={
                "first_name": payload["first_name"],
                "last_name": payload["last_name"],
                "phone": payload["phone"],
                "date_of_birth": payload["date_of_birth"],
            },
        )
        _upsert(
            tenant,
            {
                "first_name": payload["first_name"],
                "last_name": payload["last_name"],
                "phone": payload["phone"],
                "date_of_birth": payload["date_of_birth"],
            },
        )

        unit = units[idx % len(units)]
        lease, _ = Lease.objects.get_or_create(
            organization=org,
            tenant=tenant,
            unit=unit,
            defaults={
                "start_date": _today() - timedelta(days=130),
                "end_date": _today() + timedelta(days=235),
                "monthly_rent": unit.rent_amount,
                "security_deposit": unit.rent_amount,
                "signature_status": Lease.SIGNATURE_SIGNED,
                "tenant_signature": f"{payload['first_name']} {payload['last_name']}",
                "tenant_signed_date": timezone.now(),
                "landlord_signature": "Demo Admin",
                "landlord_signed_date": timezone.now(),
                "is_active": True if idx < 3 else (_depth_ge("full") and idx < len(target_tenants)),
            },
        )
        _upsert(
            lease,
            {
                "start_date": _today() - timedelta(days=130),
                "end_date": _today() + timedelta(days=235),
                "monthly_rent": unit.rent_amount,
                "security_deposit": unit.rent_amount,
                "signature_status": Lease.SIGNATURE_SIGNED,
                "tenant_signature": f"{payload['first_name']} {payload['last_name']}",
                "tenant_signed_date": lease.tenant_signed_date or timezone.now(),
                "landlord_signature": "Demo Admin",
                "landlord_signed_date": lease.landlord_signed_date or timezone.now(),
                "is_active": lease.is_active,
            },
        )

        payment_specs = [
            ("completed", -75),
            ("completed", -40),
            ("failed", -10),
            ("pending", 10),
        ]
        if _depth_ge("full"):
            payment_specs.extend([("pending", 35), ("failed", 5)])

        for status, offset in payment_specs:
            payment_date = _today() + timedelta(days=offset)
            payment, created = Payment.objects.get_or_create(
                lease=lease,
                organization=org,
                payment_date=payment_date,
                defaults={
                    "amount": lease.monthly_rent,
                    "payment_method": Payment.PAYMENT_METHOD_BANK_TRANSFER,
                    "status": status,
                    "notes": _seed_tag("payment"),
                },
            )
            if not created and payment.status != status:
                payment.status = status
                payment.save(update_fields=["status"])
