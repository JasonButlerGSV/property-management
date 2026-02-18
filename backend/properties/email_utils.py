import logging
from django.conf import settings
from django.core.mail import send_mail

logger = logging.getLogger(__name__)


def generate_verification_token():
    import secrets

    return secrets.token_urlsafe(32)


def send_verification_email(user, token):
    verify_url = f"{settings.FRONTEND_URL}/verify-email/{token}"
    subject = "Verify your Onyx PM account"
    heading = "Verify your email address"
    body = [
        "Thanks for signing up! Click the button below to verify your email and get started.",
        "If you didn't create this account, ignore this message.",
        "This link expires in 24 hours.",
    ]
    html_message = f"""
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #1a1a2e; color: #ffffff; padding: 40px; border-radius: 8px;">
        <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #7c3aed;">Onyx PM</h1>
        </div>
        <h2>{heading}</h2>
        <p>Thanks for signing up! Click the button below to verify your email and get started.</p>
        <div style="text-align: center; margin: 30px 0;">
            <a href="{verify_url}" style="background: #7c3aed; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Verify Email</a>
        </div>
        <p style="color: #888; font-size: 14px;">If you didn't create an account, you can ignore this email.</p>
        <p style="color: #888; font-size: 12px;">This link expires in 24 hours.</p>
    </div>
    """
    plain_message = f"Verify your Onyx PM account: {verify_url}"

    try:
        send_mail(
            subject=subject,
            message=plain_message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            html_message=html_message,
            fail_silently=False,
        )
        return True
    except Exception:
        logger.exception("Failed sending verification email to %s", user.email)
        return False


def send_password_reset_email(user, uid, token):
    reset_url = f"{settings.FRONTEND_URL}/reset-password/{uid}/{token}"
    subject = "Reset your Onyx password"
    heading = "Reset your Onyx password"
    html_message = f"""
    <div style="font-family: Arial, Helvetica, sans-serif; max-width: 600px; margin: 0 auto; background: #1a1a2e; color: #ffffff; padding: 40px; border-radius: 8px;">
        <div style="text-align: center; margin-bottom: 30px;">
            <h1 style="color: #7c3aed;">Onyx PM</h1>
        </div>
        <h2>{heading}</h2>
        <p>Click the link below to reset your password. This link expires in 1 hour.</p>
        <div style="text-align: center; margin: 30px 0;">
            <a href="{reset_url}" style="background: #7c3aed; color: white; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block;">Reset Password</a>
        </div>
        <p style="color: #888; font-size: 14px;">If you didn't request a password reset, you can ignore this email.</p>
    </div>
    """
    plain_message = f"Reset your Onyx password: {reset_url}"

    try:
        send_mail(
            subject=subject,
            message=plain_message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            html_message=html_message,
            fail_silently=False,
        )
        return True
    except Exception:
        logger.exception("Failed sending password reset email to %s", user.email)
        return False
