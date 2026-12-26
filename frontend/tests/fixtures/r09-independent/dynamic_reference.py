"""Independent R09 linear structural dynamics benchmark reference (NumPy/SciPy).

All quantities explicitly declared; no CFDEI/candidate imports. M and K real
symmetric positive definite, C real symmetric positive semidefinite. These
are small, synthetic, already-constrained physical DOFs. This comparator is
not a modal/stress design tool and must not infer damping, geometry, operating
support states, machine orders, fatigue life or excitation.
"""
import numpy as np
from scipy.linalg import solve as scipy_solve, eigh
from scipy.integrate import solve_ivp

HERMITIAN_RTOL=1e-10  # arithmetic only
PSD_EIG_RTOL=1e-12   # roundoff relative to covariance scale, not model uncertainty

def _finite(a, label):
    if not np.all(np.isfinite(a)):
        raise ValueError(f"{label} must be finite")
    return a

def _matrix(a,label):
    if a is None:raise ValueError(f"{label} required")
    a=_finite(np.asarray(a),label)
    if a.ndim!=2 or a.shape[0]!=a.shape[1] or a.shape[0]==0:
        raise ValueError(f"{label}: nonempty square matrix required")
    return a

def _real_symmetric(a,label):
    a=_matrix(a,label)
    if np.iscomplexobj(a) and np.any(a.imag!=0):
        raise ValueError(f"{label}: real matrix required")
    a=np.asarray(a.real,dtype=float)
    scale=max(np.linalg.norm(a,ord=np.inf),np.finfo(float).tiny)
    if np.linalg.norm(a-a.T,ord=np.inf)>HERMITIAN_RTOL*scale:
        raise ValueError(f"{label}: symmetric matrix required")
    return a

def _positive(a,label,strict):
    eig=np.linalg.eigvalsh(a)
    scale=max(np.max(np.abs(eig)),np.finfo(float).tiny)
    if strict and np.min(eig)<=PSD_EIG_RTOL*scale:
        raise ValueError(f"{label}: positive definite matrix required; review singular/free DOF")
    if not strict and np.min(eig)<-PSD_EIG_RTOL*scale:
        raise ValueError(f"{label}: positive semidefinite matrix required")
    return eig

def validate_mkc(M,K,C):
    M,K,C=(_real_symmetric(M,"M"),_real_symmetric(K,"K"),_real_symmetric(C,"C"))
    if M.shape!=K.shape or M.shape!=C.shape:
        raise ValueError("M/K/C dimensions must match")
    _positive(M,"M",True);_positive(K,"K",True);_positive(C,"C",False)
    return M,K,C

def _vector(x,n,label,complex_ok=True):
    if x is None:raise ValueError(f"{label} required")
    x=_finite(np.asarray(x),label)
    if x.shape!=(n,):raise ValueError(f"{label} must be explicit length {n}")
    if not complex_ok and np.iscomplexobj(x) and np.any(x.imag!=0):
        raise ValueError(f"{label} must be real")
    return np.asarray(x if complex_ok else x.real,dtype=complex if complex_ok else float)

def _omega(w):
    if not np.isfinite(w) or w<0:raise ValueError("Finite nonnegative angular frequency required")
    return float(w)

def static_response(K,F):
    K=_real_symmetric(K,"K");_positive(K,"K",True)
    f=_vector(F,len(K),"Static load",False)
    x=scipy_solve(K,f,assume_a="pos")
    return x,K@x-f

def transfer(M,K,C,omega):
    M,K,C=validate_mkc(M,K,C);w=_omega(omega)
    D=K-w*w*M+1j*w*C
    cond=np.linalg.cond(D)
    if not np.isfinite(cond) or cond>1e12:
        raise ValueError("Dynamic stiffness singular/ill-conditioned; no validated harmonic response")
    return scipy_solve(D,np.eye(len(M),dtype=complex),assume_a="gen"),D

def harmonic(M,K,C,omega,F):
    M,K,C=validate_mkc(M,K,C);w=_omega(omega)
    f=_vector(F,len(M),"Force peak phasors")
    H,D=transfer(M,K,C,w);x=H@f
    v=1j*w*x;a=-w*w*x
    residual=M@a+C@v+K@x-f
    scale=max(np.linalg.norm(f),np.finfo(float).tiny)
    return {"x":x,"v":v,"a":a,"force":f,"dynamic_residual_N":residual,"relative_dynamic_residual":float(np.linalg.norm(residual)/scale),"H":H}

def base_harmonic(M,K,C,omega,F,r,Y):
    M,K,C=validate_mkc(M,K,C);w=_omega(omega)
    influence=_vector(r,len(M),"Real base influence",False);f=_vector(F,len(M),"Independent applied load")
    if Y is None or not np.isscalar(Y) or not np.isfinite(Y):raise ValueError("Explicit finite complex base displacement peak phasor")
    y=influence*Y;rhs=f+(w*w)*(M@y)
    rel=harmonic(M,K,C,w,rhs)
    absolute=rel["x"]+y
    acceleration=-w*w*absolute
    residual=M@acceleration+C@rel["v"]+K@rel["x"]-f
    return {"relative":rel,"absolute_x":absolute,"absolute_v":1j*w*absolute,"absolute_a":acceleration,"base_acceleration":-w*w*y,"absolute_force_residual_N":residual}

def natural_modes(M,K):
    M,K,C=validate_mkc(M,K,np.zeros_like(M))
    lam,phi=eigh(K,M)
    return np.sqrt(lam)/(2*np.pi),phi

def ground_support_load(ground_k,ground_c,w,relative_x):
    x=np.asarray(relative_x,dtype=complex);n=len(x)
    k=_vector(ground_k,n,"ground stiffness",False);c=_vector(ground_c,n,"ground damping",False)
    if np.min(k)<0 or np.min(c)<0:raise ValueError("Ground stiffness and damping must be nonnegative")
    return (k+1j*_omega(w)*c)*x

def sum_coherent_peak(amplitudes,phases_deg):
    if amplitudes is None or phases_deg is None:
        raise ValueError("Explicit amplitudes and phases required for coherent source summation")
    a,phi=np.asarray(amplitudes),np.asarray(phases_deg)
    if a.ndim!=1 or a.shape!=phi.shape or not a.size or np.iscomplexobj(a) or np.iscomplexobj(phi):
        raise ValueError("Matching explicit real source amplitudes and phases required")
    a,phi=_finite(a,"amplitudes"),_finite(phi,"phases")
    if np.any(a<0):raise ValueError("Use nonnegative phasor magnitude plus explicit phase")
    return np.sum(a*np.exp(1j*np.deg2rad(phi)))

def validate_psd(S,expected_n=None):
    # No coercion of an unknown cross spectrum to zero and no nearest-PSD
    # projection. Only bounded roundoff is tolerated.
    S=np.asarray(_matrix(S,"Cross PSD"),dtype=complex)
    if expected_n is not None and S.shape!=(expected_n,expected_n):
        raise ValueError("Cross PSD and transfer dimensions disagree")
    scale=max(np.linalg.norm(S,ord=np.inf),np.finfo(float).tiny)
    if np.linalg.norm(S-S.conj().T,ord=np.inf)>HERMITIAN_RTOL*scale:
        raise ValueError("Cross PSD must be Hermitian")
    if np.min(np.diag(S).real)<-PSD_EIG_RTOL*scale or np.max(np.abs(np.diag(S).imag))>HERMITIAN_RTOL*scale:
        raise ValueError("Auto PSD must be real and nonnegative")
    eig=np.linalg.eigvalsh(S)
    if np.min(eig)<-PSD_EIG_RTOL*scale:
        raise ValueError("Cross PSD must be positive semidefinite")
    return S

def covariance_transfer(H,S_F):
    if H is None:raise ValueError("Explicit complex transfer required")
    H=_finite(np.asarray(H,dtype=complex),"Transfer")
    if H.ndim!=2 or not all(H.shape):raise ValueError("Transfer must be output-by-input matrix")
    S=validate_psd(S_F,H.shape[1])
    output=H@S@H.conj().T
    return validate_psd(output,H.shape[0])

def coherence_squared(S,i,j):
    a=validate_psd(S)
    if i==j or not (0<=i<len(a) and 0<=j<len(a)):
        raise ValueError("Distinct valid coherence indices required")
    p=float(a[i,i].real*a[j,j].real)
    if p<=0:raise ValueError("Coherence not defined for zero auto PSD")
    v=float(abs(a[i,j])**2/p)
    if v>1+HERMITIAN_RTOL:raise ValueError("Cross PSD coherence invalid")
    return min(v,1.0)  # tiny arithmetic roundoff only after PSD check

def integrate_covariance(f_hz,H_samples,S_samples):
    if f_hz is None or H_samples is None or S_samples is None:
        raise ValueError("Explicit frequency, transfer and source PSD required")
    f=np.asarray(f_hz,dtype=float)
    if f.ndim!=1 or len(f)<2 or not np.all(np.isfinite(f)) or f[0]<0 or np.any(np.diff(f)<=0):
        raise ValueError("Strictly increasing finite nonnegative one-sided frequencies in Hz required")
    if len(H_samples)!=len(f) or len(S_samples)!=len(f):
        raise ValueError("Frequency-dependent transfer and source PSD samples must align")
    values=np.asarray([covariance_transfer(H,S) for H,S in zip(H_samples,S_samples)])
    cov=validate_psd(np.trapezoid(values,f,axis=0))
    variance=np.diag(cov).real
    scale=max(np.linalg.norm(cov,ord=np.inf),np.finfo(float).tiny)
    if np.any(variance<-PSD_EIG_RTOL*scale):raise ValueError("Integrated variance negative")
    rms=np.sqrt(np.maximum(0.,variance)) # applies only to validated numerical roundoff
    return {"covariance":cov,"variance":variance,"rms":rms,"spectra":values}

def _oscillator(M,K,C,omega,F,x0,v0):
    M,K,C=validate_mkc(M,K,C);w=_omega(omega);n=len(M)
    f=_vector(F,n,"harmonic force")
    x=_vector(x0,n,"explicit initial displacement",False);v=_vector(v0,n,"explicit initial velocity",False)
    def rhs(t,y):
        X,V=y[:n],y[n:]
        force=np.real(f*np.exp(1j*w*t))
        acc=scipy_solve(M,force-C@V-K@X,assume_a="pos")
        return np.concatenate([V,acc])
    return rhs,np.r_[x,v],n

def _grid(t):
    t=np.asarray(t,dtype=float)
    if t.ndim!=1 or len(t)<2 or not np.all(np.isfinite(t)) or t[0]!=0 or np.any(np.diff(t)<=0):
        raise ValueError("Explicit increasing time grid beginning at zero required")
    return t

def time_rk4(M,K,C,omega,F,x0,v0,t):
    t=_grid(t);rhs,y0,n=_oscillator(M,K,C,omega,F,x0,v0)
    y=[y0.copy()]
    for ta,tb in zip(t,t[1:]):
        h=tb-ta;y0=y[-1]
        k1=rhs(ta,y0);k2=rhs(ta+h/2,y0+h*k1/2);k3=rhs(ta+h/2,y0+h*k2/2);k4=rhs(tb,y0+h*k3)
        y.append(y0+h*(k1+2*k2+2*k3+k4)/6)
    Y=_finite(np.asarray(y),"time history");A=np.asarray([rhs(ti,yi)[n:] for ti,yi in zip(t,Y)])
    return {"x":Y[:,:n],"v":Y[:,n:],"a":A,"t":t}

def time_dop853(M,K,C,omega,F,x0,v0,t):
    t=_grid(t);rhs,y0,n=_oscillator(M,K,C,omega,F,x0,v0)
    sol=solve_ivp(rhs,(0,t[-1]),y0,method="DOP853",t_eval=t,rtol=1e-11,atol=1e-13)
    if not sol.success or len(sol.t)!=len(t) or not np.all(np.isfinite(sol.y)):raise ValueError("Independent integration failed")
    Y=sol.y.T
    A=np.asarray([rhs(ti,yi)[n:] for ti,yi in zip(t,Y)])
    return {"x":Y[:,:n],"v":Y[:,n:],"a":A,"t":sol.t}
