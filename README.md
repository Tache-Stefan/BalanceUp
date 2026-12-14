# BalanceUp

## Local Development (Docker Compose)

1. Copy the example environment file (optional; `docker-compose.yml` also provides development defaults):

   ```bash
   cp .env.example .env
   ```

2. Build and start PostgreSQL, FastAPI backend, and React frontend:

   ```bash
   docker compose up -d --build
   ```

   - Frontend: http://localhost:5173
   - Backend API docs: http://localhost:8000/docs
   - Healthcheck: http://localhost:8000/api/v1/health

   On first startup, PostgreSQL automatically executes SQL scripts in [`db/`](db/) ([`db/01_schema.sql`](db/01_schema.sql), [`db/02_seed.sql`](db/02_seed.sql), and [`db/03_seed_scenarios.sql`](db/03_seed_scenarios.sql)) inside `/docker-entrypoint-initdb.d`.

3. Verify containers:

   ```bash
   docker compose ps
   docker compose exec db psql -U balanceup -d BalanceUp -c "\dt"
   docker compose exec backend pytest
   docker compose exec frontend npm test
   ```

4. Stop or reset the stack:

   ```bash
   # Stop containers (keeps DB data volume)
   docker compose down

   # Stop containers and wipe DB data volume to re-run init scripts
   docker compose down -v
   ```

## Demo & Scenario Presentation Accounts (`Scenarii de utilizare.pdf`)

The database seed ([`db/02_seed.sql`](db/02_seed.sql), [`db/03_seed_scenarios.sql`](db/03_seed_scenarios.sql), [`backend/app/core/seed.py`](backend/app/core/seed.py), and [`backend/app/core/seed_scenarios.py`](backend/app/core/seed_scenarios.py)) provisions pre-populated accounts ready to demonstrate all presentation scenarios (**S1–S6**):

### Accounts & Credentials

| Role | Display Name | Email | Password | Scenario Focus |
| :--- | :--- | :--- | :--- | :--- |
| `admin` | BalanceUp Admin | `admin@balanceup.app` | `Admin123!` | **S6**: Control Center KPIs, global categories, badge thresholds, moderator approval, user suspension |
| `moderator` | Mihai Radulescu | `mihai.radulescu@balanceup.app` | `Moderator123!` | **S4, S5**: Published articles, active/past challenges, verified advisor profile (`3-Month Student Starter Plan`, 99 RON) |
| `moderator` | Elena Dumitru | `elena.dumitru@balanceup.app` | `Moderator123!` | **S5**: Verified advisor (`Fast Emergency Buffer Roadmap`, 120 RON / 30 days) — available for Andrei to enroll |
| `moderator` | Radu Ionescu | `radu.ionescu@balanceup.app` | `Moderator123!` | **S5**: Verified advisor (`Zero-Debt Graduation Strategy`, 140 RON / 6 months) |
| `user` (pending mod) | Victor Stanescu | `victor.stanescu@balanceup.app` | `Moderator123!` | **S6.3**: Pending moderator accreditation waiting for Admin approval |
| `user` | Andrei M. | `andrei.m@balanceup.app` | `Student123!` | **S1–S5**: Primary student with 5 months of transactions, budgets at/near alert thresholds, 3 savings goals, 6-day pending streak, 150 pts, 2 badges, active food-delivery challenge |
| `user` | Ioana T. | `ioana.t@balanceup.app` | `Student123!` | **S2, S4**: Exceeded `Food Delivery & Dining` budget (122.5%), warning `Groceries` budget (80%), failed food-delivery challenge |
| `user` | Simona V. | `simona.v@balanceup.app` | `Student123!` | **S3, S5**: 14-day streak, 280 pts (20 pts from `Budget Master`), 3 badges, 2 active challenges, active advisor enrollment with Elena Dumitru (contact email visible) |
| `user` | Vlad P. | `vlad.p@balanceup.app` | `Student123!` | **S1, S6.5**: Clean starter student (0 transactions) for live CSV import ([`example.csv`](example.csv)) and testing `/admin` access denial |
| `user` (suspended) | Bogdan K. | `bogdan.k@balanceup.app` | `Student123!` | **S6.4**: Pre-suspended account visible in Admin User Management (`Suspended` tab) |

### Seeding & Resetting Demo Data

If you have an existing database volume and want to ensure all scenario accounts exist without wiping data, run:

```bash
docker compose exec backend python -m app.core.seed
```

To **reset** the scenario demo accounts back to their clean pre-presentation state (e.g. after a rehearsal):

```bash
docker compose exec backend python -m app.core.seed_scenarios --reset
```

### Quick Scenario Walkthrough

- **S1 (Onboarding, CSV Import & Dashboard)**: Register a new account or log in as `vlad.p@balanceup.app` (`Student123!`) and upload [`example.csv`](example.csv) (re-uploading skips duplicates; uploading a malformed CSV shows validation errors). Log in as `andrei.m@balanceup.app` to show a populated dashboard (2,650 RON income, 1,680 RON spent, 970 RON balance, category breakdown, 6-month trend).
- **S2 (Budgets, Threshold Alerts & Savings Goals)**: As `andrei.m@balanceup.app`, `Groceries` is at **85%** (`340 / 400 RON`, warning active) and `Utilities` is at **72%** (`180 / 250 RON`, on track). Add a `25 RON` Utilities expense to trigger its 80% warning, then edit the `100 RON` Groceries transaction down to `50 RON` so the Groceries alert clears automatically. Contribute to `"Emergency Buffer"` (`950 / 1,500 RON`) on Dashboard/Goals. Use `ioana.t@balanceup.app` to show an already-exceeded budget (`122.5%`).
- **S3 (Streaks, Monthly Points & Badges)**: `andrei.m@balanceup.app` starts with a **6-Day Streak (`Pending today`)**, 150 pts (`Budget Guardian` + 2 past `monthly_budget` rewards), and 2 badges (`Novice Saver`, `First Quest Complete`). Logging a transaction today increments the streak to **7** and unlocks `7-Day Streak`; logging a second transaction the same day keeps it at 7. Use `simona.v@balanceup.app` to show a 14-day streak and 280 pts near `Budget Master` (300 pts).
- **S4 (Articles & Spending Challenges)**: As `mihai.radulescu@balanceup.app` (`Moderator123!`), view/create articles and challenges. As `andrei.m@balanceup.app`, `"7 Days Without Food Delivery"` is active (`0 / 0 RON`); logging a `Food Delivery & Dining` expense fails it immediately, and deleting/editing that transaction restores it to `active`. (`ioana.t@balanceup.app` shows an already-failed challenge.)
- **S5 (Financial Advisors & Mock Checkout)**: As `mihai.radulescu@balanceup.app`, edit the public advisor profile/plan. As `andrei.m@balanceup.app`, browse `/advisors`, select Elena Dumitru's `"Fast Emergency Buffer Roadmap"` (120 RON), complete the mock checkout, and view `elena.dumitru@balanceup.app` in **My Plans** (also pre-seeded on `simona.v@balanceup.app`).
- **S6 (Admin Control Center & RBAC)**: As `admin@balanceup.app` (`Admin123!`), inspect platform stats, add a global category / update badge thresholds, approve `victor.stanescu@balanceup.app` in the `Pending` tab, and search/toggle `bogdan.k@balanceup.app` or another user's active status. Visit `/admin` as `vlad.p@balanceup.app` to verify access is denied (`403`).

## Backend Local Tooling (`uv`)

Run commands inside `backend/`:

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload
uv run pytest
uv run alembic current
```

## Database Migrations (Alembic)

Alembic is configured in [`backend/alembic.ini`](backend/alembic.ini) and [`backend/alembic/env.py`](backend/alembic/env.py), reading `DATABASE_URL` from application settings (root [`.env`](.env) locally or container environment variables in Docker) and `Base.metadata` from [`backend/app/models/__init__.py`](backend/app/models/__init__.py).

When adding or updating the 14 SQLAlchemy ORM models:

1. Import all ORM model classes in [`backend/app/models/__init__.py`](backend/app/models/__init__.py) so `Base.metadata` discovers them.
2. Generate a migration (formatted automatically with `black` via `post_write_hooks`):

   ```bash
   # From backend/ (or via `docker compose exec backend ...`)
   alembic revision --autogenerate -m "create initial schema"
   ```

3. Review the generated script in `backend/alembic/versions/` — PostgreSQL views (such as `v_user_points` in [`db/01_schema.sql`](db/01_schema.sql)) and some partial/expression indexes must be added or verified manually.
4. Apply migrations:

   ```bash
   alembic upgrade head
   ```

> [!NOTE]
> On first startup, `docker compose up` initializes PostgreSQL using [`db/01_schema.sql`](db/01_schema.sql) without creating an `alembic_version` table. If running against a database already initialized by `01_schema.sql`, align it with `alembic stamp head` (or reset with `docker compose down -v` once migrations manage the full schema).

## Frontend Local Tooling (`npm`)

Run commands inside `frontend/`:

```bash
cd frontend
npm install
npm run dev
npm run lint
npm run typecheck
npm test
```

## CI (GitHub Actions)

Pull requests and pushes to `main` and `develop` automatically run [`.github/workflows/ci.yml`](.github/workflows/ci.yml), checking:
- **Backend:** `black --check`, `flake8`, and `pytest` (with PostgreSQL 17 service)
- **Frontend:** `prettier --check`, `eslint`, `tsc -b --noEmit`, `vitest run`, and `vite build`
- **Compose:** `docker compose config --quiet`

Run the same checks locally before pushing:

```powershell
# Windows (PowerShell)
.\scripts\ci.ps1
```

```bash
# macOS / Linux / Git Bash
bash scripts/ci.sh
```
