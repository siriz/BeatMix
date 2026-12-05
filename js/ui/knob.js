const R = 30;
const C = 2 * Math.PI * R;
const ARC = 0.75; // 270°

/**
 * createKnob({ label, min, max, value, step, bipolar, log, format, onChange, defaultValue })
 *   -> { el, setValue, setDisabled }
 * `log` maps the dial position logarithmically (frequencies, times), so drags feel even across decades.
 */
export function createKnob(opts) {
  const { label, min, max, step = 1, bipolar = false, log = false, format = (v) => String(v) } = opts;
  let value = opts.value ?? (bipolar ? 0 : min);
  const def = opts.defaultValue ?? value;

  const el = document.createElement('div');
  el.className = 'knob';
  el.innerHTML = `
    <div class="knob__dial" role="slider" tabindex="0" aria-label="${label}"
         aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${value}">
      <svg class="knob__svg" viewBox="0 0 72 72">
        <circle class="knob__track" cx="36" cy="36" r="${R}" stroke-dasharray="${ARC * C} ${C}"/>
        <circle class="knob__arc" cx="36" cy="36" r="${R}"/>
      </svg>
      <span class="knob__disc"></span>
      <span class="knob__pointer"></span>
      <span class="knob__value"></span>
    </div>
    <span class="knob__label">${label}</span>`;

  const dial = el.querySelector('.knob__dial');
  const arc = el.querySelector('.knob__arc');
  const pointer = el.querySelector('.knob__pointer');
  const valueEl = el.querySelector('.knob__value');

  const toFrac = (v) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min));
  const fromFrac = (f) => (log ? min * Math.pow(max / min, f) : min + f * (max - min));

  function clamp(v) {
    const snapped = Math.round(v / step) * step;
    return Math.min(max, Math.max(min, +snapped.toFixed(6)));
  }

  function render() {
    const frac = Math.min(1, Math.max(0, toFrac(value)));
    if (bipolar) {
      const half = ARC * C / 2;
      const len = Math.abs(frac - 0.5) * ARC * C;
      // Bipolar arcs start at 12 o'clock; below center we rotate the start back by the arc length.
      arc.setAttribute('stroke-dasharray', `${len} ${C}`);
      arc.style.transform = frac >= 0.5
        ? `rotate(${(half / C) * 360}deg)`
        : `rotate(${((half - len) / C) * 360}deg)`;
      arc.style.transformOrigin = '50% 50%';
    } else {
      arc.setAttribute('stroke-dasharray', `${frac * ARC * C} ${C}`);
    }
    pointer.style.transform = `rotate(${-135 + frac * 270}deg)`;
    valueEl.textContent = format(value);
    dial.setAttribute('aria-valuenow', value);
    dial.setAttribute('aria-valuetext', format(value));
  }

  function commit(v, silent = false) {
    const next = clamp(v);
    if (next === value) return;
    value = next;
    render();
    if (!silent) opts.onChange?.(value);
  }

  // Step in dial-fraction space (used by wheel/keys on log knobs so they move evenly).
  const nudge = (dir, fine) => {
    if (log) commit(fromFrac(toFrac(value) + dir * (fine ? 0.005 : 0.025)));
    else commit(value + dir * step * (fine ? 1 : 5));
  };

  // Vertical drag: 100px == full range, Shift == fine.
  let dragStartY = 0, dragStartFrac = 0;
  dial.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dial.setPointerCapture(e.pointerId);
    dragStartY = e.clientY;
    dragStartFrac = toFrac(value);
    el.classList.add('knob--dragging');
  });
  dial.addEventListener('pointermove', (e) => {
    if (!el.classList.contains('knob--dragging')) return;
    const scale = e.shiftKey ? 0.1 : 1;
    const frac = dragStartFrac + ((dragStartY - e.clientY) / 100) * scale;
    commit(fromFrac(Math.min(1, Math.max(0, frac))));
  });
  const endDrag = () => el.classList.remove('knob--dragging');
  dial.addEventListener('pointerup', endDrag);
  dial.addEventListener('pointercancel', endDrag);

  dial.addEventListener('wheel', (e) => {
    e.preventDefault();
    nudge(e.deltaY < 0 ? 1 : -1, e.shiftKey);
  }, { passive: false });

  dial.addEventListener('dblclick', () => commit(def));

  dial.addEventListener('keydown', (e) => {
    const map = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };
    if (e.key in map) {
      e.preventDefault();
      const d = map[e.key];
      if (log) nudge(Math.sign(d), Math.abs(d) === 1);
      else commit(value + d * step);
    } else if (e.key === 'Home') commit(min);
    else if (e.key === 'End') commit(max);
    else if (e.key === 'Enter') openInput();
  });

  function openInput() {
    const input = document.createElement('input');
    input.className = 'knob__input';
    input.value = value;
    dial.appendChild(input);
    input.focus();
    input.select();
    const done = (apply) => {
      if (apply) { const n = parseFloat(input.value); if (!Number.isNaN(n)) commit(n); }
      input.remove();
      dial.focus();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') done(true);
      if (e.key === 'Escape') done(false);
      e.stopPropagation();
    });
    input.addEventListener('blur', () => done(true));
  }

  render();

  return {
    el,
    setValue: (v) => commit(v, true),
    setDisabled: (d) => el.classList.toggle('knob--disabled', d),
  };
}
