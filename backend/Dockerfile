FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY app ./app
COPY ml ./ml
COPY prompts ./prompts
COPY data/seed_patients.json data/demo_fixtures.json ./data/

# dados gerados (banco, fotos, cache do LLM) ficam num volume, fora da imagem
RUN useradd --system --uid 10001 conecta && mkdir -p /var/lib/conecta && chown conecta /var/lib/conecta
USER conecta
ENV DATABASE_PATH=/var/lib/conecta/conecta.db \
    UPLOAD_DIR=/var/lib/conecta/uploads \
    LLM_CACHE_DIR=/var/lib/conecta/llm_cache

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"
# só o Caddy alcança a API (rede interna do compose), então os cabeçalhos de proxy são confiáveis
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
