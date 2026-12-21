// cam.x / cam.y are the camera CENTRE (td-math clampCamera); true when a box [x0,x1]x[y0,y1] touches the view.
export const lightVisible = (L, camX, camY, w, h) => {
  const vx = camX - w / 2, vy = camY - h / 2;
  return !(L.x1 < vx || L.x0 > vx + w || L.y1 < vy || L.y0 > vy + h);
};
