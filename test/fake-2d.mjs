// A 2D context that draws nothing: what is written and what is asked to be drawn is kept. 6 units a character.
export function fakeCtx(wide = 6) {
  const texts = [], images = [], points = [], fills = [];
  let outline = null; // the points of the first thing filled
  const own = {
    texts, images, points, fills,
    get outline() { return outline; },
    measureText: (s) => ({ width: s.length * wide }),
    createLinearGradient: () => ({ addColorStop() {} }),
    moveTo: (x, y) => points.push([x, y]), lineTo: (x, y) => points.push([x, y]), arcTo: (x, y) => points.push([x, y]),
    fill: () => { outline ??= points.slice(); fills.push(own.fillStyle); },
    fillText: (s, x, y) => texts.push({ s, x, y, font: own.font, style: own.fillStyle }),
    drawImage: (...a) => images.push(a),
  };
  return new Proxy(own, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
}
