// The white speech bubble over a head, and where each goes so that none lies on another. No DOM beyond the context given; nothing
// is allocated after createBubbles.
const H = 19, R = 8;

/**
 * At most `max` between one clear() and the next. draw: `text` (the context's font and alignment are the caller's) in a bubble w wide
 * whose tail points down at (ax, ay), kept within viewW; t: ms, for its hop; minY: it goes no higher, so under the one it would cover.
 */
export function createBubbles(max) {
  const placed = Array.from({ length: max }, () => ({ x: 0, y: 0, w: 0 }));
  let n = 0;
  return {
    clear() { n = 0; },
    draw(ctx, text, w, ax, ay, viewW, t, minY = -Infinity) {
      const x = Math.max(2, Math.min(viewW - w - 2, ax - w / 2));
      let y = Math.max(minY, ay - H - 5), down = false;
      for (let j = 0; j < n; j++) { // upwards, past every one it would cover
        const q = placed[j];
        if (x < q.x + q.w + 2 && x + w + 2 > q.x && y < q.y + H + 2 && y + H + 2 > q.y) {
          down ||= q.y - H - 2 < minY;
          y = down ? q.y + H + 2 : q.y - H - 2;
          j = -1;
        }
      }
      const slot = placed[n++];
      slot.x = x; slot.y = y; slot.w = w;
      const top = y - 4 * Math.abs(Math.sin(t / 140)), tail = Math.max(x + 8, Math.min(x + w - 8, ax));
      ctx.beginPath();
      ctx.moveTo(x + R, top);
      ctx.arcTo(x + w, top, x + w, top + H, R); ctx.arcTo(x + w, top + H, x, top + H, R);
      ctx.lineTo(tail + 4, top + H); ctx.lineTo(tail, top + H + 5); ctx.lineTo(tail - 4, top + H);
      ctx.arcTo(x, top + H, x, top, R); ctx.arcTo(x, top, x + w, top, R);
      ctx.closePath();
      ctx.fillStyle = "#ffffff"; ctx.fill();
      ctx.strokeStyle = "rgba(16,19,28,0.6)"; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = "#10131c"; ctx.fillText(text, x + w / 2, top + H / 2 + 1);
    },
  };
}
