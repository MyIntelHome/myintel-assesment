"use client";
import {useEffect,useRef,useState,type FormEvent,type ReactNode} from "react";
import type {AccountUser} from "@/domain/services";
import {looksLikeEmail} from "@/domain/family-report";
import {contactFor,lastContact,newContact,submitContact} from "@/lib/check-contact";
import {FlowStages,Glyph} from "./Brand";

/** Asks who is doing the check. Required once for each new home check, before the first question. */
export function ContactStep({caseId,user,children}:{caseId:string;user?:AccountUser|null;children:ReactNode}){
 const [known,setKnown]=useState(()=>!!contactFor(caseId)),[previous]=useState(lastContact);
 const [name,setName]=useState(previous?.name??(user&&user.name!==user.email?user.name:"")),[email,setEmail]=useState(user?.email??previous?.email??"");
 const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<{field:"name"|"email";text:string}|null>(null);
 const attempt=useRef<ReturnType<typeof newContact>|null>(null),heading=useRef<HTMLHeadingElement>(null),nameInput=useRef<HTMLInputElement>(null),emailInput=useRef<HTMLInputElement>(null);
 useEffect(()=>{if(!known)heading.current?.focus({preventScroll:true})},[known]);
 function fail(field:"name"|"email",text:string){setError({field,text});(field==="name"?nameInput:emailInput).current?.focus()}
 async function submit(event:FormEvent){
  event.preventDefault();if(busy)return;
  if(!name.trim())return fail("name","Enter your name to continue.");
  if(!looksLikeEmail(email.trim()))return fail("email","Enter an email address, like name@example.com.");
  setError(null);setBusy(true);
  const next=newContact(name,email,consent),last=attempt.current;
  // Reuse the id for an unchanged retry so one person is stored once.
  if(last&&last.name===next.name&&last.email===next.email&&last.contactConsent===next.contactConsent)next.id=last.id;
  attempt.current=next;
  const result=await submitContact(caseId,next);setBusy(false);
  if(result==="rejected")return fail("email","Check your name and email address, then try again.");
  window.scrollTo({top:0,behavior:"instant"});setKnown(true);
 }
 if(known)return <>{children}</>;
 return <main className="family-v2 contact-step"><FlowStages current={0}/><section className="family-v2__card talk-card"><p className="family-v2__eyebrow talk-card__chapter"><span className="talk-card__icon" aria-hidden="true"><Glyph name="user"/></span>About you</p><h1 ref={heading} tabIndex={-1}>First, who’s doing this home check?</h1><p className="family-v2__lead">Enter your own name and email, even if the check is for someone else.</p>
  <form onSubmit={submit} noValidate>
   <label>Your name<input ref={nameInput} name="name" autoComplete="name" maxLength={100} required value={name} aria-invalid={error?.field==="name"} aria-describedby={error?.field==="name"?"contact-error":undefined} onChange={e=>setName(e.target.value)}/></label>
   <label>Your email<input ref={emailInput} name="email" type="email" inputMode="email" autoComplete="email" maxLength={254} required value={email} aria-invalid={error?.field==="email"} aria-describedby={error?.field==="email"?"contact-error":undefined} onChange={e=>setEmail(e.target.value)}/></label>
   {error&&<p id="contact-error" className="contact-step__error" role="alert">{error.text}</p>}
   <label className="contact-step__consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>MyIntel can email me about my home check. <small>Optional</small></span></label>
   <button type="submit" className="family-v2__button family-v2__button--primary" disabled={busy}>{busy?"Saving…":"Continue"}</button>
   <p className="family-v2__fine-print">MyIntel saves your name and email. Your answers are not sent to our staff unless you choose to share them. <a href="https://www.myintelhome.com/privacy" target="_blank" rel="noopener noreferrer">Privacy<span className="visually-hidden"> (opens a new tab)</span></a></p>
  </form></section></main>;
}
