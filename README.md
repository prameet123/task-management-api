# Task Management API

A production-oriented backend engineering project built with NestJS, Fastify, TypeScript, PostgreSQL, Prisma and Redis. It demonstrates secure authentication, concurrent request handling, database migrations, containerized deployment, observability and operational troubleshooting.

## Architecture

```mermaid
flowchart TD
    C[Client / Frontend] -->|HTTP :80| N[Nginx reverse proxy]
    N -->|Host loopback :3000| A[NestJS / Fastify API]
    A --> P[(PostgreSQL 17)]
    A --> R[(Redis 7.4)]
    M[Prometheus] -->|Scrape metrics| A
    G[Grafana] --> M
```

The production-like environment runs on an Ubuntu 22.04 Hyper-V VM. PostgreSQL is managed separately from the application Compose stack, using a persistent Docker volume and a shared Docker network. This models separation of application and database lifecycles; it is not an actual AWS RDS deployment.

## Technology stack

| Layer | Technology |
|---|---|
| API | NestJS, Fastify, TypeScript, Node.js 22 |
| Database | PostgreSQL 17, Prisma |
| Cache | Redis 7.4, ioredis |
| Authentication | JWT access and refresh tokens |
| Documentation | Swagger / OpenAPI |
| Observability | Pino, Prometheus, Grafana |
| Deployment | Docker, Docker Compose, Nginx, Ubuntu |
| Source control | Git, GitHub |

## Features

- User registration, login, refresh token rotation and logout.
- Role-based access control and task ownership checks.
- Single active login enforcement and concurrent login protection.
- Refresh token reuse rejection and hashed refresh token storage.
- Task CRUD, pagination, search and optimistic locking.
- Audit logging and PostgreSQL migrations.
- Redis caching and application-level throttling.
- Structured logs, request IDs, correlation IDs, health checks and HTTP metrics.
- Multi-stage Docker builds and separate development and deployment configurations.

## Getting started

### Prerequisites

- Git, Docker Engine or Docker Desktop, Docker Compose v2.
- Node.js 22 and npm for local source builds.
- PostgreSQL and Redis, either via the development Compose stack or separately configured services.

```bash
git clone https://github.com/prameet123/task-management-api.git
cd task-management-api
npm ci
```

### Environment configuration

Create a local `.env` file. The values below are placeholders; use unique secrets and appropriate database credentials.

```dotenv
NODE_ENV=development
PORT=3000
DATABASE_URL=postgresql://taskadmin:CHANGE_ME@postgres:5432/task_management
JWT_SECRET=REPLACE_WITH_RANDOM_SECRET_AT_LEAST_32_CHARACTERS
JWT_REFRESH_SECRET=REPLACE_WITH_ANOTHER_RANDOM_SECRET_AT_LEAST_32_CHARACTERS
JWT_EXPIRED=15m
JWT_REFRESH_EXPIRED=7d
REDIS_HOST=redis
REDIS_PORT=6379
REDIS_TTL=60
FRONTEND_URL=http://localhost:4200
LOG_LEVEL=info
```

Generate separate cryptographically random JWT secrets, for example with `openssl rand -hex 32`. URL-encode reserved characters in database passwords when constructing `DATABASE_URL`.

The development Compose configuration also references `.env.docker`, PostgreSQL variables (`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`) and external Docker resources. Inspect the checked-out Compose file and supply those prerequisites before starting. Use the actual database service hostname for the selected environment. Do not commit either environment file.

### Development workflow

```bash
npm run build
docker compose config --quiet
docker compose up -d --build api
docker compose ps
```

Run the database migrations against the intended database before exercising business endpoints. For a host-based Prisma command, the database URL must be reachable from the host.

```bash
npx prisma migrate deploy --config prisma7.config.ts
```

- API health: `http://localhost:3000/health`
- Swagger: `http://localhost:3000/api/docs`
- Metrics: `http://localhost:3000/metrics`

## Production-like deployment

The deployment configuration is `docker-compose.prod.yml`. It expects an existing Docker network named `task-management-api_default` and a separately provisioned PostgreSQL container named `postgres` on that network. Keep database storage persistent and do not publish its port publicly.

For a new lab server only, create the network and volume if absent:

```bash
docker network create task-management-api_default
docker volume create task-postgres-data
```

Create a protected `/opt/apps/postgres.env` containing `POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB`. Start PostgreSQL only if an existing database container is not already provisioned:

```bash
docker run -d --name postgres --restart unless-stopped \
  --network task-management-api_default \
  --env-file /opt/apps/postgres.env \
  -v task-postgres-data:/var/lib/postgresql/data postgres:17
```

Configure the application `.env` with `NODE_ENV=production`, the matching database credentials and `REDIS_HOST=redis`. Protect environment files with `chmod 600` on Ubuntu.

```bash
docker compose -f docker-compose.prod.yml config --quiet
docker compose -f docker-compose.prod.yml build api
```

### Database migrations

The runtime image does not need the Prisma CLI or migration sources. Use the Dockerfile builder stage as a dedicated migration image:

```bash
docker build --target builder -t task-api-migration:local .
docker run --rm --network task-management-api_default --env-file .env \
  task-api-migration:local npx prisma migrate status --config prisma7.config.ts
docker run --rm --network task-management-api_default --env-file .env \
  task-api-migration:local npx prisma migrate deploy --config prisma7.config.ts
docker compose -f docker-compose.prod.yml up -d
```

### Nginx reverse proxy

Install Nginx on the Ubuntu host. Create `/etc/nginx/sites-available/task-management-api`:

```nginx
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 5s;
        proxy_send_timeout 30s;
        proxy_read_timeout 30s;
    }
}
```

On a fresh dedicated lab host, disable the default site and enable this configuration:

```bash
sudo unlink /etc/nginx/sites-enabled/default
sudo ln -s /etc/nginx/sites-available/task-management-api /etc/nginx/sites-enabled/task-management-api
sudo nginx -t
sudo systemctl reload nginx
```

The API host port is bound to loopback in production Compose:

```yaml
ports:
  - "127.0.0.1:3000:3000"
```

Validate `curl -i http://localhost/health` on Ubuntu and `curl.exe -i http://<VM_IP>/health` from Windows. Direct Windows access to port 3000 should fail. The VM IP may change after reboot.

This is a private HTTP lab configuration. Before internet exposure, configure TLS, firewall rules, trusted proxy handling in Fastify, safe forwarded-header handling, and restrict metrics and Swagger access. Nginx alone does not provide these protections automatically.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/auth/register` | Register user |
| POST | `/auth/login` | Authenticate |
| POST | `/auth/refresh` | Rotate refresh token |
| POST | `/auth/logout` | Revoke session |
| GET | `/tasks` | List tasks |
| POST | `/tasks` | Create task |
| GET | `/tasks/:id` | Retrieve task |
| PATCH | `/tasks/:id/:version` | Update with optimistic locking |
| DELETE | `/tasks/:id/:version` | Delete with version check |
| GET | `/tasks/admin` | Administrative task access |
| GET | `/health` | Application/database health |
| GET | `/metrics` | Prometheus metrics |

Refer to Swagger and controller source for exact payloads and authorization requirements.

## Testing

The repository includes authentication and concurrency scripts in `src/scripts/`. Use an isolated test database and dedicated test account; never run these scripts against real customer accounts. Register the test account expected by the scripts before running them.

```bash
node src/scripts/test-auth.js
node src/scripts/test-concurrency.js
```

The concurrency script defaults to 10 requests, while login throttling allows 5 requests per 60 seconds. For the deployed lab, a temporary five-request run was performed using the migration image on Linux:

```bash
docker run --rm --network host task-api-migration:local sh -c \
  "sed 's/const CONCURRENCY = 10;/const CONCURRENCY = 5;/' src/scripts/test-concurrency.js | node"
```

Wait for the login throttle window to reset between suites. A failed test may leave an active test session; clean up only the dedicated test account using a controlled procedure.

### Verified lab results

| Exercise | Result |
|---|---|
| Authentication regression | 7/7 assertions passed |
| Five concurrent login attempts | One success, four HTTP 409 responses |
| Five concurrent refresh attempts | One success, four HTTP 401 responses |
| Concurrency suite | 5/5 assertions passed |
| Ten concurrent login attempts | Rate limiter returned HTTP 429; full concurrency suite did not pass |
| Reverse proxy | HTTP 200 through Nginx |
| External direct API access | Port 3000 connection blocked from Windows |
| Rollback and redeployment | Practically verified with health and selected authentication checks |
| 502 incident recovery | Reproduced, diagnosed and restored |

These are local lab results, not production load-test benchmarks.

## Release and rollback procedure

1. Review Git changes, environment requirements and migration compatibility.
2. Back up PostgreSQL and verify the backup; restore-test it before relying on it in production.
3. Preserve the current image under an immutable release tag before building a replacement.
4. Build the candidate image and apply compatible migrations.
5. Recreate only the API service, then verify health, logs and business endpoints.
6. If necessary, redeploy the previous image, provided the database schema remains compatible.

Example database backup (Ubuntu):

```bash
umask 077
mkdir -p /opt/apps/backups
docker exec postgres pg_dump -U taskadmin -d task_management -Fc \
  > /opt/apps/backups/task_management_$(date +%Y%m%d_%H%M%S).dump
```

The lab verified backup archive readability, not a complete restore. The demonstrated rollback retained an additive migration. Destructive migrations require a separate recovery strategy.

## Observability and troubleshooting

Grafana and Prometheus are bound to host loopback ports 3001 and 9090 respectively. Use an SSH tunnel for remote administrative access rather than exposing them publicly.

### HTTP 502 Bad Gateway

```bash
curl -i http://localhost/health
sudo tail -n 30 /var/log/nginx/error.log
docker ps -a --filter name=task-api
docker inspect task-api --format='ExitCode={{.State.ExitCode}} OOMKilled={{.State.OOMKilled}}'
docker logs --tail 30 --timestamps task-api
```

In the lab, intentionally stopping the API produced a 502 and an Nginx upstream connection-refused error. Docker reported exit code 137 with `OOMKilled=false`. Service was restored with `docker start task-api`, followed by a successful HTTP 200 health check. Exit code 137 suggests forced termination; the exact shutdown failure mechanism is not yet confirmed.

## Roadmap

- [ ] Verify NestJS signal-triggered graceful shutdown and in-flight request draining.
- [ ] Verify Prisma pool ownership and Redis cleanup under termination.
- [ ] Implement CI/CD with automated tests, immutable image tags and release gates.
- [ ] Version-control the Nginx configuration and automate host provisioning.
- [ ] Configure TLS, trusted proxy handling and administrative endpoint restrictions.
- [ ] Improve test cleanup and verify logout-all session consistency.
- [ ] Restore-test database backups and review dependency vulnerabilities.
- [ ] Demonstrate multi-instance deployment and rolling releases.
- [ ] Deploy to AWS using appropriate managed infrastructure.

## Author

Prameet Mandal — Backend Engineering / Node.js / AWS / System Design
