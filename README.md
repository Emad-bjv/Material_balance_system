# Material Balance System

A full-stack prototype for industrial inventory management and material reconciliation. This project is under development and is not a completed client deployment.

## Features

- Material, contractor and work-category management
- Warehouse inbound/outbound transactions and inventory reconciliation
- Role-based access, audit logs and dashboard reporting
- Background Excel/PDF exports with progress updates over WebSockets
- Optional S3-compatible report storage

## Architecture

React/Vite client → Django REST Framework → PostgreSQL. Redis supports caching, Celery tasks and Django Channels; Daphne serves ASGI traffic. MinIO is available for object storage.

| Layer | Technologies |
| --- | --- |
| Frontend | React, Vite, Axios |
| API | Python, Django, Django REST Framework, JWT |
| Data | PostgreSQL, Redis |
| Background tasks | Celery, Channels, Daphne |
| Infrastructure | Docker Compose, MinIO |

## Local setup

Prerequisites: Python, Node.js/npm and Docker with Compose.

1. Copy .env.example to .env and replace all placeholder values with unique local credentials. Ensure the PostgreSQL connection URL and database service use the same password.
2. Start dependencies: `docker compose up -d`.
3. Create a Python virtual environment and install dependencies: `python -m pip install -r requirements.txt`.
4. Run `python manage.py migrate` and `python manage.py createsuperuser`.
5. Start the backend: `python manage.py runserver 127.0.0.1:8000`.
6. In a separate terminal start the Celery worker: `celery -A jahanpars worker -l info` (select a supported pool on Windows).
7. In the frontend directory, run `npm ci` and `npm run dev`.

Ensure Redis, MinIO and application endpoint configurations match your local environment. This is a development setup; review security settings before deployment.

## Verification

Run `python manage.py check`, `python manage.py test balance.e2e_tests` and `npm run build` in the frontend directory. See [TEST_INFRA.md](TEST_INFRA.md) for test design. Test results must be verified in the target environment.

## Data handling

Use synthetic data for demonstration. Do not publish database backups, credentials, client documents or generated reports. Review historical commits for sensitive material before publicly sharing the repository.
