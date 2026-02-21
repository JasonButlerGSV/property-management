#!/usr/bin/env bash
set -e
pip install -r requirements.txt
python manage.py collectstatic --noinput
python manage.py migrate
python manage.py createsuperuser --noinput || true
python manage.py create_admin || true
python manage.py seed_data || true
python manage.py seed_vendors || true
python manage.py seed_fs_data || true
python manage.py seed_fs_data --only=marketing || true
python manage.py seed_work_orders || true
python manage.py seed_agent_tasks --vertical=fs || true
