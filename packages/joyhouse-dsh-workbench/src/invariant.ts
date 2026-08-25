/** Package invariant companion for the static JoyHouse P0 contribution. */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@joyhouse/dsh-workbench'

/** Cordis companion plugin name. */
export const name = 'joyhouse-dsh-workbench-invariant'
/** Service needed to reserve package ownership. */
export const inject = ['invariants']

/**
 * No runtime invariant: P0 owns only one sidebar registration whose lifecycle
 * is covered by the DSH client plugin's loader disposal semantics.
 */
const install: InvariantInstaller = () => {}

/** Registers the P0 package invariant companion. */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
