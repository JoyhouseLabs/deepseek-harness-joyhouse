/** Change the stock new-conversation hint without replacing the editor or its session. */
export function observeComposerHint(document: Document, stockHint: () => string, productHint: () => string): () => void {
  const view = document.defaultView
  if (!view || !document.body) return () => {}
  const TextNode = view.Text
  const patched = new Map<Element, string>()
  const placeholder = '[data-composer-placeholder]'
  const input = '[data-composer-input]'

  function update() {
    const original = stockHint()
    if (original === 'placeholder.hero') return
    const next = productHint()
    for (const node of patched.keys()) if (!node.isConnected) patched.delete(node)
    for (const node of document.querySelectorAll(`${placeholder}, ${input}`)) {
      const current = node.matches(placeholder) ? node.textContent : node.getAttribute('data-placeholder')
      if (current !== original) continue
      patched.set(node, original)
      if (node.matches(placeholder)) {
        const content = node.firstChild
        if (content instanceof TextNode && content.data !== next) content.data = next
      } else {
        if (current !== next) node.setAttribute('data-placeholder', next)
        if (node.getAttribute('aria-label') === original) node.setAttribute('aria-label', next)
      }
    }
  }

  const observer = new view.MutationObserver(update)
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-placeholder'] })
  update()
  return () => {
    observer.disconnect()
    for (const [node, original] of patched) {
      if (node.matches(placeholder)) {
        if (node.textContent === productHint() && node.firstChild instanceof TextNode) node.firstChild.data = original
      } else if (node.getAttribute('data-placeholder') === productHint()) {
        node.setAttribute('data-placeholder', original)
        if (node.getAttribute('aria-label') === productHint()) node.setAttribute('aria-label', original)
      }
    }
  }
}
