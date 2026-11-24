import React, {useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {invoke} from '@tauri-apps/api/core'
import './src/i18n/index'
import {useIframeShim} from './src/hooks/use-iframe-shim'
import { PersonalContinuity } from './src/components/personal-continuity'
import i18n from 'i18next'
function Root(){
 const [open,setOpen]=useState(false)
 const ref=useRef<HTMLIFrameElement>(null)
 const [quick,setQuick]=useState(false)
 const frameOrigin=document.documentElement.dataset.frame!
 useIframeShim(ref,mode=>{setQuick(mode);setOpen(true)})
 return <><iframe title="Harness input fixture" ref={ref} src={frameOrigin} onLoad={()=>ref.current?.contentWindow?.postMessage({press:true},frameOrigin)}/>
   {open?<PersonalContinuity quick={quick} close={()=>setOpen(false)}/>:<button onClick={()=>ref.current?.contentWindow?.postMessage({press:true},frameOrigin)}>open</button>}</>

}
void i18n.changeLanguage('en-US').then(()=>createRoot(document.getElementById('root')!).render(<Root/>))
let step='load'
async function wait<T>(fn:()=>T,description:string){
 step=description
 for(let n=0;n<180;n++){const result=fn(); if(result)return result; await new Promise(r=>setTimeout(r,70))}
 throw Error(description)
}
async function click(label:string){
 const btn=await wait(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent===label&&!b.disabled),label)
 btn.click()
}
function setText(el:HTMLTextAreaElement,value:string){Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}))}
async function run(){
 await wait(()=>document.activeElement instanceof HTMLTextAreaElement,'quick input focuses the granted practice')
 await wait(()=>document.querySelector('details summary')?.textContent?.includes('规则'),'selected source received')
 if(document.body.innerText.includes('private background sentinel'))throw Error('unselected source present')
 if(new URLSearchParams(location.search).get('device')==='second'){
   const draft=document.querySelector('textarea')!
   if(draft.value)throw Error('new device received a private draft')
   setText(draft,'Second device follow-up.')
   await click('Confirm and save to original practice')
   await wait(()=>document.body.innerText.includes('Preparation saved to the original practice.'),'second desktop saved a new preparation')
   const saved='My private unsent draft for a changed source.'
   setText(draft,saved)
   await click('Save draft on this device')
   await wait(()=>document.body.innerText.includes('Draft saved on this device.'),'second device saved local text')
   await invoke('qa_phase',{name:'change-sources'})
   await click('Refresh device grants')
   await wait(()=>!document.querySelector('textarea') && document.body.textContent?.includes(saved),'stale source cleared and owner draft retained')
   if(document.body.textContent?.includes('QA practice'))throw Error('stale source title retained')
   await invoke('qa_phase',{name:'grant-again'})
   await click('Refresh device grants')
   await click('QA practice')
   await wait(()=>document.querySelector('textarea')?.value==='','new grant opens without an automatic merge')
   const recovery=Array.from(document.querySelectorAll('details')).find(e=>e.textContent?.includes(saved))!
   recovery.open=true
   await click('Use this draft after reviewing the new sources')
   await wait(()=>document.querySelector('textarea')?.value===saved,'user merges local text into a fresh grant')
   await invoke('qa_phase',{name:'verify-second'})
   await invoke('qa_done',{ok:true,step})
   return
 }
 await invoke('qa_phase',{name:'offline'})
 await click('Refresh device grants')
 await wait(()=>document.body.innerText.includes('Offline. You can edit a local draft'),'offline grant')
 const draft=await wait(()=>document.querySelector('textarea'),'local editor')
 setText(draft,'My offline preparation.')
 await click('Save draft on this device')
 await wait(()=>document.body.innerText.includes('Draft saved on this device.'),'local persistence')
 await click('Close');await click('open')
 await wait(()=>document.querySelector('textarea')?.value==='My offline preparation.','native cache restored')
 await invoke('qa_phase',{name:'online'})
 await click('Refresh device grants')
 await click('Confirm and save to original practice')
 await wait(()=>document.body.innerText.includes('Preparation saved to the original practice.'),'confirmed domain record')
 await click('Claim the next note preparation')
 const pick=await wait(()=>document.querySelector<HTMLInputElement>('input[type=file]'),'file picker')
 const transfer=new DataTransfer();transfer.items.add(new File(['A local preparation candidate.\n\nprivate trailing sentinel'],'synthetic.md',{type:'text/markdown'}));pick.files=transfer.files;pick.dispatchEvent(new Event('change',{bubbles:true}))
 await wait(()=>Array.from(document.querySelectorAll('textarea')).some(e=>e.value==='A local preparation candidate.'),'bounded candidate')
 await click('Confirm and send this candidate')
 await wait(()=>document.body.innerText.includes('Your web account has received the candidate'),'job receipt')
 await invoke('qa_phase',{name:'verify'})
 await invoke('qa_phase',{name:'revoke'})
 await click('Refresh device grants')
 await wait(()=>!document.querySelector('textarea')&&!document.body.innerText.includes('QA practice'),'revocation removes private panel')
 await invoke('qa_phase',{name:'handoff'})
 await invoke('qa_done',{ok:true,step})
}
run().catch(()=>invoke('qa_done',{ok:false,step}))
