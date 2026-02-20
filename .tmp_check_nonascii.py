from pathlib import Path
p = Path('frontend/src/components/LandingPage.js')
with p.open('rb') as f:
    for i, line in enumerate(f, 1):
        try:
            line.decode('ascii')
        except Exception:
            print(f'Line {i}: {line.decode('"'"'utf-8"'"', errors='"'"'replace"'"').rstrip()}')
