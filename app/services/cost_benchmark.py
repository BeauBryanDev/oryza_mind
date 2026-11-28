from __future__ import annotations

from decimal import Decimal

from app.core.exceptions import OryzaError
from app.models.cycle import ProductiveCycle
from app.schemas.benchmark import BenchmarkRow, CostBenchmark
from app.services.cycle_totals import BENCHMARK_CATEGORIES, SECTION_CATEGORY, category_totals, to_cop
from app.tools import fedearroz_tools
"""
A farmer's cost per hectare beside FEDEARROZ's national numbers, category by category.

The national series is irrigated, first semester, national. A secano cycle or
a second semester is still shown, but flagged approximate rather than compared
as if it were like for like.
"""

USAGE_HEADING = "CONDICIONES DE USO"

CATEGORY_SECTIONS: dict[str, list[str]] = {
    "ASISTENCIA TÉCNICA": ["planning"],
    "ARRIENDO": ["planning"],
    "OTROS": ["planning", "other_activities", "other_expenses"],
}
for _section, _category in SECTION_CATEGORY.items():
    if _section not in CATEGORY_SECTIONS.setdefault(_category, []):
        CATEGORY_SECTIONS[_category].append(_section)


class BenchmarkUnavailableError(OryzaError):
    """The FEDEARROZ cost benchmark is not available right now."""

    status_code = 503
    code = "benchmark_unavailable"


def _usage_conditions(note: str | None) -> str:
    if note and USAGE_HEADING in note:
        return USAGE_HEADING + note.split(USAGE_HEADING, 1)[1]
    return note or ""


def _benchmark_year(by_year: dict[str, dict[str, float | None]], 
                    cycle_year: int
                    ) -> int:
    """The cycle's own year when published, else the newest year before it, else the newest."""
    years = sorted(int(y) for y, values in by_year.items() if any(v is not None for v in values.values()))
    if not years:
        raise BenchmarkUnavailableError()
    earlier = [y for y in years if y <= cycle_year]
    
    return earlier[-1] if earlier else years[-1]


def _row(category: str, 
         farmer: Decimal, 
         national: float | None
         ) -> BenchmarkRow:
    
    farmer_cop = to_cop(farmer)
    
    if national is None:
        
        return BenchmarkRow(category=category, 
                            cartilla_sections=CATEGORY_SECTIONS.get(category, []),
                            farmer_per_ha_cop=farmer_cop, 
                            national_per_ha_cop=None,
                            difference_cop=None, 
                            difference_pct=None)
        
    national_d = Decimal(str(national))
    diff = farmer - national_d
    
    return BenchmarkRow(
        category=category,
        cartilla_sections=CATEGORY_SECTIONS.get(category, []),
        farmer_per_ha_cop=farmer_cop,
        national_per_ha_cop=to_cop(national_d),
        difference_cop=to_cop(diff),
        difference_pct=float(round(diff / national_d * 100, 1)) if national_d else None,
    )


def compare(cycle: ProductiveCycle) -> CostBenchmark:
    data = fedearroz_tools._load(fedearroz_tools.COSTS_PATH)
    items = data.get("items") or []
    if not items:
        raise BenchmarkUnavailableError()

    by_year: dict[str, dict[str, float | None]] = {}
    for row in items:
        for y, v in (row.get("by_year") or {}).items():
            by_year.setdefault(y, {})[row["item"]] = v
            
    year = _benchmark_year(by_year, cycle.info.year)
    national = by_year[str(year)]

    farmer = category_totals(cycle)
    rows = [_row(c, farmer[c], national.get(c)) for c in BENCHMARK_CATEGORIES]
    national_total = (data.get("total") or {}).get("by_year", {}).get(str(year))
    total = _row("TOTAL", sum(farmer.values(), Decimal(0)), national_total)

    reasons = []
    if cycle.info.system != data.get("system", "riego"):
        reasons.append(f"this cycle is {cycle.info.system}, the national figure is irrigated (riego)")
        
    if cycle.info.semester != "I":
        reasons.append("this cycle is a second semester, the national figure is the first semester")
        
    if year != cycle.info.year:
        reasons.append(f"the newest national figure available is {year}, this cycle is {cycle.info.year}")
    # A year gap alone keeps the like-for-like comparison; system and semester do not.
    comparable = cycle.info.system == data.get("system", "riego") and cycle.info.semester == "I"

    return CostBenchmark(
        cycle_id=cycle.id,
        benchmark_year=year,
        benchmark_system=data.get("system", "riego"),
        benchmark_period=data.get("period", "I semestre"),
        benchmark_scope=data.get("scope", "nacional"),
        comparable=comparable,
        comparability_note=("Approximate comparison: " + "; ".join(reasons) + ".") if reasons else None,
        rows=rows,
        total=total,
        usage_conditions=_usage_conditions(data.get("note")),
        disclaimer=fedearroz_tools.DISCLAIMER,
        source=data.get("source"),
    )
