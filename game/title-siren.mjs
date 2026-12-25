// A police car far off as the title comes, on the side the patrol is in its picture: once a start, once an hour at most.
// A browser lets it sound only after a touch: at the title if there has been one, else at the first one on it.

export const SIREN = { gain: 1 / 3, pan: 0.6, secs: 3.5 }; // gain: of a patrol's beside him
export const HOUR = 3600000;
const KEY = "ciudad.siren", ID = "title", PROMPT = 500; // ms: a context that takes longer to wake would sound out of place

/** sfx: sfx.mjs's; storage: kino.storage, asked after sfx has asked for its mute, so that both are known together; touched(): has the page been. */
export function createTitleSiren({ sfx, storage, touched, now = Date.now }) {
  let spent = false, stopped = false, last = null; // last: when it sounded; null until read
  Promise.resolve().then(() => storage.get(KEY)).then((v) => { last = Number(v) || 0; }, () => { last = 0; });
  const audio = sfx.bank?.ac;
  function sound() {
    if (spent) return;
    spent = true;
    if (!audio || sfx.muted || last === null || now() - last < HOUR) return;
    const asked = now(), play = () => {
      if (stopped || sfx.muted || now() - asked > PROMPT) return;
      if (sfx.siren.pass(ID, SIREN)) storage.set(KEY, String(now()))?.catch?.(() => {});
    };
    if (audio.state === "running") play(); else audio.resume?.()?.then?.(play, () => {});
  }
  return {
    /** The title has come. */
    came() { if (audio?.state === "running" || touched()) sound(); },
    /** A touch on the title that is not "Caminar". */
    touch: sound,
    stop() { spent = stopped = true; sfx.siren.stop(ID); },
  };
}
