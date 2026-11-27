from __future__ import annotations

import unicodedata
from collections.abc import Iterable
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal

from app.models.cycle import CostLine, ProductiveCycle, SectionTotal, Totals
"""
Cartilla totals from FedeArroz Rice Paddy Good Practices.

Exact Decimal arithmetic throughout. Each line's stored totals are rounded for
display, but section sums add the exact values and round once: summing
rounded lines and then dividing drifts by a peso per line.
"""

# The eight cost sections 0..7 that make up COSTO LABORES. Section 8
# (other_expenses) is TOTAL GASTOS and is kept apart.
COST_SECTIONS: tuple[str, ...] = (
    "planning",
    "soil_preparation",
    "sowing",
    "irrigation",
    "fertilization",
    "phytosanitary",
    "other_activities",
    "harvest",
)

_ONE = Decimal(1)


def _d(value: float | int | None) -> Decimal | None:
    # str() first, so 0.1 stays 0.1 rather than its binary expansion.
    return None if value is None else Decimal(str(value))


def to_cop(value: Decimal) -> int:
    return int(value.quantize(_ONE, rounding=ROUND_HALF_UP))


def line_totals(line: CostLine, area: Decimal) -> tuple[Decimal, Decimal]:
    """Exact (per_ha, per_lot) for one line, per the §3.0 table."""
    if line.mode == "rate":
        value = _d(line.unit_value_cop)
        q_ha, q_lot = _d(line.quantity_per_ha), _d(line.quantity_per_lot)
        # quantity_per_lot is entered where the Cartilla asks for it (harvest,
        # section 6); otherwise it follows from the cycle's area snapshot.
        per_lot = (q_lot if q_lot is not None else q_ha * area) * value
        per_ha = q_ha * value if q_ha is not None else per_lot / area
    else:
        a_ha, a_lot = _d(line.amount_per_ha_cop), _d(line.amount_per_lot_cop)
        per_lot = a_lot if a_lot is not None else a_ha * area
        per_ha = a_ha if a_ha is not None else per_lot / area
        
    return per_ha, per_lot


def section_lines(cycle: ProductiveCycle, section: str) -> Iterable[CostLine]:
    if section == "planning":
        yield from cycle.planning.lines
        
    elif section == "soil_preparation":
        yield from cycle.soil_preparation.machinery
        yield from cycle.soil_preparation.labour
        
    elif section == "sowing":
        yield from cycle.sowing.seed
        yield from cycle.sowing.methods
        
    elif section == "irrigation":
        yield from cycle.irrigation.charges
        yield from cycle.irrigation.labour
        
    elif section in ("fertilization", "phytosanitary"):
        for application in getattr(cycle, section):
            yield from application.products
            yield from application.application
            
    elif section == "other_activities":
        yield from cycle.other_activities
        
    elif section == "harvest":
        yield from cycle.harvest.activities
        yield from cycle.harvest.feeding_fuel
        
    elif section == "other_expenses":
        yield from cycle.other_expenses
        
    else:
        raise KeyError(section)


def _sum_section(cycle: ProductiveCycle, 
                 section: str, 
                 area: Decimal
                 ) -> tuple[Decimal, Decimal]:
    
    total_ha = total_lot = Decimal(0)
    for line in section_lines(cycle, section):
        per_ha, per_lot = line_totals(line, area)
        # Stored per line for display; anything the client sent is overwritten.
        line.total_per_ha_cop = to_cop(per_ha)
        line.total_per_lot_cop = to_cop(per_lot)
        total_ha += per_ha
        total_lot += per_lot
        
    return total_ha, total_lot


def recompute(cycle: ProductiveCycle, 
              now: datetime | None = None
              ) -> Totals:
    """Rewrite every line total and cycle.totals in place, and return the totals."""
    area = _d(cycle.info.area_hectares)

    sections: dict[str, SectionTotal] = {}
    labour = Decimal(0)
    for section in COST_SECTIONS:
        per_ha, per_lot = _sum_section(cycle, section, area)
        sections[section] = SectionTotal(per_ha_cop=to_cop(per_ha), 
                                         per_lot_cop=to_cop(per_lot))
        labour += per_lot

    _, other = _sum_section(cycle, "other_expenses", area)
    total = labour + other

    tons = _d(cycle.sale.tons_per_lot)
    price = _d(cycle.sale.sale_price_per_ton_cop)
    has_tons = tons is not None and tons > 0
    gross = price * tons if (price is not None and tons is not None) else None

    cycle.totals = Totals(
        sections=sections,
        labour_cost_cop=to_cop(labour),
        other_expenses_cop=to_cop(other),
        total_lot_cost_cop=to_cop(total),
        cost_per_hectare_cop=to_cop(total / area),
        cost_per_ton_cop=to_cop(total / tons) if has_tons else None,
        gross_income_cop=to_cop(gross) if gross is not None else None,
        # May be negative: a loss is a result, not an error.
        net_profit_cop=to_cop(gross - total) if gross is not None else None,
        computed_at=now or datetime.now(timezone.utc),
    )
    return cycle.totals


def derive_status(cycle: ProductiveCycle) -> str:
    """planning -> active (sowing date set) -> harvested (tons recorded). Closed is manual."""
    if cycle.status == "closed":
        return "closed"
    if cycle.sale.tons_per_lot:
        return "harvested"
    if cycle.sowing.sowing_date is not None:
        return "active"
    return "planning"


# FEDEARROZ's national cost categories against the Cartilla's sections
# Section 0 is split by concept, the rest map whole.
SECTION_CATEGORY: dict[str, str] = {
    "soil_preparation": "PREPARACIÓN Y SIEMBRA",
    "sowing": "PREPARACIÓN Y SIEMBRA",
    "irrigation": "RIEGO",
    "fertilization": "FERTILIZACIÓN",
    "phytosanitary": "PROTECCIÓN AL CULTIVO",
    "harvest": "RECOLECCIÓN Y TRANSPORTE",
    "other_activities": "OTROS",
    "other_expenses": "OTROS",
}
BENCHMARK_CATEGORIES: tuple[str, ...] = (
    "ASISTENCIA TÉCNICA",
    "ARRIENDO",
    "PREPARACIÓN Y SIEMBRA",
    "RIEGO",
    "FERTILIZACIÓN",
    "PROTECCIÓN AL CULTIVO",
    "RECOLECCIÓN Y TRANSPORTE",
    "OTROS",
)


def _fold(text: str) -> str:
    text = unicodedata.normalize("NFKD", text or "")
    return "".join(c for c in text if not unicodedata.combining(c)).lower().replace("_", " ")


def planning_category(concept: str) -> str:
    """Rent and technical assistance have their own national rows; soil analyses and the rest are OTROS."""
    text = _fold(concept)
    if "arriendo" in text or "arrendamiento" in text:
        return "ARRIENDO"
    if "asistencia" in text:
        return "ASISTENCIA TÉCNICA"
    return "OTROS"


def category_totals(cycle: ProductiveCycle) -> dict[str, Decimal]:
    """Exact cost per hectare in each FEDEARROZ category, from the line items."""
    area = _d(cycle.info.area_hectares)
    out = {name: Decimal(0) for name in BENCHMARK_CATEGORIES}
    
    for line in cycle.planning.lines:
        out[planning_category(line.concept)] += line_totals(line, area)[0]
        
    for section, category in SECTION_CATEGORY.items():
        for line in section_lines(cycle, section):
            out[category] += line_totals(line, area)[0]
            
    return out
