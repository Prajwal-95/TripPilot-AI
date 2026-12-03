# Assumptions

Made by the AI agent because the PRD left some decisions open or the local
environment differs from the target deployment. Each assumption is tagged with
the PRD section it relates to.

## Environment (section 3, 11, 12)

- **A1. Python 3.11 instead of 3.12.** The local sandbox only has Python 3.11.9
  installed (no admin rights to install 3.12). All code is written to be
  compatible with both 3.11 and 3.12. The Docker image and CI workflow target
  3.12.
- **A2. No Docker daemon available locally.** The sandbox has no
  Docker daemon, no `psql`, no `redis-server` in PATH. Therefore:
  - All tests run locally against **embedded PostgreSQL** (real `postgres` binary
    via `embedded-postgres` package) and **local Redis** (bundled
    `redis-server.exe` in `tests/_redis_bin/`).
  - `docker-compose.yml` / `docker-compose.test.yml` are written to be correct
    for any machine that *does* have Docker. They are not executed in this
    sandbox.
  - The CI workflow uses service containers (PostgreSQL + Redis) for tests.
- **A3. `npm` registry reachable; `pip` index reachable.** Both work, so all
  dependencies install normally.

## Architecture (section 4, 7)

- **A4. Database portability.** All models use SQLAlchemy with dialect-agnostic
  types (UUID as `String(36)`, JSON as `JSONB`/`JSON`, integer minor units as
  `BigInteger`). The app selects the driver via `DATABASE_URL`:
  `postgresql+asyncpg://...` in production, `sqlite+aiosqlite://...` in tests
  (NOT used; tests use real embedded PostgreSQL).
- **A5. Redis portability.** A `Cache` abstraction in `app/integrations/cache/`
  wraps `redis.asyncio`. Tests inject a real Redis (local binary) — the pub/sub,
  rate-limit and caching code paths are identical.
- **A6. Background jobs = FastAPI `BackgroundTasks`.** PRD section 14 defaults to
  BackgroundTasks for the MVP. The generation job runs in a BackgroundTask with
  an `ARQ`-style `JobQueue` interface so it can be swapped later.

## Auth (section 5.1)

- **A7. Password hashing = argon2id** (via `argon2-cffi`). PRD allows bcrypt or
  argon2; argon2 is chosen because it has no external system dependencies.
- **A8. Access token = JWT (HS256) with 15 min expiry; refresh token = 7 days,
  httpOnly, single-use, rotated on every refresh.** Token payload carries
  `user_id` and `role` (role is per-trip, so the token carries only the global
  "is authenticated" fact; per-trip role is looked up from `trip_members`).
- **A9. Email uniqueness is case-insensitive.** Stored lowercased.

## AI / LLM (section 5.4)

- **A10. Real LLM provider = Anthropic** (Claude). `LLM_API_KEY` env var holds
  the key. Default model `claude-3-5-sonnet-latest`. The adapter uses the
  Anthropic SDK if installed; otherwise it falls back to `httpx` against the
  Messages API. When `LLM_API_KEY` is unset, the app transparently uses
  `MockLLMProvider`.
- **A11. Structured output = JSON mode + Pydantic validation.** The prompt asks
  for a single JSON object; the response is parsed and validated with
  `ItineraryDraft`. Validation errors are fed back verbatim for the repair
  loop (FR-AI-3).
- **A12. Prompt injection hygiene.** User free-text (`notes`, destination,
  preferences) is placed inside a `<user_data>` block and the system prompt
  instructs the model to treat it as data. Output is always schema-validated.

## Money (section 5.8)

- **A13. All money is integer minor units (cents).** No `float` anywhere in the
  money path. FX conversion multiplies minor units and rounds with
  `Decimal` then converts to int.

## Geocoding / maps (section 5.7)

- **A14. Geocoding = Nominatim public API; routing = OSRM public API.** Both are
  free, no key. The `MapsProvider` adapter has a `MockMapsProvider` for tests.
- **A15. Cache TTL: geocode 30 days, route 7 days** (FR-MAP-5).

## Roles / RBAC (section 2, 5.2)

- **A16. Roles are `owner`, `editor`, `viewer`.** Hierarchy: owner > editor >
  viewer. `require_role` dependency checks `trip_members.role`.

## Concurrency (section 5.5)

- **A17. Gap-based reordering** with step 1000. `move` updates positions in a
  single transaction; no fractional positions stored.

## Settlement (section 5.8, 8)

- **A18. Greedy largest-creditor/largest-debtor** as specified in section 8.
  Deterministic: ties broken by user id ascending.

## Non-goals respected

- No real booking, no mobile apps, no social features, no i18n, no admin panel.

## M2 API decisions (PRD section 2, 5.2)

- **A19. Non-members receive 404, not 403, on trip-scoped routes.** The
  `require_role` dependency raises 404 when the caller is not a member of the
  trip (or the trip does not exist / is soft-deleted). This prevents
  information leakage: an attacker cannot distinguish "forbidden" from
  "doesn't exist". Editors/viewers who *are* members but lack the required
  role still receive 403. This is the behaviour tested by
  `tests/api/test_rbac_matrix.py` (non_member column = 404).
- **A20. PATCH /trips/{id} requires OWNER (FR-TRIP-2).** The PRD API table
  lists PATCH as owner-only. Editors cannot edit trip settings; only owners
  can.
- **A21. Invite tokens are sent in the request body of POST /invites/accept,
  never in the URL.** Tokens must not appear in URLs, logs, proxies, or
  browser history. The route path stays `/invites/accept` and the token is
  read from the JSON body (`AcceptInviteRequest.token`).
- **A22. Invite tokens use `secrets.token_urlsafe(32)`** (256 bits of entropy).
  Refresh tokens continue to use `token_urlsafe(48)`.

## Invite Acceptance Semantics (Section 5.2, 8)

- **A26. Duplicate invite acceptance returns 409 Conflict.** If a user attempts to accept an invite for a trip they are already a member of, the API returns `409 Conflict` with error code `ALREADY_MEMBER`. This is preferred over idempotent `200 OK` because membership implies active participation, and re-accepting might imply a change in role or intent that should be explicit. The exception is if the user is already an OWNER accepting an EDITOR/VIEWER invite — in that case, we return `200 OK` with their current owner profile to prevent accidental downgrade (see `MemberService.accept_invite`).

## Infrastructure (M2)

- **A23. Local Postgres = 16, Redis = 7.** `docker-compose*.yml` and the CI
  workflow pin `postgres:16-alpine` and `redis:7-alpine`. Locally the test
  suite uses `embedded-postgres` (which downloads Postgres 16) and a bundled
  `redis-server.exe` from `tests/_redis_bin/`.
- **A24. `tests/_redis_bin/` is git-ignored.** The Windows Redis binary is a
  local-only fallback. To obtain it, download a Windows build from
  https://github.com/MicrosoftArchive/redis/releases
  (e.g. `Redis-x64-6.0.6.zip`) and place `redis-server.exe` in
  `tests/_redis_bin/`. CI never needs it because it uses the `redis:7-alpine`
  service container.
- **A25. conftest honours `DATABASE_URL` / `REDIS_URL`.** When these env vars
  are set (CI), the suite connects to the provided services and does NOT
  start embedded ones. When they are absent (local dev), it starts
  embedded PostgreSQL and verifies the local Redis binary.