"""AI providers with mocked clients: chat, route parsing, config errors, redaction."""
import json
import os
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
KEYS = {"openai": "sk-test-openai-0123456789abcdef", "gemini": "AIzaTESTGEMINIKEY0123456789abcdefghij",
        "grok": "xai-testgrokkey0123456789", "anthropic": "sk-ant-test-0123456789abcdef"}
BASE_URLS = {"openai": "https://api.openai.com/v1",
             "gemini": "https://generativelanguage.googleapis.com/v1beta/openai/",
             "grok": "https://api.x.ai/v1"}
ROUTE_JSON = json.dumps({"activity_type": "road_biking", "distance_km": 20, "round_trip": True,
                         "start_from_current": True})
HOURLY = [
    {"date": "2026-12-24T09:00:00", "weather_description": "Clear", "factors": {
        "temperature": {"celsius": 8}, "wind_speed": {"kmh": 10}, "precipitation": 5, "humidity": 50, "uv_index": 1},
     "running": {"rating": "Moderate", "confidence": 60}, "biking": {"rating": "Moderate", "confidence": 55}},
    {"date": "2026-12-24T12:00:00", "weather_description": "Sunny", "factors": {
        "temperature": {"celsius": 14}, "wind_speed": {"kmh": 8}, "precipitation": 0, "humidity": 45, "uv_index": 2},
     "running": {"rating": "Good", "confidence": 92}, "biking": {"rating": "Good", "confidence": 88}},
    {"date": "2026-12-24T21:00:00", "weather_description": "Clear", "factors": {
        "temperature": {"celsius": 6}, "wind_speed": {"kmh": 5}, "precipitation": 0, "humidity": 60, "uv_index": 0},
     "running": {"rating": "Good", "confidence": 95}, "biking": {"rating": "Good", "confidence": 90}},
]


@pytest.fixture()
def env(monkeypatch):
    for k in ("AI_PROVIDER", "OPENAI_API_KEY", "OPENAI_MODEL", "GEMINI_API_KEY", "GEMINI_MODEL",
              "GROK_API_KEY", "GROK_MODEL", "ANTHROPIC_API_KEY", "ANTHROPIC_MODEL"):
        monkeypatch.delenv(k, raising=False)
    return monkeypatch


def configure(env, name):
    env.setenv("AI_PROVIDER", name)
    if name != "ollama":
        p = name.upper()
        env.setenv(f"{p}_API_KEY", KEYS[name])
        env.setenv(f"{p}_MODEL", "model-from-env")


@pytest.fixture()
def service():
    from services.ai_service import AIService
    return AIService(api_url="http://ollama.test")


def fake_openai(reply, captured):
    def factory(**kw):
        captured["init"] = kw

        def create(**ckw):
            captured["call"] = ckw
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=reply))])
        return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
    return factory


def fake_anthropic(reply, captured):
    def factory(**kw):
        captured["init"] = kw

        def create(**ckw):
            captured["call"] = ckw
            return SimpleNamespace(content=[SimpleNamespace(type="text", text=reply)])
        return SimpleNamespace(messages=SimpleNamespace(create=create))
    return factory


def fake_ollama(reply):
    def post(url, json=None, **kw):
        resp = MagicMock()
        resp.json.return_value = {"response": reply}
        return resp
    return post


def patch_provider(name, reply, captured):
    if name == "ollama":
        return patch("requests.post", side_effect=fake_ollama(reply))
    if name == "anthropic":
        return patch("anthropic.Anthropic", side_effect=fake_anthropic(reply, captured))
    return patch("openai.OpenAI", side_effect=fake_openai(reply, captured))


ALL = ["ollama", "openai", "gemini", "grok", "anthropic"]


@pytest.mark.parametrize("name", ALL)
def test_chat_every_provider(env, service, name):
    configure(env, name)
    cap = {}
    reply = "Go for an easy run later today, the conditions look pleasant."
    with patch_provider(name, reply, cap):
        out = service.generate_response("How is it for running?", {"region": "Mid-Latitude"}, [])
    assert out == reply
    if name in BASE_URLS:
        assert cap["init"]["base_url"] == BASE_URLS[name]
        assert cap["init"]["api_key"] == KEYS[name]
        assert cap["call"]["model"] == "model-from-env"
    if name == "anthropic":
        assert cap["call"]["model"] == "model-from-env"
        assert "RunBiX" in cap["call"]["system"]


@pytest.mark.parametrize("name", ALL)
def test_route_parsing_every_provider(env, service, name):
    configure(env, name)
    cap = {}
    with patch_provider(name, ROUTE_JSON, cap):
        out = service.parse_route_request("20km bike loop", {"lat": 40.0, "lon": -74.0}, [])
    assert out["activity_type"] == "road_biking"
    assert out["distance_km"] == 20
    assert out["start_point"] == [40.0, -74.0]
    if name in ("openai", "gemini", "grok"):
        assert cap["call"]["response_format"] == {"type": "json_object"}


@pytest.mark.parametrize("name", ["openai", "gemini", "grok", "anthropic"])
def test_missing_key_or_model_is_a_clear_error(env, service, name):
    from services.ai_providers import AIConfigError
    env.setenv("AI_PROVIDER", name)
    with pytest.raises(AIConfigError) as e:
        service.generate_response("hi")
    assert f"{name.upper()}_API_KEY" in str(e.value) and f"{name.upper()}_MODEL" in str(e.value)
    env.setenv(f"{name.upper()}_API_KEY", KEYS[name])
    with pytest.raises(AIConfigError) as e:
        service.parse_route_request("10km run")
    assert f"{name.upper()}_MODEL" in str(e.value) and "_API_KEY" not in str(e.value)


def test_unknown_provider(env, service):
    from services.ai_providers import AIConfigError
    env.setenv("AI_PROVIDER", "nope")
    with pytest.raises(AIConfigError):
        service.generate_response("hi")


def test_default_provider_is_ollama(env, service):
    from services.ai_providers import provider_name
    assert provider_name() == "ollama"


@pytest.fixture()
def client(env):
    env.chdir(ROOT)
    import app as app_module
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


def test_endpoints_return_503_with_message_when_unconfigured(env, client):
    env.setenv("AI_PROVIDER", "openai")
    r = client.post("/api/assistant/chat", json={"message": "hi"})
    assert r.status_code == 503
    assert "OPENAI_API_KEY" in r.get_json()["error"]
    r = client.post("/api/routing/ai-plan", json={"message": "10km run", "location": {"lat": 1, "lon": 2}})
    assert r.status_code == 503


@pytest.mark.parametrize("name", ALL)
def test_chat_endpoint_every_provider(env, client, name):
    configure(env, name)
    with patch_provider(name, "Plenty of sun, enjoy your session today!", {}):
        r = client.post("/api/assistant/chat", json={"message": "hello", "location": {}, "forecast": []})
    assert r.status_code == 200
    assert "enjoy" in r.get_json()["response"]


@pytest.mark.parametrize("name", ALL)
def test_ai_plan_every_provider(env, client, name):
    import app as app_module
    configure(env, name)
    route = {"geometry": {"type": "LineString", "coordinates": [[0, 0], [1, 1]]}, "distance_km": 20.0}
    with patch_provider(name, ROUTE_JSON, {}), \
         patch.object(app_module.routing_service, "plan_route", return_value=route):
        r = client.post("/api/routing/ai-plan", json={
            "message": "20km bike loop", "location": {"lat": 40.0, "lon": -74.0}, "forecast": []})
    assert r.status_code == 200
    body = r.get_json()
    assert body["parsed_request"]["activity_type"] == "road_biking"
    assert body["suggested_route"]["distance_km"] == 20.0


def test_keys_are_redacted(env):
    from utils.redact import redact_secrets
    for name, key in KEYS.items():
        env.setenv(f"{name.upper()}_API_KEY", key)
    text = " | ".join(f"error with {k}" for k in KEYS.values()) + " Authorization: Bearer abcdef123456789"
    out = redact_secrets(text)
    for key in KEYS.values():
        assert key not in out
    assert "abcdef123456789" not in out


def test_prompt_carries_times_forecasts_and_route(env, service):
    ctx = service._prepare_context(
        {"lat": 40, "lon": -74, "region": "Mid-Latitude", "climate": "temperate"},
        [{"date": "2026-12-25", "weather_description": "rain", "factors": {}, "running": {"rating": "Bad", "confidence": 20},
          "biking": {"rating": "Bad", "confidence": 10}}],
        {"hourly": HOURLY, "local_time": "Thu 24 Dec 2026 10:30", "sunrise": "07:20", "sunset": "16:35",
         "route": {"distance_km": 12.34, "activity_type": "road_running", "elevation_gain_m": 85}})
    system, user = service._build_prompt("What should I wear?", ctx)
    for needle in ("Thu 24 Dec 2026 10:30", "Sunrise 07:20", "sunset 16:35", "3-hourly forecast", "Thu 24 Dec 12:00",
                   "5-day forecast", "Fri 25 Dec", "running Bad (20)", "12.3 km", "ascent 85 m"):
        assert needle in user, needle
    _, none_route = service._build_prompt("hi", service._prepare_context({}, [], {}))
    assert "Current route: none" in none_route


def test_best_time_answer_names_a_forecast_slot(env, service):
    configure(env, "ollama")
    ctx = {"hourly": HOURLY, "sunrise": "07:20", "sunset": "16:35"}
    # Model rambles without a time: the answer gets the best daylight slot appended
    with patch("requests.post", side_effect=fake_ollama("Go whenever you feel fresh and warm up first.")):
        out = service.generate_response("When is the best time to run?", {}, [], context=ctx)
    assert "Thu 24 Dec 12:00" in out          # not 21:00, which is after sunset
    # Model already names a slot: nothing appended
    with patch("requests.post", side_effect=fake_ollama("Around 12:00 looks best for your run today.")):
        out = service.generate_response("When is the best time to run?", {}, [], context=ctx)
    assert "Best time in the forecast" not in out
    # Not a timing question: untouched
    with patch("requests.post", side_effect=fake_ollama("Wear light layers and bring water, please.")):
        out = service.generate_response("What should I wear?", {}, [], context=ctx)
    assert "Best time" not in out


def test_chat_context_local_time_and_sun(env, client):
    import app as app_module
    ctx = app_module.build_chat_context({"context": {"timezone": 3600, "sunrise": 1766560000, "sunset": 1766590000,
                                                       "hourly": HOURLY, "route": None}})
    assert len(ctx["local_time"]) > 10 and ctx["sunrise"] != ctx["sunset"] and ctx["hourly"] == HOURLY


def test_failure_raises_unavailable_not_canned_reply(monkeypatch):
    from services.ai_providers import AIUnavailableError
    from services.ai_service import AIService
    monkeypatch.setenv("AI_PROVIDER", "ollama")
    monkeypatch.delenv("OLLAMA_FALLBACK_MODEL", raising=False)
    service = AIService()
    monkeypatch.setattr(service, "_call_text", lambda s, u: (_ for _ in ()).throw(Exception("timed out")))
    with pytest.raises(AIUnavailableError):
        service.generate_response("hi", {"region": "Mid-Latitude"}, [])
    assert not hasattr(service, "_generate_fallback_response")


def test_default_ollama_timeout_is_120(monkeypatch):
    from services.ai_service import AIService
    monkeypatch.delenv("OLLAMA_TIMEOUT", raising=False)
    assert AIService().timeout == 120


def test_chat_endpoint_returns_503_when_ai_unavailable(monkeypatch):
    import app as app_module
    from services.ai_providers import AIUnavailableError
    from services.ai_service import AIService
    monkeypatch.setattr(app_module.ai_service, "generate_response",
                        lambda *a, **k: (_ for _ in ()).throw(AIUnavailableError()))
    r = app_module.app.test_client().post("/api/assistant/chat", json={"message": "hi"})
    assert r.status_code == 503
    assert r.get_json()["ai_unavailable"] is True
