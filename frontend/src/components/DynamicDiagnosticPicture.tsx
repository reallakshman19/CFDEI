import type {ReactNode} from "react";
import type {FieldValues,EngineeringResult} from "../engineering/values";
export function DynamicDiagnosticPicture({method,values,result,hot}:{method:"MECH"|"REC"|"RS";values:FieldValues;result:EngineeringResult|null;hot:(key:string,x:number,y:number,label:string)=>ReactNode}){
 const s=result?.series?.find(x=>x.label==="Harmonic peak pressure (Pa)"),max=s?Math.max(...s.y,1e-12):1;
 const hz=Number(result?.values.measured_stall_hz),nearest=Number(result?.values.nearest_mode_hz),modes=result?.series?.[0]?.x??[],limit=Math.max(...modes,Number.isFinite(hz)?hz:0,1)*1.15;
 return method==="MECH"?<>
 <text x="260" y="28" textAnchor="middle" className="r15-axis">Declared linear modal SDOF · not pipe geometry</text>
 <path d="M95 55H195 M100 48l10 7m10 -7l10 7m10 -7l10 7m10 -7l10 7 M140 55v15l-12 10 24 10-24 10 24 10-12 10v20 M175 55v35h-8v25h16V90h-8v50" className="r15-centerline" fill="none" strokeWidth="2"/>
 <rect x="105" y="140" width="110" height="45" className="r15-mass"/><text x="160" y="166" className="r15-axis" textAnchor="middle">m</text>
 <path d={values.excitation==="base"?"M95 35v17m-5 -5 5 5 5 -5":"M230 160h55l-8-5m8 5-8 5"} className="r15-force"/>
 {hot("stiffness_n_m",15,96,"Stiffness")}{hot("damping_ratio",197,89,"Damping")}{hot("mass_kg",15,201,"Modal mass")}{hot("excitation",295,55,"Excitation basis")}{hot("excitation_hz",295,94,"Frequency")}{hot(values.excitation==="base"?"base_displacement_m":"force_n",295,132,values.excitation==="base"?"Base amplitude":"Force amplitude")}
 {result&&<text x="295" y="212" className="r15-axis">Mode {Number(result.values.natural_hz).toPrecision(5)} Hz</text>}
 </>:method==="REC"?<>
 <text x="260" y="25" textAnchor="middle" className="r15-axis">Declared pressure data and ideal acoustic comparison</text>
 <rect x="30" y="55" width="150" height="62" className="r15-parent"/><path d="M52 86h90m-45-20v40" stroke="currentColor" fill="none"/><rect x="180" y="74" width="290" height="27" className="r15-pipe"/>
 {hot("pressure_samples_pa",15,126,"Pressure samples")}{hot("period_s",15,164,"Period")}{hot("shaft_rpm",15,201,"RPM")}{hot("acoustic_boundary",263,42,"Acoustic boundary")}{hot("length_m",325,118,"Ideal length")}{hot("sound_m_s",325,149,"Sound speed")}
 {s&&<g data-rec-spectrum="complete" aria-label="Complete sampled harmonic spectrum through highest resolved bin">
 <line x1="185" y1="230" x2="510" y2="230" stroke="currentColor"/>
 {s.y.map((v,i)=>{const bin=s.x[i],range=Math.max(...s.x,1),slot=310/s.y.length,peak=result?.values.dominant_frequency_hz===bin;return <rect key={i} data-rec-spectrum-bin={bin} data-rec-peak={peak?"yes":undefined} x={190+(bin/range)*310-slot} y={230-42*v/max} width={Math.max(.6,Math.min(15,slot*.8))} height={42*v/max} fill={peak?"#fbbf24":"#38bdf8"}><title>{bin.toPrecision(5)} Hz · {v.toPrecision(5)} Pa sampled peak</title></rect>})}
 <text x="185" y="186" className="r15-axis">Sampled peaks · {s.y.length} bins · 0–{Math.max(...s.x).toPrecision(4)} Hz</text>
 {typeof result?.values.dominant_frequency_hz==="number"&&<text x="185" y="242" className="r15-axis" data-rec-dominant-label>Peak {result.values.dominant_frequency_hz.toPrecision(5)} Hz · {Number(result.values.dominant_peak_pa).toPrecision(5)} Pa{result.values.source_frequency_hz===null?" · source ambiguous":""}</text>}
 </g>}
 </>:<>
 <text x="260" y="26" textAnchor="middle" className="r15-axis">Measured order / modal frequency proximity only</text>
 <circle cx="100" cy="94" r="40" className="r15-parent"/><path d="M100 58v72M64 94h72M75 69l50 50M75 119l50-50" stroke="currentColor" fill="none"/>
 {hot("measurement_basis",160,45,"Measurement basis")}{hot("shaft_rpm",160,80,"Shaft RPM")}{hot(values.measurement_basis==="measured_order"?"measured_order":"measured_hz",160,115,"Measured value")}{hot("modal_hz_csv",320,45,"Declared modes")}{hot("user_band_percent",320,80,"User band")}
 <line x1="35" y1="209" x2="490" y2="209" stroke="currentColor"/><text x="35" y="233" className="r15-axis">0 Hz</text>
 {result&&modes.map((m,i)=><g key={i}><line x1={35+455*m/limit} y1="153" x2={35+455*m/limit} y2="209" stroke={m===nearest?"#f59e0b":"#64748b"} strokeWidth="2"/><title>Declared mode {m} Hz</title></g>)}
 {result&&result.values.measured_stall_hz!==null&&Number.isFinite(hz)&&<g><line x1={35+455*hz/limit} y1="143" x2={35+455*hz/limit} y2="209" stroke="#38bdf8" strokeWidth="3"/><text x="35" y="143" className="r15-axis">Measured {hz.toPrecision(5)} Hz</text></g>}
 </>;
}
