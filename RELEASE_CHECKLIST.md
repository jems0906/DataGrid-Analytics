# Release Checklist

This checklist is for promoting DataGrid Analytics to a production host behind Cloudflare.

## 1. Pre-Deploy

- Confirm local stack is healthy:
  - `docker compose up -d`
  - App reachable on `http://localhost:5173`
  - API health on `http://localhost:8001/health`
- Ensure CI passed for target commit (`.github/workflows/ci.yml`).
- Prepare production env file:
  - `copy .env.production.example .env`
  - Set strong values for:
    - `ALLOW_DEMO_GUEST=false`
    - `JWT_SECRET`
    - `POSTGRES_PASSWORD`
- Verify DNS/hostname target (for example `datagrid.example.com`).

## 2. Cloudflare Setup

### Recommended: Proxied DNS

- Create `A` record to host public IP.
- Enable Cloudflare proxy (orange cloud).
- TLS mode should be `Full (Strict)` when certificates are configured.

### Optional: Tunnel

- If you later want Tunnel, use:
  - `powershell -ExecutionPolicy Bypass -File .\infra\configure_cloudflare_tunnel.ps1`

## 3. Deploy

- Pull latest code at release commit/tag.
- Start or refresh containers:
  - Public origin: `powershell -ExecutionPolicy Bypass -File .\infra\deploy_public_origin.ps1`
  - Optional tunnel: `docker compose --profile cloudflare up -d --build`
- Confirm container status:
  - `docker compose -f docker-compose.yml -f docker-compose.public.yml ps`
- Confirm container health checks pass before DNS cutover.
- Run local pre-DNS validation:
  - `powershell -ExecutionPolicy Bypass -File .\infra\validate_public_origin.ps1`

## 4. Post-Deploy Validation

- App homepage loads over production hostname.
- API health endpoint returns `{"status":"ok"}`.
- Authenticate via UI (register/login).
- Upload `infra/demo_sales.csv` and verify dataset appears.
- Run SQL preview twice and confirm cache behavior (`cached=false` then `cached=true`).
- Create dashboard, open share link, confirm read-only view works.
- Verify analytics summary endpoint returns events:
  - `GET /analytics/summary?hours=24`

## 5. Observability Checks

- Check backend logs:
  - `docker logs datagrid-backend --tail 200`
- Check frontend logs:
  - `docker logs datagrid-frontend --tail 200`
- Check database container logs:
  - `docker logs datagrid-db --tail 200`
- Confirm cache stats endpoint:
  - `GET /connections/cache/stats`

## 6. Rollback

- If severe issues appear, redeploy previous known-good image tag/commit.
- Bring stack to previous version:
  - `git checkout <last_good_tag_or_commit>`
  - `docker compose up -d --build`
- Validate health and core flows again.

## 7. Security Follow-ups

- Rotate `JWT_SECRET` and DB password periodically.
- Restrict host firewall to required ports.
- Keep Docker base images updated.
- Consider replacing fallback guest mode in production if strict auth is required.
