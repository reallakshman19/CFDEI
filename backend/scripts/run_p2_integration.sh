#!/usr/bin/env bash
set -euo pipefail
# Already-running PostgreSQL/Redis and isolated CASES_ROOT required. No deployment.
export P2_INTEGRATION=1
python -m alembic upgrade head
python -m alembic check
python -m celery -A app.celery_app:celery_app worker -Q screening,cfd --concurrency=4 --pool=prefork \
  --loglevel=INFO --without-gossip --without-mingle --without-heartbeat > "${P2_WORKER_LOG:-p2-worker.log}" 2>&1 &
worker=$!
trap 'kill "$worker" 2>/dev/null || true; wait "$worker" 2>/dev/null || true' EXIT
for i in {1..60}; do
  if grep -q 'ready\.' "${P2_WORKER_LOG:-p2-worker.log}"; then break; fi
  if ! kill -0 "$worker" 2>/dev/null; then cat "${P2_WORKER_LOG:-p2-worker.log}"; exit 1; fi
  sleep .5
done
python -m pytest tests -v -s
