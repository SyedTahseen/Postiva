# ---- stage 1: build the React app ----
FROM node:20-alpine AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ .
RUN npm run build

# ---- stage 2: Flask API + built frontend ----
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    DATA_DIR=/app/data
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY app.py .
COPY --from=web /web/dist ./frontend/dist
RUN useradd --create-home --uid 10001 appuser \
    && mkdir -p /app/data \
    && chown -R appuser /app
USER appuser
EXPOSE 8000
VOLUME /app/data
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
    CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/healthz', timeout=4)"
# 1 worker so the scheduler runs once; 16 threads so long uploads cannot starve the API.
# Long timeout because a single upload request can legitimately run for a long time.
CMD ["gunicorn", "-w", "1", "--threads", "16", "--timeout", "3600", "--graceful-timeout", "60", \
     "--worker-tmp-dir", "/dev/shm", "--access-logfile", "-", "-b", "0.0.0.0:8000", "app:app"]
