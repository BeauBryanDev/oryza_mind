from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Query, Response
from fastapi.exceptions import RequestValidationError
from pydantic import Field, ValidationError

from app.core.exceptions import NotFoundError
from app.models.cycle import SECTION_ADAPTERS, CycleCreate, CycleSummary, ProductiveCycle
from app.routers.deps import Cycles, Db, Plots
from app.services import follow_up_rules
from app.schemas.benchmark import CostBenchmark
from app.schemas.common import CamelModel
from app.services.cost_benchmark import compare
"""Productive cycles: one Cartilla booklet per lot per semester (Mongo_Schema.md §3)."""

router = APIRouter(prefix="/cycles", tags=["cycles"])


class SectionWrite(CamelModel):
    # The version the client read; a stale one is a 409 (§3.12).
    version: int = Field(ge=1)
    data: Any


class VersionOnly(CamelModel):
    version: int = Field(ge=1)


@router.get("", response_model=list[CycleSummary])
async def list_cycles(cycles: Cycles, 
                      plot_id: str | None = Query(default=None, alias="plotId")
                      ) -> list[CycleSummary]:
    return await cycles.list(plot_id)


@router.post("", response_model=ProductiveCycle, status_code=201)
async def create_cycle(body: CycleCreate, 
                       cycles: Cycles, 
                       plots: Plots
                       ) -> ProductiveCycle:
    # Through the farmer's own PlotRepository, so another farmer's plot is a 404.
    plot = await plots.get(body.plot_id)
    return await cycles.create(body, plot)


@router.get("/{cycle_id}", response_model=ProductiveCycle)
async def get_cycle(cycle_id: str, cycles: Cycles) -> ProductiveCycle:
    return await cycles.get(cycle_id)


@router.get("/{cycle_id}/benchmark", response_model=CostBenchmark)
async def benchmark_cycle(cycle_id: str, cycles: Cycles) -> CostBenchmark:
    # The farmer's own cost per hectare beside FEDEARROZ's national figure (§8).
    return compare(await cycles.get(cycle_id))


@router.put("/{cycle_id}/{section}", response_model=ProductiveCycle)
async def write_section(cycle_id: str, 
                        section: str, 
                        body: SectionWrite,
                        cycles: Cycles, 
                        db: Db
                        ) -> ProductiveCycle:
    if section not in SECTION_ADAPTERS:
        raise NotFoundError()
    try:
        cycle = await cycles.write_section(cycle_id, section, body.data, body.version)
    except ValidationError as exc:
        raise RequestValidationError(exc.errors(include_url=False, include_context=False))
    if section == "phytosanitary":
        await follow_up_rules.on_phytosanitary(db, cycle)
        
    return cycle


@router.post("/{cycle_id}/close", response_model=ProductiveCycle)
async def close_cycle(cycle_id: str,
                      body: VersionOnly,
                      cycles: Cycles
                      ) -> ProductiveCycle:
    return await cycles.set_closed(cycle_id, body.version, closed=True)


@router.post("/{cycle_id}/reopen", response_model=ProductiveCycle)
async def reopen_cycle(cycle_id: str, 
                       body: VersionOnly,
                       cycles: Cycles
                       ) -> ProductiveCycle:
    return await cycles.set_closed(cycle_id, body.version, closed=False)


@router.delete("/{cycle_id}", status_code=204)
async def delete_cycle(cycle_id: str,
                       cycles: Cycles
                       ) -> Response:
    await cycles.delete(cycle_id)
    return Response(status_code=204)
