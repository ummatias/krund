const JITTER = 36; // squared blocks: breaks ties so players don't always land on the same spot

export function pickSpawn(spawns, enemies, rng = Math.random) {
  const alive = enemies.filter((e) => e.alive);
  if (alive.length === 0) {
    return [...spawns[Math.floor(rng() * spawns.length)]];
  }
  let best = spawns[0];
  let bestScore = -Infinity;
  for (const s of spawns) {
    let nearest = Infinity;
    for (const e of alive) {
      const d = (s[0] - e.x) ** 2 + (s[1] - e.y) ** 2 + (s[2] - e.z) ** 2;
      if (d < nearest) nearest = d;
    }
    const score = nearest + rng() * JITTER;
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return [...best];
}
