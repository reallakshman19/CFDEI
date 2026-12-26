import {useEffect,useState,type RefObject} from 'react';
// Native fullscreen when permitted; fixed overlay fallback remains escapable.
export function ViewportFullscreen({target}:{target:RefObject<HTMLElement|null>}){
 const [active,A]=useState(false),[fallback,F]=useState(false);
 useEffect(()=>{const sync=()=>A(document.fullscreenElement===target.current);document.addEventListener('fullscreenchange',sync);return()=>document.removeEventListener('fullscreenchange',sync)},[target]);
 useEffect(()=>{const el=target.current;if(!el||!fallback)return;el.classList.add('cfdei-fullscreen-fallback');const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();F(false)}};const exit=()=>F(false);el.addEventListener('cfdei-exit-maximized',exit);document.addEventListener('keydown',key,true);return()=>{el.classList.remove('cfdei-fullscreen-fallback');el.removeEventListener('cfdei-exit-maximized',exit);document.removeEventListener('keydown',key,true)}},[target,fallback]);
 const toggle=async()=>{if(fallback){F(false);return}if(document.fullscreenElement===target.current){await document.exitFullscreen();return}const el=target.current;if(!el)return;try{if(!el.requestFullscreen)throw Error('Unavailable');await el.requestFullscreen()}catch{F(true)}};
 const full=active||fallback;
 return <button type="button" className="cfdei-fullscreen-button" aria-label={fallback?'Exit maximized canvas':full?'Exit full screen':'Full screen canvas'} title={fallback?'Exit maximized in-page canvas (Esc)':full?'Exit full screen (Esc)':'Full screen canvas'} aria-pressed={full} onClick={()=>void toggle()}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><path d={full?'M9 3v6H3m12-6v6h6M3 15h6v6m12-6h-6v6':'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6'}/></svg>{fallback&&<span className="cfdei-fullscreen-fallback-text">Maximized · in page</span>}</button>;
}
