# ---- stage 1: build the React app ----
FROM node:20-alpine AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ .
RUN npm run build

# ---- stage 2: Flask API + built frontend ----
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py .
COPY --from=web /web/dist ./frontend/dist
RUN mkdir -p /app/data && useradd -m appuser && chown -R appuser /app
USER appuser
EXPOSE 8000
VOLUME /app/data
# 1 worker so the scheduler runs once; 16 threads so long uploads cannot starve the API.
CMD ["gunicorn", "-w", "1", "--threads", "16", "--timeout", "3600", "-b", "0.0.0.0:8000", "app:app"]
