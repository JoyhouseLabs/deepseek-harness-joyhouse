import type { PersonalGrant, PersonalJob } from './personal-continuity-api'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { personal, prepareFromNote, readSelectedNote } from './personal-continuity-api'

interface Props { owner: string, grants: PersonalGrant[], initial: PersonalJob | null, refresh: () => void }

export function PersonalDeviceJob({ owner, grants, initial, refresh }: Props) {
  const { t } = useTranslation()
  const [job, setJob] = useState(initial)
  const [text, setText] = useState(initial?.pendingResult ?? '')
  const [note, setNote] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const lockRef = useRef(false)
  const versionRef = useRef(0)
  useEffect(() => () => {
    versionRef.current++
  }, [])
  const id = job?.id
  const pending = Boolean(job?.pendingResult)
  const refreshOnRevocation = useEffectEvent(refresh)
  useEffect(() => {
    if (!id || pending)
      return
    let live = true
    async function renew() {
      if (lockRef.current || !live || document.visibilityState !== 'visible')
        return
      try {
        const result = await personal<{ job: PersonalJob }>('heartbeat', { owner, jobId: id })
        if (live)
          setJob(result.job)
      }
      catch (err) {
        if (!live)
          return
        if (['PERSONAL_REVOKED', 'PERSONAL_CONFLICT', 'JOYHOUSE_ACCOUNT_EXPIRED'].includes(String(err))) {
          versionRef.current++
          setNote('')
          setText('')
          setJob(null)
          refreshOnRevocation()
        }
        setStatus('personal.jobRecheck')
      }
    }
    const timer = window.setInterval(() => void renew(), 30000)
    return () => {
      live = false
      window.clearInterval(timer)
    }
  }, [id, pending, owner])

  async function run(action: 'claim' | 'result') {
    if (lockRef.current)
      return
    const seq = versionRef.current
    lockRef.current = true
    setBusy(true)
    setStatus('')
    try {
      if (action === 'claim') {
        const result = await personal<{ job: PersonalJob | null }>('claim', { owner, operationId: crypto.randomUUID() })
        if (versionRef.current !== seq)
          return
        setJob(result.job)
        setText(result.job?.pendingResult ?? '')
        setNote('')
        if (!result.job)
          setStatus('personal.noJob')
      }
      else if (job) {
        const exact = job.pendingResult ?? text
        setJob({ ...job, pendingResult: exact })
        await personal('result', { owner, jobId: job.id, text: exact })
        if (versionRef.current !== seq)
          return
        setJob(null)
        setNote('')
        setText('')
        setStatus('personal.resultReady')
      }
    }
    catch (reason) {
      if (versionRef.current !== seq)
        return
      if (['PERSONAL_REVOKED', 'PERSONAL_CONFLICT', 'JOYHOUSE_ACCOUNT_EXPIRED'].includes(String(reason))) {
        versionRef.current++
        setJob(null)
        setNote('')
        setText('')
        refresh()
        setStatus('personal.jobRecheck')
      }
      else if (String(reason) === 'PERSONAL_TEXT' && job) {
        setJob({ ...job, pendingResult: null })
        setStatus('personal.revise')
      }
      else { setStatus('personal.retry') }
    }
    finally {
      lockRef.current = false
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-2 border-t border-default pt-4">
      <h3 className="font-semibold">{t('personal.jobs')}</h3>
      {!job && <button className="self-start underline" type="button" disabled={busy} onClick={() => void run('claim')}>{t('personal.claim')}</button>}
      {job && (
        <>
          <p>{t('personal.jobTarget', { title: grants.find(g => g.id === job.grantId)?.title ?? job.grantId })}</p>
          <label>
            {t('personal.pickNote')}
            <input
              type="file"
              accept=".md,.markdown,.txt"
              className="block"
              disabled={busy || Boolean(job.pendingResult)}
              onChange={async (event) => {
                const file = event.target.files?.[0]
                const seq = ++versionRef.current
                event.target.value = ''
                setNote('')
                setText('')
                setStatus('')
                if (!file)
                  return
                try {
                  const contents = await readSelectedNote(file)
                  if (seq === versionRef.current) {
                    setNote(contents)
                    setText(prepareFromNote(contents))
                  }
                }
                catch {
                  if (seq === versionRef.current)
                    setStatus('personal.badFile')
                }
              }}
            />
          </label>
          {note && (
            <details>
              <summary>{t('personal.original')}</summary>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap">{note}</pre>
            </details>
          )}
          <label>
            {t('personal.resultPreview')}
            <textarea className="block w-full rounded-lg border border-default bg-surface p-2" maxLength={300} value={text} readOnly={Boolean(job.pendingResult)} onChange={e => setText(e.target.value)} />
          </label>
          <button type="button" className="self-start underline" disabled={busy || !text.trim() || (!note && !job.pendingResult)} onClick={() => void run('result')}>{t(job.pendingResult ? 'personal.retryResult' : 'personal.sendResult')}</button>
        </>
      )}
      {status && <p role="status">{t(status)}</p>}
    </section>
  )
}
