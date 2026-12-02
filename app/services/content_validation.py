from __future__ import annotations

from collections.abc import Callable

from app.db.content_store import DATASET_IDS
from app.tools.fedearroz_tools import _fold
from app.tools.office_directory_tool import MAIN_OFFICE, SECTIONS, parse_directory
from app.tools.rice_price_tool import split_reliable
"""
Per-dataset checks for an admin write.

Each validator returns a short report and raises DatasetInvalid on the first
violation. The payload is stored verbatim, so nothing here rewrites it.
"""

USAGE_CONDITIONS = "CONDICIONES DE USO"
# The two sheets whose FEDEARROZ footer carries usage conditions.
NEEDS_CONDITIONS = frozenset({"fedearroz_prices", "fedearroz_costs"})
# FAOSTAT area codes at or above this are regional and world aggregates.
FAOSTAT_AGGREGATE_CODE = 5000


class DatasetInvalid(ValueError):
    pass


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise DatasetInvalid(message)


def _has_conditions(note: object) -> bool:
    if not isinstance(note, str) or USAGE_CONDITIONS not in note:
        return False
    return bool(note.split(USAGE_CONDITIONS, 1)[1].strip(" :\n\t"))


def _fedearroz_common(dataset_id: str,
                      payload: dict
                      ) -> None:
    unit = str(payload.get("unit", ""))
    # COP and USD/tonne live in separate datasets and are never merged.
    _require("USD" not in unit.upper(), f"{dataset_id} is FEDEARROZ data; unit {unit!r} must not be USD")
    
    if dataset_id in NEEDS_CONDITIONS:
        _require(_has_conditions(payload.get("note")),
                 f"{dataset_id} must carry the FEDEARROZ {USAGE_CONDITIONS} text in 'note'")


def _latest_year_with_values(by_year: dict[str, dict]) -> int | None:
    years = [int(y) for y, values in by_year.items() if values and any(v is not None for v in values.values())]
    
    return max(years, default=None)


def _validate_prices(payload: dict) -> dict:
    
    series = payload.get("series")
    _require(isinstance(series, dict) and bool(series), "fedearroz_prices needs a non-empty 'series'")
    _require("COP" in str(payload.get("unit", "")), "fedearroz_prices unit must be COP")
    # Freshness comes from the last month carrying a value, never from the
    # stale "Actualizado:" footer.
    filled = [
        (int(y), int(m), v)
        for y, months in series.items()
        for m, v in (months or {}).items()
        if v is not None
    ]
    _require(bool(filled), "fedearroz_prices series holds no values")
    year, month, price = max(filled)
    _require(payload.get("latest_year") == year and payload.get("latest_month") == month,
             f"latest_year/latest_month must be {year}/{month}, the last month with a value")
    _require(payload.get("latest_price") == price, f"latest_price must be {price}, the value for {year}/{month}")
    
    return {"latest": f"{year}-{month:02d}", "months": len(filled)}


def _validate_costs(payload: dict) -> dict:
    items = payload.get("items")
    _require(isinstance(items, list) and bool(items), "fedearroz_costs needs a non-empty 'items'")
    _require("COP" in str(payload.get("unit", "")), "fedearroz_costs unit must be COP")
    by_year: dict[str, dict] = {}
    for row in items:
        for y, v in (row.get("by_year") or {}).items():
            by_year.setdefault(y, {})[row.get("item")] = v
    latest = _latest_year_with_values(by_year)
    _require(latest is not None, "fedearroz_costs holds no values")
    _require(payload.get("latest_year") == latest,
             f"latest_year must be {latest}, the newest year that has values")
    
    return {"latest_year": latest, "items": len(items)}


def _validate_area(payload: dict) -> dict:
    by_year = payload.get("by_year")
    _require(isinstance(by_year, dict) and bool(by_year), "fedearroz_area needs a non-empty 'by_year'")
    _require(isinstance(payload.get("zone_departments"), dict), "fedearroz_area needs 'zone_departments'")
    latest = _latest_year_with_values(by_year)
    _require(payload.get("latest_year") == latest, f"latest_year must be {latest}, the newest year that has values")
    
    return {"latest_year": latest, "years": len(by_year)}


def _validate_consumption(payload: dict) -> dict:
    by_year = payload.get("by_year")
    _require(isinstance(by_year, dict) and bool(by_year), "fedearroz_consumption needs a non-empty 'by_year'")
    latest = _latest_year_with_values(by_year)
    _require(payload.get("latest_year") == latest, f"latest_year must be {latest}, the newest year that has values")
    
    return {"latest_year": latest, "years": len(by_year)}


def _validate_faostat(payload: dict) -> dict:
    _require(payload.get("unit") == "USD/tonne", "rice_producer_prices unit must be 'USD/tonne'")
    countries = payload.get("countries")
    _require(isinstance(countries, list) and bool(countries), "rice_producer_prices needs a non-empty 'countries'")
    for row in countries:
        _require(row.get("unit") == "USD/tonne", f"{row.get('area')}: unit must be USD/tonne, never COP")
        code = int(row.get("area_code", 0))
        _require(code < FAOSTAT_AGGREGATE_CODE,
                 f"{row.get('area')}: area code {code} is an aggregate, not a country")
        _require(bool(row.get("prices")), f"{row.get('area')}: no prices")
    # The 8-of-10-years gate is the tool's own, re-run on the new payload.
    reliable, excluded, newest = split_reliable(countries)
    _require(bool(reliable), "no country passes the reliability gate; the tool would serve nothing")
    
    return {"countries": len(countries), 
            "reliable": len(reliable), 
            "excluded": len(excluded), 
            "newest_year": newest}


def _validate_directory(payload: dict) -> dict:
    for section in SECTIONS:
        _require(isinstance(payload.get(section), list), f"fedearroz_directory needs a list '{section}'")
    for section in SECTIONS:
        for entry in payload[section]:
            _require(isinstance(entry, dict) and isinstance(entry.get("name"), str) and entry["name"].strip(),
                     f"every {section} entry needs a name")
            _require(bool(str(entry.get("address") or "").strip()), f"{entry['name']}: address is empty")
            _require(bool(str(entry.get("phone") or "").strip()), f"{entry['name']}: phone is empty")
    try:
        offices = parse_directory(payload)
    except ValueError as exc:
        raise DatasetInvalid(str(exc)) from exc
    # The fallback for every department without an office.
    _require(any(_fold(o.place) == MAIN_OFFICE for o in offices),
             "fedearroz_directory must keep the 'Oficina Principal - Bogotá D.C.' entry")

    return {"offices": len(offices), "departments": len({o.department for o in offices})}


VALIDATORS: dict[str, Callable[[dict], dict]] = {
    "fedearroz_prices": _validate_prices,
    "fedearroz_costs": _validate_costs,
    "fedearroz_area": _validate_area,
    "fedearroz_consumption": _validate_consumption,
    "fedearroz_directory": _validate_directory,
    "rice_producer_prices": _validate_faostat,
}
assert set(VALIDATORS) == set(DATASET_IDS)


def validate_dataset(dataset_id: str, payload: object) -> dict:
    
    _require(dataset_id in VALIDATORS, f"unknown dataset {dataset_id!r}")
    _require(isinstance(payload, dict) and bool(payload), "payload must be a non-empty JSON object")
    
    if dataset_id.startswith("fedearroz_"):
        _fedearroz_common(dataset_id, payload)
        
    return VALIDATORS[dataset_id](payload)
