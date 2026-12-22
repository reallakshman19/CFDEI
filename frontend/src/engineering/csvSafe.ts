// Safe CSV text export: guard spreadsheet formula entry in *strings*; preserve signed numeric results as numbers.
export function csvCell(x:unknown){let s=String(x??'');if(typeof x==='string'&&/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
