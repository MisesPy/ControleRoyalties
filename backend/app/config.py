from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(PROJECT_ROOT / ".env.local", PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    supabase_url: str = Field(alias="SUPABASE_URL")
    supabase_publishable_key: SecretStr = Field(alias="SUPABASE_PUBLISHABLE_KEY")
    app_host: str = Field(default="127.0.0.1", alias="APP_HOST")
    app_port: int = Field(default=8795, ge=1024, le=65535, alias="APP_PORT")
    app_max_upload_mb: int = Field(default=250, ge=1, le=1024, alias="APP_MAX_UPLOAD_MB")
    app_import_batch_size: int = Field(default=750, ge=100, le=1000, alias="APP_IMPORT_BATCH_SIZE")
    app_environment: str = Field(default="production", alias="APP_ENVIRONMENT")

    @field_validator("supabase_url")
    @classmethod
    def validate_supabase_url(cls, value: str) -> str:
        normalized = value.rstrip("/")
        parsed = urlparse(normalized)
        if parsed.scheme != "https" or not parsed.netloc:
            raise ValueError("SUPABASE_URL deve ser uma URL HTTPS válida")
        return normalized

    @property
    def publishable_key(self) -> str:
        return self.supabase_publishable_key.get_secret_value()

    @property
    def storage_tus_url(self) -> str:
        parsed = urlparse(self.supabase_url)
        host = parsed.netloc
        if host.endswith(".supabase.co") and ".storage.supabase.co" not in host:
            host = host.removesuffix(".supabase.co") + ".storage.supabase.co"
        return f"https://{host}/storage/v1/upload/resumable"

    @property
    def temp_dir(self) -> Path:
        return PROJECT_ROOT / "tmp" / "imports"

    @property
    def frontend_dist(self) -> Path:
        return PROJECT_ROOT / "frontend" / "dist"

    @property
    def max_upload_bytes(self) -> int:
        return self.app_max_upload_mb * 1024 * 1024


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
