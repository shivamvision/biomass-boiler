from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

from app.core import email_compat  # noqa: F401 - allows *.local admin addresses

BACKEND_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_ROOT / ".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # --- App ---
    ENVIRONMENT: Literal["development", "staging", "production"] = "development"
    DEBUG: bool = True
    PROJECT_NAME: str = "Biomass Boiler Document Intelligence"
    API_V1_PREFIX: str = "/api/v1"

    # --- Security ---
    SECRET_KEY: str = "insecure-dev-key-change-me"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    # Comma-separated string, not a list: pydantic-settings tries to JSON-decode
    # complex-typed env vars before any validator runs. Use `.cors_origins`.
    CORS_ORIGINS: str = "http://localhost:5174,http://127.0.0.1:5174"

    # --- Database ---
    DATABASE_URL: str = "postgresql+psycopg://biomass:biomass@localhost:5433/biomass"

    # --- Bootstrap admin ---
    FIRST_ADMIN_EMAIL: str = "admin@biomass.local"
    FIRST_ADMIN_PASSWORD: str = "ChangeMe123!"
    FIRST_ADMIN_NAME: str = "System Administrator"

    # --- Storage ---
    STORAGE_DIR: str = "./storage"
    MAX_UPLOAD_MB: int = 100

    # --- AI ---
    AI_PROFILE: Literal["gemini", "production", "local"] = "gemini"
    GEMINI_API_KEY: str = ""
    GEMINI_CHAT_MODEL: str = "gemini-2.5-pro"
    GEMINI_EMBED_MODEL: str = "gemini-embedding-001"
    ANTHROPIC_API_KEY: str = ""
    ANTHROPIC_CHAT_MODEL: str = "claude-opus-5"
    VOYAGE_API_KEY: str = ""
    VOYAGE_EMBED_MODEL: str = "voyage-3-large"
    # `local`: any OpenAI-compatible server (the ModelGateway, vLLM, Ollama, LiteLLM).
    LOCAL_AI_BASE_URL: str = ""  # e.g. https://modelgateway.example.com/v1
    LOCAL_AI_API_KEY: str = ""
    LOCAL_AI_CHAT_MODEL: str = "qwen-qwen3-32b-instruct"
    LOCAL_AI_EMBED_MODEL: str = "qwen3-embedding:0.6b"
    # Pace embedding requests under the server's tokens-per-minute limit, per API
    # process (divide the limit by GUNICORN_WORKERS). 0 = send as fast as allowed.
    LOCAL_AI_TOKENS_PER_MINUTE: int = 0
    EMBEDDING_DIM: int = 1024
    EMBED_BATCH_SIZE: int = 64

    # --- AI assistant ---
    # false: answers read as direct expert answers - no [1] citations and no
    # source list in the apps. The sources are still stored with each message.
    ASSISTANT_SHOW_SOURCES: bool = False

    # --- OCR for scanned PDFs (needs the Tesseract binary on the server) ---
    OCR_ENABLED: bool = True
    # Tesseract language packs, joined with "+"; each must be installed.
    OCR_LANGUAGES: str = "ita+deu+eng"
    OCR_DPI: int = 200
    # Scanned pages beyond this many are skipped, so one huge scan cannot hold
    # the worker for hours.
    OCR_MAX_PAGES: int = 300
    # Full path to the tesseract executable when it is not on PATH.
    TESSERACT_CMD: str = ""

    # --- Chunking ---
    CHUNK_SIZE: int = 1200
    CHUNK_OVERLAP: int = 200

    # --- Email (password reset codes) ---
    # Leave SMTP_HOST empty in development: codes are then written to the
    # server log instead of being emailed.
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_SECURITY: Literal["starttls", "ssl", "none"] = "starttls"
    EMAIL_FROM: str = "HERZ Energia <no-reply@example.com>"
    PASSWORD_RESET_CODE_MINUTES: int = 15
    PASSWORD_RESET_MAX_ATTEMPTS: int = 5
    # Codes a single account may request per window, to stop inbox flooding.
    PASSWORD_RESET_MAX_REQUESTS: int = 3

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def storage_path(self) -> Path:
        p = Path(self.STORAGE_DIR)
        if not p.is_absolute():
            p = BACKEND_ROOT / p
        return p.resolve()

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_MB * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
