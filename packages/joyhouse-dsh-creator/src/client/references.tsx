import { useState, type ReactNode } from 'react';
import type { Reference } from '../contracts.ts';
import { referencePage, referenceSearchUrl, type ReferenceFilter, type ReferenceSort } from '../reference-query.ts';
import { ReferenceForm, type Mutate } from './panels.tsx';
import type { Translate } from './locales.ts';

export function References({identityId,references,selected,onSelection,t,busy,mutate,dirty,clean,onError,analysis}:{
    identityId:string; references:Reference[]; selected:string[]; onSelection:(ids:string[])=>void;
    t:Translate; busy:boolean; mutate:Mutate; dirty:()=>void; clean:()=>void; onError:(message:string)=>void; analysis:ReactNode;
}):React.JSX.Element {
    const [query,setQuery]=useState(''), [filter,setFilter]=useState<ReferenceFilter>('all'), [sort,setSort]=useState<ReferenceSort>('newest');
    const [page,setPage]=useState(1), [pageSize,setPageSize]=useState(10), [adding,setAdding]=useState(false), [searching,setSearching]=useState(false);
    const [webQuery,setWebQuery]=useState(''), [engine,setEngine]=useState<'bing'|'google'>('bing');
    const result=referencePage(references,{identityId,query,filter,sort,selected,page,pageSize});
    const searchUrl=referenceSearchUrl(webQuery,engine);
    const picked=references.filter(r=>r.identityId===identityId&&selected.includes(r.id));
    const clearFilters=()=>{setQuery('');setFilter('all');setPage(1);};
    const pagination=<div className="reference-pagination" aria-label={t('refPagination')}>
        <span>{t('refResults')} {result.matched} / {result.total} · {t('refPage')} {result.page} / {result.pages}</span>
        <div className="actions"><button disabled={result.page===1} onClick={()=>setPage(result.page-1)}>{t('refPrevious')}</button><button disabled={result.page===result.pages} onClick={()=>setPage(result.page+1)}>{t('refNext')}</button><label>{t('refPageSize')}<select aria-label={t('refPageSize')} value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);}}>{[10,20,50].map(size=><option key={size} value={size}>{size}</option>)}</select></label></div>
    </div>;
    return <section className="references-workspace">
        <div className="top"><h2>{t('references')}</h2><div className="actions"><button className="primary" aria-expanded={adding} aria-controls="creator-add-reference" onClick={()=>setAdding(!adding)}>{t('addReference')}</button><button aria-expanded={searching} aria-controls="creator-find-reference" onClick={()=>setSearching(!searching)}>{t('refFindOnline')}</button></div></div>
        <p className="muted">{t('selectedSourcesHelp')}</p>
        <section id="creator-find-reference" className="card" hidden={!searching}><h3>{t('refFindOnline')}</h3><p className="muted">{t('refOnlineHelp')}</p><div className="reference-tools"><label className="field">{t('refWebQuery')}<input type="search" maxLength={500} value={webQuery} onChange={e=>setWebQuery(e.target.value)}/></label><label className="field">{t('refSearchEngine')}<select value={engine} onChange={e=>setEngine(e.target.value as 'bing'|'google')}><option value="bing">Bing</option><option value="google">Google</option></select></label></div><div className="actions">{searchUrl?<a className="reference-search-link" href={searchUrl} target="_blank" rel="noopener noreferrer">{t('refOpenSearch')} ↗</a>:<button disabled>{t('refOpenSearch')}</button>}<button onClick={()=>setAdding(true)}>{t('refPasteFound')}</button></div></section>
        <div id="creator-add-reference" hidden={!adding}><ReferenceForm t={t} identityId={identityId} busy={busy} mutate={mutate} dirty={dirty} clean={()=>{clean();clearFilters();setSort('newest');}} onError={onError}/></div>
        <div className="references-columns"><div>
            <div className="reference-tools"><label className="field">{t('refLocalSearch')}<input type="search" maxLength={500} placeholder={t('refSearchPlaceholder')} value={query} onChange={e=>{setQuery(e.target.value);setPage(1);}}/></label><label className="field">{t('refFilter')}<select value={filter} onChange={e=>{setFilter(e.target.value as ReferenceFilter);setPage(1);}}>{(['all','own','reference','selected'] as const).map(value=><option key={value} value={value}>{t(value==='all'?'refAll':value==='reference'?'other':value)}</option>)}</select></label><label className="field">{t('refSort')}<select value={sort} onChange={e=>{setSort(e.target.value as ReferenceSort);setPage(1);}}>{(['newest','oldest','title'] as const).map(value=><option key={value} value={value}>{t(value==='newest'?'refNewest':value==='oldest'?'refOldest':'refByTitle')}</option>)}</select></label></div>
            <div className="reference-selection"><div className="actions"><strong>{t('selected')} {picked.length}/10</strong><button disabled={!picked.length} onClick={()=>onSelection([])}>{t('refClearSelection')}</button></div><small>{t('refSelectionHelp')}</small>{!!picked.length&&<details><summary>{t('refShowSelection')}</summary>{picked.map(r=><button className="reference-chip" key={r.id} aria-label={`${t('refUnselect')} ${r.title}`} onClick={()=>onSelection(selected.filter(id=>id!==r.id))}>{r.title} ×</button>)}</details>}</div>
            {pagination}
            {!result.items.length&&<div className="empty"><p>{t(result.total?'refNoMatches':'noReferences')}</p>{result.total>0?<button onClick={clearFilters}>{t('refClearFilters')}</button>:<button onClick={()=>setAdding(true)}>{t('addReference')}</button>}</div>}
            <div className="reference-list">{result.items.map(r=><section className="card reference-item" key={r.id}>
                <div className="source-head"><label><input type="checkbox" checked={selected.includes(r.id)} disabled={!selected.includes(r.id)&&picked.length>=10} onChange={e=>onSelection(e.target.checked?[...selected,r.id]:selected.filter(id=>id!==r.id))}/><strong>{r.title}</strong></label><button disabled={busy} onClick={()=>{if(confirm(t('deleteConfirm')))void mutate('reference.remove',{identityId,id:r.id});}}>{t('remove')}</button></div>
                <small>{t(r.ownership==='own'?'own':'other')} · {new Date(r.created).toLocaleDateString()}</small>
                <p className="reference-excerpt">{r.content.replace(/\s+/g,' ').slice(0,180)}{r.content.length>180?'…':''}</p>
                <details><summary>{t('referencePreview')}</summary>{r.url&&<p><a href={r.url} target="_blank" rel="noopener noreferrer">{r.url}</a></p>}<pre>{r.content}</pre></details>
            </section>)}</div>
            {result.pages>1&&pagination}
        </div><aside className="reference-analysis"><details><summary>{t('analyze')}</summary>{analysis}</details></aside></div>
    </section>;
}
