from django.contrib.auth.models import User
from properties.models import *

user = User.objects.get(username='demo-pm')
profile = user.profile
org = profile.organization
print(f'Org: {org.name}, Plan: {org.plan}, ID: {org.id}')
print(f'Properties: {Property.objects.filter(organization=org).count()}')
print(f'Units: {Unit.objects.filter(organization=org).count()}')
print(f'Tenants: {Tenant.objects.filter(organization=org).count()}')
print(f'Leases (active): {Lease.objects.filter(organization=org, is_active=True).count()}')
print(f'Journal Entries: {JournalEntry.objects.filter(organization=org).count()}')
print(f'Transactions: {Transaction.objects.filter(organization=org).count()}')
print(f'Accounting Categories: {AccountingCategory.objects.filter(organization=org).count()}')
print(f'Rent Ledger Entries: {RentLedgerEntry.objects.filter(organization=org).count()}')
