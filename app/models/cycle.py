from __future__ import annotations

import datetime as dt
from typing import Annotated, Literal
from uuid import uuid4

from pydantic import Field, TypeAdapter, model_validator

from app.models.common import DocModel, ObjectIdStr, Timestamps
"""
One productive cycle = one filled-in Cartilla booklet: one lot, one semester. 
Page numbers refer to the printed Cartilla.
"""

# The paper prints 5 or 10 slots; that is the paper, not agronomy. This is
# only a bound on document size.
MAX_LINES = 300

CycleStatus = Literal["planning", "active", "harvested", "closed"]
Semester = Literal["I", "II"]
System = Literal["riego", "secano_mecanizado", "secano_manual"]
LabourType = Literal["jornal", "contrato"]
ApplicationMethod = Literal["mecanizado", "manual", "dron", "avion"]
SowingMethod = Literal["voleo", "surco", "trasplante", "dron", "avion"]
ChargeType = Literal["tarifa_fija", "tarifa_volumetrica", "concesion_privada", "combustible", "otro"]
PhytoCategory = Literal["herbicida", "insecticida", "fungicida", "foliar"]

def _qty():
    return Field(default=None, ge=0, le=1_000_000)


def _cop():
    return Field(default=None, ge=0, le=100_000_000_000)


class CostLine(DocModel):
    """The shared row of nearly every Cartilla table (§3.0)."""

    line_id: str = Field(default_factory=lambda: str(uuid4()), max_length=64)
    date: dt.date | None = None
    concept: str = Field(min_length=1, max_length=200)
    mode: Literal["rate", "flat"] = "rate"
    unit: str | None = Field(default=None, max_length=40)
    quantity_per_ha: float | None = _qty()
    quantity_per_lot: float | None = _qty()
    unit_value_cop: int | None = _cop()
    amount_per_ha_cop: int | None = _cop()
    amount_per_lot_cop: int | None = _cop()
    # Server-written by services.cycle_totals; whatever the client sends is overwritten.
    total_per_ha_cop: int | None = None
    total_per_lot_cop: int = 0
    note: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _inputs_match_mode(self):
        if self.mode == "rate":
            if self.unit_value_cop is None:
                raise ValueError("a rate line needs unit_value_cop")
            if self.quantity_per_ha is None and self.quantity_per_lot is None:
                raise ValueError("a rate line needs quantity_per_ha or quantity_per_lot")
        elif self.amount_per_ha_cop is None and self.amount_per_lot_cop is None:
            raise ValueError("a flat line needs amount_per_ha_cop or amount_per_lot_cop")
        return self


class FlatLine(CostLine):
    mode: Literal["flat"] = "flat"


class MachineryLine(CostLine):
    # Value per pass x passes per hectare.
    mode: Literal["rate"] = "rate"
    passes_per_ha: float | None = _qty()

    @model_validator(mode="before")
    @classmethod
    def _passes_are_the_quantity(cls, data):
        if isinstance(data, dict):
            passes = data.get("passes_per_ha", data.get("passesPerHa"))
            if passes is not None:
                data = {**data, "quantity_per_ha": passes}
                data.pop("quantityPerHa", None)
        return data


class LabourLine(CostLine):
    labour_type: LabourType | None = None


class SowingMethodLine(CostLine):
    method: SowingMethod


class IrrigationCharge(FlatLine):
    charge_type: ChargeType


class ApplicationLine(CostLine):
    method: ApplicationMethod


class PhytoProductLine(CostLine):
    # The Cartilla's own column. Must equal quantity_per_ha.
    dose: float | None = _qty()

    @model_validator(mode="before")
    @classmethod
    def _dose_is_the_quantity(cls, data):
        if not isinstance(data, dict):
            return data
        dose = data.get("dose")
        qty = data.get("quantity_per_ha", data.get("quantityPerHa"))
        if dose is not None and qty is not None and float(dose) != float(qty):
            raise ValueError("dose and quantity_per_ha must match")
        value = dose if dose is not None else qty
        return {**data, "dose": value, "quantity_per_ha": value}


class LotOnlyLine(CostLine):
    """Section 6 has no per-hectare column (p.19)."""

    @model_validator(mode="after")
    def _per_lot_only(self):
        if self.quantity_per_ha is not None or self.amount_per_ha_cop is not None:
            raise ValueError("other activities are per lot only")
        if self.mode == "rate" and self.quantity_per_lot is None:
            raise ValueError("other activities need quantity_per_lot")
        return self


class HarvestActivity(CostLine):
    """The one table where per-hectare and per-lot quantities are both entered (p.20)."""

    @model_validator(mode="after")
    def _both_quantities(self):
        if self.mode == "rate" and (self.quantity_per_ha is None or self.quantity_per_lot is None):
            raise ValueError("harvest activities need both quantity_per_ha and quantity_per_lot")
        return self


class OtherExpense(FlatLine):
    """Indirect costs, one total per row (p.21)."""

    @model_validator(mode="after")
    def _lot_amount_only(self):
        if self.amount_per_lot_cop is None or self.amount_per_ha_cop is not None:
            raise ValueError("other expenses take amount_per_lot_cop only")
        return self


def _lines():
    return Field(default_factory=list, max_length=MAX_LINES)


class Info(DocModel):
    year: int = Field(ge=2000, le=2100)
    semester: Semester
    system: System
    irrigation_district: str | None = Field(default=None, max_length=120)
    previous_crop: str | None = Field(default=None, max_length=120)
    # Snapshot of the plot's area at creation. Editable here, and editing it
    # recomputes this cycle only; the plot's live value never does.
    area_hectares: float = Field(gt=0, le=100_000)


class PlanningChecklist(DocModel):
    consulted_rice_statistics: bool = False
    lot_determined: bool = False
    has_technical_assistance: bool = False
    chemical_soil_analysis: bool = False
    physical_soil_analysis: bool = False
    microbiological_soil_analysis: bool = False
    compaction_test: bool = False
    weed_seed_bank: bool = False
    variety_determined: bool = False
    sowing_date_determined: bool = False
    equipment_calibrated: bool = False
    crop_rotation: bool = False


class Planning(DocModel):
    checklist: PlanningChecklist = Field(default_factory=PlanningChecklist)
    lines: list[FlatLine] = _lines()


class SoilPreparation(DocModel):
    machinery: list[MachineryLine] = _lines()
    labour: list[LabourLine] = _lines()


class Sowing(DocModel):
    sowing_date: dt.date | None = None
    germination_date: dt.date | None = None
    certified_seed: bool | None = None
    variety: str | None = Field(default=None, max_length=120)
    seed: list[CostLine] = _lines()
    methods: list[SowingMethodLine] = _lines()


class Irrigation(DocModel):
    charges: list[IrrigationCharge] = _lines()
    labour: list[LabourLine] = _lines()


class FertilizationApplication(DocModel):
    application_number: int = Field(ge=1, le=MAX_LINES)
    date: dt.date | None = None
    products: list[CostLine] = _lines()
    application: list[ApplicationLine] = _lines()


class PhytosanitaryApplication(DocModel):
    application_number: int = Field(ge=1, le=MAX_LINES)
    date: dt.date | None = None
    category: PhytoCategory
    # Free text, untrusted: quoted as data if it ever reaches a prompt (§12.5).
    target: str | None = Field(default=None, max_length=200)
    # A recorded dose is a record, never a recommendation (§6.3).
    products: list[PhytoProductLine] = _lines()
    application: list[ApplicationLine] = _lines()


class Harvest(DocModel):
    activities: list[HarvestActivity] = _lines()
    feeding_fuel: list[CostLine] = _lines()


class Sale(DocModel):
    tons_per_lot: float | None = Field(default=None, ge=0, le=1_000_000)
    # Per tonne, since gross income = price x tonnes.
    sale_price_per_ton_cop: int | None = _cop()


class CycleNote(DocModel):
    date: dt.date | None = None
    text: str = Field(min_length=1, max_length=2000)


class SectionTotal(DocModel):
    per_ha_cop: int = 0
    per_lot_cop: int = 0


class Totals(DocModel):
    """Server-written on every write, never accepted from the client (§3.11)."""

    sections: dict[str, SectionTotal] = Field(default_factory=dict)
    labour_cost_cop: int = 0
    other_expenses_cop: int = 0
    total_lot_cost_cop: int = 0
    cost_per_hectare_cop: int = 0
    cost_per_ton_cop: int | None = None
    gross_income_cop: int | None = None
    net_profit_cop: int | None = None
    computed_at: dt.datetime | None = None


class CycleCreate(DocModel):
    plot_id: ObjectIdStr
    year: int = Field(ge=2000, le=2100)
    semester: Semester
    system: System
    irrigation_district: str | None = Field(default=None, max_length=120)
    previous_crop: str | None = Field(default=None, max_length=120)


class ProductiveCycle(Timestamps):
    id: ObjectIdStr
    farmer_id: ObjectIdStr
    plot_id: ObjectIdStr
    version: int = 1
    status: CycleStatus = "planning"
    info: Info
    planning: Planning = Field(default_factory=Planning)
    soil_preparation: SoilPreparation = Field(default_factory=SoilPreparation)
    sowing: Sowing = Field(default_factory=Sowing)
    irrigation: Irrigation = Field(default_factory=Irrigation)
    fertilization: list[FertilizationApplication] = _lines()
    phytosanitary: list[PhytosanitaryApplication] = _lines()
    other_activities: list[LotOnlyLine] = _lines()
    harvest: Harvest = Field(default_factory=Harvest)
    other_expenses: list[OtherExpense] = _lines()
    sale: Sale = Field(default_factory=Sale)
    totals: Totals = Field(default_factory=Totals)
    notes: list[CycleNote] = _lines()


class CycleSummary(Timestamps):
    """The cycle list row: no line items."""

    id: ObjectIdStr
    plot_id: ObjectIdStr
    version: int
    status: CycleStatus
    info: Info
    totals: Totals
    # Lifted from sowing.sowing_date so a cycle card can show days since sowing.
    sowing_date: dt.date | None = None


# The per-section write targets.
# Each section is validated on its own
# and written on its own, which keeps conflicts rare and payloads small.
SECTION_TYPES: dict[str, type | object] = {
    "info": Info,
    "planning": Planning,
    "soil_preparation": SoilPreparation,
    "sowing": Sowing,
    "irrigation": Irrigation,
    "fertilization": Annotated[list[FertilizationApplication], Field(max_length=MAX_LINES)],
    "phytosanitary": Annotated[list[PhytosanitaryApplication], Field(max_length=MAX_LINES)],
    "other_activities": Annotated[list[LotOnlyLine], Field(max_length=MAX_LINES)],
    "harvest": Harvest,
    "other_expenses": Annotated[list[OtherExpense], Field(max_length=MAX_LINES)],
    "sale": Sale,
    "notes": Annotated[list[CycleNote], Field(max_length=MAX_LINES)],
}
SECTION_ADAPTERS: dict[str, TypeAdapter] = {
    name: TypeAdapter(tp) for name, tp in SECTION_TYPES.items()
}
