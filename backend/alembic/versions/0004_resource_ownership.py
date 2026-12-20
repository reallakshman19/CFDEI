"""Resource ownership, durable batch state and provenance. Legacy owner remains NULL."""
from alembic import op
import sqlalchemy as sa

revision = "0004_resource_ownership"
down_revision = "0003_nullable_fit"
branch_labels = None
depends_on = None

COLUMNS = {
    "screening_batches": {"owner": sa.String(128), "task_id": sa.String(64), "status": sa.String(32)},
    "cfd_jobs": {"owner": sa.String(128), "run_kind": sa.String(32), "export_revision": sa.String(64),
                 "telemetry_json": sa.JSON()},
}


def upgrade():
    # No batch table recreation of screening_batches: SQLite FK cascade could delete lines.
    for table, columns in COLUMNS.items():
        for name, kind in columns.items():
            op.add_column(table, sa.Column(name, kind, nullable=True))
        op.create_index(f"ix_{table}_owner", table, ["owner"])
    op.create_index("uq_screening_batches_task_id", "screening_batches", ["task_id"], unique=True)
    op.create_index("ix_audit_logs_action", "audit_logs", ["action"])


def downgrade():
    conn = op.get_bind()
    for table in COLUMNS:
        if conn.execute(sa.text(f"SELECT count(*) FROM {table} WHERE owner IS NOT NULL")).scalar():
            raise RuntimeError("Export owned resources before downgrading ownership metadata")
    op.drop_index("ix_audit_logs_action", table_name="audit_logs")
    op.drop_index("uq_screening_batches_task_id", table_name="screening_batches")
    for table, columns in COLUMNS.items():
        op.drop_index(f"ix_{table}_owner", table_name=table)
        for name in reversed(columns):
            op.drop_column(table, name)
