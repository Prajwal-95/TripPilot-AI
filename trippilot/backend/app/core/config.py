"""Application configuration loaded from environment variables."""

from __future__ import annotations

from pydantic import Field, computed_field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All settings come from the environment / .env file."""

    model_config = SettingsConfigDict(env_file=".env", env_prefix="", extra="ignore")

    # --- Core ---
    app_name: str = "TripPilot AI"
    app_version: str = "0.1.0"
    debug: bool = False
    environment: str = "development"  # development | staging | production | test

    # --- Database ---
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/trippilot"
    database_test_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/trippilot_test"

    # --- Redis ---
    redis_url: str = "redis://localhost:6379/0"

    # --- Auth ---
    secret_key: str = Field(default="dev-secret-change-me")
    access_token_expires_minutes: int = 15
    refresh_token_expires_days: int = 7

    @computed_field  # type: ignore[prop-decorator]
    @property
    def access_token_ttl_seconds(self) -> int:
        return self.access_token_expires_minutes * 60

    @computed_field  # type: ignore[prop-decorator]
    @property
    def refresh_token_ttl_seconds(self) -> int:
        return self.refresh_token_expires_days * 24 * 3600

    # --- LLM ---
    llm_api_key: str | None = None
    llm_model: str = "claude-3-5-sonnet-latest"
    llm_base_url: str | None = None
    llm_timeout_seconds: int = 60
    llm_max_retries: int = 2

    # --- Maps ---
    maps_provider: str = "nominatim"  # nominatim | mock
    geocode_cache_ttl_days: int = 30
    route_cache_ttl_days: int = 7

    # --- Rate limiting ---
    ai_rate_limit_per_hour: int = 5
    ai_cache_ttl_minutes: int = 10

    # --- Circuit breaker ---
    circuit_breaker_threshold: int = 5
    circuit_breaker_reset_seconds: int = 60

    # --- Budget ---
    budget_warning_pct: float = 1.15

    # --- CORS ---
    cors_origins: str = "http://localhost:5173,http://localhost:3000"

    # --- Sentry (optional) ---
    sentry_dsn: str | None = None

    # --- Demo seed ---
    demo_email: str = "demo@trippilot.dev"
    demo_password: str = "Password123!"


settings = Settings()
