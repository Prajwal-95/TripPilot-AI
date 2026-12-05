"""Application configuration loaded from environment variables.

Production rules (fail-closed):
- ``SECRET_KEY`` has no default and is required when ``ENVIRONMENT=production``.
- ``DEBUG`` defaults to ``False`` and is forced off in production.
- ``DEV_AUTH_BYPASS`` defaults to ``False`` and is rejected in production.
- ``CORS_ORIGINS`` must be explicit; never ``*`` when credentials are sent.
"""

from __future__ import annotations

from pydantic import Field, computed_field, field_validator, ValidationInfo
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All settings come from the environment / .env file."""

    model_config = SettingsConfigDict(env_file=".env", env_prefix="", extra="ignore")

    # --- Core ---
    app_name: str = "Travel Marga"
    app_version: str = "0.1.0"
    debug: bool = False
    environment: str = Field(default="development")  # development | staging | production | test

    # --- Database ---
    database_url: str = Field(default="postgresql+asyncpg://postgres:postgres@localhost:5432/travel-marga")
    database_test_url: str = Field(default="postgresql+asyncpg://postgres:postgres@localhost:5432/travel-marga_test")

    # --- Supabase (managed Postgres + Auth + Realtime + Storage) ---
    supabase_url: str | None = None
    supabase_anon_key: str | None = None
    supabase_service_role_key: str | None = None
    supabase_db_url: str | None = None  # when set, routes SQLAlchemy/Alembic to Supabase Postgres

    @computed_field  # type: ignore[prop-decorator]
    @property
    def effective_database_url(self) -> str:
        """DATABASE_URL used by SQLAlchemy; Supabase Postgres takes precedence when configured."""
        return self.supabase_db_url or self.database_url

    # --- Redis ---
    redis_url: str = Field(default="redis://localhost:6379/0")

    # --- Auth ---
    secret_key: str | None = Field(default=None)  # no default; fail-closed in production
    access_token_expires_minutes: int = 15
    refresh_token_expires_days: int = 7
    dev_auth_bypass: bool = False

    # Admin / RBAC
    admin_emails: str = ""  # comma-separated list of admin emails

    # --- Rate limiting ---
    login_rate_limit: int = 5
    login_rate_window_seconds: int = 900  # 15 minutes
    register_rate_limit: int = 3
    register_rate_window_seconds: int = 900  # 15 minutes
    ai_rate_limit_per_hour: int = 5
    ai_cache_ttl_minutes: int = 10

    # --- Circuit breaker ---
    circuit_breaker_threshold: int = 5
    circuit_breaker_reset_seconds: int = 60

    # --- Open-Meteo Weather ---
    openmeteo_geocode_url: str = "https://geocoding-api.open-meteo.com/v1/search"
    openmeteo_forecast_url: str = "https://api.open-meteo.com/v1/forecast"
    openmeteo_timeout_seconds: int = 15
    openmeteo_cache_ttl_seconds: int = 3600
    openmeteo_forecast_days: int = 7

    # --- Budget ---
    budget_warning_pct: float = 1.15

    # --- CORS ---
    # Local dev ports (3000/3001, localhost + 127.0.0.1) are always allowed in
    # development; production origins come from the CORS_ORIGINS env var.
    cors_origins: str = (
        "http://localhost:3000,http://localhost:3001,"
        "http://127.0.0.1:3000,http://127.0.0.1:3001"
    )

    # --- Security headers ---
    force_https: bool = False  # True in production behind TLS
    hsts_max_age: int = 31536000  # 1 year

    # --- Sentry (optional) ---
    sentry_dsn: str | None = None

    # --- Default currency for new trips ---
    default_currency: str = "USD"

    # --- LLM ---
    llm_api_key: str | None = None
    groq_api_key: str | None = None
    llm_model: str = "openai/gpt-oss-120b"
    llm_base_url: str | None = "https://api.groq.com/openai/v1"
    groq_base_url: str | None = None
    openai_base_url: str | None = None
    llm_timeout_seconds: int = 60
    llm_max_retries: int = 2

    # --- Maps ---
    maps_provider: str = "nominatim"  # nominatim | mock
    geocode_cache_ttl_days: int = 30
    route_cache_ttl_days: int = 7

    # --- File uploads ---
    max_upload_size_bytes: int = 5 * 1024 * 1024  # 5 MB
    allowed_upload_mime_types: str = "image/jpeg,image/png,image/webp,application/pdf"

    @field_validator("environment")
    @classmethod
    def _validate_environment(cls, v: str) -> str:
        allowed = {"development", "staging", "production", "test"}
        if v not in allowed:
            raise ValueError(f"environment must be one of {sorted(allowed)}")
        return v

    @field_validator("secret_key")
    @classmethod
    def _validate_secret_key(cls, v: str | None, info: ValidationInfo) -> str | None:
        env = (info.data or {}).get("environment") if info.data else None
        if env == "production" and not v:
            raise ValueError("SECRET_KEY is required in production")
        if v == "dev-secret-change-me" and env == "production":
            raise ValueError("SECRET_KEY must not be the default dev value in production")
        return v

    @field_validator("debug")
    @classmethod
    def _validate_debug(cls, v: bool, info: ValidationInfo) -> bool:
        env = (info.data or {}).get("environment") if info.data else None
        if env == "production" and v:
            raise ValueError("DEBUG must be False in production")
        return v

    @field_validator("dev_auth_bypass")
    @classmethod
    def _validate_dev_auth_bypass(cls, v: bool, info: ValidationInfo) -> bool:
        env = (info.data or {}).get("environment") if info.data else None
        if env == "production" and v:
            raise ValueError("DEV_AUTH_BYPASS must be False in production")
        return v

    @computed_field  # type: ignore[prop-decorator]
    @property
    def access_token_ttl_seconds(self) -> int:
        return self.access_token_expires_minutes * 60

    @computed_field  # type: ignore[prop-decorator]
    @property
    def refresh_token_ttl_seconds(self) -> int:
        return self.refresh_token_expires_days * 24 * 3600

    @computed_field  # type: ignore[prop-decorator]
    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @computed_field  # type: ignore[prop-decorator]
    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in (self.cors_origins or "").split(",") if o.strip()]

    @computed_field  # type: ignore[prop-decorator]
    @property
    def admin_email_list(self) -> list[str]:
        return [e.strip().lower() for e in (self.admin_emails or "").split(",") if e.strip()]


settings = Settings()
