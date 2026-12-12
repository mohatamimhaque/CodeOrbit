from functools import lru_cache
import os
from pathlib import Path
from typing import List
from dotenv import dotenv_values
from pydantic import BaseModel


ROOT_DIR = Path(__file__).resolve().parents[3]
ENV_LOCAL_PATH = ROOT_DIR / "env.local"
BACKEND_ENV_PATH = ROOT_DIR / "backend" / ".env"


def _load_env_map() -> dict[str, str]:
    merged: dict[str, str] = {}
    for p in (ENV_LOCAL_PATH, BACKEND_ENV_PATH):
        if p.exists():
            for k, v in dotenv_values(p).items():
                if v is not None:
                    merged[k] = v
    for k, v in os.environ.items():
        merged[k] = v
    return merged


class Settings(BaseModel):
    APP_NAME: str = "CodeOrbit API"
    API_V1_PREFIX: str = "/api/v1"

    SUPABASE_URL: str
    SUPABASE_ANON_KEY: str
    SUPABASE_SERVICE_ROLE_KEY: str
    SUPABASE_JWT_SECRET: str

    POSTGRES_URL_NON_POOLING: str = ""
    POSTGRES_URL: str = ""

    ALLOWED_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    @property
    def database_dsn(self) -> str:
        return self.POSTGRES_URL_NON_POOLING or self.POSTGRES_URL

    @property
    def cors_origins(self) -> List[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    env = _load_env_map()
    return Settings(
        APP_NAME=env.get("APP_NAME", "CodeOrbit API"),
        API_V1_PREFIX=env.get("API_V1_PREFIX", "/api/v1"),
        SUPABASE_URL=env["SUPABASE_URL"],
        SUPABASE_ANON_KEY=env["SUPABASE_ANON_KEY"],
        SUPABASE_SERVICE_ROLE_KEY=env["SUPABASE_SERVICE_ROLE_KEY"],
        SUPABASE_JWT_SECRET=env["SUPABASE_JWT_SECRET"],
        POSTGRES_URL_NON_POOLING=env.get("POSTGRES_URL_NON_POOLING", ""),
        POSTGRES_URL=env.get("POSTGRES_URL", ""),
        ALLOWED_ORIGINS=env.get(
            "ALLOWED_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000",
        ),
    )
