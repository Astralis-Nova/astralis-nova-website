const HOUR_MS = 60 * 60 * 1000;

// Arizona's UTC offset is a whole number of hours, so these boundaries are
// also the top of each Phoenix hour. Derive progress from time, never ticks.
export function hourglassState(epoch) {
  const cycle = Math.floor(epoch / HOUR_MS);
  const elapsed = epoch - cycle * HOUR_MS;
  const remaining = Math.ceil((HOUR_MS - elapsed) / 1000);
  return {
    cycle,
    progress: elapsed / HOUR_MS,
    remaining,
    label: `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`
  };
}

export function startHourglass(root) {
  if (!root) return () => {};
  const vessel = root.querySelector('#hourglassVessel');
  const upper = root.querySelector('#hourglassUpperSand');
  const lower = root.querySelector('#hourglassLowerSand');
  const remaining = root.querySelector('#hourglassRemaining');
  const period = root.querySelector('#hourglassPeriod');
  const stream = root.querySelector('.hourglass-stream');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const formatHour = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Phoenix', hour: 'numeric', hour12: true
  });
  let previous = null;
  let lastEpoch = 0;
  let turning = false;
  let turnTimer;

  function drawSand(progress) {
    // Approximate the changing cross-section of the tapered glass chambers.
    const upperLevel = 88 - 60 * Math.sqrt(1 - progress);
    const lowerLevel = 152 - 58 * (1 - Math.sqrt(1 - progress));
    upper.setAttribute('y', upperLevel.toFixed(3));
    upper.setAttribute('height', (88 - upperLevel).toFixed(3));
    lower.setAttribute('y', lowerLevel.toFixed(3));
    lower.setAttribute('height', (152 - lowerLevel).toFixed(3));
    stream.style.opacity = progress === 0 || progress >= 1 ? '0' : '1';
    stream.setAttribute('d', `M60 86V${Math.max(94, lowerLevel).toFixed(3)}`);
  }

  function finishTurn() {
    clearTimeout(turnTimer);
    turning = false;
    vessel.classList.remove('is-turning');
    drawSand(hourglassState(lastEpoch).progress);
  }

  // Called by the existing stardate clock, including after server sync and
  // returning from a background tab. A missed hour catches up immediately.
  function render(epoch) {
    const state = hourglassState(epoch);
    const delta = epoch - lastEpoch;
    const flip = previous !== null && state.cycle === previous + 1 && delta > 0 && delta <= 3000;
    lastEpoch = epoch;
    remaining.textContent = state.label;
    remaining.dateTime = `PT${state.remaining}S`;
    remaining.setAttribute('aria-label', `${Math.floor(state.remaining / 60)} minutes and ${state.remaining % 60} seconds until the next turn`);
    root.dataset.progress = state.progress.toFixed(6);
    if (previous !== state.cycle) {
      const start = new Date(state.cycle * HOUR_MS);
      const end = new Date((state.cycle + 1) * HOUR_MS);
      period.textContent = `${formatHour.format(start)}–${formatHour.format(end)} · MST`;
      if (turning) finishTurn();
      if (flip && !motion.matches && !document.hidden) {
        turning = true;
        drawSand(1);
        vessel.classList.add('is-turning');
        turnTimer = setTimeout(finishTurn, 900);
      }
    }
    if (!turning) drawSand(state.progress);
    previous = state.cycle;
  }

  vessel.addEventListener('animationend', event => {
    if (event.target === vessel && event.animationName === 'hourglassTurn') finishTurn();
  });
  motion.addEventListener('change', () => { if (turning) finishTurn(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && turning) finishTurn(); });
  return render;
}
