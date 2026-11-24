import { registerPersonalShortcut } from './src/client/account-bridge.ts'

registerPersonalShortcut()
window.addEventListener('message', event => {
  if (event.source === window.parent && event.origin === new URL(document.referrer).origin && event.data?.press)
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ', altKey: true, shiftKey: true, cancelable: true }))
})
