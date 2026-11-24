import type { JoyHouseKey } from './locales.ts'

/** Brand the existing notice while leaving its Continue button and acknowledgement to Harness. */
export function observeLifeOSWelcome(
  document: Document,
  official: (key: 'welcomeTitle' | 'welcomeBody') => string,
  t: (key: JoyHouseKey) => string,
): () => void {
  const view = document.defaultView
  if (!view || !document.body) return () => {}
  const TextNode = view.Text

  let active: {
    heading: Text
    dialog: Element
    original: HTMLElement
    replacement: HTMLElement
    officialTitle: string
    officialBody: string
    title: string
  } | undefined

  function restore() {
    if (!active) return
    const { heading, dialog, original, replacement, officialTitle, title } = active
    if (heading.data === title) heading.data = officialTitle
    if (dialog.getAttribute('aria-label') === title) dialog.setAttribute('aria-label', officialTitle)
    original.hidden = false
    replacement.remove()
    active = undefined
  }

  function update() {
    const officialTitle = official('welcomeTitle')
    const officialBody = official('welcomeBody')
    const title = t('welcomeTitle')
    if (active?.heading.isConnected && active.replacement.isConnected
      && active.heading.data === title && active.dialog.getAttribute('aria-label') === title
      && active.officialTitle === officialTitle && active.officialBody === officialBody) return
    restore()

    const paragraphs = officialBody.split('\n\n')
    if (officialTitle === 'welcomeTitle' || paragraphs.length < 2) return
    for (const dialog of document.querySelectorAll('[role="dialog"]')) {
      if (dialog.getAttribute('aria-label') !== officialTitle) continue
      const heading = dialog.querySelector('h2')?.firstChild
      if (!(heading instanceof TextNode) || heading.data !== officialTitle) continue
      const first = Array.from(dialog.querySelectorAll('p')).find(p => p.textContent === paragraphs[0])
      const original = first?.parentElement
      if (!original || original.hidden || original.children.length !== paragraphs.length
        || !Array.from(original.children).every((node, index) =>
          node.tagName === 'P' && node.textContent === paragraphs[index])) continue

      const replacement = document.createElement('div')
      replacement.className = original.className
      for (const key of ['welcomeDesktop', 'welcomeCloud', 'welcomePreview'] as const) {
        const paragraph = document.createElement('p')
        paragraph.textContent = t(key)
        if (key === 'welcomeCloud') {
          const link = document.createElement('a')
          link.href = 'https://app.joyhouse.chat/life-os'
          link.target = '_blank'
          link.rel = 'noopener noreferrer'
          link.textContent = t('welcomeWebLink')
          link.style.color = 'var(--dsw-alias-state-business-primary)'
          link.style.textDecoration = 'underline'
          paragraph.append(' ', link)
        }
        replacement.append(paragraph)
      }
      active = { heading, dialog, original, replacement, officialTitle, officialBody, title }
      heading.data = title
      dialog.setAttribute('aria-label', title)
      original.hidden = true
      original.after(replacement)
      return
    }
  }

  const observer = new view.MutationObserver(update)
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['aria-label'] })
  update()
  return () => {
    observer.disconnect()
    restore()
  }
}
