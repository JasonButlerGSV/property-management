import json
import pathlib
import inspect
from properties import agent_skills as a

s = pathlib.Path('backend/backlog_tmp.json').read_text(encoding='utf-16')
data = json.loads(s[s.find('{'): s.rfind('}') + 1])
unregistered = data['unregistered_mutation_actions']
funcs = {name for name, _ in inspect.getmembers(a, inspect.isfunction)}

ready = []
missing = []

for key in sorted(unregistered):
    candidates = [
        'execute_' + key.replace('.', '_').replace('-', '_'),
        'execute_' + (key.split('.', 1)[1] if '.' in key else key).replace('-', '_'),
    ]
    hit = None
    for c in candidates:
        if c in funcs:
            hit = c
            break
    if hit:
        ready.append((key, hit))
    else:
        missing.append(key)

print('ready_count', len(ready))
for key, fn in ready:
    print(f'{key} -> {fn}')
print('missing_count', len(missing))
for item in missing[:160]:
    print(item)
