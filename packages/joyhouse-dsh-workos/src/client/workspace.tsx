import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { ClientApi } from './api.ts';
import { zh, type Key, type Translate } from './locales.ts';
import type { ConnectionInfo, ResearchPlan, ResearchTask, RemoteTask } from '../contracts.ts';
import { css } from './styles.ts';

const blank = (): ResearchPlan => ({ title: '', projectId: '', objective: '', sources: [], steps: [], criteria: [] });
export function Workspace({ api, t, controls }: { api: ClientApi; t: Translate; controls: ReactNode; close: () => void }): React.JSX.Element {
  const [tasks, setTasks] = useState<ResearchTask[]>([]), [current, setCurrent] = useState<ResearchTask | null>(null);
  const [plan, setPlan] = useState<ResearchPlan>(blank), [editing, setEditing] = useState(false);
  const [connection, setConnection] = useState<ConnectionInfo>({ configured: false, origin: null });
  const [remote, setRemote] = useState<RemoteTask | null>(null), [session, setSession] = useState<{projects: string[]; sourceOrigins: string[]} | null>(null);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [failure, setFailure] = useState(false), [confirm, setConfirm] = useState(false), [note, setNote] = useState('');
  const dirty = editing && JSON.stringify(plan) !== JSON.stringify(current?.plan ?? blank());
  const frozen = !!current && current.phase !== 'draft';
  async function load() {
    const value = await api<{tasks: ResearchTask[]; connection: ConnectionInfo}>('list');
    setTasks(value.tasks); setConnection(value.connection);
    return value.tasks;
  }
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setMessage(''); setFailure(false);
    try { await fn() } catch (e) { const key = e instanceof Error && e.message in zh ? e.message as Key : 'ERROR'; setMessage(t(key)); setFailure(true) } finally { setBusy(false) }
  }
  useEffect(() => { void act(async () => { await load() }) }, []);
  const choose = (task: ResearchTask | null) => { setCurrent(task); setPlan(task?.plan ?? blank()); setEditing(true); setRemote(null); setConfirm(false); setNote(''); setMessage('') };
  const edit = (key: keyof ResearchPlan, value: string) => { setPlan(p => ({ ...p, [key]: ['sources', 'steps', 'criteria'].includes(key) ? value.split('\n') : value })); setConfirm(false) };
  const save = () => act(async () => {
    const value = await api<ResearchTask>('save', { ...(current ? { id: current.id, revision: current.revision } : {}), plan });
    setCurrent(value); setPlan(value.plan); await load(); setMessage(t('saved'));
  });
  const submit = () => act(async () => {
    if (!current || dirty || !confirm) return;
    try { const result = await api<RemoteTask>('submit', { id: current.id, revision: current.revision, confirm: true }); setRemote(result); setMessage(t('submittedHint')) }
    finally { const fresh = await load(); const value = fresh.find(x => x.id === current.id); if (value) { setCurrent(value); setPlan(value.plan) } setConfirm(false) }
  });
  const review = (decision: string) => act(async () => {
    if (!current || !remote) return;
    await api('review', { id: current.id, decision, note, artifacts: Object.fromEntries(remote.artifacts.map(x => [x.id, x.content_sha256])) });
    setRemote(await api<RemoteTask>('status', { id: current.id })); setMessage(t('reviewed')); setNote('');
  });
  const stateLabel = (status: string) => status in zh ? t(status as Key) : status;
  return <div className="workos" aria-busy={busy}><style>{css}</style>
    <header><div><small>JOYHOUSE · WORK OS</small><h1>{t('entry')}</h1>{busy && <span role="status">{t('loading')}</span>}<p>{t('subtitle')}</p></div>{controls}</header>
    {message && <div className={failure ? 'notice error' : 'notice'} role={failure ? 'alert' : 'status'}>{message}</div>}
    <div className="workos-body">
      <aside className="workos-list"><div className="list-heading"><h2>{t('research')}</h2><button disabled={busy || dirty} onClick={() => choose(null)}>＋ {t('newTask')}</button><button disabled={busy} onClick={() => void act(async () => { await load() })}>{t('refresh')}</button></div>
        {tasks.map(task => <button className="task-row" aria-pressed={current?.id === task.id} key={task.id} disabled={busy || dirty} onClick={() => choose(task)}><strong>{task.plan.title}</strong><span>{task.plan.projectId} · {t(task.phase)}</span></button>)}
        <div className="server"><h3>{t('connection')}</h3><p>{t(connection.configured ? 'connected' : 'disconnected')}</p>{connection.origin && <code>{connection.origin}</code>}<p>{t('connectHint')}</p>
          <button disabled={!connection.configured || busy} onClick={() => void act(async () => { setSession(await api('session')) })}>{t('session')}</button>
          {session && <><p>{t('projects')}: {session.projects.join(', ')}</p><p>{t('origins')}: {session.sourceOrigins.join(', ')}</p></>}
        </div>
      </aside>
      <main>{!editing ? <div className="empty"><h2>{t('empty')}</h2><p>{t('emptyHint')}</p><button className="primary" onClick={() => choose(null)}>{t('newTask')}</button></div> : <>
        <div className="detail-heading"><h2>{t('plan')}</h2><span>{current ? t(current.phase) : t('draft')}</span></div>
        <fieldset disabled={frozen || busy}><div className="fields">{(['title','projectId','objective','sources','steps','criteria'] as const).map(key => <label key={key} className={['title','projectId'].includes(key) ? '' : 'full'}>{t(({title:'taskTitle',projectId:'project',objective:'objective',sources:'sources',steps:'steps',criteria:'criteria'} as const)[key])}
          {['title','projectId'].includes(key) ? <input maxLength={key === 'title' ? 160 : 128} value={String(plan[key])} onChange={e => edit(key,e.target.value)}/> : <textarea rows={key === 'objective' ? 3 : 4} value={Array.isArray(plan[key]) ? (plan[key] as string[]).join('\n') : plan[key]} onChange={e => edit(key,e.target.value)}/>}
        </label>)}</div></fieldset>
        {!frozen && <div className="actions"><button className="primary" disabled={busy || !dirty} onClick={() => void save()}>{t('save')}</button><button disabled={busy || !dirty} onClick={() => { setPlan(current?.plan ?? blank()); setConfirm(false) }}>{t('discard')}</button></div>}
        <section className="execution"><h3>{t('destination')}</h3><p>{t('localHint')}</p><p>{t('disclosure')}</p><code>{connection.origin ?? t('disconnected')}</code>
          {frozen && <p>{t('frozen')}</p>}
          {current?.phase !== 'submitted' && <><label className="check"><input type="checkbox" checked={confirm} disabled={busy || dirty || !current || !connection.configured} onChange={e => setConfirm(e.target.checked)}/>{t('confirm')}</label><button className="primary" disabled={busy || dirty || !current || !confirm || !connection.configured} onClick={() => void submit()}>{t(current?.phase === 'dispatching' ? 'retry' : 'submit')}</button></>}
        </section>
        <section><div className="detail-heading"><h2>{t('results')}</h2><button disabled={busy || !current || current.phase === 'draft'} onClick={() => void act(async () => { if (current) setRemote(await api('status',{id:current.id})) })}>{t('refresh')}</button></div>
          {!remote ? <p>{t('noResults')}</p> : <><p className="run-state">{stateLabel(remote.run.status)}</p><p>{remote.run.progress.summary}</p>
            {remote.artifacts.map(a => <details key={a.id}><summary>{a.name}</summary><pre>{typeof a.content === 'string' ? a.content : JSON.stringify(a.content,null,2)}</pre><small>SHA-256: {a.content_sha256}</small></details>)}
            <label>{t('note')}<textarea rows={3} value={note} onChange={e => setNote(e.target.value)}/></label>
            <div className="actions"><button disabled={busy || !note.trim() || remote.run.status !== 'succeeded' || !remote.artifacts.length} onClick={() => void review('accepted')}>{t('accept')}</button><button disabled={busy || !note.trim() || remote.run.status !== 'succeeded' || !remote.artifacts.length} onClick={() => void review('changes_requested')}>{t('changes')}</button></div>
            {remote.reviews.length > 0 && <h3>{t('history')}</h3>}{remote.reviews.map((r,i) => <p key={i}>{r.decision === 'accepted' ? t('accept') : t('changes')}: {r.note}</p>)}
          </>}
        </section>
      </>}</main>
    </div>
  </div>;
}
