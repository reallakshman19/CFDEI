"""OpenFOAM execution contracts shared by the Celery task and live benchmark."""
from pathlib import Path
import re
import shutil

FIELD_NAMES = ("U", "p", "k", "omega", "nut")
INTERNAL = re.compile(r"(?m)^\s*internalField\s+[^;]+;")


def solver_command(solver, case_dir, ranks):
    cmd = [solver, "-case", str(case_dir)]
    return ["mpirun", "-np", str(ranks), *cmd, "-parallel"] if ranks > 1 else cmd


def decompose(case_dir, ranks, run):
    if ranks > 1:
        run(["decomposePar", "-force", "-case", str(case_dir)], "log.decomposePar")


def mesh_receipt(output):
    maximum = re.search(r"Mesh non-orthogonality Max:\s*([0-9.eE+-]+)", output)
    cells = re.search(r"(?m)^\s*cells:\s*(\d+)", output)
    volume = re.search(r"Min volume\s*=\s*([0-9.eE+-]+)", output)
    if ("Mesh OK" not in output or re.search(r"Failed\s+[1-9]",output)
            or not maximum or not cells or not volume or float(volume[1].rstrip(".")) <= 0
            or float(maximum[1]) > 65 or int(cells[1]) <= 0):
        raise RuntimeError("checkMesh did not verify positive-volume mesh quality")
    return {"passed":True,"cells":int(cells[1]),"min_volume_m3":float(volume[1].rstrip(".")),
            "max_non_orthogonality_deg":float(maximum[1])}


def run_precursor(case_dir: Path, ranks, run):
    """Use RANS internal fields only; retain transient BCs and time origin."""
    active = [case_dir/"system"/n for n in ("controlDict","fvSchemes","fvSolution")]
    active += [case_dir/"constant"/"turbulenceProperties",case_dir/"0"/"U"]
    originals = {p:p.read_bytes() for p in active}
    try:
        for p in active:
            shutil.copy2(case_dir/"precursor_dicts"/p.name,p)
        decompose(case_dir,ranks,run)
        run(solver_command("simpleFoam",case_dir,ranks),"log.simpleFoam")
        if ranks > 1:
            run(["reconstructPar","-latestTime","-case",str(case_dir)],"log.reconstructPar")
        times = []
        for p in case_dir.iterdir():
            try:
                t = float(p.name)
            except ValueError:
                continue
            if p.is_dir() and t > 0:
                times.append((t,p))
        if not times:
            raise RuntimeError("RANS precursor produced no positive time directory")
        latest = max(times)[1]
        updates = {}
        for field in FIELD_NAMES:
            dst = case_dir/"0"/field
            text = originals[dst].decode() if dst in originals else dst.read_text()
            source = (latest/field).read_text()
            match = INTERNAL.search(source)
            if not match or not INTERNAL.search(text):
                raise ValueError(f"Missing precursor internalField for {field}")
            updates[dst] = INTERNAL.sub(lambda _:match[0],text,count=1)
    finally:
        for path, content in originals.items():
            path.write_bytes(content)
    for path, contents in updates.items():
        path.write_text(contents)
    for _,path in times:
        shutil.rmtree(path)
    for p in case_dir.glob("processor[0-9]*"):
        if p.is_dir():
            shutil.rmtree(p)
    decompose(case_dir,ranks,run)
    return {"precursor_time":latest.name,"fields":list(updates_p.name for updates_p in updates)}


def solver_diagnostics(output):
    """Numerical observations, not engineering convergence or validation."""
    courant = [float(x) for x in re.findall(r"Courant Number mean:\s*[0-9.eE+-]+\s+max:\s*([0-9.eE+-]+)", output)]
    residuals = {}
    for field, initial, final in re.findall(r"Solving for ([^,]+), Initial residual = ([0-9.eE+-]+), Final residual = ([0-9.eE+-]+)", output):
        residuals[field] = {"initial":float(initial),"final":float(final)}
    return {"max_convective_courant":max(courant,default=None),"last_linear_residuals":residuals}
