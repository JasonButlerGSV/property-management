import os
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")
import django
django.setup()
from properties.skills_catalog import get_skills_catalog
c=get_skills_catalog()
print('GROUP', 'REASONING', len(c['primitives']))
for g in ['primitives','erp_skills','industry_skills']:
    skills= c[g]
    active=[s for s in skills if s.get('status')=='active']
    coming=[s for s in skills if s.get('status')!='active']
    print()
    print(g, 'total', len(skills), 'active', len(active), 'coming', len(coming))
    if g=='primitives':
        for s in skills:
            print(f"  - {s['id']}: {s.get('status')}")
    else:
        print('  ACTIVE:')
        for s in active:
            print(f"  - {s['id']} | {s.get('name')} | layer={s.get('layer')} | stub={s.get('handler') is None}")
        print('  COMING_SOON:')
        for s in coming:
            print(f"  - {s['id']} | {s.get('name')} | layer={s.get('layer')} | status={s.get('status')} | stub={s.get('handler') is None}")
