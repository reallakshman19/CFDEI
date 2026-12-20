"""Bounded STL grammar and triangle validation; not a mesh-quality certificate."""
import math
import struct

from app.config import settings


def inspect_stl_bytes(raw: bytes, *, collect=None) -> dict:
    if not raw or len(raw) > settings.max_upload_bytes:
        raise ValueError("STL byte quota or empty input")
    bmin = [math.inf] * 3
    bmax = [-math.inf] * 3
    count = 0
    solids = []

    def triangle(vertices, region):
        nonlocal count
        count += 1
        if count > settings.max_stl_triangles:
            raise ValueError("STL triangle quota exceeded")
        if any(not math.isfinite(v) for point in vertices for v in point):
            raise ValueError("Non-finite STL coordinate")
        a, b, c = vertices
        u = [b[i] - a[i] for i in range(3)]
        v = [c[i] - a[i] for i in range(3)]
        cross = [u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]]
        if not all(math.isfinite(x) for x in cross) or not any(cross):
            raise ValueError("Degenerate or overflowing STL triangle")
        for point in vertices:
            for i, x in enumerate(point):
                bmin[i] = min(bmin[i], x)
                bmax[i] = max(bmax[i], x)
        if collect is not None:
            collect(region, vertices)

    n = struct.unpack_from("<I", raw, 80)[0] if len(raw) >= 84 else 0
    if n and len(raw) == 84 + 50*n:
        if n > settings.max_stl_triangles:
            raise ValueError("STL triangle quota exceeded")
        for i in range(n):
            vals = struct.unpack_from("<12f", raw, 84 + 50*i)
            if not all(math.isfinite(v) for v in vals):
                raise ValueError("Non-finite binary STL field")
            triangle([vals[3:6], vals[6:9], vals[9:12]], "spool_wall")
        fmt = "binary"
        solids = ["spool_wall"]
    else:
        fmt = "ascii"
        lines = iter(line.strip() for line in raw.decode("ascii").splitlines() if line.strip())

        def take(prefix, nwords=None):
            parts = next(lines, "").split()
            if parts[:len(prefix)] != prefix or (nwords is not None and len(parts) != nwords):
                raise ValueError("Malformed ASCII STL facet")
            return parts

        for line in lines:
            parts = line.split(maxsplit=1)
            if parts[0] != "solid":
                raise ValueError("Expected ASCII STL solid")
            name = parts[1] if len(parts) > 1 else ""
            region = name or "spool_wall"
            if region in solids:
                raise ValueError("Duplicate STL solid name")
            solids.append(region)
            for facet in lines:
                if facet.split()[0] == "endsolid":
                    ending = facet.split(maxsplit=1)
                    if len(ending) > 1 and ending[1] != name:
                        raise ValueError("Mismatched STL solid name")
                    break
                normal = facet.split()
                if normal[:2] != ["facet", "normal"] or len(normal) != 5 or not all(math.isfinite(float(x)) for x in normal[2:]):
                    raise ValueError("Malformed STL facet normal")
                take(["outer", "loop"], 2)
                triangle([tuple(float(x) for x in take(["vertex"], 4)[1:]) for _ in range(3)], region)
                take(["endloop"], 1)
                take(["endfacet"], 1)
            else:
                raise ValueError("Unterminated STL solid")
    if not count:
        raise ValueError("STL has no valid triangles")
    return {"format": fmt, "triangles": count, "bbox_min": bmin, "bbox_max": bmax,
            "centroid": [a/2+b/2 for a, b in zip(bmin, bmax)], "solids": solids}
