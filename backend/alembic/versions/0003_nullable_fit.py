"""Preserve unassessed FIT rows as NULL, not invented zero."""
from alembic import op
import sqlalchemy as sa

revision = "0003_nullable_fit"
down_revision = "0002_audit_logs"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("screening_lines") as batch:
        batch.alter_column("fit_lof", existing_type=sa.Float(), nullable=True)


def downgrade():
    # Do not convert unassessed values to a fictitious numerical result.
    conn=op.get_bind()
    if conn.execute(sa.text("SELECT COUNT(*) FROM screening_lines WHERE fit_lof IS NULL")).scalar():
        raise RuntimeError("Downgrade would lose unassessed FIT rows; export/remediate them explicitly")
    with op.batch_alter_table("screening_lines") as batch:
        batch.alter_column("fit_lof", existing_type=sa.Float(), nullable=False)
