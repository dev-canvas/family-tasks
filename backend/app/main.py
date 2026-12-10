import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="Наши дела API",
    description="Личный API семейного менеджера заданий",
    version="0.1.0",
)

# Временно разрешаем локальную разработку и GitHub Pages.
# Перед публикацией заменим список на точный адрес опубликованного сайта.
allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/")
def root():
    return {"service": "family-tasks-api", "status": "ok"}


@app.get("/health")
def health():
    return {"status": "healthy"}
