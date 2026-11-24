// Harness uses CSS anchors to position the model menu it portals outside the composer.
// Early WKWebView versions need viewport coordinates for that specific menu.
export function supportLegacyModelMenu(document: Document): () => void {
  const view = document.defaultView
  if (!view || !document.body || typeof view.requestAnimationFrame !== 'function') return () => {}
  if (view.CSS?.supports('anchor-name: --joyhouse-model') && view.CSS.supports('bottom: anchor(top)')) return () => {}
  const viewport = view
  let frame = 0
  let placed: { menu: HTMLElement; style: string } | undefined
  function restore() {
    if (placed?.menu.isConnected) placed.menu.style.cssText = placed.style
    placed = undefined
  }
  function position() {
    frame = 0
    const trigger = document.querySelector<HTMLButtonElement>('[data-slot="conversation.input.model"] button[aria-expanded="true"][aria-controls]')
    const menuId = trigger?.getAttribute('aria-controls')
    const menu = menuId ? document.getElementById(menuId) : null
    if (placed?.menu !== menu) restore()
    if (!trigger || !menu) return
    const anchor = trigger.style.getPropertyValue('--dsh-model-anchor')
    if (!anchor || menu.style.getPropertyValue('--dsh-model-anchor') !== anchor) return
    placed ??= { menu, style: menu.style.cssText }
    const rect = trigger.getBoundingClientRect()
    const gap = 8
    const inset = 12
    const above = rect.top - gap - inset
    const below = viewport.innerHeight - rect.bottom - gap - inset
    const placeAbove = above >= 160 || above >= below
    menu.style.right = 'auto'
    menu.style.top = placeAbove ? 'auto' : `${rect.bottom + gap}px`
    menu.style.bottom = placeAbove ? `${viewport.innerHeight - rect.top + gap}px` : 'auto'
    menu.style.maxHeight = `${Math.max(0, Math.min(360, placeAbove ? above : below))}px`
    const width = menu.offsetWidth
    menu.style.left = `${Math.max(inset, Math.min(viewport.innerWidth - width - inset, rect.right - width))}px`
  }
  function schedule() {
    if (!frame) frame = viewport.requestAnimationFrame(position)
  }
  const observer = new view.MutationObserver(schedule)
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'aria-controls'] })
  view.addEventListener('resize', schedule)
  view.addEventListener('scroll', schedule, true)
  schedule()
  return () => {
    observer.disconnect()
    view.removeEventListener('resize', schedule)
    view.removeEventListener('scroll', schedule, true)
    if (frame) view.cancelAnimationFrame(frame)
    restore()
  }
}
