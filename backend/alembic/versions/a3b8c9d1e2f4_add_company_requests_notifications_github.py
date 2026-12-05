"""add company addition requests, notification channels, and github verification

Revision ID: a3b8c9d1e2f4
Revises: 91d2e7a4c6b8
Create Date: 2026-12-03
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a3b8c9d1e2f4"
down_revision: Union[str, Sequence[str], None] = "91d2e7a4c6b8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _create_index_if_missing(name: str, table_name: str, columns: list[str]) -> None:
    inspector = sa.inspect(op.get_bind())
    if inspector.has_table(table_name):
        existing_indexes = {index["name"] for index in inspector.get_indexes(table_name)}
        if name not in existing_indexes:
            op.create_index(name, table_name, columns)


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table("company_addition_requests"):
        op.create_table(
            "company_addition_requests",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("requester_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("requester_company_id", sa.Integer(), sa.ForeignKey("companies.id", ondelete="SET NULL"), nullable=True),
            sa.Column("assigned_manager_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("company_name", sa.String(length=255), nullable=False),
            sa.Column("industry", sa.String(length=120), nullable=True),
            sa.Column("company_website", sa.String(length=500), nullable=True),
            sa.Column("justification", sa.Text(), nullable=False),
            sa.Column("requester_notes", sa.Text(), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="PENDING"),
            sa.Column("reviewed_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
            sa.Column("review_notes", sa.Text(), nullable=True),
            sa.Column("created_company_id", sa.Integer(), sa.ForeignKey("companies.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
    _create_index_if_missing(
        "ix_company_addition_requests_requester_id",
        "company_addition_requests",
        ["requester_id"],
    )
    _create_index_if_missing(
        "ix_company_addition_requests_assigned_manager_id",
        "company_addition_requests",
        ["assigned_manager_id"],
    )
    _create_index_if_missing(
        "ix_company_addition_requests_status",
        "company_addition_requests",
        ["status"],
    )

    inspector = sa.inspect(op.get_bind())
    if not inspector.has_table("notification_device_tokens"):
        op.create_table(
            "notification_device_tokens",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("platform", sa.String(length=32), nullable=False, server_default="android"),
            sa.Column("device_token", sa.String(length=512), nullable=False, unique=True),
            sa.Column("device_name", sa.String(length=120), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("last_seen_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
    _create_index_if_missing(
        "ix_notification_device_tokens_user_id",
        "notification_device_tokens",
        ["user_id"],
    )

    if not sa.inspect(op.get_bind()).has_table("user_notification_preferences"):
        op.create_table(
            "user_notification_preferences",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True),
            sa.Column("push_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("sms_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("whatsapp_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("sms_number", sa.String(length=20), nullable=True),
            sa.Column("whatsapp_number", sa.String(length=20), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )

    if not sa.inspect(op.get_bind()).has_table("notification_delivery_logs"):
        op.create_table(
            "notification_delivery_logs",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("notification_id", sa.Integer(), sa.ForeignKey("notifications.id", ondelete="SET NULL"), nullable=True),
            sa.Column("company_request_id", sa.Integer(), sa.ForeignKey("company_addition_requests.id", ondelete="CASCADE"), nullable=True),
            sa.Column("recipient_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("channel", sa.String(length=32), nullable=False),
            sa.Column("destination", sa.String(length=255), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False),
            sa.Column("provider", sa.String(length=64), nullable=False),
            sa.Column("provider_message_id", sa.String(length=255), nullable=True),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column("payload_preview", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )
    _create_index_if_missing(
        "ix_notification_delivery_logs_company_request_id",
        "notification_delivery_logs",
        ["company_request_id"],
    )
    _create_index_if_missing(
        "ix_notification_delivery_logs_recipient_user_id",
        "notification_delivery_logs",
        ["recipient_user_id"],
    )

    if not sa.inspect(op.get_bind()).has_table("github_commit_verifications"):
        op.create_table(
            "github_commit_verifications",
            sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
            sa.Column("daily_update_id", sa.Integer(), sa.ForeignKey("daily_updates.id", ondelete="CASCADE"), nullable=False, unique=True),
            sa.Column("commit_url", sa.String(length=2048), nullable=False),
            sa.Column("owner", sa.String(length=255), nullable=False),
            sa.Column("repo", sa.String(length=255), nullable=False),
            sa.Column("sha", sa.String(length=64), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False),
            sa.Column("verified", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("details_json", sa.JSON(), nullable=False),
            sa.Column("checked_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        )


def downgrade() -> None:
    inspector = sa.inspect(op.get_bind())
    for table_name in (
        "github_commit_verifications",
        "notification_delivery_logs",
        "user_notification_preferences",
        "notification_device_tokens",
        "company_addition_requests",
    ):
        if inspector.has_table(table_name):
            op.drop_table(table_name)
