// Bounded thin-wall elastic water-column estimate. Formula basis: USBR
// Engineering Monograph No. 3, Welded Steel Penstocks, Fig. 13 (elastic
// water column). General SI form uses declared rho and rigid-fluid c0.
// No Poisson/axial restraint coefficient is inferred; c1=1 only.
export type WaveEstimateInput={rho:number;c0:number;idMm:number;wallMm:number;youngGPa:number};
export const waveEstimateSource='https://www.usbr.gov/tsc/techreferences/hydraulics_lab/pubs/EM/EM03.pdf#page=25';
export function estimateElasticWaveSpeed(v:WaveEstimateInput){
 if(Object.values(v).some(x=>!Number.isFinite(x)||x<=0))throw Error('Enter positive finite declared density, fluid sound speed, pipe ID, wall and Young modulus');
 const D=v.idMm/1000,t=v.wallMm/1000,E=v.youngGPa*1e9;
 if(D/t<10)throw Error('This thin-wall illustrative helper is held for D/t < 10; use an appropriate thick-wall/constraint model.');
 const K=v.rho*v.c0**2,compliance=K*D/(E*t),speed=v.c0/Math.sqrt(1+compliance);
 if(!Number.isFinite(K)||!Number.isFinite(compliance)||!Number.isFinite(speed)||speed<=0)throw Error('Wave-speed estimate outside numerical domain');
 return {speed,K,compliance,ratio:D/t,basis:'Linear elastic thin-wall, uniform liquid-filled pipe; hoop compliance coefficient 1. No axial restraint, viscoelasticity, entrained gas or FSI assessment.'};
}
