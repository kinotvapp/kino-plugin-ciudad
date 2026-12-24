// The city is made in steps, so that the screen never stands still while it is: how far it is, and a breath between
// one step and the next, and inside the long ones, so that a frame and the person's taps get through.

/** A generator run to its end at once: what the steps' functions do when nobody asks them to stop on the way. */
export const drain = (steps) => {
  let s;
  do s = steps.next(); while (!s.done);
  return s.value;
};

// A task of its own, with a frame's chance before it: setTimeout(0) is held to 4 ms in a chain, and a frame is never
// given while the page is hidden.
const task = () => new Promise((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  port2.postMessage(0);
});

/** weights: { name: weight } of the steps, in the order they are done. slice: ms of work between two breaths; slow: ms
 *  waited at each step (preview only, to look at the screens). */
export function createLoading(weights, { now = () => performance.now(), breathe = task, slice = 12, slow = 0 } = {}) {
  const names = Object.keys(weights), total = names.reduce((n, k) => n + weights[k], 0);
  let at = -1, progress = 0, since = now();
  async function pause() {
    if (now() - since < slice) return;
    await breathe();
    since = now();
  }
  return {
    /** 0 to 1. */
    get progress() { return progress; },
    pause,
    /** The step `name` begins: those before it are done. */
    async step(name) {
      const i = names.indexOf(name);
      if (i <= at) throw new Error(`loading: step ${name} out of order`);
      at = i;
      progress = names.slice(0, i).reduce((n, k) => n + weights[k], 0) / total;
      if (slow) await new Promise((done) => setTimeout(done, slow));
      await pause();
    },
    /** A generator to its end, breathing between its yields; its value. */
    async run(steps) {
      let s;
      while (!(s = steps.next()).done) await pause();
      return s.value;
    },
    end() { progress = 1; },
  };
}
