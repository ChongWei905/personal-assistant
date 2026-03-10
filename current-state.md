# Current State

## Purpose

This document describes the repository as it exists now: what is implemented, how the main pieces fit together, which parts are transitional, and what assumptions are safe for future work.

This is not the design target. It is the practical current operating state.

## Repository Shape

The repository is organized around a Hub plus assistant modules:

- `backend/`: Hub backend
- `frontend/`: Hub frontend and legacy static pages
- `assistants/`: assistant-specific code
- `docs/`: design and migration notes
- `config/`: local service port templates
- `data/`: runtime workspace data

## What Currently Works

At a high level, the repository already supports:

- a FastAPI Hub backend,
- a Hub-managed login/session model,
- module registration and module visibility,
- movie assistant access through a Hub proxy,
- a partially unified frontend entry experience,
- an account assistant bridge path that is present but still transitional.

## Hub Backend

The Hub backend entry point is `backend/app/main.py`.

Current backend responsibilities:

- initialize the Hub database,
- expose auth-related routes,
- expose module-related routes,
- expose account bridge routes,
- expose movie proxy routes,
- serve frontend assets from the repository.

The backend also exposes `/api/health`.

## Hub Database

The Hub database is a local SQLite database under `backend/data/` at runtime.

Current tables include:

- `users`
- `sessions`
- `modules`
- `module_grants`

Current module records are seeded by backend code:

- `finance`
- `movie`
- `account`

These module records reflect the current integration style:

- `finance`: remote-style entry
- `movie`: Hub-proxied module
- `account`: bridge-style module

## Authentication Model

Authentication is currently centralized in the Hub.

Practical characteristics:

- cookie-based session model,
- bootstrap users can be injected from environment,
- module access is controlled through `module_grants`,
- movie assistant no longer owns its own local login flow in this repo.

Default bootstrap credentials are still configured in templates and defaults for local startup convenience. They should be treated as development defaults, not production policy.

## Frontend State

The frontend is not fully consolidated yet.

Two frontend surfaces currently coexist:

- legacy static pages:
  - `frontend/index.html`
  - `frontend/login.html`
  - `frontend/movie.html`
  - `frontend/movie-search.html`
  - `frontend/movie-detail.html`
  - `frontend/preferences.html`
  - `frontend/finance.html`
  - `frontend/js/*`
  - `frontend/static/*`
- React/Vite app:
  - `frontend/src/*`
  - `frontend/package.json`
  - `frontend/vite.config.ts`

The backend currently prefers serving the legacy static frontend if `frontend/index.html` exists. It falls back to Vite build output only when the legacy index is absent.

This means the legacy frontend is still operationally important.

## Movie Assistant State

`assistants/movie_assistant` is present inside this repository as a migrated backend copy.

Current practical behavior:

- movie-related API behavior is available through the Hub proxy,
- local auth endpoints have been removed from the migrated assistant,
- the assistant trusts Hub-provided upstream user headers,
- runtime data is kept locally under the assistant data directory,
- some migration-era import patterns remain in place.

Known current characteristics:

- several files still use `sys.path.insert(...)`,
- the assistant is not yet fully normalized into a clean package layout,
- the migrated copy intentionally excludes the finance backend code that existed in the original source project.

## Finance State

Finance is still represented as a module in the Hub, but not as a migrated assistant under `assistants/finance_assistant`.

Practical implication:

- the repo treats finance as a module entry tied to the earlier movie ecosystem,
- the local `assistants/finance_assistant` directory is only a placeholder,
- finance integration is not at the same maturity level as the migrated `movie_assistant` code present in this repo.

## Account Assistant State

`account` is the clearest example of a transitional integration.

Current state:

- exposed through a Hub bridge path,
- still conceptually tied to an external CLI-oriented assistant project,
- not yet implemented here as a first-class FastAPI subservice.

This means changes touching `account` should assume the current bridge model is temporary unless newer work has replaced it.

## Local Configuration Model

The repository expects some local runtime/config files to exist outside Git tracking.

Examples include:

- `backend/.env`
- `config/service-ports.json`
- `assistants/movie_assistant/config.yaml`
- runtime databases under `backend/data/`
- runtime databases under `assistants/*/data/`
- workspace runtime data under `data/`

These files are expected to exist locally during development but are intentionally ignored by Git.

## Runtime Data Posture

The repo deliberately separates committed templates from local runtime state.

Current behavior:

- example config files are committed,
- real local config files are ignored,
- runtime databases are ignored,
- generated local data stores are ignored.

This is an intentional local-development posture, not an accidental omission.

## Operational Assumptions

Safe assumptions for current work:

1. The Hub is the main entry point for users.
2. The Hub owns authentication in the current repo model.
3. The movie assistant is reachable through the Hub proxy path.
4. The account assistant is still bridge-based.
5. Legacy frontend pages may still be the live served UI.
6. React frontend code exists but may not be the only active frontend path.
7. Local config and runtime data may exist on disk without appearing in Git status.

## What Is Still Transitional

The following should be treated as transitional rather than final:

- duplicate frontend stacks,
- bridge-based account integration,
- hardcoded local-development defaults in templates and config defaults,
- migration-era import hacks in `movie_assistant`,
- documentation that still talks in terms of migration phases and follow-up cleanup.

## What Future Changes Should Respect

Until explicitly cleaned up, future work should assume:

1. Removing legacy frontend files may break the currently served UI.
2. Refactoring movie assistant imports may be valid, but should be done as an intentional migration task.
3. Account integration changes should be checked against the expected path from bridge to API service.
4. Local config/runtime files should not be committed just because they exist on disk.
5. Hub behavior should remain the architectural anchor unless the repo direction changes.
