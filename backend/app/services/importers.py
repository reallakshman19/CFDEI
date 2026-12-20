"""Plant data importers: CSV/Excel process line lists and 3D Piping XML topology."""
from __future__ import annotations

import io
import json
import math
import defusedxml.ElementTree as ET
from zipfile import ZipFile
from app.config import settings
from typing import Any

import pandas as pd

from app.schemas import BendPatchSpec, LineScreeningInput


def _norm_col(name: str) -> str:
    return "".join(ch for ch in str(name).lower().strip() if ch.isalnum())


def _pick(row: dict[str, Any], aliases: list[str], default: Any = None) -> Any:
    for a in aliases:
        if a in row and pd.notna(row[a]) and str(row[a]).strip() != "":
            return row[a]
    return default


def parse_line_list_file(filename: str, raw_bytes: bytes) -> list[LineScreeningInput]:
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else "csv"
    if len(raw_bytes) > settings.max_upload_bytes:
        raise ValueError("File exceeds byte quota")
    limit = settings.max_screening_rows
    if ext == "xlsx":
        with ZipFile(io.BytesIO(raw_bytes)) as archive:
            infos = archive.infolist()
            if len(infos) > 2048 or sum(i.file_size for i in infos) > settings.max_upload_bytes * 4:
                raise ValueError("Workbook expansion exceeds quota")
        df = pd.read_excel(io.BytesIO(raw_bytes), nrows=limit + 1)
    elif ext == "csv":
        df = pd.read_csv(io.BytesIO(raw_bytes), nrows=limit + 1)
    else:
        raise ValueError("Only CSV and XLSX are supported")
    if len(df) > limit or len(df.columns) > 128:
        raise ValueError("Line list exceeds configured row/column quota")

    df.columns = [_norm_col(c) for c in df.columns]
    if len(set(df.columns)) != len(df.columns):
        raise ValueError("Ambiguous duplicate normalized column names")
    items: list[LineScreeningInput] = []

    for idx, rec in enumerate(df.to_dict(orient="records"), start=1):
        line_id_raw = _pick(rec, ["lineid", "linenumber", "tag", "line"])
        if line_id_raw is None:
            raise ValueError(f"Row {idx}: missing line identifier")
        line_id = str(line_id_raw).strip()
        fluid_type = _pick(rec, ["fluidtype", "phase", "service"])
        fluid_type = str(fluid_type).lower().strip() if fluid_type is not None else None

        pipe_id_m = _pick(rec, ["pipeidm", "idm", "internaldiameterm"])
        if pipe_id_m is None:
            pipe_id_mm = _pick(rec, ["pipeidmm", "idmm", "internaldiametermm"])
            if pipe_id_mm is None:
                raise ValueError(f"Row {idx} ({line_id}): missing Pipe_ID_m / Pipe_ID_mm column")
            pipe_id_m = float(pipe_id_mm) / 1000.0
        else:
            pipe_id_m = float(pipe_id_m)

        wt_m = _pick(rec, ["wallthicknessm", "wtm", "thicknessm"])
        if wt_m is None:
            wt_mm = _pick(rec, ["wallthicknessmm", "wtmm", "thicknessmm"])
            if wt_mm is None:
                raise ValueError(f"Row {idx} ({line_id}): missing Wall_Thickness_m / Wall_Thickness_mm")
            wt_m = float(wt_mm) / 1000.0
        else:
            wt_m = float(wt_m)

        dl_len = _pick(rec, ["deadleglengthm", "deadleglm", "stublengthm"])
        dl_id_m = _pick(rec, ["deadlegidm", "stubidm"])
        if dl_id_m is None:
            dl_id_mm = _pick(rec, ["deadlegidmm", "stubidmm"])
            dl_id_m = float(dl_id_mm) / 1000.0 if dl_id_mm is not None else None
        else:
            dl_id_m = float(dl_id_m)

        tw_len_mm = _pick(rec, ["twlengthmm", "twinsertionlengthmm"])
        tw_root_mm = _pick(rec, ["twrootodmm"])
        tw_tip_mm = _pick(rec, ["twtipodmm"])
        gvf = _pick(rec, ["gvf", "gasvoidfraction"])

        def optional(aliases):
            v = _pick(rec, aliases)
            return float(v) if v is not None else None

        support = _pick(rec, ["supportclass","support","stiffness"])
        if support is not None:
            support = str(support).lower().strip().replace("-", "_").replace(" ", "_")
        eos = _pick(rec, ["eos"])
        composition = _pick(rec, ["compositionjson", "composition"])
        phase_basis = _pick(rec, ["multiphaseflowbasisjson"])
        prop_values = {
            "density_kg_m3": optional(["densitykgm3"]),
            "viscosity_pa_s": optional(["viscositypas"]),
            "sound_speed_m_s": optional(["soundspeedms"]),
            "molar_mass_kg_kmol": optional(["molarmasskgkmol"]),
            "source": _pick(rec, ["fluidpropertysource"]),
        }
        supplied = prop_values if any(v is not None for v in prop_values.values()) else None
        sonic = _pick(rec, ["sonicatbranch"])
        if sonic is not None:
            if str(sonic).strip().lower() not in {"true","false","1","0"}:
                raise ValueError(f"Row {idx}: invalid sonic flag")
            sonic = str(sonic).strip().lower() in {"true","1"}
        fn_hz=optional(["fitnaturalfrequencyhz","naturalfrequencyhz","fn_hz","fnhz"])
        fn_rpm=optional(["fitnaturalfrequencyrpm","naturalfrequencyrpm","fnrpm"])
        if fn_hz is not None and fn_rpm is not None and not math.isclose(fn_hz,fn_rpm/60,rel_tol=1e-6):
            raise ValueError(f"Row {idx}: natural frequency Hz and rpm conflict")
        if fn_hz is None and fn_rpm is not None:fn_hz=fn_rpm/60
        flow_basis=_pick(rec,["fitflowbasis","flowbasis"])
        flow_basis=str(flow_basis).lower().strip().replace(" ","_") if flow_basis is not None else None
        bore_mm=optional(["twboreidmm"])
        fillet_mm=optional(["twfilletradiusmm"])
        step_mm=optional(["twsteplengthmm"])
        def mm_to_m(v):
            return float(v)/1000 if v is not None else None
        items.append(LineScreeningInput(
            line_id=line_id,fluid_type=fluid_type,
            composition=json.loads(str(composition)) if composition is not None else None,
            fluid_properties=supplied,
            multiphase_flow_basis=json.loads(str(phase_basis)) if phase_basis is not None else None,
            temp_c=optional(["tempc","temperaturec","tc"]),
            press_bara=optional(["pressbara","pressurebara","pbara"]),
            mass_flow_kg_s=optional(["massflowkgs","flowkgs","mdotkgs"]),
            fit_velocity_m_s=optional(["fitvelocityms","velocityms","fluidvelocityms"]),
            fit_natural_frequency_hz=fn_hz,fit_flow_basis=flow_basis,
            pipe_id_m=pipe_id_m,wall_thickness_m=wt_m,support_class=support,
            span_length_m=optional(["spanlengthm","spanm"]),
            gvf=float(gvf) if gvf is not None else None,
            dead_leg_length_m=float(dl_len) if dl_len is not None else None,dead_leg_id_m=dl_id_m,
            valve_p1_bara=optional(["valvep1bara","p1bara","upstreampbara"]),
            valve_p2_bara=optional(["valvep2bara","p2bara","downstreampbara"]),
            sonic_at_branch=sonic,
            aiv_attenuation_db=optional(["aivattenuationdb"]),
            branch_angle_deg=optional(["branchangledeg"]),
            downstream_branch_type=_pick(rec, ["downstreambranchtype"]),
            tw_insertion_length_m=mm_to_m(tw_len_mm),tw_root_od_m=mm_to_m(tw_root_mm),
            tw_tip_od_m=mm_to_m(tw_tip_mm),tw_bore_id_m=mm_to_m(bore_mm),
            tw_fillet_radius_m=mm_to_m(fillet_mm),tw_step_length_m=mm_to_m(step_mm),
            tw_youngs_modulus_pa=optional(["twyoungsmoduluspa"]),
            tw_solid_density_kg_m3=optional(["twsoliddensitykgm3"]),
            tw_sensor_density_kg_m3=optional(["twsensordensitykgm3"]),
            tw_damping_ratio=optional(["twdampingratio"]),
            tw_mounting=_pick(rec, ["twmounting"]),
            eos=str(eos).lower().strip() if eos is not None else None,
        ))
    if not items:
        raise ValueError("Uploaded line list contained zero valid rows.")
    return items


def parse_piping_topology_xml(raw_bytes: bytes) -> dict:
    if len(raw_bytes) > settings.max_upload_bytes:
        raise ValueError("XML exceeds byte quota")
    root = ET.fromstring(raw_bytes, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    if sum(1 for _ in root.iter()) > settings.max_screening_rows * 100:
        raise ValueError("Topology exceeds element quota")
    lines_out: list[dict] = []

    line_elements = root.findall(".//Line")
    if len(line_elements) > settings.max_screening_rows:
        raise ValueError("Topology exceeds line quota")
    for line_el in line_elements:
        line_id = line_el.attrib.get("id", "UNKNOWN_LINE")
        pipe_id_m = float(line_el.attrib.get("pipe_id_m", 0.3048))
        bends: list[dict] = []
        bend_radius_d = 1.5
        rz_deg = 0.0

        for idx, elb in enumerate(line_el.findall("./Elbow"), start=1):
            bend_id = elb.attrib.get("id", f"ELB_{idx:02d}")
            patch_name = elb.attrib.get("patch_name", f"elbow_{idx:02d}_wall")
            node_id = int(elb.attrib.get("node_id", 1000 + idx * 10))
            if idx == 1:
                bend_radius_d = float(elb.attrib.get("bend_radius_d", 1.5))

            cor_el = elb.find("./CenterOfRotation")
            cof_r = (
                float(cor_el.attrib.get("x", 0.0)),
                float(cor_el.attrib.get("y", 0.0)),
                float(cor_el.attrib.get("z", 0.0)),
            ) if cor_el is not None else (0.0, 0.0, 0.0)

            inlet_el = elb.find("./InletTangent")
            if idx == 1 and inlet_el is not None:
                tx = float(inlet_el.attrib.get("x", 1.0))
                ty = float(inlet_el.attrib.get("y", 0.0))
                rz_deg = round(math.degrees(math.atan2(ty, tx)), 2)

            bends.append(
                BendPatchSpec(
                    bend_id=bend_id,
                    patch_name=patch_name,
                    node_id=node_id,
                    cof_r=cof_r,
                ).model_dump()
            )

        if not math.isfinite(pipe_id_m) or pipe_id_m <= 0 or not math.isfinite(bend_radius_d) or bend_radius_d <= 0:
            raise ValueError("Invalid topology dimensions")
        lines_out.append(
            {
                "line_id": line_id,
                "pipe_id_m": pipe_id_m,
                "bend_radius_d": bend_radius_d,
                "plant_rotation_deg": {"rx_deg": 0.0, "ry_deg": 0.0, "rz_deg": rz_deg},
                "bends": bends,
            }
        )

    if not lines_out:
        raise ValueError("No <Line> elements found in uploaded piping XML.")
    return {"project": root.attrib.get("project", "Unnamed"), "lines": lines_out}
