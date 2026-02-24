from datetime import date, datetime, time, timedelta
from decimal import Decimal
import random

from django.contrib.auth import get_user_model

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from properties.models import (
    Customer,
    Estimate,
    EstimateLine,
    Organization,
    Campaign,
    Lead,
    LeadActivity,
    PricebookCategory,
    PricebookItem,
    ServiceAgreement,
    ServiceAgreementLine,
    Vendor,
    WorkOrderNote,
    Review,
    WorkOrder,
)


class Command(BaseCommand):
    help = "Create demo Service Pro seed data."

    FS_STATUS_PLAN = [
        ("draft", 3),
        ("sent", 3),
        ("approved", 2),
        ("declined", 1),
        ("converted", 1),
    ]

    CATEGORIES = [
        {"name": "HVAC", "description": "Heating, cooling, and ventilation"},
        {"name": "Plumbing", "description": "Plumbing diagnostics and repair"},
        {"name": "Electrical", "description": "Electrical troubleshooting and installs"},
        {"name": "General Maintenance", "description": "General property maintenance services"},
        {"name": "Appliance Repair", "description": "Household appliance repair"},
        {"name": "Painting", "description": "Interior and exterior painting"},
        {"name": "Flooring", "description": "Flooring repair and installation"},
        {"name": "Roofing", "description": "Roofing inspection and protection"},
        {"name": "Handyman", "description": "Small projects and service support"},
        {"name": "Landscaping", "description": "Yard and outdoor maintenance"},
    ]

    PRICEBOOK_SKU_PREFIXES = {
        "HVAC": "HVAC",
        "Plumbing": "PLMB",
        "Electrical": "ELEC",
        "General Maintenance": "MAINT",
        "Appliance Repair": "APPL",
        "Painting": "PAINT",
        "Flooring": "FLOOR",
        "Roofing": "ROOF",
    }

    PRICEBOOK_MATERIAL_CATEGORY_NAMES = {
        "Painting",
        "Flooring",
        "Roofing",
    }

    CUSTOMERS = [
        {"first_name": "Maya", "last_name": "Torres", "email": "maya.torres@example.com", "phone": "(865) 555-0142", "address_line1": "214 Oak Street", "city": "Knoxville", "state": "TN", "zip_code": "37917", "source": "residential"},
        {"first_name": "Daniel", "last_name": "Keller", "email": "daniel.keller@example.com", "phone": "(865) 555-0178", "address_line1": "1888 Riverbend Ave", "city": "Knoxville", "state": "TN", "zip_code": "37916", "source": "residential"},
        {"first_name": "Lena", "last_name": "Park", "email": "lena.park@example.com", "phone": "(865) 555-0111", "address_line1": "902 Main Street", "city": "Knoxville", "state": "TN", "zip_code": "37920", "source": "residential"},
        {"first_name": "Marcus", "last_name": "Reed", "email": "marcus.reed@example.com", "phone": "(865) 555-0135", "address_line1": "45 Cedar Court", "city": "Alcoa", "state": "TN", "zip_code": "37701", "source": "residential"},
        {"first_name": "Savannah", "last_name": "Miles", "email": "savannah.miles@example.com", "phone": "(865) 555-0188", "address_line1": "11 Magnolia Lane", "city": "Oak Ridge", "state": "TN", "zip_code": "37830", "source": "residential"},
        {"first_name": "Nate", "last_name": "Bennett", "email": "nate.bennett@example.com", "phone": "(865) 555-0119", "address_line1": "778 Brookline Drive", "city": "Knoxville", "state": "TN", "zip_code": "37931", "source": "residential"},
        {"first_name": "Iris", "last_name": "Nguyen", "email": "iris.nguyen@example.com", "phone": "(865) 555-0164", "address_line1": "31 Pine Ridge", "city": "Knoxville", "state": "TN", "zip_code": "37921", "source": "residential"},
        {"first_name": "Noah", "last_name": "Harris", "email": "noah.harris@example.com", "phone": "(865) 555-0126", "address_line1": "1200 Parkwood Blvd", "city": "Knoxville", "state": "TN", "zip_code": "37922", "source": "residential"},
        {"first_name": "Ava", "last_name": "Johnson", "email": "ava.johnson@example.com", "phone": "(865) 555-0190", "address_line1": "66 Lakeview Rd", "city": "Knoxville", "state": "TN", "zip_code": "37932", "source": "residential"},
        {"first_name": "Owen", "last_name": "Parker", "email": "owen.parker@example.com", "phone": "(865) 555-0180", "address_line1": "500 Maple Street", "city": "Knoxville", "state": "TN", "zip_code": "37919", "source": "residential"},
        {"first_name": "Blue", "last_name": "Ridge", "company_name": "Blue Ridge Property Management", "email": "ops@blueridgepm.com", "phone": "(865) 555-0221", "address_line1": "101 Commerce Drive", "address_line2": "Suite 200", "city": "Knoxville", "state": "TN", "zip_code": "37902", "source": "commercial"},
        {"first_name": "Summit", "last_name": "Dental Group", "company_name": "Summit Dental Group", "email": "facilities@summitdental.com", "phone": "(865) 555-0222", "address_line1": "2201 Alcoa Hwy", "city": "Pigeon Forge", "state": "TN", "zip_code": "37863", "source": "commercial"},
        {"first_name": "Harbor", "last_name": "Boutique Suites", "company_name": "Harbor Boutique Suites", "email": "admin@harborsuites.com", "phone": "(865) 555-0233", "address_line1": "77 Market Square", "city": "Knoxville", "state": "TN", "zip_code": "37902", "source": "commercial"},
        {"first_name": "Riverview", "last_name": "Medical Center", "company_name": "Riverview Medical Center", "email": "maintenance@riverviewmc.org", "phone": "(865) 555-0244", "address_line1": "301 Eastgate Circle", "city": "Knoxville", "state": "TN", "zip_code": "37902", "source": "commercial"},
        {"first_name": "Pine", "last_name": "Street Cafe", "company_name": "Pine Street Cafe", "email": "ops@pinestreetcafe.com", "phone": "(865) 555-0255", "address_line1": "640 South Broadway", "city": "Knoxville", "state": "TN", "zip_code": "37902", "source": "commercial"},
        {"first_name": "Maple", "last_name": "Bakery", "company_name": "Maple Bakery Co", "email": "maintenance@maplebakery.com", "phone": "(865) 555-0266", "address_line1": "12 Chestnut Ave", "city": "Knoxville", "state": "TN", "zip_code": "37919", "source": "commercial"},
        {"first_name": "Apex", "last_name": "Manufacturing", "company_name": "Apex Manufacturing", "email": "facility.apex@apexmanufacturing.com", "phone": "(865) 555-0391", "address_line1": "1800 Manufacturing Way", "city": "Knoxville", "state": "TN", "zip_code": "37920", "source": "commercial"},
        {"first_name": "Blue", "last_name": "Mountain Brewery", "company_name": "Blue Mountain Brewery", "email": "ops@bluemountainbrewery.com", "phone": "(865) 555-0412", "address_line1": "122 Distillery Row", "city": "Knoxville", "state": "TN", "zip_code": "37902", "source": "commercial"},
        {"first_name": "Cornerstone", "last_name": "Church", "company_name": "Cornerstone Church", "email": "facility@cornerstonechurch.org", "phone": "(865) 555-0501", "address_line1": "800 Faith Circle", "city": "Knoxville", "state": "TN", "zip_code": "37924", "source": "commercial"},
        {"first_name": "Davis", "last_name": "Property Group", "company_name": "Davis Property Group", "email": "leasing@davispropertygroup.com", "phone": "(865) 555-0519", "address_line1": "900 Housing District", "city": "Knoxville", "state": "TN", "zip_code": "37921", "source": "commercial"},
        {"first_name": "River Valley", "last_name": "HOA", "company_name": "River Valley HOA", "email": "hoa@rivervalleycommunity.org", "phone": "(865) 555-0661", "address_line1": "400 Community Lane", "city": "Knoxville", "state": "TN", "zip_code": "37922", "source": "commercial"},
        {"first_name": "Willow", "last_name": "Office Building", "company_name": "Willow Office Building LLC", "email": "facilities@willowoffice.com", "phone": "(865) 555-0277", "address_line1": "9 Riverwalk Terrace", "city": "Knoxville", "state": "TN", "zip_code": "37902", "source": "commercial"},
        {"first_name": "Ridge", "last_name": "Retail Center", "company_name": "Ridge Retail Center", "email": "ops@ridgeretail.com", "phone": "(865) 555-0299", "address_line1": "450 Commerce Loop", "city": "Knoxville", "state": "TN", "zip_code": "37931", "source": "commercial"},
        {"first_name": "Johnson", "last_name": "Residence", "email": "tom@johnsonresidence.com", "phone": "(865) 555-6100", "address_line1": "142 Johnson Drive", "city": "Knoxville", "state": "TN", "zip_code": "37922", "source": "residential"},
        {"first_name": "Martinez", "last_name": "Commercial", "company_name": "Martinez Commercial", "email": "maintenance@martinezcommercial.com", "phone": "(865) 555-6112", "address_line1": "2110 Commerce Ave", "city": "Knoxville", "state": "TN", "zip_code": "37917", "source": "commercial"},
        {"first_name": "Oak", "last_name": "Street Apartments", "company_name": "Oak Street Apartments", "email": "admin@oakstreetapartments.com", "phone": "(865) 555-6123", "address_line1": "800 Oak Street", "city": "Knoxville", "state": "TN", "zip_code": "37902", "source": "commercial"},
        {"first_name": "Riverside", "last_name": "Office Park", "company_name": "Riverside Office Park", "email": "facilities@riversideofficepark.com", "phone": "(865) 555-6134", "address_line1": "1800 Riverside Dr", "city": "Knoxville", "state": "TN", "zip_code": "37902", "source": "commercial"},
        {"first_name": "Chen", "last_name": "Residence", "email": "home@chenresidence.com", "phone": "(865) 555-6145", "address_line1": "221 Chen Lane", "city": "Knoxville", "state": "TN", "zip_code": "37920", "source": "residential"},
        {"first_name": "Downtown", "last_name": "Business Center", "company_name": "Downtown Business Center", "email": "facilities@downtownbusinesscenter.com", "phone": "(865) 555-6156", "address_line1": "301 Main Street", "city": "Knoxville", "state": "TN", "zip_code": "37919", "source": "commercial"},
        {"first_name": "Sunset", "last_name": "Residential Complex", "company_name": "Sunset Residential Complex", "email": "management@sunsetresidential.com", "phone": "(865) 555-6167", "address_line1": "420 Sunset Ave", "city": "Knoxville", "state": "TN", "zip_code": "37924", "source": "commercial"},
    ]

    LEGACY_SERVICE_AGREEMENTS = [
        {
            "title": "Annual HVAC Maintenance Plan",
            "customer": "Maple Bakery",
            "status": ServiceAgreement.STATUS_ACTIVE,
            "frequency": ServiceAgreement.FREQUENCY_QUARTERLY,
            "total": "596.00",
            "start_date": date(2026, 1, 1),
            "end_date": date(2026, 12, 31),
            "auto_renew": True,
            "next_service_date": date(2026, 1, 1),
            "created_days_before_start": 45,
            "description": "Quarterly preventive maintenance for comfort and system reliability.",
            "customer_message": "Annual HVAC maintenance contract with planned inspections and filter replacement.",
            "notes": "Includes four-quarter tune-ups with seasonal prep and cleanup.",
            "lines": [
                {
                    "description": "AC Tune-Up",
                    "pricebook_name": "AC Tune-Up",
                    "quantity": "4",
                    "unit_price": "149.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Furnace Filter Replacement",
                    "pricebook_name": "Furnace Filter Replacement",
                    "quantity": "1",
                    "unit_price": "0.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
            ],
        },
        {
            "title": "Commercial Plumbing Maintenance",
            "customer": "Summit Dental Group",
            "status": ServiceAgreement.STATUS_ACTIVE,
            "frequency": ServiceAgreement.FREQUENCY_MONTHLY,
            "total": "2100.00",
            "start_date": date(2025, 11, 1),
            "end_date": date(2026, 10, 31),
            "auto_renew": True,
            "next_service_date": date(2025, 11, 1),
            "created_days_before_start": 60,
            "description": "Monthly commercial plumbing maintenance with monitoring and tune-up visits.",
            "customer_message": "Recurring commercial plumbing agreement with scheduled preventive visits.",
            "notes": "Includes routine drain and leak inspection scope each month.",
            "lines": [
                {
                    "description": "Drain Cleaning",
                    "pricebook_name": "Drain Cleaning",
                    "quantity": "11",
                    "unit_price": "175.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Leak Detection",
                    "pricebook_name": "Leak Detection",
                    "quantity": "1",
                    "unit_price": "150.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Pipe Insulation inspection",
                    "pricebook_name": "Pipe Insulation",
                    "quantity": "1",
                    "unit_price": "25.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
            ],
        },
        {
            "title": "Backflow Prevention Program",
            "customer": "Cornerstone Church",
            "status": ServiceAgreement.STATUS_ACTIVE,
            "frequency": ServiceAgreement.FREQUENCY_ANNUAL,
            "total": "450.00",
            "start_date": date(2026, 3, 1),
            "end_date": date(2027, 2, 28),
            "auto_renew": True,
            "next_service_date": date(2026, 3, 1),
            "created_days_before_start": 30,
            "description": "Annual backflow prevention testing and documentation support.",
            "customer_message": "Backflow program covering all site buildings each inspection cycle.",
            "notes": "Service plan includes testing and compliance log updates.",
            "lines": [
                {
                    "description": "Backflow testing x3 buildings",
                    "quantity": "3",
                    "unit_price": "150.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
            ],
        },
        {
            "title": "Water Heater Service Contract",
            "customer": "Harbor Boutique Suites",
            "status": ServiceAgreement.STATUS_ACTIVE,
            "frequency": ServiceAgreement.FREQUENCY_SEMI_ANNUAL,
            "total": "380.00",
            "start_date": date(2026, 2, 1),
            "end_date": date(2027, 1, 31),
            "auto_renew": False,
            "next_service_date": date(2026, 2, 1),
            "created_days_before_start": 22,
            "description": "Semi-annual water heater maintenance and replacement check-ins.",
            "customer_message": "Water heater care program with inspection, flush, and anode inspection.",
            "notes": "Two annual visits to keep heaters efficient and safe.",
            "lines": [
                {
                    "description": "Water heater inspection",
                    "quantity": "1",
                    "unit_price": "120.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Water heater flush",
                    "quantity": "1",
                    "unit_price": "120.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Anode rod check",
                    "quantity": "1",
                    "unit_price": "140.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
            ],
        },
        {
            "title": "Property Maintenance Package",
            "customer": "Davis Property Group",
            "status": ServiceAgreement.STATUS_DRAFT,
            "frequency": ServiceAgreement.FREQUENCY_MONTHLY,
            "total": "3600.00",
            "start_date": date(2026, 1, 1),
            "end_date": date(2026, 12, 31),
            "auto_renew": False,
            "next_service_date": date(2026, 1, 1),
            "created_days_before_start": 25,
            "description": "Draft comprehensive property maintenance agreement for multi-unit coverage.",
            "customer_message": "Draft package for recurring maintenance across all 12 units.",
            "notes": "Prepared for monthly maintenance scope and recurring billing setup.",
            "lines": [
                {
                    "description": "Drain cleaning",
                    "pricebook_name": "Drain Cleaning",
                    "quantity": "12",
                    "unit_price": "150.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Faucet maintenance",
                    "quantity": "12",
                    "unit_price": "100.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Water heater check across 12 units",
                    "quantity": "12",
                    "unit_price": "50.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
            ],
        },
        {
            "title": "Restaurant Kitchen Plumbing Plan",
            "customer": "Blue Mountain Brewery",
            "status": ServiceAgreement.STATUS_DRAFT,
            "frequency": ServiceAgreement.FREQUENCY_QUARTERLY,
            "total": "1200.00",
            "start_date": date(2026, 1, 15),
            "end_date": date(2026, 12, 31),
            "auto_renew": False,
            "next_service_date": date(2026, 1, 15),
            "created_days_before_start": 18,
            "description": "Draft kitchen-focused preventive program for restaurant operations.",
            "customer_message": "Quarterly kitchen plumbing plan with grease-control support.",
            "notes": "Draft status for proposal review and signature.",
            "lines": [
                {
                    "description": "Grease trap service",
                    "quantity": "1",
                    "unit_price": "400.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Drain cleaning",
                    "pricebook_name": "Drain Cleaning",
                    "quantity": "1",
                    "unit_price": "400.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Fixture inspection",
                    "quantity": "1",
                    "unit_price": "400.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
            ],
        },
        {
            "title": "Pool System Maintenance",
            "customer": "River Valley HOA",
            "status": ServiceAgreement.STATUS_PAUSED,
            "frequency": ServiceAgreement.FREQUENCY_MONTHLY,
            "total": "1800.00",
            "start_date": date(2025, 12, 1),
            "end_date": date(2026, 11, 30),
            "auto_renew": True,
            "next_service_date": date(2025, 12, 1),
            "created_days_before_start": 20,
            "description": "Paused seasonally during winter; monthly pool systems service.",
            "customer_message": "Resume operations resumes in spring once service weather window opens.",
            "notes": "Paused reason: seasonal (winter).",
            "lines": [
                {
                    "description": "Pool pump inspection",
                    "quantity": "1",
                    "unit_price": "600.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Filter replacement",
                    "quantity": "1",
                    "unit_price": "600.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "Chemical line check",
                    "quantity": "1",
                    "unit_price": "600.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
            ],
        },
        {
            "title": "Emergency Response Retainer",
            "customer": "Apex Manufacturing",
            "status": ServiceAgreement.STATUS_EXPIRED,
            "frequency": ServiceAgreement.FREQUENCY_ANNUAL,
            "total": "2500.00",
            "start_date": date(2025, 1, 1),
            "end_date": date(2025, 12, 31),
            "auto_renew": False,
            "created_days_before_start": 14,
            "next_service_date": None,
            "description": "Annual emergency retainer with priority dispatch and response SLA.",
            "customer_message": "Contract expired for 2025 coverage period.",
            "notes": "Priority dispatch and 4-hour response SLA for facility incidents.",
            "lines": [
                {
                    "description": "Priority dispatch",
                    "quantity": "1",
                    "unit_price": "1250.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
                {
                    "description": "4-hour response SLA",
                    "quantity": "1",
                    "unit_price": "1250.00",
                    "tax_rate": "0.00",
                    "is_taxable": False,
                },
            ],
        },
    ]

    TECHNICIANS = [
        {"name": "Mike Rodriguez", "phone": "(865) 555-2201", "email": "mike.rodriguez@premierservices.com", "category": "hvac", "specialty": "hvac", "status": "available", "years_experience": 5, "hourly_rate": "78.00", "notes": "HVAC specialist for diagnosis and repair, certified service lead."},
        {"name": "Sarah Chen", "phone": "(865) 555-2365", "email": "sarah.chen@premierservices.com", "category": "electrical", "specialty": "electrical", "status": "available", "years_experience": 8, "hourly_rate": "85.00", "notes": "Electrical systems specialist for panel upgrades and critical load balancing."},
        {"name": "James Wilson", "phone": "(865) 555-2442", "email": "james.wilson@premierservices.com", "category": "plumbing", "specialty": "plumbing", "status": "available", "years_experience": 3, "hourly_rate": "54.00", "notes": "Commercial-grade plumber for leak repair and emergency response."},
        {"name": "Maria Santos", "phone": "(865) 555-2480", "email": "maria.santos@premierservices.com", "category": "general_maintenance", "specialty": "general", "status": "available", "years_experience": 6, "hourly_rate": "65.00", "notes": "General maintenance technician for routine repairs and field coordination."},
        {"name": "David Kim", "phone": "(865) 555-2537", "email": "david.kim@premierservices.com", "category": "appliance_repair", "specialty": "appliance", "status": "on_leave", "years_experience": 4, "hourly_rate": "52.00", "notes": "Appliance repair specialist currently on leave."},
    ]

    SERVICE_AGREEMENTS = [
        {"title": "Monthly HVAC Maintenance — Riverside Office Park", "customer": "Riverside Office Park", "status": ServiceAgreement.STATUS_ACTIVE, "frequency": ServiceAgreement.FREQUENCY_MONTHLY, "total": "350.00", "start_date": date(2026, 1, 1), "end_date": date(2026, 12, 31), "auto_renew": True, "next_service_date": date(2026, 1, 1), "created_days_before_start": 35, "description": "Monthly HVAC maintenance contract with system diagnostics and tune-ups.", "customer_message": "Keep all office units comfortable with preventative HVAC service.", "notes": "Recurring monthly visits include diagnostics and seasonal tuning.", "lines": [
            {"description": "AC Tune-Up", "pricebook_name": "AC Tune-Up", "quantity": "2", "unit_price": "150.00", "tax_rate": "0.00", "is_taxable": False},
            {"description": "Furnace Filter Replacement", "pricebook_name": "Furnace Filter Replacement", "quantity": "4", "unit_price": "25.00", "tax_rate": "0.00", "is_taxable": False},
        ]},
        {"title": "Quarterly Plumbing Inspection — Oak Street Apartments", "customer": "Oak Street Apartments", "status": ServiceAgreement.STATUS_ACTIVE, "frequency": ServiceAgreement.FREQUENCY_QUARTERLY, "total": "200.00", "start_date": date(2026, 2, 1), "end_date": date(2026, 11, 30), "auto_renew": True, "next_service_date": date(2026, 2, 1), "created_days_before_start": 28, "description": "Quarterly plumbing inspections for resident suites and common-area systems.", "customer_message": "Quarterly inspection coverage to prevent burst line outages and water damage.", "notes": "Coverage includes drain and fixture checks each quarter.", "lines": [
            {"description": "Drain Cleaning", "pricebook_name": "Drain Cleaning", "quantity": "1", "unit_price": "120.00", "tax_rate": "0.00", "is_taxable": False},
            {"description": "Leak Detection", "pricebook_name": "Leak Detection", "quantity": "1", "unit_price": "50.00", "tax_rate": "0.00", "is_taxable": False},
            {"description": "Pipe Insulation", "pricebook_name": "Pipe Insulation", "quantity": "4", "unit_price": "7.50", "tax_rate": "0.00", "is_taxable": False},
        ]},
        {"title": "Annual Electrical Safety Audit — Downtown Business Center", "customer": "Downtown Business Center", "status": ServiceAgreement.STATUS_ACTIVE, "frequency": ServiceAgreement.FREQUENCY_ANNUAL, "total": "1200.00", "start_date": date(2026, 1, 1), "end_date": date(2026, 12, 31), "auto_renew": True, "next_service_date": date(2026, 1, 1), "created_days_before_start": 42, "description": "Annual electrical safety audit with panel and grounding review.", "customer_message": "Safety and compliance audit for all commercial tenant floors.", "notes": "Annual service includes full panel diagnostics and report package.", "lines": [
            {"description": "Breaker Panel Upgrade", "pricebook_name": "Breaker Panel Upgrade", "quantity": "1", "unit_price": "600.00", "tax_rate": "0.00", "is_taxable": False},
            {"description": "Outlet Installation", "pricebook_name": "Outlet Installation", "quantity": "3", "unit_price": "200.00", "tax_rate": "0.00", "is_taxable": False},
        ]},
        {"title": "Bi-Weekly Landscaping — Sunset Residential Complex", "customer": "Sunset Residential Complex", "status": ServiceAgreement.STATUS_EXPIRED, "frequency": ServiceAgreement.FREQUENCY_CUSTOM, "total": "175.00", "start_date": date(2025, 8, 1), "end_date": date(2025, 12, 31), "auto_renew": False, "next_service_date": date(2025, 12, 31), "created_days_before_start": 15, "description": "Bi-weekly landscaping scope for perimeter and shared garden areas.", "customer_message": "Expired service with completed 2025 coverage.", "notes": "Bi-weekly recurring cadence for exterior upkeep.", "lines": [
            {"description": "Garden Mulch Refresh", "pricebook_name": "Garden Mulch Refresh", "quantity": "1", "unit_price": "75.00", "tax_rate": "0.00", "is_taxable": False},
            {"description": "Power Wash", "pricebook_name": "Power Wash", "quantity": "1", "unit_price": "100.00", "tax_rate": "0.00", "is_taxable": False},
        ]},
    ]

    ESTIMATE_SEEDS = [
        {"title": "HVAC System Diagnostic & Repair — Johnson Residence", "customer": "Johnson Residence", "status": Estimate.STATUS_APPROVED, "status_label": "approved", "total": "850.00", "line_items": ["Emergency HVAC Repair", "Compressor Diagnostics", "Thermostat Calibration", "Furnace Filter Replacement"], "job_type": WorkOrder.JOB_TYPE_REPAIR, "address_note": "Emergency repair completed for cooling complaint and high humidity."},
        {"title": "Full Electrical Panel Upgrade — Martinez Commercial", "customer": "Martinez Commercial", "status": Estimate.STATUS_SENT, "status_label": "sent", "total": "3200.00", "line_items": ["Breaker Panel Upgrade", "Outlet Installation", "Ceiling Fan Installation", "Fixture Replacement"], "job_type": WorkOrder.JOB_TYPE_INSTALL, "address_note": "Office upgrade with panel and branch circuits for increased load."},
        {"title": "Emergency Pipe Replacement — Oak Street Apartments", "customer": "Oak Street Apartments", "status": Estimate.STATUS_DRAFT, "status_label": "draft", "total": "1500.00", "line_items": ["Sewer Line Snaking", "Drain Cleaning", "Leak Detection"], "job_type": WorkOrder.JOB_TYPE_REPAIR, "address_note": "Pipe line replacement proposal for urgent tenant-facing outage."},
        {"title": "Annual AC Maintenance Package — Riverside Office Park", "customer": "Riverside Office Park", "status": Estimate.STATUS_CONVERTED, "status_label": "completed", "total": "2400.00", "line_items": ["Annual PM Visit", "AC Tune-Up", "Compressor Diagnostics", "Furnace Filter Replacement"], "job_type": WorkOrder.JOB_TYPE_MAINTENANCE, "address_note": "Comprehensive maintenance package proposal for all office zones."},
        {"title": "Kitchen Remodel Plumbing Rough-In — Chen Residence", "customer": "Chen Residence", "status": Estimate.STATUS_DECLINED, "status_label": "declined", "total": "4800.00", "line_items": ["Toilet Repair", "Faucet Installation", "Sewer Line Snaking", "Pipe Insulation"], "job_type": WorkOrder.JOB_TYPE_INSTALL, "address_note": "Kitchen remodel rough-in proposal with permits and fixture scope."},
    ]

    PRICEBOOK_ITEMS = [
        {"name": "AC Tune-Up", "category": "HVAC", "description": "Inspect, tune-up, and test cooling performance", "unit_type": "each", "unit_price": "149.00", "tax_rate": "8.25"},
        {"name": "Emergency HVAC Repair", "category": "HVAC", "description": "Same-day diagnosis and repair visit", "unit_type": "hour", "unit_price": "125.00", "tax_rate": "8.25"},
        {"name": "Furnace Filter Replacement", "category": "HVAC", "description": "Replace furnace filter and test airflow", "unit_type": "each", "unit_price": "35.00", "tax_rate": "8.25"},
        {"name": "Thermostat Calibration", "category": "HVAC", "description": "Install and calibrate smart thermostat", "unit_type": "each", "unit_price": "95.00", "tax_rate": "8.25"},
        {"name": "Compressor Diagnostics", "category": "HVAC", "description": "Diagnostics and pressure testing", "unit_type": "hour", "unit_price": "140.00", "tax_rate": "8.25"},

        {"name": "Drain Cleaning", "category": "Plumbing", "description": "Clear clogged drain lines with auger and flow test", "unit_type": "each", "unit_price": "175.00", "tax_rate": "8.25"},
        {"name": "Leak Detection", "category": "Plumbing", "description": "Locate hidden leaks with diagnostic tools", "unit_type": "hour", "unit_price": "150.00", "tax_rate": "8.25"},
        {"name": "Toilet Repair", "category": "Plumbing", "description": "Toilet repair including parts and labor", "unit_type": "each", "unit_price": "165.00", "tax_rate": "8.25"},
        {"name": "Faucet Installation", "category": "Plumbing", "description": "Replace kitchen or bathroom faucet", "unit_type": "each", "unit_price": "120.00", "tax_rate": "8.25"},
        {"name": "Pipe Insulation", "category": "Plumbing", "description": "Insulate exposed water or drain lines", "unit_type": "linear_ft", "unit_price": "12.50", "tax_rate": "8.25"},
        {"name": "Sewer Line Snaking", "category": "Plumbing", "description": "Snake blocked sewer line and verify flow", "unit_type": "flat", "unit_price": "260.00", "tax_rate": "8.25"},

        {"name": "Outlet Installation", "category": "Electrical", "description": "Install and wire grounded outlet", "unit_type": "each", "unit_price": "95.00", "tax_rate": "8.25"},
        {"name": "Ceiling Fan Installation", "category": "Electrical", "description": "Install or replace a ceiling fan", "unit_type": "each", "unit_price": "190.00", "tax_rate": "8.25"},
        {"name": "Breaker Panel Upgrade", "category": "Electrical", "description": "Panel diagnostics and circuit upgrade", "unit_type": "flat", "unit_price": "650.00", "tax_rate": "8.25"},
        {"name": "Fixture Replacement", "category": "Electrical", "description": "Replace recessed or surface fixture", "unit_type": "each", "unit_price": "175.00", "tax_rate": "8.25"},

        {"name": "Annual PM Visit", "category": "General Maintenance", "description": "Annual preventative maintenance visit", "unit_type": "flat", "unit_price": "240.00", "tax_rate": "8.25"},
        {"name": "Door and Hinge Adjustment", "category": "General Maintenance", "description": "Adjust entry and interior door hardware", "unit_type": "hour", "unit_price": "95.00", "tax_rate": "8.25"},
        {"name": "General Carpentry Repair", "category": "General Maintenance", "description": "Repair trim, shelves, and wood fixtures", "unit_type": "hour", "unit_price": "110.00", "tax_rate": "8.25"},

        {"name": "Washer Repair", "category": "Appliance Repair", "description": "Diagnose washer mechanical fault", "unit_type": "each", "unit_price": "225.00", "tax_rate": "8.25"},
        {"name": "Dishwasher Repair", "category": "Appliance Repair", "description": "Repair dishwasher control and drain issues", "unit_type": "each", "unit_price": "165.00", "tax_rate": "8.25"},
        {"name": "Oven Calibration", "category": "Appliance Repair", "description": "Calibrate oven temperature controls", "unit_type": "each", "unit_price": "230.00", "tax_rate": "8.25"},
        {"name": "Refrigerator Diagnostics", "category": "Appliance Repair", "description": "Full diagnostic and compressor test", "unit_type": "hour", "unit_price": "150.00", "tax_rate": "8.25"},

        {"name": "Interior Paint", "category": "Painting", "description": "Interior wall and trim paint application", "unit_type": "sqft", "unit_price": "3.50", "tax_rate": "8.25"},
        {"name": "Exterior Paint", "category": "Painting", "description": "Exterior siding and trim painting", "unit_type": "sqft", "unit_price": "4.75", "tax_rate": "8.25"},
        {"name": "Accent Wall Paint", "category": "Painting", "description": "Premium two-coat accent wall painting", "unit_type": "sqft", "unit_price": "6.20", "tax_rate": "8.25"},

        {"name": "Laminate Floor Install", "category": "Flooring", "description": "Install laminate floor in finished room", "unit_type": "sqft", "unit_price": "4.75", "tax_rate": "8.25"},
        {"name": "Hardwood Floor Repair", "category": "Flooring", "description": "Refinish and repair hardwood boards", "unit_type": "sqft", "unit_price": "8.95", "tax_rate": "8.25"},
        {"name": "Vinyl Flooring Installation", "category": "Flooring", "description": "Install luxury vinyl plank flooring", "unit_type": "sqft", "unit_price": "5.15", "tax_rate": "8.25"},

        {"name": "Roof Inspection", "category": "Roofing", "description": "Detailed roof condition and leak inspection", "unit_type": "flat", "unit_price": "125.00", "tax_rate": "8.25"},
        {"name": "Gutter Re-Seal", "category": "Roofing", "description": "Seal gutter attachment and trim flashing", "unit_type": "linear_ft", "unit_price": "6.50", "tax_rate": "8.25"},
        {"name": "Roof Patch", "category": "Roofing", "description": "Patch isolated hail and leak points", "unit_type": "flat", "unit_price": "190.00", "tax_rate": "8.25"},

        {"name": "Handyman On-Site Visit", "category": "Handyman", "description": "General support visit for small jobs", "unit_type": "hour", "unit_price": "90.00", "tax_rate": "8.25"},
        {"name": "Drywall Repair", "category": "Handyman", "description": "Patch and sand drywall imperfections", "unit_type": "hour", "unit_price": "85.00", "tax_rate": "8.25"},
        {"name": "Fence Touch-Up", "category": "Handyman", "description": "Touch-up repair on exterior fence sections", "unit_type": "hour", "unit_price": "75.00", "tax_rate": "8.25"},

        {"name": "Garden Mulch Refresh", "category": "Landscaping", "description": "Refresh mulch in beds and planters", "unit_type": "linear_ft", "unit_price": "4.20", "tax_rate": "8.25"},
        {"name": "Power Wash", "category": "Landscaping", "description": "Pressure wash walkways and sidewalks", "unit_type": "sqft", "unit_price": "0.80", "tax_rate": "8.25"},
    ]

    WORK_ORDER_JOB_TYPES = [
        WorkOrder.JOB_TYPE_SERVICE,
        WorkOrder.JOB_TYPE_INSTALL,
        WorkOrder.JOB_TYPE_REPAIR,
        WorkOrder.JOB_TYPE_MAINTENANCE,
        WorkOrder.JOB_TYPE_INSPECTION,
        WorkOrder.JOB_TYPE_ESTIMATE_FOLLOWUP,
    ]

    WORK_ORDER_PRIORITY_WEIGHTS = (
        (WorkOrder.PRIORITY_MEDIUM, 50),
        (WorkOrder.PRIORITY_LOW, 25),
        (WorkOrder.PRIORITY_HIGH, 20),
        (WorkOrder.PRIORITY_EMERGENCY, 5),
    )

    WORK_ORDER_NOTE_TEMPLATES = [
        "Job completed and quality checks are complete.",
        "Customer notified of completion details and asked for confirmation.",
        "Site inspection complete; no additional concerns noted.",
        "Work completed according to scope; no parts were required.",
    ]

    REVIEW_PLATFORM_WEIGHTS = [
        (Review.PLATFORM_GOOGLE, 15),
        (Review.PLATFORM_YELP, 6),
        (Review.PLATFORM_FACEBOOK, 4),
    ]

    REVIEW_RATING_WEIGHTS = [
        (5, 10),
        (4, 6),
        (3, 4),
        (2, 3),
        (1, 2),
    ]

    REVIEW_TEXT_BY_RATING = {
        5: [
            "Technician traced a refrigerant line issue in our HVAC system and fixed it fast with no more hot/cold swings.",
            "Our AC and water heater both got checked, and both are now running smoothly.",
            "Great communication throughout, and the plumber resolved a slow-drain issue immediately.",
            "Excellent workmanship on the HVAC tune-up, plus a clear explanation of maintenance to prevent future failure.",
            "The technician identified a bad thermostat early and fixed our heating issue in one visit.",
            "Reliable follow-up and professional work on both the boiler and bathroom plumbing overflow line.",
            "Very knowledgeable plumber and HVAC specialist team; job looked great from day one.",
            "The repair was fast, detailed, and the system has stayed stable since.",
            "Our plumbing inspection was thorough, and our AC noise level dropped after balancing the ducts.",
            "Top-tier service from dispatch through completion, with clear notes and clean work area.",
        ],
        4: [
            "Technician fixed the thermostat and a minor drain issue. Good work, only a small delay on arrival.",
            "Plumbing and HVAC both looked solidly serviced, with clear recommendations for next season.",
            "Job was completed and explained well, though the cleanup around the mechanical room could improve.",
            "Professional team with fair pricing, and our heating issue has not reappeared yet.",
            "A good visit for a boiler and sink repair, with transparent updates and useful tips.",
            "Service quality was good overall and the follow-up call was helpful.",
        ],
        3: [
            "AC performance improved, but we still notice some noise and needed a quick follow-up.",
            "Plumbing fix was completed, yet another leak check was requested the next day.",
            "Service was fine, though technician arrival and final cleanup were delayed.",
            "Helpful team, but communication around repair progress could be tighter.",
            "Works as expected for now, though I'd like one more check-in on the pressure fluctuation.",
        ],
        2: [
            "Technician diagnosed our furnace issue quickly, but we still needed another update for parts.",
            "Plumbing service was polite but the initial cleanup was incomplete and had to be rechecked.",
            "We got delayed a few times; still, the HVAC repair seems mostly stable now.",
            "The leak was fixed but there was a missed detail around valve pressure that needs follow-up.",
            "Value was fair, but scheduling and communication were too inconsistent.",
        ],
        1: [
            "Technician was late, then missed an obvious HVAC issue and left no clear closure note.",
            "Plumbing team patched our pipe but the repair did not last beyond a few days.",
            "Communication was slow and the team left a mess in the service area.",
            "The repair did not hold under pressure and we are still dealing with the issue.",
            "Unclear summary and poor follow-up after a major heating diagnosis.",
        ],
    }

    REVIEWER_NAMES = [
        "Maya Torres",
        "Daniel Keller",
        "Carter Miles",
        "Jordan Lee",
        "Alex Harper",
        "Morgan Blake",
        "Samira Quinn",
        "Riley Carter",
        "Taylor Brooks",
        "Drew Simmons",
        "Nora Diaz",
        "Kira Stone",
        "Chris Palmer",
        "Maya Grant",
        "Lena Park",
        "Savannah Miles",
        "Michael Ortiz",
    ]

    REVIEW_RESPONSE_TEXTS = [
        "Thank you for the feedback. We're sorry the experience fell short and have shared this with our team.",
        "We appreciate the kind words and are glad the service met your expectations.",
        "Thanks for your review. We are reviewing this feedback to improve our process.",
    ]

    CAMPAIGNS = [
        {
            "name": "Spring AC Tune-Up Special",
            "campaign_type": Campaign.CAMPAIGN_TYPE_EMAIL,
            "status": Campaign.STATUS_SENT,
            "subject": "Spring AC Tune-Up Special",
            "body": "Keep systems efficient this season with a full AC check and tune-up.",
            "template": "seasonal_maintenance_reminder",
            "audience_type": Campaign.AUDIENCE_TYPE_ALL_CUSTOMERS,
            "audience_count": 450,
            "sent_count": 450,
            "opened_count": 180,
            "clicked_count": 45,
            "sent_date_offset_days": -12,
        },
        {
            "name": "Emergency Service 24/7 Announcement",
            "campaign_type": Campaign.CAMPAIGN_TYPE_EMAIL,
            "status": Campaign.STATUS_SENT,
            "subject": "Emergency Service 24/7 Announcement",
            "body": "We're now offering expanded emergency response with on-call coverage all day.",
            "template": "emergency_service_announcement",
            "audience_type": Campaign.AUDIENCE_TYPE_ALL_CUSTOMERS,
            "audience_count": 800,
            "sent_count": 800,
            "opened_count": 320,
            "clicked_count": 95,
            "sent_date_offset_days": -7,
        },
        {
            "name": "Holiday Maintenance Package",
            "campaign_type": Campaign.CAMPAIGN_TYPE_EMAIL,
            "status": Campaign.STATUS_DRAFT,
            "subject": "Holiday Maintenance Package",
            "body": "Renew your maintenance plan now and avoid seasonal disruptions.",
            "template": "holiday_maintenance_package",
            "audience_type": Campaign.AUDIENCE_TYPE_ALL_CUSTOMERS,
            "audience_count": 0,
            "sent_count": 0,
            "opened_count": 0,
            "clicked_count": 0,
        },
    ]

    WORK_ORDERS = [
        {
            "title": "Johnson Residence AC Diagnostics and Repair",
            "customer": "Johnson Residence",
            "technician": "Mike Rodriguez",
            "status": WorkOrder.STATUS_COMPLETED,
            "scheduled_offset_days": -3,
            "job_type": WorkOrder.JOB_TYPE_REPAIR,
            "description": "Diagnosed no-cool condition and restored airflow with component replacement and cleaning.",
            "estimated_cost": "460.00",
            "actual_cost": "425.00",
        },
        {
            "title": "Martinez Commercial Electrical Panel Upgrade",
            "customer": "Martinez Commercial",
            "technician": "Sarah Chen",
            "status": WorkOrder.STATUS_COMPLETED,
            "scheduled_offset_days": -1,
            "job_type": WorkOrder.JOB_TYPE_INSTALL,
            "description": "Completed panel upgrade and rebalanced tenant circuits.",
            "estimated_cost": "3200.00",
            "actual_cost": "3350.00",
        },
        {
            "title": "Oak Street Apartments Pipe Emergency Repair",
            "customer": "Oak Street Apartments",
            "technician": "James Wilson",
            "status": WorkOrder.STATUS_IN_PROGRESS,
            "scheduled_offset_days": 1,
            "job_type": WorkOrder.JOB_TYPE_REPAIR,
            "description": "Replacing burst drain piping in a common-area line.",
            "estimated_cost": "1500.00",
        },
        {
            "title": "Riverside Office Park AC Preventive Visit",
            "customer": "Riverside Office Park",
            "technician": "Mike Rodriguez",
            "status": WorkOrder.STATUS_IN_PROGRESS,
            "scheduled_offset_days": 2,
            "job_type": WorkOrder.JOB_TYPE_MAINTENANCE,
            "description": "Quarterly preventative maintenance and compressor checks.",
            "estimated_cost": "1200.00",
        },
        {
            "title": "Chen Residence Kitchen Remodel Rough-In",
            "customer": "Chen Residence",
            "technician": "Maria Santos",
            "status": WorkOrder.STATUS_ASSIGNED,
            "scheduled_offset_days": 8,
            "job_type": WorkOrder.JOB_TYPE_INSTALL,
            "description": "Plumbing fixture pre-run for kitchen remodel project.",
            "estimated_cost": "4800.00",
        },
        {
            "title": "Downtown Business Center Electrical Safety Walkthrough",
            "customer": "Downtown Business Center",
            "technician": "Sarah Chen",
            "status": WorkOrder.STATUS_ASSIGNED,
            "scheduled_offset_days": 10,
            "job_type": WorkOrder.JOB_TYPE_INSPECTION,
            "description": "Electrical safety inspection and compliance documentation.",
            "estimated_cost": "950.00",
        },
        {
            "title": "Sunset Residential Complex Grounds Coordination",
            "customer": "Sunset Residential Complex",
            "technician": None,
            "status": WorkOrder.STATUS_ASSIGNED,
            "scheduled_offset_days": None,
            "job_type": WorkOrder.JOB_TYPE_SERVICE,
            "description": "Open work order ready for assignment and scheduling.",
            "estimated_cost": "300.00",
        },
        {
            "title": "Riverview Medical Center Landscaping Cleanup",
            "customer": "Riverview Medical Center",
            "technician": "Maria Santos",
            "status": WorkOrder.STATUS_ACCEPTED,
            "scheduled_offset_days": 11,
            "job_type": WorkOrder.JOB_TYPE_MAINTENANCE,
            "description": "Pending permit before entry for exterior cleanup scope.",
            "estimated_cost": "175.00",
        },
    ]

    LEAD_SOURCE_MAP = {
        "website": Lead.SOURCE_LISTING,
        "listing": Lead.SOURCE_LISTING,
        "google": Lead.SOURCE_SOCIAL_MEDIA,
        "email": Lead.SOURCE_EMAIL,
        "phone": Lead.SOURCE_PHONE,
        "referral": Lead.SOURCE_REFERRAL,
    }

    LEADS = [
        {
            "first_name": "Tom",
            "last_name": "Baker",
            "source": "phone",
            "status": "hot",
            "phone": "(865) 555-6012",
            "email": "tom.baker@example.com",
            "notes": "Customer reported AC not cooling and requested same-day attention.",
            "days_ago": 1,
            "hours_ago": 4,
            "activities": [
                {"type": LeadActivity.ACTIVITY_TYPE_PHONE_CALL, "description": "Called customer back and scheduled site visit."},
                {"type": LeadActivity.ACTIVITY_TYPE_PHONE_CALL, "description": "Returned with technician ETA and advised to hold usage at property."},
            ],
        },
        {
            "first_name": "Lisa",
            "last_name": "Park",
            "source": "website",
            "status": "warm",
            "phone": "(865) 555-6021",
            "email": "lisa.park@example.com",
            "notes": "Commercial office requesting quote for an electrical panel and circuit upgrade.",
            "days_ago": 3,
            "hours_ago": 8,
            "activities": [
                {"type": LeadActivity.ACTIVITY_TYPE_EMAIL_SENT, "description": "Sent office electrical upgrade estimate via email."},
                {"type": LeadActivity.ACTIVITY_TYPE_NOTE, "description": "Customer asked for budget breakdown and preferred brands."},
            ],
        },
        {
            "first_name": "Robert",
            "last_name": "Garcia",
            "source": "referral",
            "status": "warm",
            "phone": "(865) 555-6034",
            "email": "robert.garcia@example.com",
            "notes": "Referred contact asks about annual service plans and priority support.",
            "days_ago": 5,
            "hours_ago": 2,
            "activities": [
                {"type": LeadActivity.ACTIVITY_TYPE_PHONE_CALL, "description": "Called back, reviewed maintenance tiers and next-step onboarding."},
                {"type": LeadActivity.ACTIVITY_TYPE_NOTE, "description": "Added lead to annual agreement review list."},
            ],
        },
        {
            "first_name": "Jennifer",
            "last_name": "Wu",
            "source": "email",
            "status": "cold",
            "phone": "(865) 555-6043",
            "email": "jennifer.wu@example.com",
            "notes": "Cold inquiry on kitchen hood installation scope and permit support.",
            "days_ago": 6,
            "hours_ago": 10,
            "activities": [
                {"type": LeadActivity.ACTIVITY_TYPE_EMAIL_SENT, "description": "Sent scope and estimated permit timeline by email."},
            ],
        },
        {
            "first_name": "Mark",
            "last_name": "Thompson",
            "source": "phone",
            "status": "hot",
            "phone": "(865) 555-6059",
            "email": "mark.thompson@example.com",
            "notes": "Property manager requested emergency generator installation quote and install plan.",
            "days_ago": 8,
            "hours_ago": 12,
            "activities": [
                {"type": LeadActivity.ACTIVITY_TYPE_PHONE_CALL, "description": "Called back and collected electrical load details."},
                {"type": LeadActivity.ACTIVITY_TYPE_NOTE, "description": "Prepared and sent rough generator sizing recommendation."},
            ],
        },
        {
            "first_name": "Amy",
            "last_name": "Nelson",
            "source": "website",
            "status": "cold",
            "phone": "(865) 555-6066",
            "email": "amy.nelson@example.com",
            "notes": "Lead is looking for options for full bathroom renovation plumbing work.",
            "days_ago": 9,
            "hours_ago": 14,
            "activities": [
                {"type": LeadActivity.ACTIVITY_TYPE_EMAIL_SENT, "description": "Sent bathroom renovation plumbing estimate draft via email."},
                {"type": LeadActivity.ACTIVITY_TYPE_TOUR_SCHEDULED, "description": "Initial walkthrough scheduled for next week."},
            ],
        },
    ]

    REVIEW_SEEDS = [
        {
            "reviewer_name": "Brandon Hall",
            "platform": Review.PLATFORM_GOOGLE,
            "rating": 5,
            "customer": "Johnson Residence",
            "work_order": "Johnson Residence AC Diagnostics and Repair",
            "text": "Great HVAC repair experience. The technician found the issue fast, got the unit cooling again, and left everything spotless.",
            "days_ago": 14,
            "status": Review.STATUS_RESPONDED,
            "response_text": "Thank you for the 5-star review, Brandon. We are glad your home is comfortable again.",
        },
        {
            "reviewer_name": "Monica Hayes",
            "platform": Review.PLATFORM_YELP,
            "rating": 4,
            "customer": "Oak Street Apartments",
            "work_order": "Oak Street Apartments Pipe Emergency Repair",
            "text": "Technician work was excellent, but scheduling took longer than we hoped because permit coordination slipped by a day.",
            "days_ago": 26,
            "status": Review.STATUS_NEW,
            "response_text": "",
        },
        {
            "reviewer_name": "Aaron Wells",
            "platform": Review.PLATFORM_GOOGLE,
            "rating": 5,
            "customer": "Riverside Office Park",
            "work_order": "Riverside Office Park AC Preventive Visit",
            "text": "Emergency response team handled the outage immediately and had the building climate stabilized within two hours.",
            "days_ago": 39,
            "status": Review.STATUS_RESPONDED,
            "response_text": "Thank you, Aaron. We are glad the emergency response met your timeline.",
        },
        {
            "reviewer_name": "Leah Morgan",
            "platform": Review.PLATFORM_FACEBOOK,
            "rating": 3,
            "customer": "Martinez Commercial",
            "work_order": "Martinez Commercial Electrical Panel Upgrade",
            "text": "Service was fine and professional, but pricing was a bit higher than we expected after add-ons were added.",
            "days_ago": 52,
            "status": Review.STATUS_NEW,
            "response_text": "",
        },
        {
            "reviewer_name": "Daniel Ruiz",
            "platform": Review.PLATFORM_GOOGLE,
            "rating": 5,
            "customer": "Chen Residence",
            "work_order": "Chen Residence Kitchen Remodel Rough-In",
            "text": "Great annual maintenance contract support. They communicated before each visit and kept the work fully documented.",
            "days_ago": 71,
            "status": Review.STATUS_RESPONDED,
            "response_text": "Thank you for trusting us for your maintenance plan, Daniel.",
        },
    ]

    LEAD_STATUS_MAP = {
        "hot": {
            "priority": Lead.PRIORITY_HOT,
            "stage": Lead.STAGE_CONTACTED,
        },
        "warm": {
            "priority": Lead.PRIORITY_WARM,
            "stage": Lead.STAGE_TOUR_SCHEDULED,
        },
        "cold": {
            "priority": Lead.PRIORITY_COLD,
            "stage": Lead.STAGE_NEW,
        },
        "converted": {
            "priority": Lead.PRIORITY_WARM,
            "stage": Lead.STAGE_APPLIED,
        },
        "lost": {
            "priority": Lead.PRIORITY_COLD,
            "stage": Lead.STAGE_LOST,
        },
    }

    def add_arguments(self, pythonparser):
        pythonparser.add_argument(
            "--only",
            type=str,
            help="Seed only a specific section: reviews, campaigns, marketing, leads, agreements, technicians, estimates, work_orders",
        )

    def handle(self, *args, **options):
        random.seed(2026)
        only = (options.get("only") or "").strip().lower()

        valid_sections = {
            "reviews",
            "campaigns",
            "marketing",
            "leads",
            "agreements",
            "technicians",
            "estimates",
            "work_orders",
        }

        if only and only not in valid_sections:
            self.stdout.write(
                self.style.ERROR(
                    "Invalid --only value. Use one of: reviews, campaigns, marketing, leads, agreements, technicians, estimates, work_orders."
                )
            )
            return

        full_seed = not bool(only)

        with transaction.atomic():
            organization = self._resolve_organization()
            if not organization:
                self.stdout.write(self.style.WARNING("No Service Pro organization found. Run create_admin first."))
                return

            if full_seed and self._seed_exists(organization):
                self.stdout.write(
                    self.style.WARNING(
                        "Service Pro seed data already exists for this organization. Skipping."
                    )
                )
                return

            if not full_seed:
                customers = list(Customer.objects.filter(organization=organization))
                work_orders = list(WorkOrder.objects.filter(organization=organization).order_by("id"))
                items = list(PricebookItem.objects.filter(organization=organization))
                vendors = list(Vendor.objects.filter(organization=organization))

                if only == "reviews":
                    if not customers:
                        customers = self._seed_customers(organization)
                    if not work_orders:
                        if not items:
                            categories = self._seed_categories(organization)
                            items = self._seed_pricebook_items(organization, categories)
                        if not vendors:
                            vendors = self._seed_technicians(organization=organization)
                        demo_fs_user = self._get_demo_fs_user(organization)
                        work_orders = self._seed_work_orders(
                            organization=organization,
                            customers=customers,
                            items=items,
                            vendors=vendors,
                            assigned_user=demo_fs_user,
                        )
                    reviews = self._seed_reviews(
                        organization=organization,
                        customers=customers,
                        work_orders=work_orders,
                    )
                    self.stdout.write(self.style.SUCCESS(f"Created {len(reviews)} reviews."))
                    return

                if only in {"campaigns", "marketing"}:
                    campaigns = self._seed_campaigns(organization=organization)
                    self.stdout.write(self.style.SUCCESS(f"Created {len(campaigns)} campaigns."))
                    return

                if only == "leads":
                    leads = self._seed_leads(organization=organization)
                    self.stdout.write(self.style.SUCCESS(f"Created {len(leads)} leads."))
                    return

                if only == "agreements":
                    if not customers:
                        customers = self._seed_customers(organization)
                    agreements = self._seed_service_agreements(
                        organization=organization,
                        customers=customers,
                    )
                    self.stdout.write(
                        self.style.SUCCESS(f"Created {len(agreements)} service agreements.")
                    )
                    return

                if only == "technicians":
                    technicians = self._seed_technicians(organization=organization)
                    self.stdout.write(
                        self.style.SUCCESS(f"Created {len(technicians)} technicians.")
                    )
                    return

                if only == "estimates":
                    if not customers:
                        customers = self._seed_customers(organization)
                    if not items:
                        categories = self._seed_categories(organization)
                        items = self._seed_pricebook_items(organization, categories)
                    completed_work_orders = [
                        work_order
                        for work_order in work_orders
                        if work_order.status == WorkOrder.STATUS_COMPLETED
                    ]
                    estimates = self._seed_estimates(
                        organization=organization,
                        customers=customers,
                        items=items,
                        completed_work_orders=completed_work_orders,
                    )
                    self.stdout.write(
                        self.style.SUCCESS(f"Created {len(estimates)} estimates.")
                    )
                    return

                if only == "work_orders":
                    if not customers:
                        customers = self._seed_customers(organization)
                    if not items:
                        categories = self._seed_categories(organization)
                        items = self._seed_pricebook_items(organization, categories)
                    if not vendors:
                        vendors = self._seed_technicians(organization=organization)
                    demo_fs_user = self._get_demo_fs_user(organization)
                    if demo_fs_user is None:
                        self.stdout.write(
                            self.style.WARNING(
                                "Demo SP user not found. Assigned jobs will remain unassigned."
                            )
                        )
                    work_orders = self._seed_work_orders(
                        organization=organization,
                        customers=customers,
                        items=items,
                        vendors=vendors,
                        assigned_user=demo_fs_user,
                    )
                    self.stdout.write(
                        self.style.SUCCESS(f"Created {len(work_orders)} work orders.")
                    )
                    return

            customers = self._seed_customers(organization)
            leads = self._seed_leads(organization=organization)
            technicians = self._seed_technicians(organization=organization)
            categories = self._seed_categories(organization)
            items = self._seed_pricebook_items(organization, categories)

            completed_work_orders = list(
                WorkOrder.objects.filter(
                    organization=organization,
                    status=WorkOrder.STATUS_COMPLETED,
                ).order_by("id")
            )

            if not completed_work_orders:
                self.stdout.write(
                    self.style.WARNING(
                        "No completed work orders found. Converted estimate will stay unlinked."
                    )
                )

            estimates = self._seed_estimates(organization, customers, items, completed_work_orders)
            demo_fs_user = self._get_demo_fs_user(organization)
            if demo_fs_user is None:
                self.stdout.write(
                    self.style.WARNING(
                        "Demo SP user not found. Assigned jobs will remain unassigned."
                    )
                )
            work_orders = self._seed_work_orders(
                organization=organization,
                customers=customers,
                items=items,
                vendors=technicians,
                assigned_user=demo_fs_user,
            )

            reviews = self._seed_reviews(
                organization=organization,
                customers=customers,
                work_orders=work_orders,
            )
            campaigns = self._seed_campaigns(organization=organization)

            self.stdout.write(self.style.SUCCESS(f"Created {len(customers)} SP customers."))
            self.stdout.write(self.style.SUCCESS(f"Created {len(categories)} pricebook categories."))
            self.stdout.write(self.style.SUCCESS(f"Created {len(items)} pricebook items."))
            self.stdout.write(self.style.SUCCESS(f"Created {len(technicians)} technicians."))
            self.stdout.write(self.style.SUCCESS(f"Created {len(estimates)} estimates."))
            self.stdout.write(self.style.SUCCESS(f"Created {len(work_orders)} work orders."))
            self.stdout.write(self.style.SUCCESS(f"Created {len(reviews)} reviews."))
            self.stdout.write(self.style.SUCCESS(f"Created {len(campaigns)} campaigns."))
            self.stdout.write(self.style.SUCCESS(f"Created {len(leads)} leads."))

            agreements = self._seed_service_agreements(
                organization=organization,
                customers=customers,
            )
            self.stdout.write(
                self.style.SUCCESS(f"Created {len(agreements)} service agreements.")
            )

    def _resolve_organization(self):
        target_name = "Premier Plumbing Co."
        target_vertical = "field_services"

        organization = (
            Organization.objects.filter(name=target_name, vertical=target_vertical)
            .order_by("id")
            .first()
        )

        if organization is None:
            organization = Organization.objects.filter(
                name=target_name,
                owner__username="demo-fs",
            ).order_by("id").first()

        if organization is None:
            organization = Organization.objects.filter(
                vertical=target_vertical,
            ).order_by("id").first()

        if organization and organization.vertical != target_vertical:
            organization.vertical = target_vertical
            organization.save(update_fields=["vertical"])

        return organization

    def _seed_service_agreements(self, organization, customers):
        created = []

        customer_map = {}
        for customer in customers:
            customer_map[customer.full_name.lower()] = customer
            if customer.company_name:
                customer_map[customer.company_name.lower()] = customer

        pricebook_items = {
            item.name.lower(): item for item in PricebookItem.objects.filter(organization=organization)
        }

        for index, payload in enumerate(self.SERVICE_AGREEMENTS, start=1):
            customer_name = payload["customer"].lower()
            customer = customer_map.get(customer_name)
            if customer is None:
                self.stdout.write(
                    self.style.WARNING(
                        f"Skipping service agreement '{payload['title']}'. Customer '{payload['customer']}' was not found."
                    )
                )
                continue

            total = Decimal(str(payload["total"]))
            agreement, created_flag = ServiceAgreement.objects.get_or_create(
                organization=organization,
                customer=customer,
                title=payload["title"],
                defaults={
                    "agreement_number": f"SA-{index:04d}",
                    "description": payload.get("description", ""),
                    "status": payload["status"],
                    "frequency": payload["frequency"],
                    "start_date": payload["start_date"],
                    "end_date": payload["end_date"],
                    "next_service_date": payload.get("next_service_date"),
                    "subtotal": total,
                    "tax_amount": Decimal("0.00"),
                    "total": total,
                    "auto_renew": payload["auto_renew"],
                    "notes": payload.get("notes", ""),
                    "customer_message": payload.get("customer_message", ""),
                },
            )

            agreement.agreement_number = agreement.agreement_number or f"SA-{index:04d}"
            agreement.description = payload.get("description", "")
            agreement.status = payload["status"]
            agreement.frequency = payload["frequency"]
            agreement.start_date = payload["start_date"]
            agreement.end_date = payload["end_date"]
            agreement.next_service_date = payload.get("next_service_date")
            agreement.subtotal = total
            agreement.tax_amount = Decimal("0.00")
            agreement.total = total
            agreement.auto_renew = payload["auto_renew"]
            agreement.notes = payload.get("notes", "")
            agreement.customer_message = payload.get("customer_message", "")
            agreement.created_at = timezone.make_aware(
                datetime.combine(
                    agreement.start_date
                    - timedelta(days=payload.get("created_days_before_start", 30)),
                    time(hour=9, minute=random.choice([0, 15, 30, 45])),
                ),
                timezone.get_current_timezone(),
            )
            agreement.save(
                update_fields=[
                    "agreement_number",
                    "description",
                    "status",
                    "frequency",
                    "start_date",
                    "end_date",
                    "next_service_date",
                    "subtotal",
                    "tax_amount",
                    "total",
                    "auto_renew",
                    "notes",
                    "customer_message",
                    "created_at",
                ]
            )

            agreement.lines.all().delete()
            for sort_order, line_payload in enumerate(payload.get("lines", [])):
                item_name = line_payload.get("pricebook_name") or line_payload["description"]
                item_name_normalized = item_name.lower()
                pricebook_item = pricebook_items.get(item_name_normalized)
                if not pricebook_item:
                    for candidate_name, candidate_item in pricebook_items.items():
                        if candidate_name in item_name_normalized or item_name_normalized in candidate_name:
                            pricebook_item = candidate_item
                            break

                ServiceAgreementLine.objects.create(
                    agreement=agreement,
                    pricebook_item=pricebook_item,
                    description=line_payload["description"],
                    quantity=Decimal(str(line_payload.get("quantity", "1"))),
                    unit_price=Decimal(str(line_payload.get("unit_price", "0.00"))),
                    tax_rate=Decimal(str(line_payload.get("tax_rate", "0.00"))),
                    is_taxable=line_payload.get("is_taxable", True),
                    sort_order=sort_order,
                )

            agreement.recalculate_totals()
            agreement.subtotal = total
            agreement.tax_amount = Decimal("0.00")
            agreement.total = total
            agreement.save(update_fields=["subtotal", "tax_amount", "total"])
            created.append(agreement)

        return created

    def _seed_leads(self, organization):
        LeadActivity.objects.filter(lead__organization=organization).delete()
        Lead.objects.filter(organization=organization).delete()

        now = timezone.now()
        created_by = self._get_demo_fs_user(organization)
        created = []

        for payload in self.LEADS:
            status = payload["status"]
            status_data = self.LEAD_STATUS_MAP[status]
            first_name = payload["first_name"]
            last_name = payload["last_name"]
            source_key = payload.get("source")
            source = self.LEAD_SOURCE_MAP.get(source_key, Lead.SOURCE_OTHER)

            lead, _ = Lead.objects.get_or_create(
                organization=organization,
                first_name=first_name,
                last_name=last_name,
                defaults={
                    "email": payload.get("email", ""),
                    "phone": payload.get("phone", ""),
                    "source": source,
                    "stage": status_data["stage"],
                    "priority": status_data["priority"],
                    "notes": payload.get("notes", ""),
                },
            )
            lead.email = payload.get("email", "")
            lead.phone = payload.get("phone", "")
            lead.source = source
            lead.stage = status_data["stage"]
            lead.priority = status_data["priority"]
            lead.notes = payload.get("notes", "")
            lead.created_at = now - timedelta(
                days=payload.get("days_ago", 0),
                hours=payload.get("hours_ago", 0),
                minutes=random.randint(0, 59),
            )
            lead.save(update_fields=["email", "phone", "source", "stage", "priority", "notes", "created_at"])

            for activity_payload in payload.get("activities", []):
                LeadActivity.objects.create(
                    lead=lead,
                    created_by=created_by,
                    activity_type=activity_payload["type"],
                    description=activity_payload["description"],
                    subject=activity_payload.get("subject", ""),
                    body=activity_payload.get("body", ""),
                )

            created.append(lead)

        return created

    def _seed_exists(self, organization):
        category_names = [category["name"] for category in self.CATEGORIES]
        return (
            Estimate.objects.filter(organization=organization, title__startswith="FS Demo").exists()
            or PricebookCategory.objects.filter(organization=organization, name__in=category_names).exists()
            or PricebookItem.objects.filter(organization=organization, name__in=[
                item["name"] for item in self.PRICEBOOK_ITEMS
            ]).exists()
            or Review.objects.filter(organization=organization).exists()
            or Campaign.objects.filter(organization=organization).exists()
        )

    def _seed_technicians(self, organization):
        created = []
        for payload in self.TECHNICIANS:
            status = payload.get("status", "available")
            vendor_payload = {
                "phone": payload["phone"],
                "email": payload["email"],
                "category": payload["category"],
                "specialty": payload["specialty"],
                "hourly_rate": Decimal(str(payload["hourly_rate"])),
                "is_active": status == "available",
                "notes": (
                    f"{payload.get('years_experience', '0')} years experience. "
                    f"Status: {status} — {payload.get('notes', '').strip()}"
                ),
            }
            vendor, created_flag = Vendor.objects.get_or_create(
                organization=organization,
                name=payload["name"],
                defaults=vendor_payload,
            )

            if not created_flag:
                vendor.phone = vendor_payload["phone"]
                vendor.email = vendor_payload["email"]
                vendor.category = vendor_payload["category"]
                vendor.specialty = vendor_payload["specialty"]
                vendor.hourly_rate = vendor_payload["hourly_rate"]
                vendor.is_active = vendor_payload["is_active"]
                vendor.notes = vendor_payload["notes"]
                vendor.save(
                    update_fields=[
                        "phone",
                        "email",
                        "category",
                        "specialty",
                        "hourly_rate",
                        "is_active",
                        "notes",
                    ]
                )

            created.append(vendor)
        return created

    def _seed_customers(self, organization):
        customers = []
        for payload in self.CUSTOMERS:
            defaults = {
                "phone": payload.get("phone", ""),
                "company_name": payload.get("company_name", ""),
                "address_line1": payload.get("address_line1", ""),
                "address_line2": payload.get("address_line2", ""),
                "city": payload.get("city", ""),
                "state": payload.get("state", ""),
                "zip_code": payload.get("zip_code", ""),
                "notes": "SP Demo customer",
                "source": payload.get("source", "direct"),
                "email": payload.get("email", ""),
            }

            customer, created = Customer.objects.get_or_create(
                organization=organization,
                first_name=payload["first_name"],
                last_name=payload["last_name"],
                defaults=defaults,
            )

            if not created:
                customer.phone = defaults["phone"]
                customer.company_name = defaults["company_name"]
                customer.address_line1 = defaults["address_line1"]
                customer.address_line2 = defaults["address_line2"]
                customer.city = defaults["city"]
                customer.state = defaults["state"]
                customer.zip_code = defaults["zip_code"]
                customer.notes = defaults["notes"]
                customer.source = defaults["source"]
                customer.email = defaults["email"]
                customer.save(
                    update_fields=[
                        "phone",
                        "company_name",
                        "address_line1",
                        "address_line2",
                        "city",
                        "state",
                        "zip_code",
                        "notes",
                        "source",
                        "email",
                    ]
                )

            customers.append(customer)
        return customers

    def _seed_categories(self, organization):
        categories = []
        for index, payload in enumerate(self.CATEGORIES, start=1):
            category, created = PricebookCategory.objects.get_or_create(
                organization=organization,
                name=payload["name"],
                defaults={
                    "description": payload["description"],
                    "sort_order": index,
                },
            )
            if not created:
                category.description = payload["description"]
                category.sort_order = index
                category.save(update_fields=["description", "sort_order"])
            categories.append(category)
        return categories

    def _seed_pricebook_items(self, organization, categories):
        category_map = {category.name: category for category in categories}
        model_field_names = {field.name for field in PricebookItem._meta.get_fields()}
        has_margin_field = "margin" in model_field_names
        has_sku_field = "sku" in model_field_names
        sku_counters = {name: 0 for name in self.PRICEBOOK_SKU_PREFIXES}
        items = []

        for payload in self.PRICEBOOK_ITEMS:
            category_name = payload["category"]
            unit_price = Decimal(payload["unit_price"])
            cost = self._pricebook_cost(category_name, unit_price)
            defaults = {
                "category": category_map[category_name],
                "description": payload.get("description", ""),
                "unit_type": payload.get("unit_type", "each"),
                "unit_price": unit_price,
                "cost": cost,
                "tax_rate": Decimal(payload.get("tax_rate", "0")),
                "is_taxable": True,
                "is_active": True,
            }
            if has_sku_field:
                prefix = self.PRICEBOOK_SKU_PREFIXES.get(
                    category_name,
                    "".join(char for char in category_name.upper() if char.isalnum())[:5]
                    or "ITEM",
                )
                sku_counters[prefix] = sku_counters.get(prefix, 0) + 1
                defaults["sku"] = f"{prefix}-{sku_counters[prefix]:03d}"
            if has_margin_field:
                defaults["margin"] = self._pricebook_margin(unit_price, cost)

            item, created = PricebookItem.objects.get_or_create(
                organization=organization,
                name=payload["name"],
                defaults=defaults,
            )
            if not created:
                item.category = defaults["category"]
                item.description = defaults["description"]
                item.unit_type = defaults["unit_type"]
                item.unit_price = defaults["unit_price"]
                item.cost = defaults["cost"]
                item.tax_rate = defaults["tax_rate"]
                item.is_taxable = defaults["is_taxable"]
                item.is_active = defaults["is_active"]
                update_fields = [
                    "category",
                    "description",
                    "unit_type",
                    "unit_price",
                    "cost",
                    "tax_rate",
                    "is_taxable",
                    "is_active",
                ]
                if has_sku_field:
                    item.sku = defaults["sku"]
                    update_fields.append("sku")
                if has_margin_field:
                    item.margin = defaults["margin"]
                    update_fields.append("margin")
                item.save(update_fields=update_fields)
            items.append(item)
        return items

    def _pricebook_cost(self, category_name, unit_price):
        if unit_price <= 0:
            return Decimal("0.00")
        if category_name in self.PRICEBOOK_MATERIAL_CATEGORY_NAMES:
            ratio = Decimal(str(round(random.uniform(0.80, 0.90), 4)))
            return (unit_price * ratio).quantize(Decimal("0.01"))
        ratio = Decimal(str(round(random.uniform(0.60, 0.70), 4)))
        return (unit_price * ratio).quantize(Decimal("0.01"))

    def _pricebook_margin(self, unit_price, cost):
        if unit_price <= 0:
            return Decimal("0.0")
        return (((unit_price - cost) / unit_price) * Decimal("100")).quantize(Decimal("0.1"))

    def _seed_estimates(self, organization, customers, items, completed_work_orders):
        now = timezone.now()
        item_map = {item.name.lower(): item for item in items}
        customer_map = {}
        for customer in customers:
            customer_map[customer.full_name.lower()] = customer
            if customer.company_name:
                customer_map[customer.company_name.lower()] = customer

        status_map = {
            "approved": Estimate.STATUS_APPROVED,
            "sent": Estimate.STATUS_SENT,
            "draft": Estimate.STATUS_DRAFT,
            "completed": Estimate.STATUS_CONVERTED,
            "declined": Estimate.STATUS_DECLINED,
        }

        created = []

        for payload in self.ESTIMATE_SEEDS:
            customer = customer_map.get(payload["customer"].lower())
            if customer is None:
                self.stdout.write(
                    self.style.WARNING(
                        f"Skipping estimate '{payload['title']}'. Customer '{payload['customer']}' was not found."
                    )
                )
                continue

            target_total = Decimal(str(payload["total"]))
            status_label = payload.get("status_label", payload["status"])
            estimate_status = status_map.get(status_label, payload["status"])

            estimate, _ = Estimate.objects.get_or_create(
                organization=organization,
                customer=customer,
                title=payload["title"],
                defaults={
                    "description": f"{payload.get('title', 'Estimate')} for {customer.full_name}.",
                    "status": estimate_status,
                    "job_address_line1": customer.address_line1,
                    "job_address_line2": customer.address_line2,
                    "job_city": customer.city,
                    "job_state": customer.state,
                    "job_zip_code": customer.zip_code,
                    "notes": payload.get("address_note", ""),
                    "customer_message": "Thank you for choosing our field service team.",
                    "valid_until": (now + timedelta(days=30)).date(),
                },
            )

            estimate.description = f"{payload.get('title', 'Estimate')} for {customer.full_name}."
            estimate.status = estimate_status
            estimate.job_address_line1 = customer.address_line1
            estimate.job_address_line2 = customer.address_line2
            estimate.job_city = customer.city
            estimate.job_state = customer.state
            estimate.job_zip_code = customer.zip_code
            estimate.notes = payload.get("address_note", "")
            estimate.customer_message = "Thank you for choosing our field service team."
            estimate.valid_until = now.date() + timedelta(days=30)

            self._apply_status_timestamps(estimate, estimate_status, now)

            if estimate_status == Estimate.STATUS_CONVERTED and completed_work_orders:
                estimate.converted_job = completed_work_orders[0]

            estimate.lines.all().delete()
            for sort_order, line_name in enumerate(payload.get("line_items", [])[:4], start=0):
                pricebook_item = item_map.get(line_name.lower())
                quantity = Decimal("1.00")
                if pricebook_item is not None:
                    quantity = self._line_quantity(pricebook_item.unit_type)
                    line_unit_price = pricebook_item.unit_price
                    is_taxable = pricebook_item.is_taxable
                    tax_rate = pricebook_item.tax_rate
                else:
                    line_unit_price = Decimal("0.00")
                    tax_rate = Decimal("0.00")
                    is_taxable = False

                EstimateLine.objects.create(
                    estimate=estimate,
                    pricebook_item=pricebook_item,
                    description=line_name,
                    quantity=quantity,
                    unit_price=line_unit_price,
                    tax_rate=tax_rate,
                    is_taxable=is_taxable,
                    sort_order=sort_order,
                )

            estimate.recalculate_totals()
            # enforce requested amount while still keeping seeded line items
            estimate.subtotal = target_total
            estimate.tax_amount = Decimal("0.00")
            estimate.total = target_total
            estimate.save(
                update_fields=[
                    "description",
                    "status",
                    "job_address_line1",
                    "job_address_line2",
                    "job_city",
                    "job_state",
                    "job_zip_code",
                    "notes",
                    "customer_message",
                    "valid_until",
                    "sent_at",
                    "viewed_at",
                    "approved_at",
                    "declined_at",
                    "converted_job",
                    "subtotal",
                    "tax_amount",
                    "total",
                ]
            )
            created.append(estimate)

        return created

    def _seed_reviews(self, *, organization, customers, work_orders):
        Review.objects.filter(organization=organization).delete()
        now = timezone.now()
        customer_map = {customer.full_name.lower(): customer for customer in customers}
        work_order_map = {work_order.title.lower(): work_order for work_order in work_orders}

        created = []
        for payload in self.REVIEW_SEEDS:
            customer_name = payload.get("customer", "").lower()
            work_order_name = payload.get("work_order", "").lower()
            customer = customer_map.get(customer_name)
            work_order = work_order_map.get(work_order_name)

            review_date = now - timedelta(
                days=payload.get("days_ago", 0),
                hours=random.randint(0, 12),
                minutes=random.randint(0, 59),
            )
            response_date = None
            response_text = payload.get("response_text", "")
            if payload.get("status") == Review.STATUS_RESPONDED:
                response_date = review_date + timedelta(hours=4, minutes=random.randint(0, 45))
                if response_date > now:
                    response_date = now

            review, _ = Review.objects.get_or_create(
                organization=organization,
                reviewer_name=payload["reviewer_name"],
                review_date=review_date,
                defaults={
                    "customer": customer,
                    "work_order": work_order,
                    "platform": payload["platform"],
                    "rating": payload["rating"],
                    "review_text": payload["text"],
                    "status": payload["status"],
                    "response_text": response_text,
                    "response_date": response_date,
                },
            )
            review.customer = customer
            review.work_order = work_order
            review.platform = payload["platform"]
            review.rating = payload["rating"]
            review.review_text = payload["text"]
            review.status = payload["status"]
            review.response_text = response_text
            review.response_date = response_date
            review.save(
                update_fields=[
                    "customer",
                    "work_order",
                    "platform",
                    "rating",
                    "review_text",
                    "status",
                    "response_text",
                    "response_date",
                ]
            )
            created.append(review)

        return created

    def _seed_campaigns(self, organization):
        now = timezone.now()
        created = []
        for payload in self.CAMPAIGNS:
            campaign_payload = dict(payload)
            sent_date_offset_days = campaign_payload.pop("sent_date_offset_days", None)
            scheduled_date_offset_days = campaign_payload.pop("scheduled_date_offset_days", None)
            campaign_payload["scheduled_date"] = (
                now + timedelta(days=scheduled_date_offset_days)
                if scheduled_date_offset_days is not None
                else None
            )
            campaign_payload["sent_date"] = (
                now + timedelta(days=sent_date_offset_days)
                if sent_date_offset_days is not None
                else None
            )

            campaign_payload["organization"] = organization
            campaign, created_flag = Campaign.objects.get_or_create(
                organization=organization,
                name=campaign_payload["name"],
                defaults=campaign_payload,
            )

            if not created_flag:
                for field, value in campaign_payload.items():
                    setattr(campaign, field, value)
                campaign.save(update_fields=list(campaign_payload.keys()))

            created.append(campaign)

        return created

    def _seed_work_orders(self, *, organization, customers, items, vendors, assigned_user=None):
        if not customers:
            return []

        now = timezone.now()
        today = timezone.localdate(now)
        customer_map = {}
        for customer in customers:
            customer_map[customer.full_name.lower()] = customer
            if customer.company_name:
                customer_map[customer.company_name.lower()] = customer

        vendor_map = {
            vendor.name.lower(): vendor for vendor in vendors
        }

        created = []
        completed = []
        for index, payload in enumerate(self.WORK_ORDERS, start=1):
            customer_name = payload["customer"].lower()
            customer = customer_map.get(customer_name)
            if customer is None:
                self.stdout.write(
                    self.style.WARNING(
                        f"Skipping work order '{payload['title']}'. Customer '{payload['customer']}' was not found."
                    )
                )
                continue

            technician_name = payload.get("technician")
            vendor = None if not technician_name else vendor_map.get(technician_name.lower())
            status = payload["status"]
            duration_minutes = random.randint(90, 180)
            offset_days = payload.get("scheduled_offset_days")
            scheduled_at = None
            scheduled_end = None
            if offset_days is not None:
                scheduled_at = self._build_scheduled_datetime(today + timedelta(days=offset_days))
                scheduled_end = scheduled_at + timedelta(minutes=duration_minutes)

            work_order, created_flag = WorkOrder.objects.get_or_create(
                organization=organization,
                title=payload["title"],
                defaults={
                    "customer": customer,
                    "assigned_to": None,
                    "vendor": vendor,
                    "status": status,
                    "description": payload["description"],
                    "priority": WorkOrder.PRIORITY_MEDIUM,
                    "estimated_duration_minutes": duration_minutes,
                    "scheduled_date": scheduled_at,
                    "scheduled_end": scheduled_end,
                    "completed_date": (scheduled_end if status == WorkOrder.STATUS_COMPLETED else None),
                    "completed_by": (assigned_user if status == WorkOrder.STATUS_COMPLETED else None),
                    "job_type": payload.get("job_type", WorkOrder.JOB_TYPE_SERVICE),
                    "job_address_line1": customer.address_line1,
                    "job_address_line2": customer.address_line2,
                    "job_city": customer.city,
                    "job_state": customer.state,
                    "job_zip_code": customer.zip_code,
                    "estimated_cost": Decimal(str(payload["estimated_cost"])),
                    "actual_cost": Decimal(str(payload.get("actual_cost", "0.00"))),
                    "landlord_notes": f"Seeded SP work order #{index}.",
                    "vendor_notes": payload["description"],
                },
            )

            work_order.customer = customer
            work_order.assigned_to = None if technician_name is None else assigned_user
            work_order.vendor = vendor
            work_order.status = status
            work_order.description = payload["description"]
            work_order.priority = WorkOrder.PRIORITY_MEDIUM
            work_order.estimated_duration_minutes = duration_minutes
            work_order.scheduled_date = scheduled_at
            work_order.scheduled_end = scheduled_end
            work_order.completed_date = (
                scheduled_end
                if status == WorkOrder.STATUS_COMPLETED
                else None
            )
            work_order.completed_by = assigned_user if status == WorkOrder.STATUS_COMPLETED else None
            work_order.job_type = payload.get("job_type", WorkOrder.JOB_TYPE_SERVICE)
            work_order.job_address_line1 = customer.address_line1
            work_order.job_address_line2 = customer.address_line2
            work_order.job_city = customer.city
            work_order.job_state = customer.state
            work_order.job_zip_code = customer.zip_code
            work_order.estimated_cost = Decimal(str(payload["estimated_cost"]))
            if payload.get("actual_cost") is not None:
                work_order.actual_cost = Decimal(str(payload["actual_cost"]))
            else:
                work_order.actual_cost = None
            work_order.landlord_notes = f"Seeded SP work order #{index}."
            work_order.vendor_notes = payload["description"]
            work_order.save(
                update_fields=[
                    "customer",
                    "assigned_to",
                    "vendor",
                    "status",
                    "description",
                    "priority",
                    "estimated_duration_minutes",
                    "scheduled_date",
                    "scheduled_end",
                    "completed_date",
                    "completed_by",
                    "job_type",
                    "job_address_line1",
                    "job_address_line2",
                    "job_city",
                    "job_state",
                    "job_zip_code",
                    "estimated_cost",
                    "actual_cost",
                    "landlord_notes",
                    "vendor_notes",
                ]
            )

            created.append(work_order)
            if status == WorkOrder.STATUS_COMPLETED:
                completed.append(work_order)

        if completed:
            for job in completed:
                self._seed_work_order_notes(job, assigned_user)

        return created

    def _seed_work_order_notes(self, work_order, author):
        note_count = random.randint(1, 2)
        for index in range(note_count):
            WorkOrderNote.objects.create(
                work_order=work_order,
                author=author if author else None,
                author_name=(
                    self._format_user_name(author)
                    if author is not None
                    else "SP Demo Dispatcher"
                ),
                is_vendor=False,
                message=self.WORK_ORDER_NOTE_TEMPLATES[index % len(self.WORK_ORDER_NOTE_TEMPLATES)],
            )

    def _format_user_name(self, user):
        if not user:
            return "SP Demo Dispatcher"

        full_name = user.get_full_name()
        return full_name or user.username or "SP Demo Dispatcher"

    def _build_scheduled_datetime(self, scheduled_date):
        slot_hour = random.randint(7, 17)
        slot_minute = random.choice([0, 15, 30, 45])
        naive_datetime = datetime.combine(
            scheduled_date,
            time(hour=slot_hour, minute=slot_minute),
        )
        return timezone.make_aware(naive_datetime, timezone.get_current_timezone())

    def _random_date_between(self, start_date, end_date):
        total_days = (end_date - start_date).days
        if total_days < 0:
            return start_date
        return start_date + timedelta(days=random.randint(0, total_days))

    def _weighted_choice(self, weighted_items):
        total_weight = sum(weight for _, weight in weighted_items)
        if total_weight <= 0:
            return weighted_items[0][0]

        roll = random.uniform(0, total_weight)
        running_total = 0
        for value, weight in weighted_items:
            running_total += weight
            if roll <= running_total:
                return value

        return weighted_items[-1][0]

    def _get_demo_fs_user(self, organization):
        owner = getattr(organization, "owner", None)
        if owner:
            return owner

        User = get_user_model()
        return (
            User.objects.filter(username="demo-fs").first()
            or User.objects.filter(email="demo-fs@onyx-pm.com").first()
            or User.objects.filter(is_superuser=True).first()
        )

    def _apply_status_timestamps(self, estimate, status, now):
        if status == "draft":
            return
        if status == "sent":
            estimate.sent_at = now - timedelta(days=random.randint(0, 2))
            return
        if status == "approved":
            estimate.sent_at = now - timedelta(days=random.randint(4, 8))
            estimate.approved_at = now - timedelta(days=random.randint(0, 3))
            return
        if status == "declined":
            estimate.sent_at = now - timedelta(days=random.randint(4, 8))
            estimate.declined_at = now - timedelta(days=random.randint(0, 3))
            return
        if status == "converted":
            estimate.sent_at = now - timedelta(days=random.randint(8, 14))
            estimate.approved_at = now - timedelta(days=random.randint(1, 5))

    def _line_quantity(self, unit_type):
        if unit_type == "sqft":
            return Decimal(str(random.randint(250, 1700)))
        if unit_type == "hour":
            return Decimal(str(random.choice([1, 1.5, 2, 2.5, 3, 4])))
        if unit_type == "linear_ft":
            return Decimal(str(random.randint(20, 140)))
        return Decimal(str(random.randint(1, 5)))

