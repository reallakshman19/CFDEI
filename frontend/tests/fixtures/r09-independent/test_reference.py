"""Replay frozen mathematical seeds against standalone R09 reference, never candidate."""
from pathlib import Path
import json,math,cmath
import numpy as np
import scipy
from dynamic_reference import *
PACK=json.loads(Path(__file__).with_name("frozen_reference_expectations.json").read_text())
seeds={x["id"]:x for x in PACK["benchmarks"]}
res=[]
def cx(pair):return complex(*pair)
def carr(rows):return np.array([cx(x) for x in rows])
def cmat(rows):return np.array([[cx(x) for x in row] for row in rows])
def enc(z):
    if np.isscalar(z):
        return [float(np.real(z)),float(np.imag(z))] if np.iscomplexobj(z) else float(z)
    return [enc(x) for x in z]
def near(a,b,rtol=1e-9,atol=1e-12):
    np.testing.assert_allclose(a,b,rtol=rtol,atol=atol)
def expect_error(cb,label):
    try:cb()
    except ValueError as e:return str(e)
    else:raise AssertionError(label+" unexpectedly accepted")
def phase(z):return float(np.angle(z,deg=True))

b=seeds["B-MECH-01"];e=b["analytic"]
m,k,zeta=b["mass_kg"],b["stiffness_N_m"],b["zeta"]
w0=math.sqrt(k/m);cc=2*zeta*m*w0
near(w0/(2*math.pi),e["fn_hz"]);near(cc,e["damping_Ns_m"]);near(b["force_peak_N"]/k,e["static_m"])
M,K,C=np.array([[m]]),np.array([[k]]),np.array([[cc]])
fr=[]
for ratio,den in zip(b["freq_ratios"],e["den_normalized_complex"]):
    w=w0*ratio
    force=harmonic(M,K,C,w,[b["force_peak_N"]])
    base=base_harmonic(M,K,C,w,[0],[1],b["base_peak_m"])
    den=cx(den);ef=b["force_peak_N"]/k/den;ez=b["base_peak_m"]*ratio**2/den;ex=ez+b["base_peak_m"]
    near(force["x"][0],ef);near(base["relative"]["x"][0],ez);near(base["absolute_x"][0],ex)
    near(base["absolute_force_residual_N"],[0],atol=1e-10);assert force["relative_dynamic_residual"]<1e-9
    fr.append({"frequency_ratio":ratio,"frequency_hz":w/(2*math.pi),"force_response_m":enc(force["x"][0]),"force_amplitude_m":abs(force["x"][0]),"force_phase_deg":phase(force["x"][0]),"relative_base_m":enc(base["relative"]["x"][0]),"absolute_base_m":enc(base["absolute_x"][0]),"absolute_base_amplitude_m":abs(base["absolute_x"][0])})
near(cx(fr[1]["force_response_m"]),cx(e["resonant_force_response_m"]));near(cx(fr[1]["relative_base_m"]),cx(e["resonant_relative_base_m"]));near(fr[1]["absolute_base_amplitude_m"],e["resonant_absolute_base_peak_m"]);near(fr[1]["force_phase_deg"],e["resonant_force_phase_deg"])
res.append({"id":b["id"],"fn_hz":w0/(2*math.pi),"frequency_cases":fr,"status":"PASS"})
b=seeds["B-MECH-02"];e=b["analytic"];coh=[sum_coherent_peak(b["amplitudes"],p) for p in b["phase_cases_deg"]]
near(coh,carr([e["in_phase_complex"],e["opposed_complex"],e["quadrature_complex"]]),atol=1e-12)
unknown=expect_error(lambda:sum_coherent_peak([1,1],None),"undefined phases")
res.append({"id":b["id"],"coherent_sums":enc(coh),"unknown_phase_refused":unknown,"status":"PASS"})
b=seeds["B-FIT-PSD-01"];e=b["analytic"]
f=np.linspace(*b["band_Hz"],101);gain=np.array([[b["transfer_m_per_N"]]]);s=np.array([[b["force_psd_N2_per_Hz"]]])
q=integrate_covariance(f,[gain]*len(f),[s]*len(f))
near(q["variance"][0],e["variance_m2"]);near(q["rms"][0],e["rms_m"])
res.append({"id":b["id"],"variance_m2":float(q["variance"][0]),"rms_m":float(q["rms"][0]),"status":"PASS"})
b=seeds["R09-2DOF-01"];e=b["analytic"];M=np.array(b["M"]);K=np.array(b["K"]);C=np.array(b["C"]);w=b["omega_rad_s"]
F=carr(b["force_peak_phasors_N"]);Fstatic=np.array(b["static_force_N"])
xstat,st_res=static_response(K,Fstatic);near(xstat,e["static_displacement_m"]);near(st_res,[0,0])
gstat=ground_support_load(b["ground_springs_N_m"],b["ground_dampers_Ns_m"],0,xstat);near(gstat,e["static_ground_load_N"]);near(sum(gstat),sum(Fstatic))
coupling=b["coupling_spring_N_m"]*(xstat[0]-xstat[1]);near(coupling,e["static_coupling_load_N"])
r=harmonic(M,K,C,w,F);xref=carr(e["dynamic_X_numerators"])/cx(e["dynamic_det_complex"])
near(r["x"],xref);near(r["a"],-w*w*xref);near(r["v"],1j*w*xref)
H,D=transfer(M,K,C,w);near(np.linalg.det(D),cx(e["dynamic_det_complex"]));assert r["relative_dynamic_residual"]<1e-9
g=ground_support_load(b["ground_springs_N_m"],b["ground_dampers_Ns_m"],w,r["x"])
coupled=(b["coupling_spring_N_m"]+1j*w*b["coupling_damper_Ns_m"])*(r["x"][0]-r["x"][1])
# Independent ground + coupling force balance at each DOF. Internal coupling pair cancels exactly.
gfull=g+np.array([coupled,-coupled])
near(gfull+M@r["a"],F);near(sum(g)+sum(M@r["a"]),sum(F))
fn,phi=natural_modes(M,K);lam=np.array([900-math.sqrt(330000),900+math.sqrt(330000)])/12
near(fn,np.sqrt(lam)/(2*math.pi));near(phi.T@M@phi,np.eye(2))
res.append({"id":b["id"],"static_x_m":enc(xstat),"static_ground_load_N":enc(gstat),"static_support_reaction_on_structure_N":enc(-gstat),"force_x_peak_m":enc(r["x"]),"force_x_amplitude_m":enc(abs(r["x"])),"force_x_phase_deg":enc(np.angle(r["x"],deg=True)),"ground_load_phasor_N":enc(g),"support_on_structure_phasor_N":enc(-g),"coupling_action_on_dof2_N":enc(coupled),"mass_acceleration_phasor_N":enc(M@r["a"]),"relative_residual":r["relative_dynamic_residual"],"natural_frequencies_hz":enc(fn),"status":"PASS"})
x=seeds["R09-2DOF-02"];e=x["analytic"];Y=cx(x["base_peak_m"])
out=base_harmonic(M,K,C,w,[0,0],x["influence"],Y)
zref=carr(e["relative_Z_numerators"])/cx(e["dynamic_det_complex"])
near(out["relative"]["force"],carr(e["relative_RHS_N"]));near(out["relative"]["x"],zref);near(out["absolute_x"],zref+Y*np.array(x["influence"]));near(out["base_acceleration"],[cx(e["base_acceleration_m_s2"])]*2)
near(out["absolute_force_residual_N"],[0,0],atol=1e-11)
gbase=ground_support_load(b["ground_springs_N_m"],b["ground_dampers_Ns_m"],w,out["relative"]["x"])
near(sum(gbase)+sum(M@out["absolute_a"]),0,atol=1e-12)
res.append({"id":x["id"],"relative_x_peak_m":enc(out["relative"]["x"]),"absolute_x_peak_m":enc(out["absolute_x"]),"base_acceleration_m_s2":enc(out["base_acceleration"]),"ground_load_phasor_N":enc(gbase),"signed_balance_N":enc(out["absolute_force_residual_N"]),"status":"PASS"})
b2=seeds["R09-PSD-02"];e=b2["analytic"];Sf=cmat(b2["S_F_complex_N2_per_Hz"])
near(H,cmat(b2["H_inverse_numerator_complex"])/cx(b2["dynamic_det_complex"]))
outcov=covariance_transfer(H,Sf);near(outcov,cmat(e["S_X_numerators_m2_per_Hz"])/e["output_den_abs2"]);near(coherence_squared(Sf,0,1),e["input_cross_coherence_squared"])
# Direct complex covariance phase is preserved, not real/absolute-value only.
assert outcov[0,1].imag>0 and outcov[1,0].imag<0
near(outcov,outcov.conj().T);assert np.min(np.linalg.eigvalsh(outcov))>0
res.append({"id":b2["id"],"cross_source_psd_N2_per_Hz":enc(Sf),"response_psd_m2_per_Hz":enc(outcov),"input_coherence_squared":coherence_squared(Sf,0,1),"output_coherence_squared":coherence_squared(outcov,0,1),"status":"PASS"})
b3=seeds["R09-PSD-03"];e=b3["analytic"];g=cmat(b3["H"])
cases=[np.ones((2,2)),np.array([[1,-1],[-1,1]]),np.eye(2)]
outden=[covariance_transfer(g,s)[0,0].real for s in cases]
near(outden,[e["in_phase_variance_density"],e["opposed_variance_density"],e["incoherent_variance_density"]])
bad={}
for name,s in [
 ("non_Hermitian",[[1,1j],[1j,1]]),("indefinite",[[1,2],[2,1]]),("negative_auto",[[-1,0],[0,1]]),("nonfinite",[[1,float("nan")],[float("nan"),1]]),("missing_phase_covariance",None),("dimension_mismatch",[[1]])]:
    bad[name]=expect_error(lambda s=s:covariance_transfer(g,s),name)
bad["frequency_order"]=expect_error(lambda:integrate_covariance([1,1],[g,g],[cases[0],cases[0]]),"nonincreasing f")
bad["frequency_negative"]=expect_error(lambda:integrate_covariance([-1,1],[g,g],[cases[0],cases[0]]),"negative f")
bad["sample_mismatch"]=expect_error(lambda:integrate_covariance([1,2],[g],[cases[0],cases[0]]),"unaligned samples")
bad["negative_damping"]=expect_error(lambda:harmonic(np.eye(2),np.eye(2),-np.eye(2),1,[1,1]),"negative damping")
bad["singular_stiffness"]=expect_error(lambda:harmonic(np.eye(2),np.array([[1,-1],[-1,1]]),np.eye(2),1,[1,1]),"singular stiffness")
bad["undamped_resonance"]=expect_error(lambda:harmonic([[1]],[[1]],[[0]],1,[1]),"undamped resonant singular dynamic stiffness")
res.append({"id":b3["id"],"density_cases":enc(outden),"invalid_inputs_refused":bad,"status":"PASS"})
# Frozen 2DOF exact harmonic (computed by analytic Cramer's rule, not using candidate
# or the reference integrator). Compare independently integrated time histories.
btime=seeds["R09-TIME-01"];et=btime["analytic"];period=2*math.pi/w;x0=xref.real;v0=-w*xref.imag
hist=[];prev=float("inf")
for n in btime["steps_per_period"]:
    t=np.linspace(0,btime["periods"]*period,btime["periods"]*n+1)
    exact=np.real(np.exp(1j*w*t[:,None])*xref[None,:])
    vexact=np.real(1j*w*np.exp(1j*w*t[:,None])*xref[None,:])
    aexact=np.real(-w*w*np.exp(1j*w*t[:,None])*xref[None,:])
    time=time_rk4(M,K,C,w,F,x0,v0,t)
    err=np.max(abs(time["x"]-exact))/np.max(abs(xref))
    ve=np.max(abs(time["v"]-vexact))/np.max(w*abs(xref))
    ae=np.max(abs(time["a"]-aexact))/np.max(w*w*abs(xref))
    force=np.real(np.exp(1j*w*t[:,None])*F[None,:])
    force_res=time["a"]@M.T+time["v"]@C.T+time["x"]@K.T-force;assert np.max(abs(force_res))<1e-10
    assert err<prev;prev=err
    hist.append({"steps_per_period":n,"dt_s":period/n,"normalized_max_displacement_error":float(err),"normalized_max_velocity_error":float(ve),"normalized_max_acceleration_error":float(ae),"max_force_equilibrium_residual_N":float(np.max(abs(force_res)))})
assert hist[-1]["normalized_max_displacement_error"]<et["max_normalized_displacement_error_finest"]
dp=time_dop853(M,K,C,w,F,x0,v0,t);near(dp["x"],exact,rtol=1e-7,atol=1e-9);near(dp["v"],vexact,rtol=1e-7,atol=1e-8);near(dp["a"],aexact,rtol=1e-7,atol=1e-8)
res.append({"id":btime["id"],"initial_x_m":enc(x0),"initial_v_m_s":enc(v0),"rk4_refinement":hist,"high_order_solver_max_abs_x_error_m":float(np.max(abs(dp["x"]-exact))),"status":"PASS"})
print(json.dumps({"schema":"CFDEI-R09-independent-oracle-results/1","status":"SYNTHETIC_ORACLE_VERIFICATION_ONLY","passed":len(res),"numpy":np.__version__,"scipy":scipy.__version__,"results":res,"engineeringQualified":False},indent=2))
