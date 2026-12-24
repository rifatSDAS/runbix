"""ORS key loading. No external API calls, no real .env values."""
import os

from services.routing_service import RoutingService
from utils import env


def test_load_env_reads_project_root_file(tmp_path, monkeypatch):
    (tmp_path / ".env").write_text("OPENROUTE_API_KEY=test-key-from-file\n")
    monkeypatch.delenv("OPENROUTE_API_KEY", raising=False)
    monkeypatch.setattr(env, "PROJECT_ROOT", tmp_path)
    env.load_env()
    assert os.environ["OPENROUTE_API_KEY"] == "test-key-from-file"
    monkeypatch.delenv("OPENROUTE_API_KEY", raising=False)


def test_key_is_read_when_used_not_when_created(monkeypatch):
    monkeypatch.delenv("OPENROUTE_API_KEY", raising=False)
    service = RoutingService()  # created before the key exists
    assert not service.ors_api_key
    monkeypatch.setenv("OPENROUTE_API_KEY", "late-key")
    assert service.ors_api_key == "late-key"


def test_missing_key_gives_clear_error(monkeypatch):
    monkeypatch.delenv("OPENROUTE_API_KEY", raising=False)
    result = RoutingService().plan_route((1, 1), (2, 2), "road_running")
    assert "OPENROUTE_API_KEY" in result["error"]
