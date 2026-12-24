from backend.services import map_service
from backend.services.map_service import MapService


def test_user_agent_identifies_app(monkeypatch):
    monkeypatch.delenv("NOMINATIM_USER_AGENT", raising=False)
    ua = MapService().headers["User-Agent"]
    assert ua.startswith("RunBiX/") and "github.com" in ua


def test_user_agent_overridable(monkeypatch):
    monkeypatch.setenv("NOMINATIM_USER_AGENT", "MyDeploy/2.0")
    assert MapService().headers["User-Agent"] == "MyDeploy/2.0"


def test_calls_are_at_least_one_second_apart(monkeypatch):
    clock = [100.0]
    sleeps = []
    monkeypatch.setattr(map_service.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(map_service.time, "sleep", lambda s: (sleeps.append(s), clock.__setitem__(0, clock[0] + s)))
    monkeypatch.setattr(map_service, "_last_request", 0.0)
    calls = []

    class R:
        def raise_for_status(self): pass
        def json(self): return []

    def fake_get(url, params=None, headers=None, timeout=None):
        calls.append((clock[0], headers["User-Agent"], timeout))
        return R()

    monkeypatch.setattr(map_service.requests, "get", fake_get)
    svc = MapService()
    svc.geocode("a"); svc.geocode("b")
    assert calls[1][0] - calls[0][0] >= 1.0
    assert all(c[1] and c[2] for c in calls)
