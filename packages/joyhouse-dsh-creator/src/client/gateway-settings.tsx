import { useEffect,useState } from 'react';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
import type {} from '@deepseek-ai/dsh-client-ui-settings/client';
import type { ClientApi } from './api.ts';
import type { Translate } from './locales.ts';
import { ProviderSettings,type Config } from './production.tsx';
import { CSS } from './styles.ts';

const SETTINGS_CSS = `
.creator.creator-gateway-settings {
  display: grid;
  gap: 12px;
  align-content: start;
  height: auto;
  max-width: 720px;
  overflow: visible;
  background: transparent;
  font-size: 14px;
  line-height: 22px;
}
.creator-gateway-settings > h1 {
  font-weight: 500;
  line-height: 24px;
}
.creator-gateway-settings > .production > details {
  margin: 0;
  padding: 12px 14px;
  border: .5px solid var(--line);
  border-radius: var(--dsw-radius-xl, 18px);
  background: var(--paper);
}
.creator-gateway-settings > .production > details > summary {
  color: var(--ink);
  font-weight: 500;
}
.creator-gateway-settings p {
  margin: 8px 0;
  line-height: inherit;
  overflow-wrap: anywhere;
}
.creator-gateway-settings .gateway-model-ids {
  color: var(--muted);
  font-size: 13px;
  line-height: 20px;
}
.creator-gateway-settings .actions {
  margin: 8px 0;
}
.creator-gateway-settings button,
.creator-gateway-settings .actions a {
  font-size: 12px;
  line-height: 18px;
}
.creator-gateway-settings button {
  min-height: 28px;
  padding: 0 10px;
  border: .5px solid var(--dsw-alias-border-l3);
  border-radius: var(--dsw-radius-sm, 8px);
  background: transparent;
}
.creator-gateway-settings button:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover);
}
.creator-gateway-settings .actions a {
  color: var(--accent);
  text-underline-offset: 2px;
}
`;

export function CreatorGatewaySettings({api,t}:PropsRuntime<'settings.section'> & {api:ClientApi;t:Translate}):React.JSX.Element {
    const [config,setConfig]=useState<Config|null>(null),[error,setError]=useState(false);
    async function refresh(){try{setConfig(await api<Config>('media.config'));setError(false);}catch{setError(true);}}
    useEffect(()=>{let cancelled=false;void api<Config>('media.config').then(c=>{if(!cancelled)setConfig(c);}).catch(()=>{if(!cancelled)setError(true);});return()=>{cancelled=true;};},[api]);
    return <section className="creator creator-gateway-settings">
        <style>{CSS}{SETTINGS_CSS}</style>
        <h1>{t('mediaGateway')}</h1>
        <div className="production">
            {error && <p role="alert">{t('networkError')} <button onClick={()=>void refresh()}>{t('refresh')}</button></p>}
            {config && <ProviderSettings expanded api={api} t={t} config={config} changed={()=>void refresh()}/>}
        </div>
    </section>;
}
