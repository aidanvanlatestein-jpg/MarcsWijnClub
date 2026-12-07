"""De pipeline: de vlag api_aan staat aan bij de uitrol naar test en nooit bij productie."""
from pathlib import Path

WORKFLOWS = Path(__file__).resolve().parents[2] / ".github" / "workflows"


def test_test_zet_de_vlag_api_aan():
    assert "-c api_aan=true" in (WORKFLOWS / "test.yml").read_text(encoding="utf-8")


def test_productie_zet_de_vlag_api_aan_niet():
    assert "api_aan" not in (WORKFLOWS / "productie.yml").read_text(encoding="utf-8")
