# DataGrid Analytics

Lightweight product-style analytics app inspired by Sigma: upload or connect data, explore it in a spreadsheet-like UI, pivot/filter it, and build shareable dashboards.

## Stack

- Frontend: React + TypeScript + Recharts + react-grid-layout
- Backend: FastAPI + SQLAlchemy
- Storage: PostgreSQL
- Deployment: Docker Compose (Cloudflare-ready)

## What is implemented

- CSV upload into app datasets
- Database connection profiles (PostgreSQL / SQLite)
- SQL preview and import query results as a dataset
- Optional JWT auth (register/login) with per-user ownership
- Query preview result caching (TTL-based) for faster repeated SQL previews
- Spreadsheet-like explorer with inline editing
- Formula support in cell editor:
  - `=SUM(A1:A10)`
  - `=AVG(B2:B20)`
- Pivot table generation (SUM / AVG / COUNT / MAX / MIN)
- Dashboard builder:
  - Add widgets (bar / line / table)
  - Drag-and-drop placement and resizing
- Save dashboards and generate share links via tokenized route
  - Analytics event tracking for key interactions (upload, pivot, query preview, dashboard actions)

  ## Operational APIs

  - `GET /analytics/summary?hours=24`: counts events by name for current user
  - `GET /analytics/timeseries?event_name=query_previewed&hours=24`: hourly event series
  - `GET /connections/cache/stats`: cache entry count and configured TTL
  - `DELETE /connections/cache`: clear all cached query preview results

## Project structure

- `backend/`: FastAPI API server
- `frontend/`: React SPA
- `infra/`: Nginx and Cloudflare tunnel examples
- `docker-compose.yml`: end-to-end local stack
- `.env.production.example`: production environment template
- `.github/workflows/ci.yml`: Docker build + smoke CI

## Local run with Docker

From repo root:

```bash
docker compose up --build
```

Open:

- App: http://localhost:5173
- API docs: http://localhost:8001/docs

## Local run without Docker

### Backend

```bash
cd backend
python -m venv .venv
. .venv/Scripts/activate
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

## Cloudflare deployment guidance

This app is designed to sit behind Cloudflare using a standard proxied DNS record with no Tunnel or Zero Trust billing required.

### Recommended: Cloudflare-proxied DNS to your host

1. Run this stack on a VM or host with a public IP.
2. Copy `.env.production.example` to `.env` and set strong values.
3. Start the public-origin deployment:

```bash
powershell -ExecutionPolicy Bypass -File .\infra\deploy_public_origin.ps1
```

4. Run a local validation pass before pointing DNS:

```bash
powershell -ExecutionPolicy Bypass -File .\infra\validate_public_origin.ps1
```

5. In Cloudflare DNS, create an `A` record for your hostname (for example `datagrid.example.com`) pointing to that host.
6. Enable Cloudflare proxy (orange cloud).
7. If you terminate TLS on the origin, use `Full (Strict)` in Cloudflare SSL/TLS settings.

In this mode, the frontend is served publicly from port `80`, and Nginx continues to proxy `/api/*` to the backend container internally.

### Optional: Cloudflare Tunnel

If you later decide to use Tunnel, the helper script remains available:

```bash
powershell -ExecutionPolicy Bypass -File .\infra\configure_cloudflare_tunnel.ps1
```

### Production env template

Use `.env.production.example` as your starting point for production secrets and host-specific settings:

```bash
copy .env.production.example .env
```

Set `JWT_SECRET` and `POSTGRES_PASSWORD` before deploy.
For production hardening, guest access is disabled by default in `frontend/.env.production` and `.env.production.example` via `ALLOW_DEMO_GUEST=false` / `VITE_ENABLE_GUEST_MODE=false`.

## Important environment variables

### Backend

- `DATABASE_URL` (default points to compose postgres)
- `CORS_ORIGINS` for non-proxied local hosts
- `ALLOW_DEMO_GUEST` to allow or disable header-based guest fallback
- `JWT_SECRET`, `JWT_ALGORITHM`, `JWT_EXPIRE_MINUTES` for auth token settings
- `QUERY_CACHE_TTL_SECONDS` for SQL preview cache lifetime

### Frontend

- `VITE_API_BASE` defaults to `/api`
- For local non-proxied dev, `.env.development` sets `http://localhost:8000`

## Product demo flow

1. Upload a CSV with sales rows.
2. Go to Explore tab and edit values / apply `=SUM(A1:A10)`.
3. Build pivot table by region and metric.
4. Go to Dashboards tab and create dashboard widgets.
5. Click Share Link and open tokenized URL.

## Authentication

- In the app header, choose `Register + Login` to create a user and immediately sign in.
- After login, frontend sends `Authorization: Bearer <token>` to backend automatically.
- Data ownership is scoped by authenticated username.
- If guest mode is enabled, the app can still work in lightweight fallback mode via `X-User-Id: demo-user` for rapid local demos.

## CI

GitHub Actions workflow is included at `.github/workflows/ci.yml` and performs:

- Docker image build for backend/frontend
- Compose startup
- API health check (`/health`)
- Frontend availability check (`http://localhost:5173`)

## One-click demo bootstrap

Use the script below to create a demo user, upload seeded sales CSV, create a demo dashboard, and print a share link:

```bash
powershell -ExecutionPolicy Bypass -File .\infra\bootstrap_demo.ps1
```

Seed data file: `infra/demo_sales.csv`.

## Release Handoff

Use `RELEASE_CHECKLIST.md` for production rollout, Cloudflare validation, and rollback steps.

## Notes

- Auth is intentionally lightweight (`X-User-Id` header with default `demo-user`) so you can iterate fast.
- For production, replace with proper auth (JWT/OAuth) and secure secrets storage.
