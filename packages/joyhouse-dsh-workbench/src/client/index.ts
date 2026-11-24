/** JoyHouse product onboarding and workbench entries in documented DSH slots. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: supplies the layout-owned `sidebar` slot declaration used by the
// sidebar package's exported contract.
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings-models/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import {JoyhouseAccountMenu} from './account-menu.tsx'
import {hasJoyHouseDesktopHost,registerPersonalShortcut} from './account-bridge.ts'
import { product } from './product.ts'
import { createNavigation } from '@joyhouse/ui'
import { createWorkspaceDock } from './workspace-dock.ts'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { WorkspaceHost, WorkspaceMount } from './workspace-host.tsx'
import { WorkbenchPanel } from './workbench-action.tsx'
import { LifeOSBrandMark, LifeOSBrandName, LifeOSHeroBrand } from './brand.tsx'
import { JoyHouseSidebarActions } from './sidebar-actions.tsx'
import { en, zh, type JoyHouseKey } from './locales.ts'
import { DisabledAccountSwitch, ProviderCardSwitch } from './provider-switch.tsx'
import { modelSettingsNamespace, type ModelAvailability } from '../model-availability.ts'
import { observeComposerHint } from './composer-hint.ts'
import { ModelSetup } from './model-setup.tsx'
import { supportLegacyModelMenu } from './model-menu-placement.ts'
import { observeLifeOSWelcome } from './welcome-notice.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** JoyHouse product onboarding and workbench copy. */
    'joyhouse.workbench': JoyHouseKey
  }
}

const NS = 'joyhouse.workbench'

/** The client services required for locale-aware onboarding and sidebar UI. */
export const inject = ['slots', 'locale', 'layout', 'configForms']

/**
 * Registers the workbench trigger and knowledge entry in the official sidebar.
 * @param ctx - DSH browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'joyhouse-workbench: copy dictionaries')
  const t = ctx.locale.bind(NS)
  if (product.edition === 'life' && typeof document !== 'undefined') {
    if (hasJoyHouseDesktopHost()) {
      ctx.effect(registerPersonalShortcut, 'joyhouse-workbench: open personal preparation')
      ctx.slots.inject('settings.models.sign-in', () => ctx.slots.register({
        name: 'settings.models.sign-in', priority: -100, locale: NS, inject: () => ({ t }),
      }, ModelSetup))
    }
    ctx.effect(() => observeLifeOSWelcome(document, ctx.locale.bind('settings.models'), t), 'joyhouse-workbench: welcome notice')
    const conversation = ctx.locale.bind('conversation')
    ctx.effect(() => observeComposerHint(document, () => conversation('placeholder.hero'), () => t('composerHint')), 'joyhouse-workbench: conversation hint')
    ctx.effect(() => supportLegacyModelMenu(document), 'joyhouse-workbench: legacy model menu placement')
  }

  const form = ctx.configForms.get<ModelAvailability>(modelSettingsNamespace)
  ctx.slots.inject('settings.models.provider-card', () => {
    const disposers = ['llm-pi-ai', 'llm-deepseek', 'llm-deepseek-account'].map(key => ctx.slots.register({
      name: 'settings.models.provider-card', key, inject: () => ({ form, t }),
    }, ProviderCardSwitch))
    return () => { for (const dispose of disposers) dispose() }
  })
  ctx.slots.inject('settings.models.footer', () => ctx.slots.register({
    name: 'settings.models.footer', id: 'joyhouse-disabled-deepseek-account', inject: () => ({ form, t }),
  }, DisabledAccountSwitch))

  if (hasJoyHouseDesktopHost()) ctx.slots.inject('settings.launcher', () => ctx.slots.register({
    name: 'settings.launcher', priority: -100, locale: NS, inject: () => ({t}),
  }, JoyhouseAccountMenu))

  const panelId = 'joyhouse-workspaces' as MainPanelId
  const dock = createWorkspaceDock()
  const navigation = createNavigation(active => {
    if (active) ctx.layout.selectPanel(panelId)
    else if (ctx.layout.panelInfo.getSnapshot().activePanelId === panelId) ctx.layout.selectPanel(null)
  })
  ctx.effect(() => ctx.layout.panelInfo.subscribe(() => {
    if (ctx.layout.panelInfo.getSnapshot().activePanelId !== panelId) navigation.chat()
  }), 'joyhouse-workbench: native navigation')
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main', key: panelId, inject: () => ({ dock }),
  }, WorkspaceMount))
  ctx.provide('joyhouseNavigation', navigation)
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'joyhouse-workspaces',
    children: { 'joyhouse.workspace': { kind: 'list', scope: 'root' } },
    inject: () => ({ t, navigation, dock }),
  }, WorkspaceHost))
  if (product.edition === 'life') {
  ctx.slots.inject('joyhouse.workspace', () => ctx.slots.register({
    name: 'joyhouse.workspace', id: 'workbench', inject: () => ({ t }),
  }, WorkbenchPanel))

  ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
    name: 'sidebar.footer.action',
    id: 'joyhouse-workbench',
    order: -10,
    inject: () => ({ t, navigation }),
  }, JoyHouseSidebarActions))

  }

  ctx.slots.inject('sidebar.brand.mark', () => ctx.slots.register({
    name: 'sidebar.brand.mark', priority: -100,
  }, LifeOSBrandMark))
  ctx.slots.inject('sidebar.brand.name', () => ctx.slots.register({
    name: 'sidebar.brand.name', priority: -100,
  }, LifeOSBrandName))
  if (product.edition === 'life') {
    ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({
      name: 'conversation.hero.brand.mark', priority: -100, locale: NS,
    }, LifeOSHeroBrand))
  }
}
