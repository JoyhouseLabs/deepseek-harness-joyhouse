/** Package invariant companion for the JoyHouse product contribution. */
import type { Context } from '@deepseek-ai/cordis';
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants';
const PACKAGE_NAME = '@joyhouse/dsh-creator';
/** Cordis companion plugin name. */
export const name = 'joyhouse-dsh-creator-invariant';
/** Service needed to reserve package ownership. */
export const inject = ['invariants'];
/**
 * Reserve package ownership without adding a global runtime invariant.
 * Client slots and Host resources follow Cordis disposal; the Host entry
 * independently enforces loopback binding before opening private storage.
 */
const install: InvariantInstaller = () => { };
/** Registers the package invariant companion. */
export const apply = (ctx: Context): Promise<() => void> => Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install));
