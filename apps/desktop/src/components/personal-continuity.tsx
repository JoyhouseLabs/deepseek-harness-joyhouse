import type { GrantList, LocalDraft, OpenGrant } from './personal-continuity-api'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { personal } from './personal-continuity-api'
import { PersonalDeviceJob } from './personal-device-job'

const actionStyle = 'self-start rounded-lg border border-default px-3 py-2 enabled:cursor-pointer disabled:opacity-50'

export function PersonalContinuity({ close, quick = false }: { close: () => void, quick?: boolean }) {
  const { t } = useTranslation()
  const focusDraftRef = useRef(quick)
  const editorRef = useRef<HTMLTextAreaElement>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [list, setList] = useState<GrantList | null>(null)
  const [scope, setScope] = useState<OpenGrant | null>(null)
  const [text, setText] = useState('')
  const [base, setBase] = useState('')
  const [message, setMessage] = useState('')
  const [signedOut, setSignedOut] = useState(false)
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [jobKey, setJobKey] = useState(0)
  const [decision, setDecision] = useState<{ message: string, proceed: () => void } | null>(null)
  const aliveRef = useRef(true)
  const lockRef = useRef(false)
  const generationRef = useRef(0)
  const liveRef = useRef({ list, scope, text, base })
  liveRef.current = { list, scope, text, base }

  function reset() {
    generationRef.current++
    setDecision(null)
    lockRef.current = false
    setBusy(false)
    setScope(null)
    setList(null)
    setText('')
    setBase('')
    setCode('')
    setSignedOut(true)
    setMessage('personal.reconnect')
  }
  async function read(nextId?: string, preserve = false) {
    if (lockRef.current)
      return
    setDecision(null)
    const seq = ++generationRef.current
    lockRef.current = true
    setBusy(true)
    setMessage('')
    try {
      const value = await personal<GrantList>('list')
      if (!aliveRef.current || generationRef.current !== seq)
        return
      const prior = liveRef.current
      const own = prior.list?.owner === value.owner
      const active = value.grants.filter(g => !g.stale)
      const quickTarget = focusDraftRef.current ? active.find(g => g.id === value.lastGrant)?.id ?? (active.length === 1 ? active[0]?.id : undefined) : undefined
      const id = nextId ?? (own ? prior.scope?.grant.id : undefined) ?? quickTarget
      const oldGrant = own && prior.scope ? value.grants.find(g => g.id === prior.scope?.grant.id) : null
      if (oldGrant?.stale && prior.text) {
        value.recoveries = [...value.recoveries.filter(r => r.grantId !== oldGrant.id), { grantId: oldGrant.id, practiceId: oldGrant.practiceId, text: prior.text }]
      }
      setList(value)
      setSignedOut(false)
      setCode('')
      setJobKey(k => k + 1)
      if (!id || !value.grants.some(g => g.id === id && !g.stale)) {
        setScope(null)
        setText('')
        setBase('')
        if (id)
          setMessage(value.grants.some(g => g.id === id && g.stale) ? 'personal.changed' : 'personal.scopeClosed')
        return
      }
      const opened = await personal<OpenGrant>('open', { owner: value.owner, grantId: id })
      if (!aliveRef.current || generationRef.current !== seq)
        return
      setScope(opened)
      if (!(preserve && own && prior.scope?.grant.id === id && prior.text !== '')) {
        setText(opened.draft?.text ?? '')
        setBase(opened.draft?.revision ?? opened.revision)
      }
      else {
        setBase(prior.base)
        setText(prior.text)
      }
      if (opened.offline)
        setMessage('personal.offline')
    }
    catch (err) {
      if (!aliveRef.current || generationRef.current !== seq)
        return
      if (String(err) === 'JOYHOUSE_ACCOUNT_EXPIRED') {
        reset()
        return
      }
      setScope(null)
      setText('')
      setBase('')
      setList(null)
      setMessage(['PERSONAL_REVOKED', 'PERSONAL_OFFLINE_EXPIRED'].includes(String(err)) ? 'personal.scopeClosed' : 'personal.retry')
    }
    finally {
      if (generationRef.current === seq) {
        lockRef.current = false
        setBusy(false)
      }
    }
  }

  const readOnConnection = useEffectEvent((preserve = false) => void read(undefined, preserve))
  useEffect(() => {
    const requestGeneration = generationRef
    aliveRef.current = true
    dialogRef.current?.showModal()
    readOnConnection()
    const resetListener = listen('joyhouse-continuity-reset', () => {
      if (aliveRef.current)
        reset()
    })
    const connected = () => readOnConnection(true)
    window.addEventListener('online', connected)
    return () => {
      aliveRef.current = false
      requestGeneration.current++
      lockRef.current = false
      window.removeEventListener('online', connected)
      void resetListener.then(remove => remove()).catch(() => {})
    }
  }, [])
  useEffect(() => {
    if (!list)
      return

    const until = scope ? Math.min(Date.parse(scope.cacheUntil), list.displayUntil) : list.displayUntil
    const timer = window.setTimeout(() => {
      generationRef.current++
      setDecision(null)
      lockRef.current = false
      setBusy(false)
      setScope(null)
      setList(null)
      setText('')
      setBase('')
      setMessage('personal.scopeClosed')
    }, Math.max(0, until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [scope, list])

  useEffect(() => {
    if (scope && focusDraftRef.current && !busy && editorRef.current && !editorRef.current.disabled) {
      focusDraftRef.current = false
      editorRef.current.focus()
    }
  }, [scope, busy])

  async function persist(submit: boolean) {
    if (!scope || !list || lockRef.current || base !== scope.revision || !text.trim())
      return
    const seq = generationRef.current
    const owner = list.owner
    const grantId = scope.grant.id
    lockRef.current = true
    setBusy(true)
    setMessage('')
    try {
      const result = await personal<{ draft: LocalDraft }>('save', { owner, grantId, revision: base, text, operationId: crypto.randomUUID() })
      if (!aliveRef.current || generationRef.current !== seq)
        return
      setScope({ ...scope, draft: result.draft })
      if (!submit) {
        setMessage('personal.savedLocal')
        return
      }
      setScope({ ...scope, draft: { ...result.draft, sent: true } })
      await personal('submit', { owner, grantId })
      if (!aliveRef.current || generationRef.current !== seq)
        return
      setText('')
      setScope({ ...scope, draft: null })
      setMessage('personal.savedCloud')
    }
    catch (err) {
      if (!aliveRef.current || generationRef.current !== seq)
        return
      if (String(err) === 'JOYHOUSE_ACCOUNT_EXPIRED') {
        reset()
        return
      }
      if (String(err) === 'PERSONAL_REVOKED') {
        setScope(null)
        setList(null)
        setText('')
        setBase('')
        setMessage('personal.scopeClosed')
        return
      }
      if (String(err) === 'PERSONAL_TEXT') {
        setScope(s => s ? { ...s, draft: s.draft ? { ...s.draft, sent: false } : null } : null)
        setMessage('personal.revise')
      }
      else if (String(err) === 'PERSONAL_CONFLICT') {
        lockRef.current = false
        await read(grantId, true)
        if (aliveRef.current)
          setMessage('personal.changed')
      }
      else { setMessage('personal.retry') }
    }
    finally {
      if (generationRef.current === seq) {
        lockRef.current = false
        setBusy(false)
      }
    }
  }
  async function login() {
    if (lockRef.current)
      return
    lockRef.current = true
    setBusy(true)
    try {
      const r = await invoke<{ phase: string, code?: string }>('joyhouse_account', { method: code ? 'reopen' : 'start' })
      setCode(r.code ?? '')
      lockRef.current = false
      if (r.phase === 'active')
        await read()
    }
    catch { setMessage('personal.retry') }
    finally {
      lockRef.current = false
      setBusy(false)
    }
  }
  function closeSafe() {
    if (scope && text !== (scope.draft?.text ?? '')) {
      setDecision({ message: 'personal.leave', proceed: close })
    }
    else {
      close()
    }
  }
  const mismatch = scope && base !== scope.revision
  return (
    <dialog
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault()
        closeSafe()
      }}
      className="m-auto w-[min(640px,95vw)] max-h-[90vh] overflow-y-auto rounded-2xl bg-surface p-6 text-foreground shadow-xl backdrop:bg-black/40"
      aria-labelledby="personal-heading"
    >
      <header className="flex items-center justify-between gap-4">
        <h2 id="personal-heading" className="text-lg font-semibold">{t('personal.title')}</h2>
        <button type="button" onClick={closeSafe}>{t('personal.close')}</button>
      </header>
      {decision && (
        <section role="alert" className="my-3 rounded-lg border border-default p-3">
          <p>{t(decision.message)}</p>
          <button
            type="button"
            className={actionStyle}
            onClick={() => {
              setDecision(null)
              decision.proceed()
            }}
          >
            {t('personal.proceed')}
          </button>
          <button type="button" className={actionStyle} onClick={() => setDecision(null)}>{t('personal.keepEditing')}</button>
        </section>
      )}
      <div inert={Boolean(decision)} className="mt-4 flex flex-col gap-4">
        {signedOut && (
          <div>
            <button type="button" className={actionStyle} disabled={busy} onClick={() => void login()}>{t('personal.login')}</button>
            {' '}
            {code}
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <button className={actionStyle} type="button" disabled={busy} onClick={() => void read(undefined, true)}>{t('personal.refresh')}</button>
          <button className={actionStyle} type="button" onClick={() => void personal('manage').catch(() => setMessage('personal.retry'))}>{t('personal.manage')}</button>
        </div>
        {list && (
          <>
            {list.offline && <p>{t('personal.offline')}</p>}
            {!list.grants.length && <p>{t('personal.empty')}</p>}
            <div className="flex flex-wrap gap-2">
              {list.grants.filter(g => !g.stale).map(g => (
                <button
                  key={g.id}
                  className={actionStyle}
                  disabled={busy}
                  type="button"
                  aria-pressed={scope?.grant.id === g.id}
                  onClick={() => {
                    if (scope && g.id !== scope.grant.id && text !== (scope.draft?.text ?? ''))
                      setDecision({ message: 'personal.leave', proceed: () => void read(g.id) })
                    else void read(g.id)
                  }}
                >
                  {g.title}
                </button>
              ))}
            </div>
          </>
        )}
        {list?.recoveries?.map(r => (
          <details key={r.grantId}>
            <summary>{t('personal.recovered')}</summary>
            <p className="whitespace-pre-wrap">{r.text}</p>
            {scope?.grant.practiceId === r.practiceId && (
              <button
                type="button"
                disabled={busy || scope.draft?.sent}
                className={actionStyle}
                onClick={() => {
                  const replace = () => {
                    setText(r.text)
                    setBase(scope.revision)
                  }
                  if (text && text !== r.text)
                    setDecision({ message: 'personal.replace', proceed: replace })
                  else replace()
                }}
              >
                {t('personal.useRecovered')}
              </button>
            )}
          </details>
        ))}
        {scope && (
          <>
            <h3 className="font-semibold">{scope.grant.title}</h3>
            <p>{t('personal.until', { time: new Date(scope.cacheUntil).toLocaleTimeString() })}</p>
            {scope.sources.map(s => (
              <details key={s.id}>
                <summary>{s.label}</summary>
                <p className="whitespace-pre-wrap">{s.text}</p>
              </details>
            ))}
            <button className="self-start underline" type="button" onClick={() => void personal('website', { owner: scope.owner, grantId: scope.grant.id }).catch(() => setMessage('personal.retry'))}>{t('personal.website')}</button>
            <label>
              {t('personal.draft')}
              <textarea ref={editorRef} className="block w-full rounded-lg border border-default bg-surface p-2" rows={3} maxLength={300} value={text} disabled={busy || scope.draft?.sent} onChange={e => setText(e.target.value)} />
            </label>
            {mismatch && (
              <div>
                <p>{t('personal.changed')}</p>
                <button type="button" className={actionStyle} onClick={() => setBase(scope.revision)}>{t('personal.reviewed')}</button>
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <button type="button" className={actionStyle} disabled={busy || Boolean(mismatch) || !text.trim() || scope.draft?.sent} onClick={() => void persist(false)}>{t('personal.local')}</button>
              <button type="button" className={actionStyle} disabled={busy || Boolean(mismatch) || !text.trim() || scope.offline} onClick={() => void persist(true)}>{t(scope.draft?.sent ? 'personal.retrySave' : 'personal.submit')}</button>
            </div>
          </>
        )}
        {message && <p role="status">{t(message)}</p>}
        {list && !list.offline && <PersonalDeviceJob key={list.owner + jobKey} owner={list.owner} grants={list.grants} initial={list.job} refresh={() => void read(undefined, true)} />}
      </div>
    </dialog>
  )
}
