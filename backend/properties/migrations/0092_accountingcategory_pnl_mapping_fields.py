from django.db import migrations, models


def _account_code_sort_value(account_code):
    digits = "".join(ch for ch in str(account_code or "") if ch.isdigit())
    if not digits:
        return 0
    try:
        return int(digits)
    except (TypeError, ValueError):
        return 0


def _default_mapping(account_type, account_code="", account_name=""):
    normalized_type = str(account_type or "").strip().lower()
    normalized_code = str(account_code or "").strip()
    normalized_name = str(account_name or "").strip().lower()
    sort_order = _account_code_sort_value(normalized_code)

    if normalized_type == "revenue":
        is_non_operating_income = (
            normalized_code in {"4900"}
            or "other income" in normalized_name
        )
        if is_non_operating_income:
            return "non_operating_income", False, sort_order
        return "revenue", True, sort_order

    if normalized_type == "expense":
        is_non_operating_expense = (
            normalized_code in {"5900", "5950"}
            or "depreciation" in normalized_name
            or "mortgage interest" in normalized_name
        )
        if is_non_operating_expense:
            return "non_operating_expense", False, sort_order
        return "operating_expense", True, sort_order

    return "", False, sort_order


def backfill_pnl_mapping(apps, schema_editor):
    AccountingCategory = apps.get_model("properties", "AccountingCategory")
    for account in AccountingCategory.objects.all().iterator():
        pnl_section, include_in_noi, pnl_sort_order = _default_mapping(
            account.account_type,
            account.account_code,
            account.name,
        )
        updates = {}
        if account.account_type in {"revenue", "expense"}:
            if account.pnl_section != pnl_section:
                updates["pnl_section"] = pnl_section
            if account.include_in_noi != include_in_noi:
                updates["include_in_noi"] = include_in_noi
        else:
            if account.pnl_section:
                updates["pnl_section"] = ""
            if account.include_in_noi:
                updates["include_in_noi"] = False

        if pnl_sort_order and account.pnl_sort_order != pnl_sort_order:
            updates["pnl_sort_order"] = pnl_sort_order

        if updates:
            AccountingCategory.objects.filter(pk=account.pk).update(**updates)


class Migration(migrations.Migration):

    dependencies = [
        ("properties", "0091_rename_properties_a_organiz_111129_idx_properties__organiz_978905_idx_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="accountingcategory",
            name="pnl_section",
            field=models.CharField(
                blank=True,
                choices=[
                    ("revenue", "Revenue"),
                    ("operating_expense", "Operating Expense"),
                    ("non_operating_income", "Non-Operating Income"),
                    ("non_operating_expense", "Non-Operating Expense"),
                ],
                default="",
                max_length=40,
            ),
        ),
        migrations.AddField(
            model_name="accountingcategory",
            name="pnl_sort_order",
            field=models.IntegerField(default=0),
        ),
        migrations.AddField(
            model_name="accountingcategory",
            name="include_in_noi",
            field=models.BooleanField(default=True),
        ),
        migrations.RunPython(backfill_pnl_mapping, migrations.RunPython.noop),
    ]
