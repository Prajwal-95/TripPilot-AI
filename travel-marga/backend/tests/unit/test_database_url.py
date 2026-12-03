"""Regression: async engine URLs must never resolve to psycopg.

Supabase gives driver-less ``postgresql://`` URLs. SQLAlchemy 2.1 resolves
those to psycopg, whose async mode fails on Windows' Proactor loop (and used
to raise ``ModuleNotFoundError: No module named 'psycopg'``), so the engine
must explicitly select asyncpg and translate libpq's ``sslmode``.
"""

from __future__ import annotations

from app.core.database import _get_engine, normalize_async_database_url


def test_driverless_supabase_url_uses_asyncpg_with_ssl():
    url = "postgresql://postgres:pw@db.abc.supabase.co:5432/postgres"
    assert normalize_async_database_url(url) == (
        "postgresql+asyncpg://postgres:pw@db.abc.supabase.co:5432/postgres?ssl=require"
    )


def test_psycopg_drivers_are_rewritten_to_asyncpg():
    url = "postgresql+psycopg://u:p@localhost:5432/travel-marga"
    assert normalize_async_database_url(url) == (
        "postgresql+asyncpg://u:p@localhost:5432/travel-marga"
    )


def test_supabase_url_keeps_other_query_params_and_adds_ssl():
    url = "postgresql://u:p@db.abc.supabase.co:5432/postgres?connect_timeout=5"
    assert normalize_async_database_url(url) == (
        "postgresql+asyncpg://u:p@db.abc.supabase.co:5432/postgres"
        "?connect_timeout=5&ssl=require"
    )


def test_sslmode_is_translated_to_asyncpg_ssl():
    url = "postgresql://u:p@db.abc.supabase.co:5432/postgres?sslmode=require"
    assert normalize_async_database_url(url) == (
        "postgresql+asyncpg://u:p@db.abc.supabase.co:5432/postgres?ssl=require"
    )


def test_local_asyncpg_url_is_unchanged():
    url = "postgresql+asyncpg://postgres:postgres@localhost:5432/travel-marga_test"
    assert normalize_async_database_url(url) == url


def test_engine_dialect_is_asyncpg_even_with_driverless_url():
    engine = _get_engine("postgresql://u:p@localhost:5432/url_check")
    assert engine.dialect.driver == "asyncpg"
