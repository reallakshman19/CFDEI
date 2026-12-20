# P2 Stage 1 independent review prompt — PREPARED, not issued
Read original CFDEI-phasewise-execution-plan.md, P2 concept note, exact draft PR head
and P2 evidence archive. Owner deferred IR; do not appoint a reviewer or merge.
When authorized, reconstruct scope independently; identify security/lifecycle,
migration, UI and engineering-provenance assumptions. Re-derive rather than copy
observed results. Falsify C1–C5 and G1–G2 with independent fixtures:
1. ≥20 adversarial authorization/upload cases, including two identities and unowned rows.
2. ≥6 concurrency/cancel/worker-loss sequences, including silent child and broker redelivery.
3. 3 migration paths on fresh/disposable SQLite and PostgreSQL; four distinct NeqSim workers.
4. Static project base and configurable API in real browser; verify no credentials in URLs;
   confirm raw solver/FEA exports preserve run kind, owner and original/revised distinction.
5. Identify what cannot be proven without licensed EI/ASME, actual v2512 runtime and
   production-like Docker/Redis deployment. Return contradictory observations and raw logs;
   do not conflate development tests with plant approval.
