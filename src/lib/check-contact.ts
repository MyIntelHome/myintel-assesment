import {createUuid} from './ids';

/** Who is doing this home check. Kept apart from the case so it never enters answers, exports or reports. */
export interface CheckContact {id:string;name:string;email:string;contactConsent:boolean;sent:boolean}
export type SendResult='sent'|'pending'|'rejected';
const PREFIX='myintel.contact.v1.',LAST='myintel.contact.last.v1';
// Holds contacts for this visit when browser storage is blocked, so nobody is asked twice.
const memory=new Map<string,CheckContact>();

function read(key:string):CheckContact|null{
 try{
  const value=JSON.parse(localStorage.getItem(key)??'null');
  if(value&&typeof value.id==='string'&&typeof value.name==='string'&&typeof value.email==='string')return value;
 }catch{/* Fall back to this visit's copy. */}
 return memory.get(key)??null;
}
function write(key:string,value:CheckContact){memory.set(key,value);try{localStorage.setItem(key,JSON.stringify(value))}catch{/* Storage is optional here. */}}
export const contactFor=(caseId:string)=>read(PREFIX+caseId);
/** The last details given on this device, used only to prefill a form. */
export const lastContact=()=>read(LAST);
export const newContact=(name:string,email:string,contactConsent:boolean):CheckContact=>({id:createUuid(),name:name.trim(),email:email.trim().toLowerCase(),contactConsent,sent:false});

async function post(contact:CheckContact):Promise<SendResult>{
 try{
  const r=await fetch('/api/check-contact',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),body:JSON.stringify({idempotencyKey:contact.id,name:contact.name,email:contact.email,contactConsent:contact.contactConsent,website:''})});
  // Only a confirmed save counts; a web page answering in place of the API does not.
  if(r.ok)return (await r.json()).ok===true?'sent':'pending';
  return r.status===400?'rejected':'pending';
 }catch{return 'pending'}
}
/** An outage never blocks the check: unsent details stay on the device and are retried. */
export async function submitContact(caseId:string,contact:CheckContact):Promise<SendResult>{
 const result=await post(contact);if(result==='rejected')return result;
 const saved={...contact,sent:result==='sent'};write(PREFIX+caseId,saved);write(LAST,saved);return result;
}
/** Safe to repeat: the server stores each id once. */
export async function retryContact(caseId:string){
 const saved=contactFor(caseId);if(!saved||saved.sent)return;
 if(await post(saved)==='sent')write(PREFIX+caseId,{...saved,sent:true});
}
