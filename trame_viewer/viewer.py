"""Optional on-demand Kitware Trame + VTK/ParaView volumetric CFD inspection sidecar."""
from pathlib import Path
from trame.app import get_server
from trame.ui.vuetify3 import SinglePageLayout
from trame.widgets import vtk as vtk_widgets, vuetify3

server = get_server(client_type="vue3")
state, ctrl = server.state, server.controller
state.case_dir = "/data/cases"
state.status_msg = "Select a completed OpenFOAM case (.foam) to inspect 3D velocity/pressure fields."

with SinglePageLayout(server) as layout:
    layout.title.set_text("EI Piping CFD — Trame 3D Volumetric Sidecar")
    with layout.content:
        with vuetify3.VContainer(fluid=True):
            vuetify3.VAlert(text=("status_msg",), type="info", variant="tonal")

if __name__ == "__main__":
    server.start()
