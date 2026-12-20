"""Initial tables for EI screening batches and OpenFOAM DES jobs.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-19
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "screening_batches",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("source_name", sa.String(255), nullable=False, server_default="manual"),
        sa.Column("line_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("escalated_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_table(
        "screening_lines",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("batch_id", sa.String(64), sa.ForeignKey("screening_batches.id", ondelete="CASCADE"), nullable=False),
        sa.Column("line_id", sa.String(128), nullable=False),
        sa.Column("fit_lof", sa.Float(), nullable=False),
        sa.Column("aiv_lof", sa.Float(), nullable=True),
        sa.Column("aiv_pwl_db", sa.Float(), nullable=True),
        sa.Column("fip_lockin_risk", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("escalate_to_cfd", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("result_json", sa.JSON(), nullable=False),
    )
    op.create_index("ix_screening_lines_batch_id", "screening_lines", ["batch_id"])
    op.create_index("ix_screening_lines_line_id", "screening_lines", ["line_id"])

    op.create_table(
        "cfd_jobs",
        sa.Column("job_id", sa.String(128), primary_key=True),
        sa.Column("line_id", sa.String(128), nullable=False),
        sa.Column("case_type", sa.String(64), nullable=False),
        sa.Column("stage", sa.String(64), nullable=False, server_default="QUEUED"),
        sa.Column("progress_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("spec_json", sa.JSON(), nullable=False),
        sa.Column("qa_metrics_json", sa.JSON(), nullable=True),
        sa.Column("artifacts_json", sa.JSON(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_cfd_jobs_line_id", "cfd_jobs", ["line_id"])
    op.create_index("ix_cfd_jobs_stage", "cfd_jobs", ["stage"])


def downgrade() -> None:
    op.drop_table("cfd_jobs")
    op.drop_table("screening_lines")
    op.drop_table("screening_batches")
