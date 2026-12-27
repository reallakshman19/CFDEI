export type SupportGraphicIR={kind:'SUPPORT';family:string;resolutionState:string;popupRequired:boolean;odMm:number;centerMm:number[];primitives:Array<Record<string,unknown>>;visualResolver:{axialNoOdHalfRadialContact:boolean;odTwoThirdsAppliedCount:number;odTwoThirdsFactor:number};frame:{isVertical:boolean;pipeTangent:number[];worldUp:number[]};gap:{gapMm:number;rawTenXGapMm:number;visualGapSeparationMm:number;carryForward:boolean}};
export function compileSupportGraphicIR(record?:Record<string,unknown>,context?:Record<string,unknown>):SupportGraphicIR;
export function resolveSupportProtocolRecord(record?:Record<string,unknown>,context?:Record<string,unknown>):Record<string,unknown>;
export function normalizeRecordGapMm(record?:Record<string,unknown>):Record<string,unknown>;
