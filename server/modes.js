import { ARMS_RACE_ORDER } from '../shared/weapons.js';
import { MODES } from '../shared/constants.js';
import { rankPlayers } from '../shared/ranking.js';

const LAST_LEVEL = ARMS_RACE_ORDER.length - 1;

export function equipFor(mode, player) {
  if (mode === MODES.armsrace.id) {
    const w = ARMS_RACE_ORDER[player.level];
    return w === 'knife' ? { weapons: ['knife'], active: 'knife' } : { weapons: [w, 'knife'], active: w };
  }
  const { primary, secondary } = player.loadout;
  return { weapons: [primary, secondary, 'knife'], active: primary };
}

/** Mutates killer/victim scores. Returns what changed so the caller can notify players. */
export function applyKill(mode, killer, victim, weaponId) {
  victim.deaths++;
  const result = { promoted: false, demoted: false, win: false };
  if (!killer || killer === victim) return result;
  killer.kills++;

  if (mode === MODES.armsrace.id) {
    // The last level only ever holds the knife (equipFor), but check it so the win rule is explicit.
    if (killer.level === LAST_LEVEL && weaponId === 'knife') {
      result.win = true;
      return result;
    }
    if (weaponId === 'knife' && victim.level > 0) {
      victim.level--;
      result.demoted = true;
    }
    killer.level++;
    result.promoted = true;
    return result;
  }

  result.win = killer.kills >= MODES.deathmatch.fragLimit;
  return result;
}

export { rankPlayers };

export function timeoutWinner(mode, players) {
  const top = rankPlayers(mode, players)[0];
  if (!top) return null;
  const scored = mode === MODES.armsrace.id ? top.level > 0 || top.kills > 0 : top.kills > 0;
  return scored ? top : null;
}
