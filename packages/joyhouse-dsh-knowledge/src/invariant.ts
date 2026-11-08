/** Package invariant companion for the JoyHouse product contribution. */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@joyhouse/dsh-knowledge'

/** Cordis companion plugin name. */
export const name = 'joyhouse-dsh-knowledge-invariant'
/** Service needed to reserve package ownership. */
export const inject = ['invariants']

/**
 * No Host runtime invariant: both Client slot registrations follow the DSH
 * client loader's disposal lifecycle, while native activation belongs to Tauri.
 */
const install: InvariantInstaller = () => {}

/** Registers the package invariant companion. */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
