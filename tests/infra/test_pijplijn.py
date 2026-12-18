"""De pipeline: de vlag api_aan staat aan bij de uitrol naar test en nooit bij productie, en productie rolt alleen
uit wat in main staat."""
from pathlib import Path

WORKFLOWS = Path(__file__).resolve().parents[2] / ".github" / "workflows"


def test_test_zet_de_vlag_api_aan():
    assert "-c api_aan=true" in (WORKFLOWS / "test.yml").read_text(encoding="utf-8")


def test_productie_zet_de_vlag_api_aan_niet():
    assert "api_aan" not in (WORKFLOWS / "productie.yml").read_text(encoding="utf-8")


def test_over_deze_wijn_staat_alleen_in_test_aan():
    """De schakelaar uit app/src/schakelaars.ts: de build voor test heeft de knop, die voor productie niet."""
    assert "VITE_OVER_WIJN: aan" in (WORKFLOWS / "test.yml").read_text(encoding="utf-8")
    for bestand in ("productie.yml", "controles.yml"):
        assert "VITE_OVER_WIJN" not in (WORKFLOWS / bestand).read_text(encoding="utf-8")
    actie = WORKFLOWS.parent / "actions" / "voorbereiden" / "action.yml"
    assert "VITE_OVER_WIJN" not in actie.read_text(encoding="utf-8")


# Punt A5 in docs/beveiliging.md: een tag op een commit buiten main gaat niet naar productie.
def test_productie_controleert_dat_de_tag_op_main_staat():
    workflow = (WORKFLOWS / "productie.yml").read_text(encoding="utf-8")
    assert 'git merge-base --is-ancestor "$GITHUB_SHA" origin/main' in workflow
    assert "needs: [controles, op-main]" in workflow
