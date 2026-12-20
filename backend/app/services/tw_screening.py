"""ASME PTC 19.3 TW-2016 frequency-only screening; not a full strength qualification."""
import math


def strouhal_number(re: float) -> float:
    if not math.isfinite(re) or not 22 <= re < 5e7:
        raise ValueError("Re outside wake-frequency correlation domain")
    if re < 1300:
        return .22*(1-22/re)
    if re < 5e5:
        x = math.log10(re/1300)
        return .213-.0248*x*x+.0095*x**3
    return .22


def frequency_limit(n_sc: float, reynolds: float) -> float:
    return .8 if n_sc > 2.5 and reynolds < 1e5 else .4


def _step_factor(root, tip, bore, length, step_length):
    # Two specified nominal shank sizes; no interpolation between correlations.
    if not math.isclose(bore, .0066, abs_tol=1e-6):
        raise ValueError("Step-shank bore outside correlation")
    if math.isclose(tip, .0127, abs_tol=1e-6):
        c = (1.407,-.839,-.022,1.022,-2.228,1.594,1.313,.362,8.299,-5.376)
    elif math.isclose(tip, .0222, abs_tol=1e-6):
        c = (1.410,-.949,-.091,1.132,-1.714,.865,.861,1.000,9.275,-7.466)
    else:
        raise ValueError("Step-shank tip outside correlation")
    r, s = root/tip, step_length/length
    y1 = (c[0]*r+c[1])*s+c[2]*r+c[3]
    y2 = (c[4]*r+c[5])*s+c[6]*r+c[7]
    beta = c[8]*r+c[9]
    if min(y1,y2,beta) <= 0:
        raise ValueError("Step-shank correlation outside domain")
    return (y1**(-beta)+y2**(-beta))**(-1/beta)


def screen_thermowell_ptc193(length_m, root_od_m, tip_od_m, bore_id_m,
        fluid_density_kg_m3, velocity_m_s, fluid_viscosity_pa_s=1.8e-5,
        youngs_modulus_pa=1.93e11, solid_density_kg_m3=8000.,
        sensor_density_kg_m3=2707.1, fillet_radius_m=0., damping_ratio=.0005,
        step_length_m=None, mounting="semi_infinite"):
    L,A,B,d,rho,V,mu,E,rhom,rhos,b,z = (length_m,root_od_m,tip_od_m,bore_id_m,
        fluid_density_kg_m3,velocity_m_s,fluid_viscosity_pa_s,youngs_modulus_pa,
        solid_density_kg_m3,sensor_density_kg_m3,fillet_radius_m,damping_ratio)
    if not all(math.isfinite(v) for v in (L,A,B,d,rho,V,mu,E,rhom,rhos,b,z)) or not (
        0 < d < B <= A and L>0 and V>=0 and min(rho,mu,E,rhom,z)>0 and rhos>=0 and b>=0):
        raise ValueError("Invalid thermowell geometry, material or fluid state")
    if step_length_m is not None and not (math.isfinite(step_length_m) and 0<step_length_m<L):
        raise ValueError("Invalid reduced shank length")
    Da = A if step_length_m is not None else (A+B)/2
    I = math.pi/64*(Da**4-d**4)
    mass = rhom*math.pi/4*(Da**2-d**2)
    fa = 1.875**2/(2*math.pi*L**2)*math.sqrt(E*I/mass)
    q=1-B/A
    hf = (.99*(1+q+q*q)/(1+1.1*(Da/L)**(3*(1-.8*d/Da)))
          if step_length_m is None else _step_factor(A,B,d,L,step_length_m))
    haf=1-rho/(2*rhom)
    has=1-rhos/(2*rhom*((Da/d)**2-1))
    if mounting=="threaded":
        hc=1-.9*A/L
    elif mounting=="semi_infinite":
        hc=1-.61*A/L*(1+1.5*b/A)**2
    else:
        raise ValueError("Unsupported mounting compliance")
    if min(haf,has,hc)<=0:
        raise ValueError("Mass/compliance correlation outside valid domain")
    fn0=fa*hf*haf*has; fn=fn0*hc
    re=rho*V*B/mu
    try:
        st=strouhal_number(re); frequency_basis="Reynolds correlation"
    except ValueError:
        st=0.0 if V==0 else .22
        frequency_basis="zero flow; no shedding excitation" if V==0 else "conservative nominal 0.22; outside Re correlation domain"
    fs=st*V/B
    nsc=math.pi**2*z*rhom/rho*(1-(d/B)**2)
    ratio=fs/fn
    limit=frequency_limit(nsc,re)
    # Outside correlation range cannot silently clear even if the numerical ratio is low.
    return dict(fa_hz=fa,hf=hf,haf=haf,has=has,hc=hc,fn_ideal_hz=fn0,fn_hz=fn,
                fs_hz=fs,reynolds_tw=re,freq_ratio=ratio,scruton_number=nsc,
                limit_ratio=limit,at_risk=ratio>=limit or (V>0 and not 22<=re<5e7),
                strouhal=st,frequency_basis=frequency_basis,
                assessment_status="FREQUENCY_ONLY",full_ptc_compliance=False)
