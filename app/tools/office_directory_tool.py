from __future__ import annotations

import logging
import re
from dataclasses import asdict, dataclass

from langchain_core.tools import StructuredTool
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.tools.fedearroz_tools import _fold, _load
"""
FEDEARROZ offices: seccionales and experimental centres, by department.

"Closest" means the same department (Beau, 2026-12-01): every office there is
listed and the farmer picks the town nearest their road. No coordinates, no
distances. A department without an office gets the Bogotá main office, never
a neighbouring department's.
"""

logger = logging.getLogger(__name__)

DIRECTORY_PATH = get_settings().fedearroz_directory_path
TOOL_NAME = "find_fedearroz_office"
SECTIONS = {"seccionales": "seccional", "centros_experimentales": "centro_experimental"}
MAIN_OFFICE = "oficina principal"

# The 32 departments plus the capital district, official spelling.
DEPARTMENTS = (
    "Amazonas", "Antioquia", "Arauca", "Atlántico", "Bogotá D.C.", "Bolívar", "Boyacá",
    "Caldas", "Caquetá", "Casanare", "Cauca", "Cesar", "Chocó", "Córdoba", "Cundinamarca",
    "Guainía", "Guaviare", "Huila", "La Guajira", "Magdalena", "Meta", "Nariño",
    "Norte de Santander", "Putumayo", "Quindío", "Risaralda", "San Andrés y Providencia",
    "Santander", "Sucre", "Tolima", "Valle del Cauca", "Vaupés", "Vichada",
)
_PREFIX = re.compile(r"^(?:departamento|depto|dpto)\s+(?:de\s+|del\s+)?")


def _key(text: str | None) -> str:
    text = re.sub(r"[.,]", " ", _fold(text))
    return _PREFIX.sub("", " ".join(text.split()))


_CANONICAL = {_key(d): d for d in DEPARTMENTS}
# Spellings farmers and the booklet use for the same place.
_ALIASES = {
    "guajira": "la guajira",
    "bogota": "bogota d c",
    "bogota dc": "bogota d c",
    "distrito capital": "bogota d c",
    "santa fe de bogota": "bogota d c",
    "valle": "valle del cauca",
    "norte santander": "norte de santander",
}


def department_of(text: str | None) -> str | None:
    """The official department name, or None when it is not one."""
    key = _key(text)
    return _CANONICAL.get(_ALIASES.get(key, key))


@dataclass(frozen=True)
class Office:
    name: str
    kind: str
    place: str | None
    town: str
    department: str
    address: str
    phones: list[str]


def parse_office(entry: dict, kind: str) -> Office:
    """'Town - Dept', 'Centre - Town - Dept' or 'Oficina Principal - Bogotá D.C.'."""
    name = entry["name"].strip()
    parts = [p.strip() for p in name.split(" - ")]
    department = department_of(parts[-1])
    
    if department is None or len(parts) < 2:
        raise ValueError(f"office {name!r}: {parts[-1]!r} is not a Colombian department")
    
    if _fold(parts[0]) == MAIN_OFFICE:
        place, town = parts[0], department
        
    else:
        place, town = (" - ".join(parts[:-2]) or None), parts[-2]
        
    phones = [p.strip() for p in str(entry.get("phone") or "").split("/") if p.strip()]
    
    return Office(name=name, kind=kind, 
                  place=place, town=town, 
                  department=department,
                  address=str(entry.get("address") or "").strip(), 
                  phones=phones)



def parse_directory(payload: dict) -> list[Office]:
    """Every office, seccionales first. Raises on an entry it cannot place."""
    return [parse_office(entry, kind)
            for section, kind in SECTIONS.items()
            for entry in payload.get(section) or []]


def offices() -> list[Office]:
    data = _load(DIRECTORY_PATH)
    try:
        return parse_directory(data) if data else []
    
    except (KeyError, ValueError, AttributeError):
        logger.exception("fedearroz directory is malformed")
        return []


def office_rows() -> list[dict]:
    return [asdict(o) for o in offices()]


def _line(o: Office, first: bool = False) -> str:
    
    label = o.place or f"Seccional {o.town}"
    where = o.department if o.town == o.department else f"{o.town}, {o.department}"
    kind = "experimental centre" if o.kind == "centro_experimental" else "office"
    phone = " / ".join(o.phones) or "no phone listed"
    mark = " (in the farmer's town)" if first else ""
    
    return f"- {label}, {where} [{kind}]{mark}: {o.address}. Phone: {phone}"


RULES = (
    "Quote names, addresses and phone numbers exactly as given. Do not invent opening "
    "hours, emails, staff names, distances or travel times. Suggest calling before travelling."
)


def find_fedearroz_office(department: str | None = None, 
                          town: str | None = None
                          ) -> str:
    
    all_offices = offices()
    if not all_offices:
        return "The FEDEARROZ office directory is unavailable. Do not give an address or phone from memory."

    wanted = department_of(department)
    if wanted is None and town and not department:
        # A town alone is enough when it is an office's own town.
        hits = {o.department for o in all_offices if _fold(o.town) == _fold(town)}
        if len(hits) == 1:
            wanted = hits.pop()

    with_office = sorted({o.department for o in all_offices}, key=_fold)
    if wanted is None:
        if department:
            return (f"'{department}' is not a Colombian department this tool recognises. Ask the farmer "
                    "to confirm their department; do not guess one. Departments with a FEDEARROZ office: "
                    + ", ".join(with_office) + ".")
        return "Ask the farmer which department their farm is in, then call this tool again."

    # it finds every office in the department, and puts any in the town first.
    here = [o for o in all_offices if o.department == wanted]
    if not here:
        main = [_line(o) for o in all_offices if _fold(o.place) == MAIN_OFFICE]
        return "\n".join([
            f"FEDEARROZ lists no office in {wanted}. Say it so plainly. Do not present an office in a "
            "neighbouring department as the farmer's local one; give the main office instead:",
            *main, RULES,
        ])

    first = [o for o in here if town and _fold(o.town) == _fold(town)]
    rest = [o for o in here if o not in first]
    lines = [f"FEDEARROZ offices in {wanted} ({len(here)}). The farmer picks the one nearest their road:"]
    lines += [_line(o, first=True) for o in first] + [_line(o) for o in rest]
    if town and not first:
        lines.append(f"None of these is in {town}; list them and let the farmer choose.")
    lines.append(RULES)
    
    return "\n".join(lines)


DESCRIPTION = (
    "Finds FEDEARROZ offices in Colombia (seccionales and experimental centres) with "
    "address and phone. Use it when the farmer asks where FEDEARROZ is, for the nearest "
    "office, or how to contact FEDEARROZ. Pass the department; the town is optional and "
    "only puts an office in that town first. It returns every office in the department, "
    "with no distances."
)


class OfficeInput(BaseModel):
    department: str | None = Field(default=None, description="Colombian department, e.g. 'Tolima', 'Meta'.")
    town: str | None = Field(default=None, description="Optional town or municipality, e.g. 'Espinal'.")


find_office_tool = StructuredTool.from_function(
    func=find_fedearroz_office, name=TOOL_NAME, description=DESCRIPTION, args_schema=OfficeInput,
)


def build(default_department: str | None) -> list[StructuredTool]:
    """The farmer's own copy, defaulting to their recorded department.

    Only a recognised department reaches the description, so free text a
    farmer typed into their profile never lands in the prompt.
    """
    known = department_of(default_department)
    if known is None:
        return []

    def find(department: str | None = None, 
             town: str | None = None
             ) -> str:
        
        return find_fedearroz_office(department or known, town)

    return [StructuredTool.from_function(
        func=find, name=TOOL_NAME, 
        args_schema=OfficeInput,
        description=f"{DESCRIPTION} The farmer's farm is in {known}; omit the department to use it, "
                    "or pass another if the farmer names one.",
    )]
