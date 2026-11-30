"""add GitHub commit evidence to daily updates

Revision ID: 91d2e7a4c6b8
Revises: f7a4c2d19b61
Create Date: 2026-11-30
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "91d2e7a4c6b8"
down_revision: Union[str, Sequence[str], None] = "c9b8e4a1f672"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "daily_updates",
        sa.Column("github_commit_url", sa.String(length=2048), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("daily_updates", "github_commit_url")
