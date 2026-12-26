#!/usr/bin/env python3
"""Stand-alone analytical/reference seeds; no CFDEI imports, third-party libraries,
network, or candidate-calibrated tolerances. Synthetic mathematical verification
only. Review/freeze before implementation; not standards or plant certification."""
from math import pi, sqrt, log10, hypot
import json
import cmath

rows=[]
def record(id, mechanism, title, inputs, expected, derivation, gate, authority="analytic synthetic"):
    rows.append(dict(id=id,mechanism=mechanism,title=title,inputs=inputs,expected=expected,derivation=derivation,proposed_gate=gate,authority=authority))

L=1.; c=360.
record("B-FIP-01","FIP","Uniform open-rigid pressure eigenmodes",{"length_m":L,"sound_speed_m_s":c,"area_m2":.01,"density_kg_m3":1.2}, {"frequencies_hz":[(2*n-1)*c/(4*L) for n in range(1,4)]},"Pressure release at x=0, zero volume velocity at x=L. f_n=(2n-1)c/(4L).","Each mode relative error <=0.5% at refined mesh; final change <=1%; scaled eigen residual <=1e-6; loose tolerance cannot weaken gate.")
record("B-FIP-02","FIP","Uniform two like-ended pressure modes",{"length_m":L,"sound_speed_m_s":c}, {"positive_frequencies_hz":[n*c/(2*L) for n in range(1,4)],"rigid_rigid_zero_modes":1,"open_open_zero_modes":0},"Both pressure-release or both rigid have positive f_n=nc/(2L); all-rigid has one constant pressure null mode.","Classify nullspace; no zero as positive mode. <=0.5% frequency and residual <=1e-6.")
z1=1.; z2=.5; r=(z2-z1)/(z2+z1); t=1+r
record("B-FIP-03","FIP/REC","Lossless area impedance step",{"area_ratio_A2_A1":2,"same_rho_and_c":True,"normalized_Z1":z1,"normalized_Z2":z2},{"pressure_reflection":r,"pressure_transmission":t,"reflected_power_fraction":r*r,"transmitted_power_fraction":t*t*z1/z2,"power_balance":r*r+t*t*z1/z2},"Z=rho*c/A for volume flow; R=(Z2-Z1)/(Z2+Z1), T=1+R; power p_rms^2/Z.","Pressure coefficients abs error <=1e-3; power balance absolute error <=1e-3.")
A=.01; V=.1; Le=.1
record("B-REC-01","REC","Lumped Helmholtz resonator",{"c_m_s":c,"neck_area_m2":A,"cavity_volume_m3":V,"effective_neck_length_m":Le},{"frequency_hz":c/(2*pi)*sqrt(A/(V*Le))},"Ideal lumped acoustics, f=c/(2pi)*sqrt(A/(V*L_eff)); no mean flow/loss.","Lumped implementation <=0.5%; distributed model comparison only if compactness justified.")

# Hollow beam hand formulas with explicit filled-fluid inertia and no extra masses.
E=200e9; do=.1683; t=.00711; di=do-2*t; rho=7850.; rf=1000.; L=6.; F=1000.
A=pi*(do**2-di**2)/4; Ai=pi*di**2/4; I=pi*(do**4-di**4)/64
md=rho*A; mw=md+rf*Ai
beta={"cantilever":1.875104068711961,"simply_supported":pi,"fixed_fixed":4.730040744862704}
def fbeam(B,m,L): return B**2/(2*pi*L**2)*sqrt(E*I/m)
record("B-FIT-01","FIT","Uniform steel tube modal limits",{"E_pa":E,"OD_m":do,"wall_m":t,"solid_density_kg_m3":rho,"length_m":L,"fluid_density_kg_m3":rf},{"area_m2":A,"inertia_m4":I,"dry_kg_m":md,"filled_kg_m":mw,"dry_hz":{b:fbeam(x,md,L) for b,x in beta.items()},"filled_hz":{b:fbeam(x,mw,L) for b,x in beta.items()},"wet_dry_frequency_ratio":sqrt(md/mw)},"Euler-Bernoulli prismatic linear beam. f=beta^2/(2pi L^2)*sqrt(EI/m'); mass ratio changes inertia only.","Mass rel <=1e-6; each f <=0.5%; mesh <=1%; residual <=1e-6.")
record("B-FIT-02","FIT/SBC","Static elastic force controls",{"E_pa":E,"OD_m":do,"ID_m":di,"L_m":L,"force_n":F},{"cantilever_tip_m":F*L**3/(3*E*I),"cantilever_root_moment_nm":F*L,"cantilever_root_stress_pa":F*L*do/(2*I),"ss_midspan_m":F*L**3/(48*E*I),"ss_reaction_each_n":F/2,"ss_midspan_moment_nm":F*L/4},"Tip load cantilever and centre point load simple supports. Nominal stress M*OD/2I.","Displacements/stress <=0.5%; reaction balance normalized <=1e-6.")

m=10.; k=10000.; zeta=.02; fn=sqrt(k/m)/(2*pi); w=2*pi*fn; cd=2*zeta*sqrt(k*m); force=1.
h=1/complex(k-m*w*w,cd*w); Y=1e-5; rel=m*w*w*Y*h
record("B-MECH-01","MECH/FIT","Force and base-motion FRF at resonance",{"mass_kg":m,"stiffness_n_m":k,"damping_ratio":zeta,"force_peak_n":force,"base_displacement_peak_m":Y},{"natural_frequency_hz":fn,"damping_ns_m":cd,"static_displacement_m":force/k,"force_response_peak_m":abs(h*force),"force_phase_deg":cmath.phase(h*force)*180/pi,"relative_base_response_peak_m":abs(rel),"absolute_base_response_peak_m":abs(rel+Y)},"H=(k-m*w^2+i*c*w)^-1; relative base motion z=H*m*w^2*Y, x=z+Y (same phase convention).","Amplitude <=1%; phase abs <=1 deg when nonzero, frequency <=0.5%. Test 0.5/1/2 times resonance.")
record("B-MECH-02","MECH/REC","Two coherent force or volume-flow sources",{"amplitude_each":1,"phase_sets_deg":[[0,0],[0,180]]},{"in_phase_amplitude":2,"opposed_amplitude":0},"Complex amplitude addition; coherent cancellation is phase-dependent.","Absolute tolerance <=1e-9 times sum of magnitudes for zero; no cancellation inference when phase undefined.")
record("B-MECH-03","MECH/RS","Measured order and speed",{"shaft_speed_rpm":1500,"declared_order":2,"mode_hz":50,"illustrative_stall_speed_rpm":3000,"measured_stall_order":.4},{"shaft_excitation_hz":50,"coincident_mode":True,"measured_stall_hz":20},"Frequency=declared order*rpm/60. Stall order is synthetic measured evidence, not a universal correlation.","Frequency arithmetic <=1e-9 relative; missing stall evidence refuses prediction.")

record("B-AIV-01","AIV","Incoherent source-power addition",{"source_pwl_db":[160,160],"unequal_source_pwl_db":[160,150],"same_case_simultaneous":True},{"equal_total_db":10*log10(2*10**16),"unequal_total_db":10*log10(10**16+10**15)},"Sum linear powers, then convert to decibels. Not coherent pressure amplitude addition.","dB absolute error <=1e-6; different case or unknown simultaneity cannot sum.")
record("B-AIV-02","AIV","Declared legacy attenuation arithmetic",{"L_m":20,"ID_mm":200,"source_pwl_db":160},{"attenuation_db":60*20/200,"point_pwl_db":160-60*20/200},"Evaluate audit-described 60 L(m)/ID(mm) arithmetic only; independent formula authority not established.","Arithmetic <=1e-6 dB; do not promote empirical propagation without controlled-source review.","candidate-formula arithmetic regression only")

rho=1000.; c=1000.; L=100.; dv=-1.; p0=100000.; dv2=-.09
record("B-TRANS-01","TRANS","Fast velocity reduction pressure and time",{"rho_kg_m3":rho,"pipe_wave_speed_m_s":c,"L_m":L,"delta_velocity_m_s":dv},{"delta_pressure_pa":-rho*c*dv,"one_way_s":L/c,"round_trip_s":2*L/c},"Linear single-phase Joukowsky and travel time; sign defined at controlled valve.","Pressure <=0.5% for fast event; arrival time <=1 time step and <=1% after refinement. No full network force inference.")
record("B-TRANS-02","TRANS","Audit vapor-crossing falsifier",{"rho_kg_m3":rho,"a_m_s":c,"L_m":L,"delta_velocity_m_s":dv2,"ramp_s":.01,"initial_abs_pa":p0,"illustrative_Pv_abs_pa":20000},{"linear_amplitude_pa":-rho*c*dv2,"linear_reflected_min_pa":p0+rho*c*dv2,"valid_single_phase":False},"Lossless reservoir-reflected diagnostic with symmetric amplitude; 10 kPa minimum falls below illustrative 20 kPa vapor limit.","Exact domain refusal; separately labeled diagnostic only. No clipped pressure or accepted surge load.")
rho=800.; area=.01; U=4.; Q=rho*area*U**2
record("B-SLUG-01","SLUG","Prescribed momentum bend vector",{"rho_kg_m3":rho,"A_m2":area,"U_m_s":U,"e_in":[1,0,0],"e_out":[0,1,0],"DLF":1,"path_between_points_m":10},{"reaction_on_pipe_n":[Q,-Q,0],"magnitude_n":hypot(Q,Q),"arrival_separation_s":10/U},"Fluid momentum flux reaction on pipe = rho*A*U^2*(e_in-e_out); excludes pressure thrust.","Vector rel <=1e-6 (abs normalized for zeros); reverse/rotate consistently; time <=1e-6 s.")

record("B-CAV-01","CAV","Local sub-saturation with downstream recovery",{"P1_abs_pa":1000000,"P2_abs_pa":990000,"Pmin_abs_pa":90000,"Pv_abs_pa":100000,"FL":.9},{"physical_regime":"POSSIBLE_RECOVERY_CAVITATION","review_required":True,"engineering_safe":False},"Known Pmin<Pv and downstream>Pv; physical possibility, not severity probability.","Exact category and review; legacy candidate score may be preserved only as non-governing.", "physical pressure inequality")
record("B-CAV-02","CAV","Downstream sub-saturation",{"P1_abs_pa":200000,"P2_abs_pa":99000,"Pv_abs_pa":100000,"FL":1},{"physical_regime":"POSSIBLE_FLASHING","review_required":True,"engineering_safe":False},"P2<Pv for declared liquid state. No absolute severity inferred.","Exact category and review; never zero-risk disposition.","physical pressure inequality")

E=200e9; do=.02; di=.008; L=.15; rho=7850.; add=.2; A=pi*(do**2-di**2)/4; I=pi*(do**4-di**4)/64; md=rho*A; B=beta["cantilever"]
record("B-TW-01","TW","Uniform annular cantilever without/with added mass",{"E_pa":E,"length_m":L,"OD_m":do,"ID_m":di,"solid_density_kg_m3":rho,"illustrative_uniform_added_mass_kg_m":add},{"dry_hz":B**2/(2*pi*L**2)*sqrt(E*I/md),"added_mass_hz":B**2/(2*pi*L**2)*sqrt(E*I/(md+add)),"frequency_ratio":sqrt(md/(md+add))},"EB mathematical model, rigid root, uniform mass. Not ASME PTC thermowell verification.","Refined f error <=0.5%; residual <=1e-6; ratio <=0.5%; no code pass from beam alone.")
do=.0334; di=.0266; E=200e9; L=.5; rho=7850.; F=100.; mt=1.; I=pi*(do**4-di**4)/64; A=pi*(do**2-di**2)/4
record("B-SBC-01","SBC","Type-1 cantilever, explicit approximate Rayleigh control",{"OD_m":do,"ID_m":di,"E_pa":E,"solid_density_kg_m3":rho,"L_m":L,"tip_mass_kg":mt,"tip_force_n":F},{"root_moment_nm":F*L,"nominal_root_bending_pa":F*L*do/(2*I),"tip_displacement_m":F*L**3/(3*E*I),"rayleigh_approximate_hz":sqrt((3*E*I/L**3)/(mt+33/140*rho*A*L))/(2*pi)},"Static exact EB controls plus Rayleigh assumed shape: effective beam mass 33/140 mbeam; not exact eigenvalue or weld fatigue.","Static <=0.5%; historical approximate frequency arithmetic <=1e-6 relative. Separate exact FEM oracle for generalized model.")

record("B-FAT-01","FATIGUE","Synthetic cumulative damage controls",{"stress_bins":[{"cycles":100000,"allowable_cycles":1000000},{"cycles":50000,"allowable_cycles":2000000}]},{"synthetic_damage":100000/1000000+50000/2000000},"Miner sum with explicitly synthetic allowable cycle counts, not a code curve.","Damage error <=1e-6 relative; invalid/missing curve or stress basis blocks disposition.")
peak=2.; f=10.; w=2*pi*f
record("B-HIST-01","HISTORY","Single sinusoid variable conversions",{"acceleration_peak_m_s2":peak,"f_hz":f},{"accel_rms_m_s2":peak/sqrt(2),"velocity_rms_m_s":peak/(sqrt(2)*w),"displacement_rms_m":peak/(sqrt(2)*w*w)},"Harmonic signal only: a_peak/sqrt(2), division by angular frequency for velocity and its square for displacement.","RMS and integrated PSD <=1% after coherent sampling; no broadband conversion using one frequency.")
record("B-FIT-PSD-01","FIT","Synthetic one-sided PSD transfer integral",{"constant_force_psd_n2_hz":3,"constant_transfer_m_n":2,"band_hz":[10,15]},{"variance_m2":(2**2)*3*(15-10),"rms_m":sqrt((2**2)*3*(15-10))},"Unit test of S_x=|H|^2 S_F and integral over one-sided band; transfer gain abstract, not physical pipe.","Variance <=0.5%, RMS <=0.5%; reject non-Hermitian/non-PSD cross spectra.")
print(json.dumps({"schema":"cfdei-independent-reference-seeds/1","review_status":"PROPOSED_FREEZE_REQUIRED","purpose":"Verification seeds only, not executed against new candidate, not engineering or standards acceptance","seed_count":len(rows),"benchmarks":rows},indent=2,allow_nan=False))
