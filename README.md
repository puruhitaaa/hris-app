<div align="center">

# HRIS App

A full-stack Human Resource Information System built with a Go API, React frontend, and PostgreSQL — orchestrated as a pnpm + Turborepo monorepo.

![Dashboard Preview](docs/images/dashboard.png)

[**Browse All Screenshots**](https://github.com/YOUR_USERNAME/hris-app/tree/main/docs/images)

</div>

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19 · TanStack Router (file-based) · TanStack Query · Vite 8 · TanStack Start |
| **UI** | Tailwind CSS v4 · shadcn/Base UI · Phosphor Icons · sonner toasts |
| **Backend** | Go 1.25 · chi v5 · pgx/v5 (PostgreSQL) · JWT auth with refresh-token rotation |
| **Database** | PostgreSQL 16 · golang-migrate (auto-runs on startup) |
| **Monorepo** | pnpm 10 workspaces · Turborepo · Biome (lint/format via ultracite) |
| **Infra** | Docker Compose (web · api · postgres) |

## Features

- **Master Data** — Employee profiles, organizational units, shift patterns, roster, competency matrix
- **Attendance** — Clock in/out, team/all views, correction requests, company holidays
- **Leave Management** — Balance tracking, request/approve/reject workflow, leave types
- **Payroll** — Run lifecycle (draft → processing → approval → lock), employee movements (promotions/transfers/salary adjustments), per-item overrides
- **Reports** — Payslips, payroll summary, period-over-period comparison, CSV export
- **Administration** — User management, audit logs, role-based access control (admin · hr · manager · employee)
- **Auth** — JWT access + refresh token rotation, bcrypt passwords, bootstrap first-admin seeding

## Project Structure

```
hris-app/
├── apps/
│   ├── api/                    # Go REST API
│   │   ├── main.go             # Entrypoint — wires config, db, migrations, repos, routes
│   │   └── internal/
│   │       ├── handler/        # HTTP handlers (auth, employees, payroll, etc.)
│   │       ├── middleware/      # JWT + RBAC middleware
│   │       ├── migrate/        # Embedded SQL migrations
│   │       ├── repository/     # Hand-written SQL repositories (no ORM)
│   │       └── server/         # chi router + route table with per-route role guards
│   └── web/                    # React SPA (TanStack Start)
│       ├── src/
│       │   ├── routes/         # File-based routes (TanStack Router)
│       │   ├── components/     # App-specific blocks (data-table, sidebar, auth-guard)
│       │   ├── hooks/          # Domain hooks (use-employees, use-payroll, use-leave, etc.)
│       │   └── lib/            # API client (single-flight refresh), auth provider
│       └── e2e/                # Playwright e2e tests + screenshot scripts
├── packages/
│   ├── ui/                     # @hris-app/ui — shared shadcn/Base UI primitives
│   ├── env/                    # @hris-app/env — zod-validated environment config
│   └── config/                 # @hris-app/config — shared tsconfig.base.json
├── docker-compose.yml          # web:3001 · api:8080 · postgres:5432
└── PRD-HRIS-MODULES.md         # Product requirements document
```

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) ≥ 20
- [pnpm](https://pnpm.io/) ≥ 10
- [Go](https://go.dev/) ≥ 1.25
- [PostgreSQL](https://www.postgresql.org/) ≥ 16 (or use Docker)

### Installation

```bash
pnpm install
```

### Environment

Create `apps/api/.env`:

```env
DATABASE_URL=postgres://postgres:postgres@localhost:5432/hris?sslmode=disable
JWT_SECRET=dev-secret-change-in-production
PORT=8080
```

### Development

Run all services (frontend + API) with a single command:

```bash
pnpm dev
```

Or start them individually:

```bash
pnpm dev:web    # Frontend on http://localhost:3001
pnpm dev:api    # API on http://localhost:8080
```

The API auto-runs database migrations on startup and seeds a bootstrap admin user at `POST /api/auth/bootstrap`.

### Docker Compose

```bash
pnpm docker:up      # Build + start all services
pnpm docker:logs    # Tail logs
pnpm docker:down    # Stop all services
```

Services:
| Service | Port | Description |
|---|---|---|
| `web` | 3001 | React frontend (Vite SSR) |
| `api` | 8080 | Go REST API |
| `db` | 5432 | PostgreSQL 16 |

## API Overview

All endpoints are under `/api` and require a Bearer JWT token (except auth routes).

| Group | Endpoints | Roles |
|---|---|---|
| Auth | `register`, `bootstrap`, `login`, `refresh`, `logout` | Public / Bootstrap |
| Employees | CRUD, `/me`, `/history` | admin/hr (write), manager/employee (read) |
| Org Units | CRUD, `/members`, `/assignments` | admin/hr |
| Shifts | Patterns, roster, employee shifts | admin/hr |
| Competencies | Categories, assessments, matrix | admin/hr |
| Leave | Types, balances, requests (approve/reject) | All (own), admin/hr (manage) |
| Attendance | Clock in/out, my/team/all, corrections, holidays | All (own), manager (team), admin/hr (all) |
| Payroll | Runs (create → process → approve → lock), items, overrides | admin/hr |
| Reports | Payslips, summary, comparison, CSV export | admin/hr (all), employee (own payslip) |
| Users | CRUD, role/status, password reset | admin |
| Audit Logs | Read-only | admin |

## RBAC

Four roles enforced per-route via middleware:

| Role | Scope |
|---|---|
| `admin` | Full access to all resources |
| `hr` | Employee management, payroll, attendance, reports |
| `manager` | Team attendance, leave approvals, read-only employee data |
| `employee` | Self-service: own attendance, leave requests, payslips |

## Testing

```bash
pnpm test:e2e    # Playwright e2e tests
```

The e2e suite seeds test data (4 users, one per role) and saves auth storage states to `e2e/.auth/`. Screenshot tests capture all 34 routes to `docs/images/`.

## Scripts

| Command | Description |
|---|---|
| `pnpm dev` | Start all apps in development mode |
| `pnpm build` | Build all apps |
| `pnpm dev:web` | Start frontend only |
| `pnpm dev:api` | Start API only |
| `pnpm build:api` | Vet + build Go binary |
| `pnpm check` | Biome lint/format check |
| `pnpm fix` | Biome auto-fix |
| `pnpm check-types` | TypeScript type checking across all packages |
| `pnpm docker:up` | Build + start Docker Compose stack |
| `pnpm docker:down` | Stop Docker Compose stack |
| `pnpm test:e2e` | Run Playwright e2e tests |

## License

This project is licensed under the [MIT License](LICENSE).
