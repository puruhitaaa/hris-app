# Backend Enhancement Backlog

Remaining items from the security and production-readiness audit (Aug 2026). Items below are deferred because they require infrastructure changes, deployment configuration, or are larger-scope improvements that don't block production deployment.

---

## Deployment-Time (Infra/Config)

### Rate Limiting
- **Status:** Not implemented
- **Why deferred:** Requires reverse proxy or API gateway (nginx, Cloudflare, AWS WAF)
- **What to do:** Apply rate limits at the gateway for `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/bootstrap`. Use IP + normalized email as the key. Return `429` with `Retry-After`.
- **Priority:** High

### CORS Restriction
- **Status:** Currently `Access-Control-Allow-Origin: *` (dev only)
- **Why deferred:** Requires knowing the production frontend domain
- **What to do:** Set `CORS_ALLOWED_ORIGINS` env var to exact frontend URL(s). Configure at the reverse proxy or add env-based middleware. Set `Vary: Origin`.
- **Priority:** High

### TLS Termination
- **Status:** App starts plain HTTP; TLS is expected from reverse proxy
- **What to do:** Ensure reverse proxy terminates TLS and sets `X-Forwarded-Proto`. Add HSTS header at the proxy boundary. Consider `APP_ENV=production` enforcing HTTPS redirect.
- **Priority:** Medium

### Database Hardening
- **Status:** docker-compose uses `postgres` superuser with default password
- **What to do:** Create a dedicated application DB role with minimum required privileges. Use a separate migration role. Remove the host port binding in production. Use TLS for DB connections on untrusted networks.
- **Priority:** Medium

---

## Application-Level

### Bootstrap Replica Safety
- **Status:** Process-local mutex only
- **What to do:** Use a PostgreSQL advisory lock or serializable transaction to prevent multiple API replicas from promoting different first admins concurrently.
- **Priority:** High

### Case-Insensitive Email Uniqueness
- **Status:** `FindByEmail` uses `LOWER()`, but the DB unique constraint is case-sensitive
- **What to do:** Create a new migration that adds a unique index on `LOWER(email)`, cleans up duplicates, and drops the old case-sensitive constraint. Ensure bootstrap and admin user creation also normalize emails.
- **Priority:** Medium

### JWT Claims Hardening
- **Status:** Claims lack issuer, audience, and purpose/typ
- **What to do:** Add `iss` (API identifier), `aud` (intended consumer), `typ` ("access" or "refresh") to JWT claims. Validate these in `ValidateToken`. Prevent refresh tokens from passing role-based middleware.
- **Priority:** Medium

### Refresh Token Family Tracking
- **Status:** Reuse detection is narrow (only catches concurrent replays)
- **What to do:** Track token families (all tokens derived from the same original). On reuse of a deleted token, revoke the entire family and increment `token_version`. Log the security event.
- **Priority:** Medium

### Full Audit Trail Transactional Writes
- **Status:** Audit writes are best-effort side effects
- **What to do:** For critical mutations, write the audit record inside the same database transaction. For others, consider a durable outbox/event table. Add metrics and alerting for audit-write failures.
- **Priority:** Medium

### Integration Tests
- **Status:** Only JWT unit tests exist
- **What to do:** Add database-backed integration tests for: bootstrap races, token revocation, refresh replay, manager scope, last-admin concurrency, payroll transactions, and monetary unit correctness.
- **Priority:** Medium

### MFA / SSO for Privileged Roles
- **Status:** Not implemented
- **What to do:** For admin and HR roles, require a second factor (TOTP, WebAuthn) or integrate with an external identity provider (SSO). Especially important if the API is internet-facing.
- **Priority:** Medium (production hardening)

---

## Code Quality / Maintainability

### Centralized Authorization Layer
- **Status:** Role and ownership checks are scattered across handlers
- **What to do:** Extract a thin authorization/service layer with explicit operations (`CanViewEmployee`, `CanManageEmployee`, `CanReviewAttendanceCorrection`, `ManagedEmployeeIDs`). Handlers call the service layer instead of duplicating checks.
- **Priority:** Low

### Repository Scope Parameters
- **Status:** Some repository methods accept broad identifiers without authorization context
- **What to do:** For sensitive list operations, add repository methods that accept an explicit scope or employee-ID set, pushing authorization enforcement closer to the data layer.
- **Priority:** Low

### Query Timeout Coverage
- **Status:** Only critical handlers have `context.WithTimeout`
- **What to do:** Add timeouts to all remaining handler methods (user, employee, org, movement, competency, shift). Use operation-appropriate durations.
- **Priority:** Low

### Employee/Shift Partial Update Semantics
- **Status:** Partial updates may overwrite fields with zero values
- **What to do:** Use pointer-based patch DTOs for partial updates (nil = not provided, non-nil = set value). Or require complete PUT payloads with explicit field presence.
- **Priority:** Low

### Payroll Worker Model
- **Status:** Payroll processing runs synchronously in the HTTP handler
- **What to do:** Move payroll calculation to a background worker/job. Accept a process request, return a job ID, and poll for completion. Allows longer processing without HTTP timeouts.
- **Priority:** Low

---

## Environment Variables Reference

Added during the audit hardening pass:

| Variable | Default | Description |
|----------|---------|-------------|
| `MIGRATE_ON_STARTUP` | `true` | Set to `false` in production; run `./api -migrate` separately |
| `BOOTSTRAP_SECRET` | (empty) | Optional gate for `/auth/bootstrap`; required for production |
| `DB_MAX_CONNS` | `10` | Max PostgreSQL connections in pool |
| `DB_MIN_CONNS` | `2` | Min PostgreSQL connections in pool |
| `DB_MAX_CONN_LIFETIME` | `1h` | Max connection lifetime |
| `DB_MAX_CONN_IDLE_TIME` | `30m` | Max idle connection time |
| `APP_ENV` | (empty) | Set to `production` for fail-closed behavior |

CLI flags:
- `-migrate` — run migrations and exit
- `-healthcheck` — ping database and exit (used by Docker HEALTHCHECK)
