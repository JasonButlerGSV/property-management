from django.conf import settings

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import StripeFeeSettingsSerializer


def _organization_for_user(user):
    profile = getattr(user, "profile", None)
    if not profile:
        return None
    return profile.organization


class StripeConnectCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organization = _organization_for_user(request.user)
        if not organization:
            return Response(
                {"detail": "No organization context for this account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        stripe.api_key = settings.STRIPE_SECRET_KEY

        account = None
        if organization.stripe_connect_account_id:
            try:
                account = stripe.Account.retrieve(organization.stripe_connect_account_id)
            except stripe.error.StripeError:
                account = None

        if not account:
            account = stripe.Account.create(
                type="express",
                country="US",
                email=request.user.email,
                capabilities={
                    "card_payments": {"requested": True},
                    "transfers": {"requested": True},
                },
            )
            organization.stripe_connect_account_id = account.id
            organization.save(update_fields=["stripe_connect_account_id", "updated_at"])

        return_url = f"{settings.FRONTEND_URL}/onboarding?step=1"
        refresh_url = f"{settings.FRONTEND_URL}/onboarding?step=1&ref=refresh"
        account_link = stripe.AccountLink.create(
            account=organization.stripe_connect_account_id,
            refresh_url=refresh_url,
            return_url=return_url,
            type="account_onboarding",
        )
        return Response({"url": account_link.url})


class StripeConnectStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = _organization_for_user(request.user)
        if not organization:
            return Response(
                {"detail": "No organization context for this account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        account_id = organization.stripe_connect_account_id
        if not account_id:
            return Response(
                {
                    "connected": False,
                    "charges_enabled": False,
                    "details_submitted": False,
                }
            )

        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        stripe.api_key = settings.STRIPE_SECRET_KEY
        try:
            account = stripe.Account.retrieve(account_id)
        except stripe.error.StripeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        charges_enabled = bool(account.get("charges_enabled", False))
        details_submitted = bool(account.get("details_submitted", False))
        connected = charges_enabled and details_submitted
        organization.stripe_connect_onboarding_complete = connected
        organization.save(update_fields=["stripe_connect_onboarding_complete", "updated_at"])

        return Response(
            {
                "connected": connected,
                "charges_enabled": charges_enabled,
                "details_submitted": details_submitted,
            }
        )


class StripeConnectLoginLinkView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organization = _organization_for_user(request.user)
        if not organization:
            return Response(
                {"detail": "No organization context for this account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        account_id = organization.stripe_connect_account_id
        if not account_id:
            return Response(
                {"detail": "Stripe Connect account is not set up yet."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        stripe.api_key = settings.STRIPE_SECRET_KEY
        try:
            login_link = stripe.Account.create_login_link(account_id)
        except stripe.error.StripeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response({"url": login_link.url})


class StripeCustomerSetupIntentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organization = _organization_for_user(request.user)
        if not organization:
            return Response(
                {"detail": "No organization context for this account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        stripe.api_key = settings.STRIPE_SECRET_KEY

        if organization.stripe_customer_id:
            try:
                stripe.Customer.retrieve(organization.stripe_customer_id)
            except stripe.error.StripeError:
                organization.stripe_customer_id = ""

        if not organization.stripe_customer_id:
            customer = stripe.Customer.create(
                email=request.user.email,
                metadata={"organization_id": str(organization.id)},
            )
            organization.stripe_customer_id = customer.id
            organization.save(update_fields=["stripe_customer_id", "updated_at"])

        try:
            setup_intent = stripe.SetupIntent.create(
                customer=organization.stripe_customer_id,
                payment_method_types=["card"],
            )
        except stripe.error.StripeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(
            {
                "client_secret": setup_intent.client_secret,
                "customer_id": organization.stripe_customer_id,
            }
        )


class StripeCustomerSavePaymentMethodView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        organization = _organization_for_user(request.user)
        if not organization:
            return Response(
                {"detail": "No organization context for this account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        payment_method_id = request.data.get("payment_method_id")
        if not payment_method_id:
            return Response(
                {"payment_method_id": "payment_method_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            import stripe
        except ImportError:
            return Response(
                {"detail": "Stripe dependency is not installed."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        stripe.api_key = settings.STRIPE_SECRET_KEY

        if not organization.stripe_customer_id:
            customer_response = stripe.Customer.create(email=request.user.email, metadata={"organization_id": str(organization.id)})
            organization.stripe_customer_id = customer_response.id
            organization.save(update_fields=["stripe_customer_id", "updated_at"])

        try:
            stripe.PaymentMethod.attach(
                payment_method_id,
                customer=organization.stripe_customer_id,
            )
        except stripe.error.StripeError as exc:
            if "already attached" not in str(exc):
                return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        try:
            stripe.Customer.modify(
                organization.stripe_customer_id,
                invoice_settings={"default_payment_method": payment_method_id},
            )
            payment_method = stripe.PaymentMethod.retrieve(payment_method_id)
        except stripe.error.StripeError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        organization.stripe_payment_method_id = payment_method_id
        organization.stripe_payment_method_brand = getattr(payment_method.card, "brand", "") if hasattr(payment_method, "card") else ""
        organization.stripe_payment_method_last4 = getattr(payment_method.card, "last4", "") if hasattr(payment_method, "card") else ""
        organization.save(
            update_fields=[
                "stripe_payment_method_id",
                "stripe_payment_method_brand",
                "stripe_payment_method_last4",
                "updated_at",
            ]
        )

        return Response(
            {
                "payment_method_id": organization.stripe_payment_method_id,
                "brand": organization.stripe_payment_method_brand,
                "last4": organization.stripe_payment_method_last4,
            }
        )


class StripeCustomerPaymentMethodView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = _organization_for_user(request.user)
        if not organization:
            return Response(
                {"detail": "No organization context for this account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not organization.stripe_payment_method_id:
            return Response({"payment_method": None})

        return Response(
            {
                "payment_method": {
                    "id": organization.stripe_payment_method_id,
                    "brand": organization.stripe_payment_method_brand,
                    "last4": organization.stripe_payment_method_last4,
                }
            }
        )


class StripeFeeSettingsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = _organization_for_user(request.user)
        if not organization:
            return Response(
                {"detail": "No organization context for this account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = StripeFeeSettingsSerializer(instance=organization)
        return Response(serializer.data)

    def patch(self, request):
        organization = _organization_for_user(request.user)
        if not organization:
            return Response(
                {"detail": "No organization context for this account."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = StripeFeeSettingsSerializer(
            instance=organization,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
