// Kino's health: a hit opens an invulnerability window, health regenerates after a quiet spell, very slowly (food is quicker: owner), and reaching zero
// makes him faint for a moment before a single "respawn". Pure; update(dt) takes milliseconds.
export function createHealth({ max = 100, invulnMs = 1000, regenDelayMs = 4000, regenPerS = 1 / 6, offMs = 1000, respawnInvulnMs = 2000 } = {}) {
  let value = max, phase = 'alive', invuln = 0, sinceHit = Infinity, offLeft = 0, blinkT = 0, blink = false;
  const up = (n) => { value = n; phase = 'alive'; invuln = respawnInvulnMs; sinceHit = 0; blinkT = 0; };
  return {
    max,
    get value() { return value; },
    get phase() { return phase; },
    get invulnerable() { return invuln > 0; },
    get blink() { return blink; },
    // Back to full, as after a respawn: a night at the station.
    restore() { up(max); },
    // Up from the ground with `n`: no faint goes on.
    rise: up,
    // sure: the invulnerable window does not save him (the lake). safeMs: the window this hit opens.
    hit(damage, sure = false, safeMs = invulnMs) {
      if (phase !== 'alive' || (invuln > 0 && !sure)) return false;
      value = Math.max(0, value - damage);
      sinceHit = 0;
      if (value === 0) { phase = 'off'; offLeft = offMs; invuln = 0; } else invuln = Math.max(invuln, safeMs);
      blinkT = 0;
      return true;
    },
    heal(n) { if (phase === 'alive') value = Math.min(max, value + n); },
    update(dt) {
      let ev = null;
      if (phase === 'off') {
        offLeft -= dt;
        if (offLeft <= 0) { up(max); ev = 'respawn'; }
      } else {
        invuln = Math.max(0, invuln - dt);
        const before = sinceHit;
        sinceHit += dt;
        const regenMs = Math.min(dt, sinceHit - Math.max(before, regenDelayMs));
        if (regenMs > 0 && value < max) value = Math.min(max, value + regenPerS * regenMs / 1000);
        if (invuln > 0) blinkT += dt;
      }
      blink = invuln > 0 && Math.floor(blinkT / 100) % 2 === 1;
      if (invuln <= 0) blinkT = 0;
      return ev;
    },
  };
}
