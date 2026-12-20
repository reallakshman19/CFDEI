"""EI AVIFF 2008 T2.6 individual simple gas sidebranch, not physical lock-in."""
import math

def screen_fip(density, velocity, viscosity, sound_speed, main_id, branch_id, length):
    if not all(math.isfinite(x) and x>0 for x in (density,viscosity,sound_speed,main_id,branch_id,length)) or not math.isfinite(velocity) or velocity<0:
        raise ValueError("Invalid FIP geometry or fluid inputs")
    re=density*velocity*main_id/viscosity
    dcrit=math.sqrt(400/(math.pi*density*velocity**2)) if velocity else None
    fa=.206*sound_speed/length
    out=dict(reynolds=re,critical_diameter_m=dcrit,acoustic_hz=fa,strouhal=None,excitation_hz=None,frequency_ratio=None,lof=.2)
    if dcrit is None or branch_id<dcrit:
        return out
    dr=branch_id/main_id
    st=(.467*dr**.316 if re>1.6e7 else .420*dr**.316*(velocity/sound_speed)**(-.083)*(re/1e6)**(-.065)*(2 if math.isclose(dr,1,rel_tol=1e-10) else 1))
    fe=st*velocity/branch_id
    ratio=fe/fa
    out.update(strouhal=st,excitation_hz=fe,frequency_ratio=ratio,lof=1 if ratio>=1 else .29)
    return out
