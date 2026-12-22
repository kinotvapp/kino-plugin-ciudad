// One debug-HUD line describing the sound engine's state (pure: takes sfx.diagState()).
const cut = (s, n = 48) => { s = String(s ?? ""); return s.length > n ? s.slice(0, n) + "~" : s; };

/** s: { ctx, sr, bank, bankErr, buffers, voices, started, amb, ambReady, ambErr, muted, focus }. */
export function formatAudioDiag(s, label = "audio") {
  const bank = s.bank + (s.bank === "error" ? `(${cut(s.bankErr)})` : "");
  const amb = s.amb + (s.amb === "none" ? "" : `/${s.ambReady}`) + (s.ambErr ? `(${cut(s.ambErr, 32)})` : "");
  return `${label} ctx:${s.ctx} ${s.sr}Hz bank:${bank} buf:${s.buffers} v:${s.voices} n:${s.started} amb:${amb} mute:${s.muted ? 1 : 0} focus:${s.focus || "-"}`;
}
