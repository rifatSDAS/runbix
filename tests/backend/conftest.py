import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="session")
def standard_data():
    with open(ROOT / "data" / "standard_data.json") as f:
        return json.load(f)
