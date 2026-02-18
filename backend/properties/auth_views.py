import logging

from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import PasswordResetTokenGenerator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .email_utils import send_password_reset_email

logger = logging.getLogger(__name__)
_TOKEN_GENERATOR = PasswordResetTokenGenerator()


def _decode_uid(uid):
    try:
        raw_user_id = force_str(urlsafe_base64_decode(uid))
        user_id = int(raw_user_id)
    except Exception:
        return None

    try:
        return User.objects.get(pk=user_id)
    except User.DoesNotExist:
        return None


def _validate_reset_request(uid, token):
    if not uid or not token:
        return None, "Missing uid or token."

    user = _decode_uid(uid)
    if not user:
        return None, "Invalid password reset link."

    if not _TOKEN_GENERATOR.check_token(user, token):
        return None, "Reset link is invalid or has expired."

    return user, None


class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        email = (request.data.get("email") or "").strip().lower()
        if not email:
            return Response({"email": "Email is required."}, status=status.HTTP_400_BAD_REQUEST)

        user = User.objects.filter(email__iexact=email).first()
        if user:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = _TOKEN_GENERATOR.make_token(user)
            try:
                send_password_reset_email(user, uid, token)
            except Exception:
                logger.exception("Unable to dispatch password reset email to %s", user.email)

        return Response(
            {"message": "If an account exists with that email, we've sent a reset link"},
            status=status.HTTP_200_OK,
        )


class PasswordResetValidateTokenView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        uid = request.data.get("uid", "")
        token = request.data.get("token", "")

        _, error = _validate_reset_request(uid, token)
        if error:
            return Response({"valid": False, "detail": error}, status=status.HTTP_400_BAD_REQUEST)

        return Response({"valid": True, "message": "Password reset link is valid."})


class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        uid = request.data.get("uid", "")
        token = request.data.get("token", "")
        new_password = request.data.get("new_password", "")

        user, error = _validate_reset_request(uid, token)
        if error:
            return Response({"detail": error}, status=status.HTTP_400_BAD_REQUEST)

        if not new_password:
            return Response(
                {"new_password": "New password is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_password(new_password, user)
        except DjangoValidationError as validation_error:
            return Response(
                {"new_password": list(validation_error.messages)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(new_password)
        user.save(update_fields=["password"])
        return Response({"message": "Your password has been reset successfully."})
