"""Vercel Python serverless entrypoint exporting the FastAPI ASGI app."""

from __future__ import annotations

from app.main import app

__all__ = ["app"]
