"""Explicit process properties or live NeqSim, never a silent invented fallback."""
import math
import os
import threading
from dataclasses import dataclass

_lock = threading.Lock()
_jvm_pid = None


@dataclass(frozen=True)
class FluidState:
    density: float
    viscosity: float | None
    sound_speed: float | None
    molar_mass: float | None
    source: str
    provenance: str
    actual_mass_flow_kg_s: float | None = None


def _checked(state):
    if state.density is None:
        raise ValueError("Actual density required for fluid calculations")
    if not all(math.isfinite(v) and v>0 for v in
               (state.density,state.viscosity,state.sound_speed,state.molar_mass) if v is not None):
        raise ValueError("Nonpositive/nonfinite fluid properties")
    return state


def resolve_fluid(item):
    global _jvm_pid
    if item.multiphase_flow_basis is not None:
        p=item.multiphase_flow_basis
        volume=sum(x.actual_volume_flow_m3_s for x in p.phases)
        mass=sum(x.actual_volume_flow_m3_s*x.density_kg_m3 for x in p.phases)
        return _checked(FluidState(mass/volume,p.effective_viscosity_pa_s,p.effective_sound_speed_m_s,
                                   p.molar_mass_kg_kmol,"supplied",(p.source or "provenance not supplied")+"; actual phase mass/volume balance",mass))
    if item.fluid_properties is not None:
        p=item.fluid_properties
        return _checked(FluidState(p.density_kg_m3,p.viscosity_pa_s,p.sound_speed_m_s,
                                   p.molar_mass_kg_kmol,"supplied",p.source or "provenance not supplied"))
    if item.fluid_type == "multiphase":
        raise ValueError("Supply actual flowing mixture properties/phase-flow basis; equilibrium acoustic average is not qualified")
    if not item.composition or item.eos is None or item.temp_c is None or item.press_bara is None or item.mass_flow_kg_s is None:
        raise ValueError("Supply composition, EOS, actual temperature, pressure and mass flow, or sourced fluid properties")
    # NeqSim is imported lazily in the worker child; never start JVM on module import.
    if _jvm_pid is not None and _jvm_pid != os.getpid():
        raise RuntimeError("Inherited NeqSim JVM state; use fresh worker process")
    with _lock:
        from neqsim.thermo import fluid
        from neqsim.process import ProcessContext
        _jvm_pid=os.getpid()
        system=fluid(item.eos)
        for component, fraction in item.composition.items():
            system.addComponent(component,fraction)
        system.setTemperature(item.temp_c,"C")
        system.setPressure(item.press_bara,"bara")
        system.setTotalFlowRate(item.mass_flow_kg_s,"kg/sec")
        with ProcessContext("ei_screen") as ctx:
            inlet=ctx.stream("line_inlet",system)
            ctx.run()
            thermo=inlet.getFluid()
            thermo.initProperties()
            if thermo.getNumberOfPhases()!=1:
                raise ValueError("EOS predicts multiple phases; declared single phase invalid")
            phase=str(thermo.getPhase(0).getPhaseTypeName()).lower()
            if (item.fluid_type=="gas" and phase!="gas") or (item.fluid_type=="liquid" and phase not in ("oil","aqueous","liquid")):
                raise ValueError("Declared phase disagrees with EOS")
            return _checked(FluidState(float(thermo.getDensity("kg/m3")),
                float(thermo.getViscosity("kg/msec")),float(thermo.getSoundSpeed()),
                1000*float(thermo.getMolarMass()),"neqsim",f"{item.eos} single-phase TP flash"))
