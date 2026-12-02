from __future__ import annotations

import logging

from langchain_core.tools import StructuredTool
from pydantic import BaseModel

from app.models.cycle import ProductiveCycle
from app.services.cost_benchmark import compare
from app.services.cycle_totals import COST_SECTIONS
from app.tools.fedearroz_tools import _cop
"""
Economic and financial advisor tools over the farmer's own cycle.

Built per request as closures over a cycle the router already loaded under
the token's farmer id. They take no arguments, so the model can never name
another farmer's cycle, and the sync tools never touch Mongo. Money stays out
of the per-turn farm context: it reaches the model only when one is called.
"""

logger = logging.getLogger(__name__)

ECONOMICS_TOOL_NAME = "get_cycle_economics"
BENCHMARK_TOOL_NAME = "compare_cycle_costs_national"

ECONOMICS_DESCRIPTION = (
    "Economic and financial advisor data for the farmer's current rice cycle: "
    "what they have spent, by Cartilla section, per lot and per hectare, the "
    "total cost, cost per tonne, gross income and net profit when the sale is "
    "recorded. All figures are Colombian pesos computed by the app from the "
    "farmer's own records. Call it only when the farmer asks about their "
    "money: spending, costs, income, profit, or whether the crop pays. Takes "
    "no arguments."
)

BENCHMARK_DESCRIPTION = (
    "Compares the farmer's cost per hectare on the current cycle with "
    "FEDEARROZ's national cost per hectare, category by category, with the "
    "difference already computed. Call it when the farmer asks how their costs "
    "compare, or when a comparison would make an economic answer more "
    "complete. Takes no arguments."
)

RULES = (
    "Rules for these figures: quote them exactly as given. do not add, subtract, "
    "average or project them; if a figure you need is not here, say it is not "
    "recorded. "
)

SECTION_LABELS = {
    "planning": "Planeación",
    "soil_preparation": "Preparación del suelo",
    "sowing": "Siembra",
    "irrigation": "Riego",
    "fertilization": "Fertilización",
    "phytosanitary": "Manejo fitosanitario",
    "other_activities": "Otras actividades",
    "harvest": "Cosecha",
}


class _NoArgs(BaseModel):
    pass


def _money(value: int | None) -> str:
    return "not recorded" if value is None else f"{_cop(value)} COP"


def cycle_economics(cycle: ProductiveCycle) -> str:
    t, info = cycle.totals, cycle.info
    lines = [
        f"Cycle {info.year}-{info.semester}, system {info.system}, {info.area_hectares:g} ha, "
        f"status {cycle.status}. Computed by the app from the farmer's records.",
        "",
        "Spending by section (per lot / per hectare):",
    ]
    for section in COST_SECTIONS:
        s = t.sections.get(section)
        if s is None or not s.per_lot_cop:
            lines.append(f"- {SECTION_LABELS[section]}: not recorded")
        else:
            lines.append(f"- {SECTION_LABELS[section]}: {_money(s.per_lot_cop)} / {_money(s.per_ha_cop)}")
    lines += [
        f"- Costo labores (sections above): {_money(t.labour_cost_cop)}",
        f"- Otros gastos: {_money(t.other_expenses_cop) if t.other_expenses_cop else 'not recorded'}",
        "",
        f"Total cost of the lot: {_money(t.total_lot_cost_cop)}",
        f"Cost per hectare: {_money(t.cost_per_hectare_cop)}",
    ]
    sale = cycle.sale
    tons = f"{sale.tons_per_lot:g} t" if sale.tons_per_lot else "not recorded"
    lines += [
        f"Harvest: {tons}; sale price per tonne: {_money(sale.sale_price_per_ton_cop)}",
        f"Cost per tonne: {_money(t.cost_per_ton_cop)}",
        f"Gross income: {_money(t.gross_income_cop)}",
        f"Net profit: {_money(t.net_profit_cop)}"
        + (" (a loss)" if t.net_profit_cop is not None and t.net_profit_cop < 0 else ""),
        "",
        RULES,
    ]
    return "\n".join(lines)


def cycle_benchmark(cycle: ProductiveCycle) -> str:
    b = compare(cycle)
    lines = [
        f"Farmer's cost per hectare against FEDEARROZ national {b.benchmark_year}, "
        f"{b.benchmark_system}, {b.benchmark_period}, {b.benchmark_scope} (COP per hectare):",
    ]
    for r in [*b.rows, b.total]:
        if r.national_per_ha_cop is None:
            lines.append(f"- {r.category}: farmer {_cop(r.farmer_per_ha_cop)}, national not published")
            continue
        if not r.farmer_per_ha_cop:
            # Nothing recorded is not a saving; a -100 % would read as one.
            lines.append(f"- {r.category}: farmer not recorded, national {_cop(r.national_per_ha_cop)}")
            continue
        pct = f", {r.difference_pct:+.1f} %" if r.difference_pct is not None else ""
        lines.append(f"- {r.category}: farmer {_cop(r.farmer_per_ha_cop)}, national "
                     f"{_cop(r.national_per_ha_cop)}, difference {_cop(r.difference_cop)}{pct}")
    lines.append("")
    note = b.comparability_note
    if b.comparable:
        # Only a year gap is left, which compare() still treats as like for like.
        lines.append("Same system and semester as the national figure.")
        note = note.replace("Approximate comparison: ", "Note: ") if note else None
    else:
        lines.append("NOT like for like: say so to the farmer.")
    if note:
        lines.append(note)
    lines += [
        "A category the farmer has not recorded is missing data, not a saving. The TOTAL "
        "difference only covers what is recorded; say so if categories are missing.",
        b.disclaimer,
        b.usage_conditions,
        RULES,
    ]
    return "\n".join(line for line in lines if line is not None)


def build(cycle: ProductiveCycle) -> list[StructuredTool]:
    """The two tools for one turn, bound to this cycle only."""

    def get_cycle_economics() -> str:
        logger.info("cycle economics for %s", cycle.id)
        return cycle_economics(cycle)

    def compare_cycle_costs_national() -> str:
        logger.info("cycle benchmark for %s", cycle.id)
        try:
            return cycle_benchmark(cycle)
        except Exception:
            logger.warning("benchmark unavailable", exc_info=True)
            return "The FEDEARROZ benchmark is unavailable right now. Do not quote a national cost."

    return [
        StructuredTool.from_function(func=get_cycle_economics, name=ECONOMICS_TOOL_NAME,
                                     description=ECONOMICS_DESCRIPTION, args_schema=_NoArgs),
        StructuredTool.from_function(func=compare_cycle_costs_national, name=BENCHMARK_TOOL_NAME,
                                     description=BENCHMARK_DESCRIPTION, args_schema=_NoArgs),
    ]
