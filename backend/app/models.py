from datetime import datetime, timezone
from sqlalchemy import Index, Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ScreeningBatch(Base):
    __tablename__ = "screening_batches"
    __table_args__ = (Index("uq_screening_batches_task_id", "task_id", unique=True),)

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    owner: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)
    task_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    source_name: Mapped[str] = mapped_column(String(255), default="manual")
    line_count: Mapped[int] = mapped_column(Integer, default=0)
    escalated_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    lines: Mapped[list["ScreeningLineRecord"]] = relationship(
        back_populates="batch", cascade="all, delete-orphan"
    )


class ScreeningLineRecord(Base):
    __tablename__ = "screening_lines"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    batch_id: Mapped[str] = mapped_column(ForeignKey("screening_batches.id", ondelete="CASCADE"), index=True)
    line_id: Mapped[str] = mapped_column(String(128), index=True)
    fit_lof: Mapped[float | None] = mapped_column(Float, nullable=True)
    aiv_lof: Mapped[float | None] = mapped_column(Float, nullable=True)
    aiv_pwl_db: Mapped[float | None] = mapped_column(Float, nullable=True)
    fip_lockin_risk: Mapped[bool] = mapped_column(Boolean, default=False)
    escalate_to_cfd: Mapped[bool] = mapped_column(Boolean, default=False)
    result_json: Mapped[dict] = mapped_column(JSON)

    batch: Mapped["ScreeningBatch"] = relationship(back_populates="lines")


class CfdJobRecord(Base):
    __tablename__ = "cfd_jobs"

    job_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    line_id: Mapped[str] = mapped_column(String(128), index=True)
    owner: Mapped[str | None] = mapped_column(String(128), index=True, nullable=True)
    run_kind: Mapped[str | None] = mapped_column(String(32), nullable=True)
    export_revision: Mapped[str | None] = mapped_column(String(64), nullable=True)
    telemetry_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    case_type: Mapped[str] = mapped_column(String(64))
    stage: Mapped[str] = mapped_column(String(64), default="QUEUED", index=True)
    progress_pct: Mapped[float] = mapped_column(Float, default=0.0)
    spec_json: Mapped[dict] = mapped_column(JSON)
    qa_metrics_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    artifacts_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor: Mapped[str] = mapped_column(String(128), index=True)
    action: Mapped[str] = mapped_column(String(128), index=True)
    resource_id: Mapped[str] = mapped_column(String(128), index=True)
    details_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
