# Stage 1: build the frontend
FROM node:20-slim AS frontend
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY babel.config.js webpack.config.js ./
COPY public ./public
COPY src ./src
RUN npx webpack --mode production

# Stage 2: Flask backend serving the API and the built frontend
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/app/backend OLLAMA_TIMEOUT=120
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend ./backend
COPY data ./data
COPY --from=frontend /build/dist ./dist
# Keys are never baked in: pass them at run time (docker compose uses .env)
RUN useradd --system --no-create-home runbix
USER runbix
EXPOSE 5000
CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "2", "--timeout", "300", "backend.app:app"]
