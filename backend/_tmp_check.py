import sqlite3
conn = sqlite3.connect(r"backend/db.sqlite3")
for app, name in conn.execute("SELECT app,name FROM django_migrations WHERE app='properties' ORDER BY name;").fetchall():
    print(name)
