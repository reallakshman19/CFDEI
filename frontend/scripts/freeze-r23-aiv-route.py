"""Independent explicit comb geometry path-count oracle, no CFDEI imports.
Freeze before implementing sparse traversal. All coordinates in m.
"""
import json
def reference(n):
    b=n//2; end=b-1; pts=[end-1,end]
    def row(i,j):
        reachable=i<=j
        active=(i%10!=0 and i<b-2)
        return dict(sourceId=f"L{i}",pointId=f"T{j}",active=active,
                    routeLengthM=(3+2*(j-i)) if reachable and active else None,
                    signedDeltaM=[2*(j-i),-3 if i%2==0 else 3,0] if reachable and active else None)
    active=sum(i%10!=0 and i<b-2 for i in range(b))
    return dict(nodes=n,edges=n-1,branches=b,sources=b,active=active,inactive=b-active,
                points=[f"T{j}" for j in pts],
                controls=[row(i,j) for i in [1,2,10,b-3,b-2,b-1] for j in pts],
                activeRoutes=active*len(pts),expectedRouteState="REVIEWED_UNIQUE_ROUTES_ONLY")
print(json.dumps({"schema":"independent-r23-aiv-comb-reference/1","basis":"Exact 2 m trunk intervals, 3 m signed alternate Y branch legs; all edge directions toward downstream trunk. Active leaf indices except multiples of ten and final two branches. No pressure/acoustic propagation.","tiers":[reference(n) for n in [1000,5000,10000]],"gates":{"relativeLengthTolerance":1e-12,"maxTypedArrayBytes":2500000,"maxTierWallTimeMs":5000,"refuse":["unknown source","unreviewed source","unknown direction","ambiguous alternate path","cycle","case mismatch","disconnected active source","inconsistent length"]}},indent=2))
