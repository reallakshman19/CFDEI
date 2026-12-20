"""Plant data importers: CSV/Excel process line lists and 3D Piping XML topology."""
from __future__ import annotations

import io
import math
import xml.etree.ElementTree as ET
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
    if ext in {"xlsx", "xls"}:
        df = pd.read_excel(io.BytesIO(raw_bytes))
    else:
        df = pd.read_csv(io.BytesIO(raw_bytes))

    df.columns = [_norm_col(c) for c in df.columns]
    items: list[LineScreeningInput] = []

    for idx, rec in enumerate(df.to_dict(orient="records"), start=1):
        line_id = str(_pick(rec, ["lineid", "linenumber", "tag", "line"], f"LINE-{idx:03d}")).strip()
        fluid_type = str(_pick(rec, ["fluidtype", "phase", "service"], "gas")).lower().strip()
        if fluid_type not in {"gas", "liquid", "multiphase"}:
            fluid_type = "gas"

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

        support = str(_pick(rec, ["supportclass", "support", "stiffness"], "medium")).lower().strip()
        if support not in {"stiff", "medium", "flexible"}:
            support = "medium"

        eos = str(_pick(rec, ["eos"], "srk")).lower().strip()
        if eos not in {"srk", "pr"}:
            eos = "srk"

        p1 = _pick(rec, ["valvep1bara", "p1bara", "upstreampbara"])
        p2 = _pick(rec, ["valvep2bara", "p2bara", "downstreampbara"])

        items.append(
            LineScreeningInput(
                line_id=line_id,
                fluid_type=fluid_type,
                temp_c=float(_pick(rec, ["tempc", "temperaturec", "tc"], 40.0)),
                press_bara=float(_pick(rec, ["pressbara", "pressurebara", "pbara"], 50.0)),
                mass_flow_kg_s=float(_pick(rec, ["massflowkgs", "flowkgs", "mdotkgs"], 25.0)),
                pipe_id_m=pipe_id_m,
                wall_thickness_m=wt_m,
                support_class=support,
                gvf=float(gvf) if gvf is not None else None,
                dead_leg_length_m=float(dl_len) if dl_len is not None else None,
                dead_leg_id_m=dl_id_m,
                valve_p1_bara=float(p1) if p1 is not None else None,
                valve_p2_bara=float(p2) if p2 is not None else None,
                tw_insertion_length_m=float(tw_len_mm) / 1000.0 if tw_len_mm is not None else None,
                tw_root_od_m=float(tw_root_mm) / 1000.0 if tw_root_mm is not None else None,
                tw_tip_od_m=float(tw_tip_mm) / 1000.0 if tw_tip_mm is not None else None,
                eos=eos,
            )
        )
    if not items:
        raise ValueError("Uploaded line list contained zero valid rows.")
    return items


def parse_piping_topology_xml(raw_bytes: bytes) -> dict:
    root = ET.fromstring(raw_bytes)
    lines_out: list[dict] = []

    for line_el in root.findall(".//Line"):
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
