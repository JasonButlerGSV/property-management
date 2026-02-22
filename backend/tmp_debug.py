from properties.models import Organization, JournalEntryLine, JournalEntry, Lease
org = Organization.objects.get(name="Demo Properties")
lines = JournalEntryLine.objects.filter(journal_entry__status="posted", journal_entry__organization=org)
print("org", org.id, org.name)
print("posted_lines", lines.count())
print("account_types", sorted(set(lines.values_list("account__account_type", flat=True)))
print("rent_charge_entries_feb2026", JournalEntry.objects.filter(source_type="rent_charge", organization=org, entry_date__year=2026, entry_date__month=2).count())
print("active_leases", Lease.objects.filter(organization=org, is_active=True).count())