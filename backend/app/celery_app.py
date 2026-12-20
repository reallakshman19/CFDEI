from celery import Celery
from celery.signals import worker_process_init
from app.db import engine
from app.config import settings

celery_app = Celery(
    "ei_cfd_platform",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
    include=["app.tasks.screening_tasks", "app.tasks.cfd_des_tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    result_expires=86400 * 7,
    task_routes={
        "ei.screen_batch": {"queue": "screening"},
        "ei.run_openfoam_des": {"queue": "cfd"},
    },
)


@worker_process_init.connect
def reset_database_pool(**_):
    engine.dispose(close=False)
