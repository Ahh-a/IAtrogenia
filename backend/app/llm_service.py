"""
Camada 3: LLM com saída estruturada. O LLM só EXTRAI e REDIGE; nunca decide prioridade nem conduta.

Ordem de resolução de cada chamada:
  1. cache local de respostas reais (determinístico, funciona sem internet; RNF04)
  2. API do Gemini (se houver chave e USE_OFFLINE_CACHE=false)
  3. respostas de demonstração versionadas (data/demo_fixtures.json), rotuladas como tal
  4. None -> quem chamou usa a regra local, sem inventar dado
"""
from __future__ import annotations

import hashlib
import json
import logging
from pathlib import Path
from typing import Literal, Protocol

from pydantic import BaseModel, Field, ValidationError

from app.config import BACKEND_DIR, Settings

log = logging.getLogger("acolhezap.llm")
PROMPT_DIR = BACKEND_DIR / "prompts"
FIXTURES_FILE = BACKEND_DIR / "data" / "demo_fixtures.json"

AlarmId = Literal["sindrome_coronariana", "dispneia", "deficit_neurologico", "sincope_convulsao",
                  "anuria", "edema_com_dispneia", "vomitos_incoerciveis", "hipoglicemia_grave",
                  "sangramento"]


class MessageExtraction(BaseModel):
    queixa: str | None = None
    duracao: str | None = None
    medicamentos_citados: list[str] = Field(default_factory=list)
    sinais_alarme: list[AlarmId] = Field(default_factory=list)
    pergunta_complementar: str | None = None


class LabExtraction(BaseModel):
    legivel: bool
    creatinina_mg_dl: float | None = None
    creatinina_unidade: str | None = None
    data_coleta: str | None = None
    ureia_mg_dl: float | None = None
    potassio_meq_l: float | None = None
    glicemia_jejum_mg_dl: float | None = None
    hba1c_pct: float | None = None
    rac_mg_g: float | None = None
    laboratorio: str | None = None


class PlainPlan(BaseModel):
    resumo_simples: str
    lembretes: list[str] = Field(default_factory=list)


class LLMProvider(Protocol):
    def generate(self, system: str, text: str, schema: type[BaseModel],
                 file: tuple[bytes, str] | None) -> str: ...


class GeminiProvider:
    def __init__(self, api_key: str, model: str, timeout_s: float):
        from google import genai
        from google.genai import types

        self._types = types
        self._model = model
        self._client = genai.Client(api_key=api_key,
                                    http_options=types.HttpOptions(timeout=int(timeout_s * 1000)))

    def generate(self, system: str, text: str, schema: type[BaseModel],
                 file: tuple[bytes, str] | None) -> str:
        parts = [self._types.Part.from_bytes(data=file[0], mime_type=file[1])] if file else []
        parts.append(self._types.Part.from_text(text=text))
        response = self._client.models.generate_content(
            model=self._model, contents=parts,
            config=self._types.GenerateContentConfig(
                system_instruction=system, temperature=0,
                response_mime_type="application/json", response_schema=schema),
        )
        return response.text or ""


class LLMService:
    def __init__(self, settings: Settings, provider: LLMProvider | None = None,
                 fixtures_file: Path = FIXTURES_FILE):
        self._cache_dir = settings.llm_cache_dir
        self._provider = provider
        key = settings.gemini_api_key.get_secret_value()
        if provider is None and key and not settings.use_offline_cache:
            self._provider = GeminiProvider(key, settings.gemini_model, settings.llm_timeout_seconds)
        self._fixtures = (json.loads(fixtures_file.read_text(encoding="utf-8"))
                          if fixtures_file.exists() else {})

    @property
    def online(self) -> bool:
        return self._provider is not None

    def _run(self, task: str, user_text: str, schema: type[BaseModel],
             file: tuple[bytes, str] | None = None,
             allow_remote: bool = True) -> tuple[BaseModel | None, str]:
        system = (PROMPT_DIR / f"{task}.v1.md").read_text(encoding="utf-8")
        file_hash = hashlib.sha256(file[0]).hexdigest() if file else ""
        # o prompt entra na chave: mudar o prompt invalida o cache
        key = hashlib.sha256(f"{task}|{system}|{user_text}|{file_hash}".encode()).hexdigest()
        cached = self._cache_dir / f"{task}-{key[:32]}.json"
        if cached.exists():
            try:
                return schema.model_validate_json(cached.read_text(encoding="utf-8")), "cache local"
            except ValidationError:
                log.warning("cache inválido ignorado: %s", cached.name)
        if self._provider is not None and allow_remote:
            try:
                result = schema.model_validate_json(self._provider.generate(system, user_text, schema, file))
                self._cache_dir.mkdir(parents=True, exist_ok=True)
                cached.write_text(result.model_dump_json(), encoding="utf-8")
                return result, "LLM"
            except Exception as exc:  # rede, cota, resposta fora do schema: a demo não pode parar
                log.warning("falha do LLM em %s: %s", task, type(exc).__name__)
        fixture = self._fixtures.get(f"{task}:{file_hash or user_text}")
        if fixture is not None:
            return schema.model_validate(fixture), "resposta de demonstração pré-gravada"
        return None, "indisponível"

    def extract_message(self, masked_text: str) -> tuple[MessageExtraction | None, str]:
        return self._run("extract_message",
                         f"<mensagem_do_paciente>\n{masked_text}\n</mensagem_do_paciente>",
                         MessageExtraction)

    def extract_lab(self, content: bytes, mime: str,
                    allow_remote: bool = True) -> tuple[LabExtraction | None, str]:
        return self._run("extract_lab", "Transcreva o laudo anexado.", LabExtraction, (content, mime),
                         allow_remote)

    def plain_plan(self, masked_conduct: str) -> tuple[PlainPlan | None, str]:
        return self._run("plain_plan", f"<conduta>\n{masked_conduct}\n</conduta>", PlainPlan)
