from django.utils.decorators import method_decorator

from django_ratelimit.decorators import ratelimit
from rest_framework_simplejwt.views import TokenRefreshView

from .auth_views import PasswordResetRequestView
from .organization_views import CustomTokenObtainPairView
from .organization_views import RegisterView as BaseRegisterView


@method_decorator(ratelimit(key="ip", rate="10/m", method="POST", block=True), name="post")
class ThrottledTokenObtainPairView(CustomTokenObtainPairView):
    pass


@method_decorator(ratelimit(key="ip", rate="20/m", method="POST", block=True), name="post")
class ThrottledTokenRefreshView(TokenRefreshView):
    pass


@method_decorator(ratelimit(key="ip", rate="5/m", method="POST", block=True), name="post")
class ThrottledRegisterView(BaseRegisterView):
    pass


@method_decorator(ratelimit(key="ip", rate="5/m", method="POST", block=True), name="post")
class ThrottledPasswordResetRequestView(PasswordResetRequestView):
    pass
