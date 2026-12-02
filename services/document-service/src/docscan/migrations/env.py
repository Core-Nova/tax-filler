"""Alembic environment: online mode only, on the connection and schema the runner hands in."""

from alembic import context

config = context.config

context.configure(
    connection=config.attributes["connection"],
    target_metadata=None,
    version_table_schema=config.attributes["schema"],
    transactional_ddl=True,
)
with context.begin_transaction():
    context.run_migrations()
