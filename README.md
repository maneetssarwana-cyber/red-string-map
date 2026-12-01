# Red String Theory · Two Halves of a Map (PS 03)

An asymmetric two-player treasure map puzzle built with **FastAPI + WebSockets** and zero-build **ES Modules + vintage parchment cartography**.

## Run Locally / LAN Demo

```powershell
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1
```

Open `http://127.0.0.1:8000` (or `http://<your-LAN-IP>:8000` from another device on the same network):
- **Find a Stranger**: pairs online travelers uniformly at random from the live pool while preventing accidental same-browser self-matching (with a **Solo 2-tab test** toggle for local testing).
- **Create Private Room**: generates a 5-character room code and a **2nd Tab** helper button for instant side-by-side testing.

## Public Single-Worker Deployment

Because active rooms and the matchmaking pool reside in memory, deploy with `--workers 1`:
- **Render / Railway / Heroku**: uses `Procfile` (`--workers 1`).
- **Docker / Fly.io**: uses `Dockerfile` exposing port `8000`.
- Health check endpoint: `GET /api/health` (returns `active_rooms` and `queue_size`).

## Included Maps
1. **The Crimson Harbor** (*Gentle · 4:00*)
2. **Lanterns of Kyoto** (*Medium · 5:00*)
3. **The Astral Meridian** (*Intricate · 6:00*)

## Verification

```powershell
python -m mypy app tests --strict
python -m ruff check app tests
python -m pytest -v
```
