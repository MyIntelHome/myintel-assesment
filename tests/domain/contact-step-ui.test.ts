// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {act,createElement} from "react";
import {createRoot,type Root} from "react-dom/client";
import {ContactStep} from "@/components/ContactStep";
import {contactFor,retryContact} from "@/lib/check-contact";
let root:Root,container:HTMLDivElement;
beforeEach(()=>{Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});localStorage.clear();vi.spyOn(window,"scrollTo").mockImplementation(()=>{});container=document.createElement("div");document.body.append(container);root=createRoot(container)});
afterEach(()=>{act(()=>root.unmount());container.remove();vi.unstubAllGlobals();vi.restoreAllMocks()});
const show=(id:string)=>act(async()=>root.render(createElement(ContactStep,{caseId:id,key:id,children:"FIRST QUESTION"})));
const type=(name:string,value:string)=>act(async()=>{const input=container.querySelector<HTMLInputElement>(`[name="${name}"]`)!;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}))});
const submit=()=>act(async()=>{container.querySelector("form")!.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))});
const reply=(status:number,ok:boolean)=>vi.fn(async(_url:string,_init?:RequestInit)=>Response.json({ok},{status}));

it("requires a name and email before the first question, then remembers them for this check",async()=>{
 const send=reply(200,true);vi.stubGlobal("fetch",send);await show("case-a");
 await submit();expect(container.textContent).toContain("Enter your name");await type("name","Pat Example");await submit();expect(container.textContent).toContain("Enter an email address");
 expect(send).not.toHaveBeenCalled();expect(container.textContent).not.toContain("FIRST QUESTION");
 await type("email","Pat@example.test");await submit();expect(container.textContent).toBe("FIRST QUESTION");
 expect(JSON.parse(String(send.mock.calls[0]![1]!.body))).toMatchObject({name:"Pat Example",email:"pat@example.test",contactConsent:false});
 expect(contactFor("case-a")?.sent).toBe(true);await show("case-b");expect(container.querySelector<HTMLInputElement>('[name="email"]')?.value).toBe("pat@example.test");
 await show("case-a");expect(container.textContent).toBe("FIRST QUESTION");
});
it("never strands someone during an outage and retries the same contact later",async()=>{
 const down=reply(503,false);vi.stubGlobal("fetch",down);await show("case-c");await type("name","Pat");await type("email","pat@example.test");await submit();
 expect(container.textContent).toBe("FIRST QUESTION");expect(contactFor("case-c")?.sent).toBe(false);
 const up=reply(200,true);vi.stubGlobal("fetch",up);await retryContact("case-c");await retryContact("case-c");
 expect(up).toHaveBeenCalledTimes(1);expect(JSON.parse(String(up.mock.calls[0]![1]!.body)).idempotencyKey).toBe(JSON.parse(String(down.mock.calls[0]![1]!.body)).idempotencyKey);
 expect(contactFor("case-c")?.sent).toBe(true);
});
it("keeps the form open when the server rejects the details",async()=>{
 vi.stubGlobal("fetch",reply(400,false));await show("case-d");await type("name","Pat");await type("email","pat@example.test");await submit();
 expect(container.textContent).toContain("Check your name and email");expect(contactFor("case-d")).toBeNull();
});
