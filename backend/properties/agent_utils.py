from .models import AgentSkill


DEFAULT_AGENT_SKILLS = [
    {
        "skill_type": "collections",
        "name": "Collections Agent",
        "description": "Monitors rent payments, identifies overdue tenants, suggests collection actions and late fee application",
    },
    {
        "skill_type": "leasing",
        "name": "Leasing Agent",
        "description": "Tracks lease expirations, vacancy status, application pipeline, and renewal opportunities",
    },
    {
        "skill_type": "maintenance",
        "name": "Maintenance Agent",
        "description": "Prioritizes maintenance requests, identifies aging tickets, suggests vendor assignments",
    },
    {
        "skill_type": "bookkeeping",
        "name": "Bookkeeping Agent",
        "description": "Reviews transactions, identifies uncategorized entries, flags discrepancies in financial records",
    },
    {
        "skill_type": "compliance",
        "name": "Compliance Agent",
        "description": "Checks for missing documents, expiring insurance, lease compliance issues, and regulatory deadlines",
    },
    {
        "skill_type": "marketing",
        "name": "Marketing Agent",
        "description": "Tracks lead follow-up, listing performance, and campaign activity requiring attention",
    },
]


def ensure_agent_skills(organization):
    if not organization:
        return []

    created = []
    for payload in DEFAULT_AGENT_SKILLS:
        skill, _created = AgentSkill.objects.get_or_create(
            organization=organization,
            skill_type=payload["skill_type"],
            defaults={
                "name": payload["name"],
                "description": payload["description"],
            },
        )
        if _created:
            created.append(skill)
            continue

        changed = []
        if skill.name != payload["name"]:
            skill.name = payload["name"]
            changed.append("name")
        if skill.description != payload["description"]:
            skill.description = payload["description"]
            changed.append("description")
        if changed:
            skill.save(update_fields=changed)

    return created
