"""Independent continuum and exact discrete sine-spectrum reference. No CFDEI imports.
Run BEFORE implementing/replaying the bounded scale diagnostic, not to tune tolerances."""
import math,json
L=20.; E=200e9; D=.1683; t=.00711; rho=7850.; fluid=998.
b=D-2*t; I=math.pi*(D**4-b**4)/64; A=math.pi*(D**2-b**2)/4
mu=rho*A+fluid*math.pi*b*b/4
base={"physicalSpanLengthM":L,"odM":D,"wallM":t,"youngPa":E,"metalDensityKgM3":rho,"fluidDensityKgM3":fluid,"physicalSpanCount":1,"boundary":"simply-supported ends, constant uniform EB one-plane; no shear, prestress, damping, fittings or supports beyond endpoints"}
tiers=[]
for n in (1000,5000,10000):
    h=L/(n+1)
    continuum=[j*j*math.pi/(2*L**2)*math.sqrt(E*I/mu) for j in (1,2,3)]
    discrete=[math.sqrt(E*I/mu)/(2*math.pi)*4*math.sin(j*math.pi/(2*(n+1)))**2/h**2 for j in (1,2,3)]
    tiers.append({"freeDof":n,"analysisNodes":n+2,"intervals":n+1,"meshStepM":h,"continuumFrequencyHz":continuum,"discreteFrequencyHz":discrete})
print(json.dumps({"schema":"CFDEI-R23-independent-scale-reference/1","scope":"Synthetic uniform pinned straight span only; not industrial branched system, no authored joints inferred","base":base,"independentSection":{"inertiaM4":I,"steelAreaM2":A,"massKgM":mu,"exactTotalMassKg":mu*L},"tiers":tiers,"predeclaredAcceptance":{"relativeDiscreteFrequency":1e-8,"relativeContinuumFrequency":1e-5,"relativeMass":1e-12,"relativeLaplacianResidual":5e-6,"massOrthogonality":1e-9,"maxExplicitTypedArrayBytes":1048576,"maxTierWallTimeMs":5000,"processPeakRssBytes":536870912},"actualAuthoringLimits":{"maxAuthoredJoints":1000,"expectedAttempted":[1000,5000,10000],"expected5000And10000":"REFUSED_NO_TRUNCATION"}},indent=2))
