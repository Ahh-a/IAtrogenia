import sys
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))

from app.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402

LAB_IMAGE = BACKEND.parent / "frontend" / "public" / "laudo-dona-maria.jpg"


def make_settings(tmp_path: Path, **overrides) -> Settings:
    values = dict(database_path=tmp_path / "t.db", upload_dir=tmp_path / "up",
                  llm_cache_dir=tmp_path / "cache", demo_today=date(2026, 12, 4),
                  gemini_api_key="", access_password="", waha_enabled=False)
    values.update(overrides)
    return Settings(_env_file=None, **values)


@pytest.fixture
def client(tmp_path):
    """Sem chave de LLM: prova que a demo inteira roda offline (RNF04)."""
    with TestClient(create_app(make_settings(tmp_path))) as c:
        yield c
