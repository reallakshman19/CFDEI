"""Explicit experiment only; never modify runtime production templates."""
from pathlib import Path
def configure_candidate(case:Path):
    cfg=case/'precice-config.xml';s=cfg.read_text()
    for a,b in [('Solid-Mesh','Fluid-Displacement'),('Fluid-Force','Solid-Mesh')]:
        constraint='consistent' if a=='Solid-Mesh' else 'conservative'
        old=f'<mapping:nearest-neighbor direction="read" from="{a}" to="{b}" constraint="{constraint}" />'
        new=f'<mapping:rbf-global-direct direction="read" from="{a}" to="{b}" constraint="{constraint}" polynomial="separate"><basis-function:thin-plate-splines /></mapping:rbf-global-direct>'
        if s.count(old)!=1:raise ValueError('Unexpected baseline map')
        s=s.replace(old,new)
    cfg.write_text(s)
    d=case/'Fluid/system/preciceDict';s=d.read_text()
    if s.count('locations faceCenters;')!=1:raise ValueError('Unexpected baseline Force location')
    d.write_text(s.replace('locations faceCenters;','locations faceNodes;'))
