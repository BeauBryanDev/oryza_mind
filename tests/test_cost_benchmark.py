from __future__ import annotations

from tests.test_farmer_persistence import _put, _signup, client, db  # noqa: F401  (fixtures)


def _cycle(client, auth, year=2025, semester="I", system="riego", area=2.0):  # noqa: F811
    plot = client.post("/plots", headers=auth, json={"farmName": "F", "lotName": f"L{year}{semester}{system}",
                                                     "areaHectares": area}).json()
    return client.post("/cycles", headers=auth, json={"plotId": plot["id"], "year": year,
                                                      "semester": semester, "system": system}).json()


def test_categories_map_per_section_8_and_add_up(client):  # noqa: F811
    auth = _signup(client, "3102270599")
    cycle = _cycle(client, auth)
    cycle = _put(client, auth, cycle, "planning", {"lines": [
        {"concept": "arriendo", "amountPerHaCop": 1_500_000},
        {"concept": "asistencia_tecnica", "amountPerHaCop": 60_000},
        {"concept": "analisis_quimico_suelo", "amountPerLotCop": 200_000},
    ]}).json()
    cycle = _put(client, auth, cycle, "fertilization", [{"applicationNumber": 1, "products": [
        {"concept": "urea", "quantityPerHa": 4, "unitValueCop": 500_000}]}]).json()
    cycle = _put(client, auth, cycle, "other_expenses", [{"concept": "intereses", "amountPerLotCop": 100_000}]).json()

    res = client.get(f"/cycles/{cycle['id']}/benchmark", headers=auth)
    assert res.status_code == 200, res.text
    bench = res.json()
    rows = {r["category"]: r for r in bench["rows"]}
    assert bench["comparable"] is True and bench["benchmarkYear"] == 2025
    assert rows["ARRIENDO"]["farmerPerHaCop"] == 1_500_000
    assert rows["ARRIENDO"]["nationalPerHaCop"] == 1_456_438
    assert rows["ASISTENCIA TÉCNICA"]["farmerPerHaCop"] == 60_000
    # Soil analysis (planning) and other expenses both land in OTROS: 100.000 + 50.000 per ha.
    assert rows["OTROS"]["farmerPerHaCop"] == 150_000
    assert rows["FERTILIZACIÓN"]["differenceCop"] == 2_000_000 - 2_077_749
    assert rows["FERTILIZACIÓN"]["differencePct"] == -3.7
    # The category split never loses or invents a peso.
    assert bench["total"]["farmerPerHaCop"] == cycle["totals"]["costPerHectareCop"] == 3_710_000
    assert bench["total"]["nationalPerHaCop"] == 9_212_450
    assert bench["usageConditions"].startswith("CONDICIONES DE USO")


def test_secano_or_second_semester_is_labelled_approximate(client):  # noqa: F811
    auth = _signup(client, "3102270599")
    secano = client.get(f"/cycles/{_cycle(client, auth, system='secano_manual')['id']}/benchmark", headers=auth).json()
    assert secano["comparable"] is False and "secano_manual" in secano["comparabilityNote"]

    later = client.get(f"/cycles/{_cycle(client, auth, year=2026, semester='II')['id']}/benchmark", headers=auth).json()
    assert later["comparable"] is False and later["benchmarkYear"] == 2025
    assert "second semester" in later["comparabilityNote"] and "2025" in later["comparabilityNote"]

    luis = _signup(client, "3209998877")
    assert client.get(f"/cycles/{secano['cycleId']}/benchmark", headers=luis).status_code == 404
