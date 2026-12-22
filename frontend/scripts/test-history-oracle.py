"""Independent original Python / SciPy numerical oracle; never runs native solvers."""
import json,sys
from pathlib import Path
import numpy as np
from scipy.signal import coherence,csd,butter,sosfiltfilt
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"backend"))
from app.services.signal_history import (resample_histories,spectrum,native_window_rms,read_force,read_probe,read_legacy_force_moment)
from app.services.post_processor import rotation_matrix_xyz,export_fea_packages
from app.services.acoustic_diagnostics import pressure_probe_coherence
rng=np.random.default_rng(813)
def history(n,start,dt,phase):
    t=start+np.r_[0,np.cumsum(dt*(1+.17*np.sin(np.arange(n-1)*.037)))]
    return np.column_stack((t,100000+12*np.sin(2*np.pi*25*t+phase)+.7*np.sin(2*np.pi*280*t),-42+3*np.cos(2*np.pi*45*t+phase),4+1.1*np.sin(2*np.pi*83*t)))
cases=[]
for n,fs,cutoff in [(1853,400,145),(197,300,110),(3001,600,250)]:
    histories=[history(n,0,.00083,0),history(n-5,.004,.00086,.3)];burn=.05
    t,res=resample_histories(histories,burn,fs,cutoff)
    R=rotation_matrix_xyz(15,-20,37)
    cases.append(dict(histories=[d.tolist() for d in histories],burn=burn,fs=fs,cutoff=cutoff,target=t.tolist(),processed=[dict(mean=m.tolist(),fluct=f.T.tolist(),nativeFs=r,nativeRms=native_window_rms(d,t[0],t[-1],R).tolist(),rotated=(f@R.T).T.tolist(),spectra=[dict(freq_hz=a.tolist(),psd=b.tolist(),**metrics) for a,b,metrics in [spectrum(f[:,k],fs) for k in range(3)]]) for d,(m,f,r) in zip(histories,res)],rotation=R.tolist()))
t=np.arange(1301)/800;x=np.sin(2*np.pi*51*t)+.2*rng.standard_normal(len(t));y=np.sin(2*np.pi*51*t+.8)+.3*rng.standard_normal(len(t))
coh=[]
for n in [73,128,257]:
    f,c=coherence(x,y,fs=800,nperseg=n,noverlap=n//2);_,z=csd(x,y,fs=800,nperseg=n,noverlap=n//2);coh.append(dict(n=n,frequency=f.tolist(),coherence=c.tolist(),phase=np.angle(z,deg=True).tolist()))
fils=[]
for cutoff,fs in [(10,1000),(498,1000),(180,400)]:
    t=np.arange(437)/fs;v=100000+np.sin(2*np.pi*11*t)*33+np.cos(2*np.pi*40*t)*7;sos=butter(4,cutoff,fs=fs,output="sos");fils.append(dict(values=v.tolist(),cutoff=cutoff,fs=fs,filtered=sosfiltfilt(sos,v,padlen=15).tolist()))
root=Path(__file__).resolve().parents[2]/"backend/tests/fixtures/openfoam-v2512"
native={k: fn(root/name).tolist() for k,name,fn in [("force","force.dat",read_force),("moment","moment.dat",read_force),("pressure","tee_probe_p",read_probe)]}
# Full force/moment and neutral/CalculiX export parity for two selected regions.
import tempfile
moments=[]
for truncated in [False,True]:
    spec=dict(line_id="R8-MOMENT-FIXTURE",case_type="stl_spool_des",dry_run=True,pipe_id_m=.1,density_kg_m3=998,
        inlet_velocity_m_s=3,burn_in_s=.03,target_fs_hz=250,lowpass_cutoff_hz=100,plant_rotation_deg=dict(rx_deg=15,ry_deg=-20,rz_deg=37),
        bends=[dict(bend_id="A",patch_name="wall_0",node_id=1001,cof_r=[.1,.2,.3]),dict(bend_id="B",patch_name="wall_1",node_id=1002,cof_r=[0.,.2,.4])])
    raws={}
    for j,region in enumerate(["A","B"]):
        t=.003*j+np.arange(837-j*3)*.001
        f=np.column_stack((120+8*np.sin(2*np.pi*31*t+j),-90+5*np.cos(2*np.pi*41*t),4+np.sin(2*np.pi*57*t)))
        m=np.column_stack((.2+.3*np.sin(2*np.pi*17*t+j),.5+.2*np.cos(2*np.pi*25*t),-.4+.1*np.sin(2*np.pi*31*t)))
        folder="postProcessing/forces_"+region+"/0/"
        if j==0:
            text=["# Time forces(pressure viscous porous) moment(pressure viscous porous)"]
            for ti,fi,mi in zip(t,f,m):text.append(f"{ti:.17g} "+" ".join("("+" ".join(f"{x:.17g}" for x in v)+")" for v in [fi,[0,0,0],[0,0,0],mi,[0,0,0],[0,0,0]]))
            raws[folder+"force.dat"]="\n".join(text)+"\n"
        else:
            def flat(t,v):
                header="# Time total_x total_y total_z pressure_x pressure_y pressure_z viscous_x viscous_y viscous_z"
                return header+"\n"+"\n".join(" ".join(f"{x:.17g}" for x in [ti,*vi,*vi,0,0,0]) for ti,vi in zip(t,v))+"\n"
            raws[folder+"force.dat"]=flat(t,f)
            raws[folder+"moment.dat"]=flat(t[:-150],m[:-150]) if truncated else flat(t,m)
    with tempfile.TemporaryDirectory() as temp:
        temp=Path(temp)
        for name,text in raws.items():
            p=temp/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_text(text)
        ref=export_fea_packages(temp,spec)
        moments.append(dict(spec=spec,raws=raws,report=ref["summary"],csv=Path(ref["caesar_csv"]).read_text(),inp=Path(ref["calculix_inp"]).read_text(),truncated=truncated))
print(json.dumps(dict(cases=cases,coh=coh,x=x.tolist(),y=y.tolist(),filters=fils,native=native,moments=moments,pressureCoherence=pressure_probe_coherence(np.column_stack((x-x.mean(),y-y.mean())),800,51,300)),allow_nan=False))
