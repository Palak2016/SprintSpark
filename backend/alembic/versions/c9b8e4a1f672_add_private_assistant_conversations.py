"""add private project-scoped assistant conversation history

Revision ID: c9b8e4a1f672
Revises: d15f7a30c84e
Create Date: 2026-11-29
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c9b8e4a1f672"
down_revision: Union[str, Sequence[str], None] = "d15f7a30c84e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table("assistant_conversations"):
        op.create_table(
            "assistant_conversations",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "company_id",
                sa.Integer(),
                sa.ForeignKey("companies.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "user_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "project_id",
                sa.Integer(),
                sa.ForeignKey("projects.id", ondelete="CASCADE"),
                nullable=True,
            ),
            sa.Column("title", sa.String(length=160), nullable=False),
            sa.Column("messages_json", sa.JSON(), server_default=sa.text("'[]'"), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
    existing_indexes = {
        index["name"] for index in sa.inspect(op.get_bind()).get_indexes("assistant_conversations")
    }
    for name, columns in (
        ("ix_assistant_conversations_company_id", ["company_id"]),
        ("ix_assistant_conversations_user_id", ["user_id"]),
        ("ix_assistant_conversations_project_id", ["project_id"]),
        (
            "ix_assistant_conversations_user_project_updated",
            ["user_id", "project_id", "updated_at"],
        ),
    ):
        if name not in existing_indexes:
            op.create_index(name, "assistant_conversations", columns)


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if inspector.has_table("assistant_conversations"):
        existing_indexes = {
            index["name"] for index in inspector.get_indexes("assistant_conversations")
        }
        for name in (
            "ix_assistant_conversations_user_project_updated",
            "ix_assistant_conversations_project_id",
            "ix_assistant_conversations_user_id",
            "ix_assistant_conversations_company_id",
        ):
            if name in existing_indexes:
                op.drop_index(name, table_name="assistant_conversations")
        op.drop_table("assistant_conversations")
