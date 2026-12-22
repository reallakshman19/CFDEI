import {useEffect,useRef,useState,type InputHTMLAttributes} from "react";
import {canonicalValue,displayValue,type DisplayUnit} from "../engineering/workbenchPresentation";
export function DisplayNumberInput({value,unit,onEdit,...props}:Omit<InputHTMLAttributes<HTMLInputElement>,"value"|"onChange">&{value:string|number|undefined;unit:DisplayUnit;onEdit:(v:string)=>void}){
 const [text,setText]=useState(()=>displayValue(value,unit)),committed=useRef(value);
 useEffect(()=>{if(value!==committed.current){committed.current=value;setText(displayValue(value,unit));}},[value,unit.factor]);
 return <input {...props} value={text} inputMode="decimal" onChange={e=>{const next=e.target.value,v=canonicalValue(next,unit);setText(next);committed.current=v;onEdit(v);}}/>;
}
