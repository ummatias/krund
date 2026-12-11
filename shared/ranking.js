import { MODES } from './constants.js';

/** Scoreboard order. Used by the server (time-limit winner) and the client (scoreboard, end screen). */
export function rankPlayers(mode, players) {
  const byScore = mode === MODES.armsrace.id
    ? (a, b) => b.level - a.level || b.kills - a.kills || a.deaths - b.deaths
    : (a, b) => b.kills - a.kills || a.deaths - b.deaths;
  return [...players].sort((a, b) => byScore(a, b) || a.id - b.id);
}
