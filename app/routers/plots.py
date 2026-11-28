from __future__ import annotations

from fastapi import APIRouter, Query, Response

from app.models.collaborator import Collaborator, CollaboratorCreate, CollaboratorUpdate
from app.models.plot import Plot, PlotCreate, PlotUpdate
from app.routers.deps import Collaborators, Plots
"""Plots (lots) and the collaborator directory. Owner-bound through the repositories."""

router = APIRouter(tags=["farm"])


@router.get("/plots", response_model=list[Plot])
async def list_plots(plots: Plots,
                     include_archived: bool = Query(default=False, alias="includeArchived")
                     ) -> list[Plot]:
    return await plots.list(include_archived)


@router.post("/plots", response_model=Plot, status_code=201)
async def create_plot(body: PlotCreate, 
                      plots: Plots
                      ) -> Plot:
    return await plots.create(body)


@router.get("/plots/{plot_id}", response_model=Plot)
async def get_plot(plot_id: str, 
                   plots: Plots
                   ) -> Plot:
    return await plots.get(plot_id)


@router.patch("/plots/{plot_id}", response_model=Plot)
async def update_plot(plot_id: str,
                      body: PlotUpdate, 
                      plots: Plots
                      ) -> Plot:
    return await plots.update(plot_id, body)


@router.delete("/plots/{plot_id}", status_code=204)
async def delete_plot(plot_id: str, 
                      plots: Plots
                      ) -> Response:
    await plots.delete(plot_id)
    return Response(status_code=204)


@router.get("/collaborators", response_model=list[Collaborator])
async def list_collaborators(collaborators: Collaborators) -> list[Collaborator]:
    return await collaborators.list()


@router.post("/collaborators", response_model=Collaborator, status_code=201)
async def create_collaborator(body: CollaboratorCreate, 
                              collaborators: Collaborators
                              ) -> Collaborator:
    return await collaborators.create(body)


@router.patch("/collaborators/{collaborator_id}", response_model=Collaborator)
async def update_collaborator(collaborator_id: str,
                              body: CollaboratorUpdate,
                              collaborators: Collaborators
                              ) -> Collaborator:
    return await collaborators.update(collaborator_id, body)


@router.delete("/collaborators/{collaborator_id}", status_code=204)
async def delete_collaborator(collaborator_id: str, 
                              collaborators: Collaborators
                              ) -> Response:
    await collaborators.delete(collaborator_id)
    return Response(status_code=204)
