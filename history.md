# Project History

## Purpose

This repository is a consolidation workspace for multiple personal assistant projects. Its current role is to act as a unified Hub that fronts several assistant modules behind one entry point, one login flow, and one local development workspace.

The project is not a greenfield system. It is a transitional refactor from previously separate assistant projects into a single portal-oriented architecture.

## High-Level Evolution

Before this repository took its current shape, the assistant capabilities lived as separate projects:

- `movie_personal_assistant`: already had a FastAPI backend and multi-page web UI.
- `account_personal_assistant`: primarily CLI and scheduler driven, without a native web API.

The main problem being addressed was fragmentation:

- users needed to access multiple projects separately,
- authentication was inconsistent across modules,
- onboarding new assistant modules had no unified mechanism.

The solution direction became: build a central Hub, preserve module autonomy where possible, and migrate or bridge older assistants into that Hub.

## Main Milestone Date

Most of the visible repository shaping happened on `2026-03-05`, based on Git history.

Relevant commits:

1. `13a82b8` `chore: initialize repo with docs, config, and workspace skeleton`
2. `c0a0c16` `feat(hub): add unified backend service with auth and movie proxy`
3. `0493445` `feat(movie): migrate movie assistant backend with data`
4. `9bb8f21` `feat(frontend): add unified portal UI with auth and module entry pages`
5. `592c391` `refactor(movie-ui): 修复待看筛选并统一影视页面导航与头部`
6. `4d12af8` `chore(repo): enforce config templates and ignore runtime data`

This sequence describes the practical implementation order:

1. establish the repo skeleton,
2. create the Hub backend,
3. migrate the movie assistant backend into this workspace,
4. add the unified frontend portal,
5. refine the movie UI,
6. tighten local config/runtime-data boundaries.

## Architecture Direction

The intended architecture is documented as a Hub plus sub-assistants model:

- `backend/`: Hub backend
- `frontend/`: Hub frontend
- `assistants/`: assistant-specific code

The Hub is responsible for:

- user and session management,
- module registration and visibility,
- routing users into assistant capabilities,
- proxying or bridging modules that are not yet fully integrated.

The long-term direction is not to collapse all assistant logic into the Hub. The Hub is intended to coordinate access, while assistant modules remain independently evolvable.

## What Was Actually Migrated

### Hub

The Hub backend was introduced to centralize:

- authentication,
- session handling,
- module registration,
- access control by module,
- proxying to the movie assistant,
- a bridge layer for the account assistant.

### Movie Assistant

`assistants/movie_assistant` is a migrated backend copy from the earlier `movie_personal_assistant` project.

Important migration decisions:

- keep movie-related backend capabilities,
- remove local auth in favor of Hub-authenticated upstream identity,
- exclude finance backend code from this migrated assistant copy,
- preserve local runtime data outside Git.

The movie assistant currently trusts upstream Hub headers such as:

- `X-PA-User-Id`
- `X-PA-Username`

### Account Assistant

The account assistant has not yet been API-native inside this repo. At this stage it is still treated as a bridge target rather than a first-class service. The documented intended next step is to add a FastAPI layer and stop relying on CLI bridging.

## Frontend State

The frontend is in a mixed transitional state.

Two forms currently coexist:

- legacy static pages under `frontend/*.html`, `frontend/js`, and `frontend/static`
- newer React + TypeScript + Vite code under `frontend/src`

The Hub backend currently contains compatibility logic to serve legacy static assets first and fall back to Vite build output when needed. This is a strong signal that the frontend migration is incomplete rather than fully consolidated.

## Current Functional State

As inferred from docs and code, the repository currently supports:

- a unified Hub login flow,
- a module list / portal entry flow,
- movie assistant access through Hub proxying,
- finance exposure as a module entry tied to the earlier movie ecosystem,
- an account assistant bridge path that is still under development.

The `account` capability is explicitly marked as development-stage / transitional in multiple places.

## Known Transitional Characteristics

The repository intentionally still carries several signs of ongoing migration. These are not accidental noise; they are historical context and current technical reality.

Examples:

- documentation explicitly describes this as a refactor and migration effort,
- `assistants/movie_assistant` is documented as a copied migration target,
- `account` is still described as bridge-based and not yet fully serviceized,
- parts of the movie assistant still rely on `sys.path.insert(...)`,
- comments and TODOs identify follow-up cleanup work rather than finalized abstractions,
- runtime and local configuration are designed to exist locally but stay out of Git.

These characteristics mean the project should be treated as a working intermediate architecture, not a finished final-state platform.

## Important Documentation Sources

The repository history and intent are primarily captured in:

- `README.md`
- `docs/重构设计文档.md`
- `docs/迁移TODO.md`
- `assistants/README.md`
- `assistants/movie_assistant/README.md`

When reconstructing why the project looks the way it does, these files should be read before assuming any current implementation detail is accidental.

## Current Development Posture

The project has already moved beyond planning-only status. The Hub, movie proxying, migrated movie backend, and a unified frontend entry all exist and were implemented. However, the codebase is still in a refinement phase where:

- some modules are fully integrated,
- some are bridged,
- some frontend surfaces are duplicated across old and new stacks,
- some import/layout decisions still reflect migration expedience.

In practice, this means future work should preserve backward-compatible behavior unless there is an explicit cleanup or consolidation task.

## Guidance For Future LLMs

When working in this repository, assume the following unless newer evidence contradicts it:

1. The Hub is the central product direction.
2. `movie_assistant` has already been partially normalized into the Hub model.
3. `account_assistant` is still transitional and should not be treated as fully API-native.
4. Legacy frontend files may still be live and should not be deleted casually.
5. Migration artifacts are often deliberate and may correspond to unfinished roadmap items.
6. Runtime data and local config files may exist on disk without being committed; that is expected.

If a task touches architecture, auth flow, or module integration, check whether the requested change aligns with the documented Hub migration path before making structural changes.
