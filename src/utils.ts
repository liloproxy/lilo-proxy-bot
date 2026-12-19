export const nowSec=()=>Math.floor(Date.now()/1000);
export const faNum=(n:number)=>new Intl.NumberFormat('fa-IR').format(n);
export const esc=(s:unknown)=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export function parseIds(v?:string):Set<number>{return new Set((v??'').split(',').map(x=>Number(x.trim())).filter(x=>Number.isSafeInteger(x)&&x>0));}
export function safeEqual(a:string,b:string):boolean{let d=a.length^b.length;const n=Math.max(a.length,b.length);for(let i=0;i<n;i++)d|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return d===0;}
export function verifyWebhookSecret(header:string|null,expected:string|undefined):boolean{return !!expected&&!!header&&safeEqual(header,expected);}
export function csvEscape(v:unknown):string{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\n\r]/.test(s)?`"${s.replace(/"/g,'""')}"`:s;}
export function toCsv(rows:Record<string,unknown>[]):string{if(!rows.length)return '';const cols=Object.keys(rows[0]!);return [cols.join(','),...rows.map(r=>cols.map(c=>csvEscape(r[c])).join(','))].join('\n');}
export function parsePositiveInt(v:string|undefined,max=1_000_000_000):number|null{const n=Number(v);return Number.isSafeInteger(n)&&n>0&&n<=max?n:null;}
// Split on line boundaries so HTML tags/entities in our own templates are not
// cut in half. A single over-long line is hard-split only as a last resort.
export function chunkText(s:string,size=3500):string[]{
 const out:string[]=[];let cur='';
 for(const line of s.split('\n')){
  const piece=line.length>size?line.slice(0,size):line;
  if(cur&&cur.length+1+piece.length>size){out.push(cur);cur=piece;}
  else cur=cur?cur+'\n'+piece:piece;
  if(line.length>size){let rest=line.slice(size);while(rest.length>size){out.push(rest.slice(0,size));rest=rest.slice(size);}if(rest)cur=rest;}
 }
 if(cur||!out.length)out.push(cur);return out;}
export function fmtDate(sec:number|null):string{return sec?new Date(sec*1000).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}):'—';}
export function randomId(prefix:string):string{return `${prefix}_${crypto.randomUUID().replace(/-/g,'')}`;}

// Cloudflare Workers Free: 10ms CPU, 50 subrequests + 50 D1 queries per
// invocation, 100k D1 rows written/day. Cron/ingest budgets shrink accordingly.
export const isFreeProfile=(env:{RUNTIME_PROFILE?:string})=>env.RUNTIME_PROFILE==='cloudflare-free';
