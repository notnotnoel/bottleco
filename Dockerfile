# BottleCo: one container = API (FastAPI) + the built React app.
# Build:  docker build -t bottleco .
# Run:    docker run -p 8000:8000 -e ANTHROPIC_API_KEY=... -e BOTTLECO_DAILY_USD=1 bottleco
FROM node:26-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npx vite build

FROM python:3.13-slim AS base
WORKDIR /app
COPY backend/requirements.lock backend/
RUN pip install --no-cache-dir -r backend/requirements.lock
COPY backend/pyproject.toml backend/
COPY backend/bottleco backend/bottleco
RUN pip install --no-cache-dir --no-deps ./backend
COPY data/bottleco.sqlite data/bottleco.sqlite

# The image is built only when the backend tests pass (no model key here, so live-model tests are skipped).
FROM base AS test
COPY backend/tests backend/tests
RUN pip install --no-cache-dir "pytest==9.2.0" && cd backend && ANTHROPIC_API_KEY= python -m pytest -q && touch /tmp/tests-passed

FROM base
COPY --from=test /tmp/tests-passed /tmp/tests-passed
COPY --from=web /web/dist frontend/dist
RUN useradd --system --uid 10001 --no-create-home bottleco
USER bottleco
ENV BOTTLECO_DB=/app/data/bottleco.sqlite BOTTLECO_WEB=/app/frontend/dist BOTTLECO_DAILY_USD=1.0 BOTTLECO_ASK_LIMIT=30
EXPOSE 8000
# Cloud Run sets PORT (8080); elsewhere 8000.
CMD ["sh", "-c", "uvicorn bottleco.api:app --host 0.0.0.0 --port ${PORT:-8000}"]
