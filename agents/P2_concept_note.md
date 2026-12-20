# CFDEI PR #1 — P2 concept note and handoff
20 Dec 2026, Asia/Muscat. Owner authorized P2 only, requested actual validation,
Google Drive evidence and existing index update; draft/unmerged. Independent review
authorization remains deferred. Parent P1 ae423c5acd32e3c1a966bc7cfd49daabd80ee3ac.

## Decisions and scope
- A static GitHub Pages client is separate from authenticated HTTPS/WSS API, Redis,
  PostgreSQL, Celery, NeqSim and OpenFOAM services. No publication in P2.
- PostgreSQL/SQLite migration 0004 owns schema; legacy rows deliberately remain
  unowned unless explicitly adjudicated by an operator. No guessed plant identities.
- Database transitions control state; Redis Pub/Sub only wakes readers. A single
  compare-and-set worker claim, local process-group supervision, durable cancellation,
  duplicate protection, local worker loss watchdog and immutable export revisions.
- Upload bytes, rows, geometry and identifier quotas are configurable. STL IDs are
  immutable and owner-scoped; XML rejects DTD/entity expansion. A real STL is required
  even in regression mode; there is no geometry fallback.
- Existing dry-run is explicitly synthetic regression: no real mesh QA, simulation,
  engineering approval, or plant suitability. P1 EI/ASME qualifications remain open.
- Local process loss is observable; entire host/broker outage, external Slurm and
  distributed execution recovery are not proven. Do not automatically start a second solver.
- Legacy XLS is deliberately rejected; CSV/XLSX supported. Authentication is
  single-admin issuance plus per-subject authorization; not a full RBAC/identity system.
  External Slurm execution remains disconnected until remote cancel/status are integrated.
- Direct dependencies pinned, npm lock and build-only Pages workflow; Docker images
  themselves have not been run in environment (no Docker engine).

## Quantitative evidence
40/40 pytest across real PostgreSQL 16.2, Redis 6.2.14, actual Celery prefork concurrency 4,
real NeqSim 3.32.0 in four distinct worker processes; P1 independent 177 assertion test included.
SQLite and PostgreSQL pre-P2 data upgrade/down-up, NULL retention and owned downgrade
refusal, no Alembic schema drift. Real silent process cancellation ~0.172 s.
Chromium actual built /CFDEI/ shell: disconnected; auth and actual STL; actual queued
synthetic-regression job and protected download. Strict tsc, npm ci and both builds.
Retain first failing test and first failed browser filename check; CORS Content-Disposition
fixed before final replay. No live OpenFOAM/preCICE/CalculiX solve, no Docker build proof.

## Falsifiers
C1 Unauthorized/cross-owner access: deny list, task, report, cancel, reprocess, download, WS.
C2 Untrusted inputs: path traversal, dictionary injection, nonfinite/degenerate/truncated STL,
DTD/XML, CSV/XLSX quotas, request bytes and resource samples; positive uploads.
C3 State races: six claim contenders, queued cancel, active cancel, terminal cancel,
duplicate broker delivery, stale Redis, worker kill/child death, protected reprocess failure.
C4 Persisted migration and engineering data: preserved existing rows, nulls, owners,
four real JVMs and duplicate screening persistence.
C5 Provenance: no made-up QA, missing force file fails, actual STL and clearly named
synthetic exports; no live solver claim.
G1 Browser + strict builds; no URLs contain tokens, CORS download filename visible.
G2 Schema alignment and reproducible dependency/build configuration; Docker actual build pending.

## Next
P3 (150 min planned): actual OpenFOAM v2512 elbow and dead-leg mesh/solver + common
signal engine. Validate topology and force format BEFORE physics conclusions. P4 (120 min):
actual FSI and STL geometry boundary conditions. P5 (60 min): application integration,
FEA exchange, review and release readiness; merge/deploy only after owner approval.
