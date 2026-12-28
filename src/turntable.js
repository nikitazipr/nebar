// Angles are measured in turns. Keep the target unwrapped so dragging through
// the front of the glass never reverses direction at the seam.
export function turntable(draw, reduced) {
  let position = 0,
    target = 0,
    frame = null,
    previous = null,
    playing = false;
  const request = () => {
    if (frame === null) frame = requestAnimationFrame(tick);
  };
  function tick(now) {
    frame = null;
    const dt =
      previous === null ? 1 / 60 : Math.min(0.05, (now - previous) / 1000);
    previous = now;
    if (playing) position = target = position + dt / 12;
    else if (reduced.matches || Math.abs(target - position) < 0.00002)
      position = target;
    else position += (target - position) * -Math.expm1(-28 * dt);
    draw(position);
    if (playing || target !== position) request();
    else previous = null;
  }
  return {
    play(active) {
      playing = active;
      target = position;
      if (active) request();
    },
    get position() {
      return position;
    },
    step(delta) {
      this.seek(target + delta);
    },
    seek(turn) {
      playing = false;
      target = turn;
      request();
    },
    home() {
      this.seek(Math.round(position));
    },
    dispose() {
      cancelAnimationFrame(frame);
    },
  };
}
