import logging
from datetime import timedelta
from decimal import Decimal, InvalidOperation
from html import escape

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.core.mail import send_mail
from django.utils import timezone

logger = logging.getLogger(__name__)

ONYX_ACCENT = "#7C3AED"
ONYX_BG = "#f5f5f5"
ONYX_SURFACE = "#ffffff"
ONYX_TEXT = "#1a1a1a"
ONYX_MUTED = "#333333"
ONYX_SUBTLE_TEXT = "#6b7280"


def generate_verification_token():
    import secrets

    return secrets.token_urlsafe(32)


def send_verification_email(user, token):
    verify_url = f"{settings.FRONTEND_URL}/verify-email/{token}"
    subject = "Verify your Onyx PM account"
    heading = "Verify your email address"
    paragraphs = [
        "Thanks for signing up! Click the button below to verify your email and get started.",
        "If you didn't create this account, you can ignore this message.",
        "This link expires in 24 hours.",
    ]
    plain_message = f"Verify your Onyx PM account: {verify_url}"

    return _send_templated_email(
        subject=subject,
        recipient_email=getattr(user, "email", ""),
        heading=heading,
        paragraphs=paragraphs,
        cta_text="Verify Email",
        cta_url=verify_url,
        footer_text="If you didn't create an account, you can ignore this message.",
        plain_message=plain_message,
    )


def send_password_reset_email(user, uid, token):
    reset_url = f"{settings.FRONTEND_URL}/reset-password/{uid}/{token}"
    subject = "Reset your Onyx password"
    heading = "Reset your Onyx password"
    paragraphs = ["Click the link below to reset your password. This link expires in 1 hour."]
    plain_message = f"Reset your Onyx password: {reset_url}"

    return _send_templated_email(
        subject=subject,
        recipient_email=getattr(user, "email", ""),
        heading=heading,
        paragraphs=paragraphs,
        cta_text="Reset Password",
        cta_url=reset_url,
        footer_text="If you didn't request a password reset, you can ignore this email.",
        plain_message=plain_message,
    )


def _clean_text(value, fallback=""):
    if value is None:
        return fallback
    text = str(value).strip()
    return text or fallback


def _format_date(value):
    if not value:
        return "N/A"
    try:
        return value.strftime("%b %d, %Y")
    except Exception:
        return _clean_text(value, "N/A")


def _format_currency(value):
    if value is None:
        return "$0.00"
    try:
        amount = Decimal(str(value))
        return f"${amount:,.2f}"
    except (InvalidOperation, ValueError, TypeError):
        return _clean_text(value, "$0.00")


def _display_name(user_like, fallback="there"):
    first = _clean_text(getattr(user_like, "first_name", ""))
    last = _clean_text(getattr(user_like, "last_name", ""))
    full_name = f"{first} {last}".strip()
    return full_name or _clean_text(getattr(user_like, "username", ""), fallback)


def _build_onyx_html(heading, paragraphs, cta_text, cta_url, footer_text, extra_html=""):
    paragraph_html = "".join(
        f"<p>{escape(_clean_text(paragraph))}</p>" for paragraph in paragraphs if _clean_text(paragraph)
    )
    cta_html = ""
    if cta_text and cta_url:
        cta_html = f"""
        <div style="text-align: center; margin: 30px 0;">
            <a href="{escape(_clean_text(cta_url))}" style="background: {ONYX_ACCENT}; color: #ffffff; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">{escape(_clean_text(cta_text))}</a>
        </div>
        """
    return f"""
    <div style="background:{ONYX_BG};padding:24px 0;margin:0 auto;font-family:Arial, Helvetica, sans-serif;color:{ONYX_TEXT};">
      <table role="presentation" width="100%" style="margin: 0; background:{ONYX_BG};padding:24px 0;">
        <tr>
          <td align="center">
            <table role="presentation" width="100%" style="max-width:640px;background:{ONYX_SURFACE};border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;font-family:Arial, Helvetica, sans-serif;color:{ONYX_TEXT};">
              <tr>
                <td style="background:{ONYX_ACCENT};padding:18px 24px;font-size:20px;font-weight:700;color:#ffffff;letter-spacing:0.08em;">
                  ONYX PM
                </td>
              </tr>
              <tr>
                <td style="padding:28px;">
                  <h2 style="margin:0 0 12px 0;color:{ONYX_TEXT};font-size:28px;line-height:1.35;font-weight:700;">{escape(_clean_text(heading))}</h2>
                  <div style="color:{ONYX_MUTED};line-height:1.65;font-size:15px;">{paragraph_html}</div>
                  {extra_html}
                  {cta_html}
                  <p style="margin-top:24px;color:{ONYX_SUBTLE_TEXT};font-size:12px;line-height:1.6;">{escape(_clean_text(footer_text))}</p>
                  <p style="margin-top:4px;color:{ONYX_SUBTLE_TEXT};font-size:11px;line-height:1.6;">This email was sent by Onyx PM.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>
    """


def _coerce_sender_email(raw_email, fallback=None):
    fallback_value = _clean_text(fallback, _clean_text(settings.DEFAULT_FROM_EMAIL, ""))
    candidate = _clean_text(raw_email, fallback_value)
    if not candidate:
        return fallback_value
    try:
        validate_email(candidate)
        return candidate
    except ValidationError:
        return fallback_value


def get_org_sender_from_identity(organization, *, fallback=settings.DEFAULT_FROM_EMAIL):
    org_name = _clean_text(
        getattr(organization, "default_from_name", ""),
        fallback=_clean_text(getattr(organization, "name", ""), "Onyx PM"),
    )
    org_email = _clean_text(getattr(organization, "default_from_email", ""))
    sender_email = _coerce_sender_email(org_email, fallback=fallback)
    if org_name:
        return f"{org_name} <{sender_email}>"
    return sender_email


def _send_templated_email(
    subject,
    recipient_email,
    heading,
    paragraphs,
    cta_text,
    cta_url,
    footer_text,
    plain_message,
    extra_html="",
    from_email=None,
):
    recipient = _clean_text(recipient_email)
    if not recipient:
        return False

    html_message = _build_onyx_html(
        heading=heading,
        paragraphs=paragraphs,
        cta_text=cta_text,
        cta_url=cta_url,
        footer_text=footer_text,
        extra_html=extra_html,
    )

    try:
        send_mail(
            subject=_clean_text(subject),
            message=_clean_text(plain_message),
            from_email=_coerce_sender_email(from_email),
            recipient_list=[recipient],
            html_message=html_message,
            fail_silently=False,
        )
        return True
    except Exception:
        logger.exception("Failed sending email '%s' to %s", subject, recipient)
        return False


def send_welcome_email(user):
    email = _clean_text(getattr(user, "email", ""))
    if not email:
        return False

    profile = getattr(user, "profile", None)
    role = _clean_text(getattr(profile, "role", "")).lower()
    dashboard_url = f"{settings.FRONTEND_URL}/dashboard"
    name = _display_name(user)

    if role == "tenant":
        quick_overview = "View your lease, pay rent, and submit maintenance requests in one place."
    else:
        quick_overview = "Manage properties, leases, tenants, and maintenance from your dashboard."

    subject = "Welcome to Onyx PM!"
    heading = f"Welcome, {name}"
    paragraphs = [
        "Thanks for joining Onyx PM.",
        quick_overview,
        "Use the dashboard to get started.",
    ]
    plain_message = f"Welcome to Onyx PM. Open your dashboard: {dashboard_url}"
    return _send_templated_email(
        subject=subject,
        recipient_email=email,
        heading=heading,
        paragraphs=paragraphs,
        cta_text="Open Dashboard",
        cta_url=dashboard_url,
        footer_text="You are receiving this because you created an Onyx PM account.",
        plain_message=plain_message,
    )


def send_rent_reminder_email(tenant, lease, days_until_due, organization=None):
    tenant_email = _clean_text(getattr(tenant, "email", ""))
    if not tenant_email:
        return False

    today = timezone.localdate()
    due_date = today + timedelta(days=days_until_due)
    resolved_organization = organization or getattr(lease, "organization", None) or getattr(tenant, "organization", None)
    property_name = _clean_text(
        getattr(getattr(getattr(lease, "unit", None), "property", None), "name", ""),
        "Your property",
    )
    unit_number = _clean_text(getattr(getattr(lease, "unit", None), "unit_number", ""), "N/A")
    amount_due = _format_currency(getattr(lease, "monthly_rent", None))
    pay_rent_url = f"{settings.FRONTEND_URL}/pay-rent"

    if days_until_due > 0:
        subject = f"Rent Reminder — Due in {days_until_due} days"
        heading = "Friendly rent reminder"
        tone_line = f"This is a reminder that your rent is due in {days_until_due} days."
    elif days_until_due == 0:
        subject = "Rent Due Today"
        heading = "Rent due today"
        tone_line = "Your rent payment is due today."
    else:
        subject = "Rent Overdue"
        heading = "Rent overdue"
        tone_line = "Your rent payment is overdue. Late fees may apply."

    paragraphs = [
        f"Hi {_display_name(tenant)},",
        tone_line,
        f"Property: {property_name}",
        f"Unit: {unit_number}",
        f"Amount due: {amount_due}",
        f"Due date: {_format_date(due_date)}",
    ]
    plain_message = (
        f"{subject} for {property_name} Unit {unit_number}. "
        f"Amount due: {amount_due}. Due date: {_format_date(due_date)}. "
        f"Pay here: {pay_rent_url}"
    )
    return _send_templated_email(
        subject=subject,
        recipient_email=tenant_email,
        heading=heading,
        paragraphs=paragraphs,
        cta_text="Pay Rent",
        cta_url=pay_rent_url,
        footer_text="If you have already paid, you can ignore this reminder.",
        plain_message=plain_message,
        from_email=_coerce_sender_email(
            None,
            fallback=get_org_sender_from_identity(
                resolved_organization,
                fallback=getattr(settings, "DEFAULT_FROM_EMAIL", None),
            ),
        ),
    )


def send_lease_welcome_email(tenant, lease, organization=None):
    tenant_email = _clean_text(getattr(tenant, "email", ""))
    if not tenant_email:
        return False

    property_name = _clean_text(
        getattr(getattr(getattr(lease, "unit", None), "property", None), "name", ""),
        "your property",
    )
    unit_number = _clean_text(getattr(getattr(lease, "unit", None), "unit_number", ""), "N/A")
    start_date = _format_date(getattr(lease, "start_date", None))
    end_date = _format_date(getattr(lease, "end_date", None))
    rent_amount = _format_currency(getattr(lease, "monthly_rent", None))

    my_lease_url = f"{settings.FRONTEND_URL}/my-lease"
    pay_rent_url = f"{settings.FRONTEND_URL}/pay-rent"
    maintenance_url = f"{settings.FRONTEND_URL}/maintenance"

    subject = f"Your Lease is Active — Welcome to {property_name}"
    heading = "Your lease is now active"
    paragraphs = [
        f"Hi {_display_name(tenant)},",
        "Welcome to Onyx PM. Your lease has been fully signed and is now active.",
        f"Property: {property_name}",
        f"Unit: {unit_number}",
        f"Lease term: {start_date} to {end_date}",
        f"Monthly rent: {rent_amount}",
    ]
    links_html = f"""
    <div style="margin-top: 18px; margin-bottom: 10px;">
        <p style="margin-bottom: 10px;">Quick links:</p>
        <p><a href="{escape(my_lease_url)}" style="color: {ONYX_ACCENT};">My Lease</a></p>
        <p><a href="{escape(pay_rent_url)}" style="color: {ONYX_ACCENT};">Pay Rent</a></p>
        <p><a href="{escape(maintenance_url)}" style="color: {ONYX_ACCENT};">Maintenance</a></p>
    </div>
    """
    plain_message = (
        f"Your lease is active for {property_name} Unit {unit_number}. "
        f"Term: {start_date} to {end_date}. Rent: {rent_amount}. "
        f"Portal links: {my_lease_url}, {pay_rent_url}, {maintenance_url}"
    )
    return _send_templated_email(
        subject=subject,
        recipient_email=tenant_email,
        heading=heading,
        paragraphs=paragraphs,
        cta_text="Open Tenant Portal",
        cta_url=my_lease_url,
        footer_text="Welcome home. We are glad to have you with Onyx PM.",
        plain_message=plain_message,
        extra_html=links_html,
        from_email=_coerce_sender_email(
            None,
            fallback=get_org_sender_from_identity(
                organization or getattr(lease, "organization", None) or getattr(tenant, "organization", None),
                fallback=getattr(settings, "DEFAULT_FROM_EMAIL", None),
            ),
        ),
    )


def _extract_maintenance_note(maintenance_request):
    timeline = getattr(maintenance_request, "timeline", None)
    if isinstance(timeline, list):
        for event in reversed(timeline):
            if not isinstance(event, dict):
                continue
            note = _clean_text(event.get("note", ""))
            if note:
                return note
    return ""


def send_maintenance_update_email(tenant, maintenance_request, new_status, organization=None):
    tenant_email = _clean_text(getattr(tenant, "email", ""))
    if not tenant_email:
        return False

    request_title = _clean_text(getattr(maintenance_request, "title", ""), "Maintenance request")
    status_value = _clean_text(new_status, _clean_text(getattr(maintenance_request, "status", ""), "updated"))
    property_name = _clean_text(
        getattr(getattr(getattr(maintenance_request, "unit", None), "property", None), "name", ""),
        "Your property",
    )
    unit_number = _clean_text(getattr(getattr(maintenance_request, "unit", None), "unit_number", ""), "N/A")
    notes = _extract_maintenance_note(maintenance_request)
    maintenance_url = f"{settings.FRONTEND_URL}/maintenance"

    paragraphs = [
        f"Hi {_display_name(tenant)},",
        f"Your maintenance request has been updated to: {status_value}.",
        f"Request: {request_title}",
        f"Property: {property_name}",
        f"Unit: {unit_number}",
    ]
    if notes:
        paragraphs.append(f"Notes: {notes}")

    plain_message = (
        f"Maintenance update for '{request_title}': {status_value}. "
        f"Property: {property_name}, Unit: {unit_number}. "
        f"View details: {maintenance_url}"
    )
    return _send_templated_email(
        subject=f"Maintenance Update: {request_title}",
        recipient_email=tenant_email,
        heading="Maintenance request update",
        paragraphs=paragraphs,
        cta_text="View Maintenance",
        cta_url=maintenance_url,
        footer_text="Questions? Sign in to your portal for the latest details.",
        plain_message=plain_message,
        from_email=_coerce_sender_email(
            None,
            fallback=get_org_sender_from_identity(
                organization or getattr(maintenance_request, "organization", None) or getattr(tenant, "organization", None),
                fallback=getattr(settings, "DEFAULT_FROM_EMAIL", None),
            ),
        ),
    )


def send_bulk_tenant_message(tenant, subject, message, organization=None, from_email=None):
    tenant_email = _clean_text(getattr(tenant, "email", ""))
    if not tenant_email:
        return False

    cleaned_subject = _clean_text(subject, "Important Notice")
    message_text = _clean_text(message)
    if not message_text:
        return False

    paragraphs = [line.strip() for line in message_text.splitlines() if line and line.strip()]
    if not paragraphs:
        paragraphs = [message_text]

    dashboard_url = f"{settings.FRONTEND_URL}/dashboard"
    resolved_organization = organization or getattr(tenant, "organization", None)
    resolved_from_email = _coerce_sender_email(
        from_email,
        fallback=get_org_sender_from_identity(resolved_organization),
    )
    return _send_templated_email(
        subject=cleaned_subject,
        recipient_email=tenant_email,
        heading=cleaned_subject,
        paragraphs=paragraphs,
        cta_text="Open Dashboard",
        cta_url=dashboard_url,
        footer_text="This message was sent by your property management team.",
        plain_message=message_text,
        from_email=resolved_from_email,
    )
