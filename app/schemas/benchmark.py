from __future__ import annotations

from pydantic import Field

from app.schemas.common import CamelModel


class BenchmarkRow(CamelModel):
    category: str
    # Which Cartilla sections feed this FEDEARROZ category.
    cartilla_sections: list[str]
    farmer_per_ha_cop: int
    national_per_ha_cop: int | None
    difference_cop: int | None
    # Farmer over national, as a percentage. Null where the national figure is 0 or missing.
    difference_pct: float | None


class CostBenchmark(CamelModel):
    cycle_id: str
    benchmark_year: int
    # FEDEARROZ's own scope: irrigated, first semester, national.
    benchmark_system: str
    benchmark_period: str
    benchmark_scope: str
    # False for a secano cycle or a second semester: the figures are shown,
    # labelled as an approximate comparison, never as a like-for-like one.
    comparable: bool
    comparability_note: str | None = None
    rows: list[BenchmarkRow] = Field(default_factory=list)
    total: BenchmarkRow
    # Travels with every comparison shown (§8).
    usage_conditions: str
    disclaimer: str
    source: str | None = None
