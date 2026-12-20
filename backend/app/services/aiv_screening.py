"""Source acoustic power; no invented branch attenuation or numerical LOF."""
import math


def sum_sound_power_db(levels: list[float]) -> float:
    if not levels or not all(math.isfinite(x) for x in levels):
        raise ValueError("Finite acoustic source powers required")
    highest = max(levels)
    return highest + 10*math.log10(sum(10**((x-highest)/10) for x in levels))


def compute_ei_aiv(mass_flow_kg_s: float, p1_bara: float, p2_bara: float,
                   temp_c: float, mw_kg_kmol: float, d_over_t: float,
                   branch_type: str | None = None, branch_angle_deg: int | None = None,
                   sonic_at_branch: bool | None = None,
                   attenuation_db: float | None = None,
                   other_node_sources_db: list[float] | None = None):
    values = (mass_flow_kg_s, p1_bara, p2_bara, temp_c, mw_kg_kmol, d_over_t)
    if not all(math.isfinite(v) for v in values) or min(mass_flow_kg_s,p1_bara,p2_bara,mw_kg_kmol) <= 0 or temp_c <= -273.15:
        raise ValueError("Invalid gas-device operating state")
    if p2_bara > p1_bara:
        raise ValueError("Downstream pressure exceeds upstream pressure")
    if p2_bara == p1_bara:
        return None, None, None, "No pressure drop; source equation not applicable."
    # Unknown sonic state: report upper source estimate, not definite sonic flow.
    sonic_correction = 0 if sonic_at_branch is False else 6
    source = (126.1 + 36*math.log10((p1_bara-p2_bara)/p1_bara)
              + 20*math.log10(mass_flow_kg_s) + 12*math.log10((temp_c+273.15)/mw_kg_kmol)
              + sonic_correction)
    if attenuation_db is not None and (not math.isfinite(attenuation_db) or attenuation_db < 0):
        raise ValueError("Attenuation must be a finite nonnegative dB power loss")
    node = sum_sound_power_db([source-(attenuation_db or 0), *(other_node_sources_db or [])])
    uncertainty = (" Sonic state unknown; +6 dB upper estimate." if sonic_at_branch is None else "")
    uncertainty += (" No attenuation credit without a supplied physical path loss." if attenuation_db is None else "")
    # A source-only threshold is not a clearance for an unenumerated network.
    action = ("At/above 155 dB: acoustic discontinuity/weld assessment required." if node >= 155-1e-10
              else "Below 155 dB for supplied sources only; network/weld assessment incomplete.")
    return source, node, None, action + uncertainty
