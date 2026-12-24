"""Load the project-root .env once, before any service reads the environment."""

from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT = Path(__file__).resolve().parents[2]


def load_env():
    """Load <project root>/.env. Existing environment variables win."""
    return load_dotenv(PROJECT_ROOT / ".env", override=False)
