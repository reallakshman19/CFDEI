export type RegisterSort='source'|'lof-desc'|'lof-asc';
export type RegisterFilter={query:string;method:string;status:string;band:string;sort:RegisterSort};
export type RegisterView=RegisterFilter&{offset:number;selected:number|null;returnFocus:boolean};
export const freshRegisterView=():RegisterView=>({query:'',method:'ALL',status:'ALL',band:'ALL',sort:'source',offset:0,selected:null,returnFocus:false});
