"""add scoped assistant documents, drafts, and employee skills

Revision ID: d15f7a30c84e
Revises: 2a7d61c4e903
Create Date: 2026-11-29
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d15f7a30c84e"
down_revision: Union[str, Sequence[str], None] = "2a7d61c4e903"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _inspector():
    return sa.inspect(op.get_bind())


def upgrade() -> None:
    if "skills" not in {column["name"] for column in _inspector().get_columns("users")}:
        op.add_column("users", sa.Column("skills", sa.String(length=1000), nullable=True))

    if not _inspector().has_table("assistant_documents"):
        op.create_table(
            "assistant_documents",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("company_id", sa.Integer(), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
            sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="CASCADE"), nullable=True),
            sa.Column("uploaded_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("filename", sa.String(length=255), nullable=False),
            sa.Column("content_text", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
    existing_indexes = {index["name"] for index in _inspector().get_indexes("assistant_documents")}
    for name, columns in (
        ("ix_assistant_documents_company_id", ["company_id"]),
        ("ix_assistant_documents_project_id", ["project_id"]),
        ("ix_assistant_documents_uploaded_by", ["uploaded_by"]),
    ):
        if name not in existing_indexes:
            op.create_index(name, "assistant_documents", columns)

    if not _inspector().has_table("assistant_drafts"):
        op.create_table(
            "assistant_drafts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("company_id", sa.Integer(), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
            sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("payload_json", sa.JSON(), nullable=False),
            sa.Column("status", sa.String(length=20), server_default="PENDING", nullable=False),
            sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), nullable=False),
        )
    existing_indexes = {index["name"] for index in _inspector().get_indexes("assistant_drafts")}
    for name, columns in (
        ("ix_assistant_drafts_company_id", ["company_id"]),
        ("ix_assistant_drafts_created_by", ["created_by"]),
        ("ix_assistant_drafts_status", ["status"]),
    ):
        if name not in existing_indexes:
            op.create_index(name, "assistant_drafts", columns)


def downgrade() -> None:
    inspector = _inspector()
    if inspector.has_table("assistant_drafts"):
        op.drop_table("assistant_drafts")
    inspector = _inspector()
    if inspector.has_table("assistant_documents"):
        op.drop_table("assistant_documents")
    if "skills" in {column["name"] for column in _inspector().get_columns("users")}:
        op.drop_column("users", "skills")
