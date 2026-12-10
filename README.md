# Наши дела

Семейный менеджер заданий для двух пользователей.

## Структура
- `frontend/` — React + TypeScript + Vite, публикация на GitHub Pages.
- `backend/` — Python + FastAPI, запуск на Bothost.

## Локальный запуск frontend
```bash
cd frontend
npm install
npm run dev
```

## Локальный запуск backend
```bash
cd backend
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Проверка API: http://127.0.0.1:8000/health

На этом стартовом этапе API содержит только проверочный маршрут. Авторизацию, базу данных и загрузку фотографий добавим следующими этапами после проверки параметров Bothost.
