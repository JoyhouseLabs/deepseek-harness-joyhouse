export type AccountMethod='status'|'start'|'reopen'|'logout'|'feedback'|'account'|'sync-gateway'|'continuity'|'quick-note'
export interface AccountStatus {phase?:'signed-out'|'pending'|'active';displayName?:string;code?:string;browserApproval?:boolean;opened?:boolean;gateway?:'ready'|'unavailable'|'manual'|'error'}
export function hasJoyHouseDesktopHost(): boolean {
  return typeof window !== 'undefined' && window.parent !== window
}
export function requestAccount(method:AccountMethod):Promise<AccountStatus>{
  if(!hasJoyHouseDesktopHost())return Promise.reject(Error('DESKTOP_REQUIRED'))
  const id=crypto.randomUUID()
  const origin=(()=>{try{return new URL(document.referrer).origin}catch{return '*'}})()
  return new Promise((resolve,reject)=>{
    const timer=window.setTimeout(()=>{finish();reject(Error('ACCOUNT_TIMEOUT'))},40000)
    function finish(){clearTimeout(timer);window.removeEventListener('message',reply)}
    function reply(event:MessageEvent){
      const d=event.data
      if(event.source!==window.parent||(origin!=='*'&&event.origin!==origin)||!d||d.source!=='joyhouse-desktop-account'||d.type!=='joyhouse://account/response'||d.id!==id)return
      finish();if(d.ok)resolve(d.value);else reject(Error('ACCOUNT_FAILED'))
    }
    window.addEventListener('message',reply)
    window.parent.postMessage({source:'joyhouse-account-client',type:'joyhouse://account/request',id,method},origin)
  })
}

/** Opens the private host editor when the owner presses the shortcut in Harness. */
export function registerPersonalShortcut() {
  function shortcut(event: KeyboardEvent) {
    if (event.code !== 'KeyJ' || !event.altKey || !event.shiftKey || event.metaKey || event.ctrlKey || event.repeat || event.isComposing) return
    event.preventDefault()
    void requestAccount('quick-note').catch(() => {})
  }
  window.addEventListener('keydown', shortcut)
  return () => window.removeEventListener('keydown', shortcut)
}
