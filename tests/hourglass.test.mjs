import test from 'node:test';
import assert from 'node:assert/strict';
import { hourglassState, startHourglass } from '../astralis-hourglass.js';

test('an hour drains in exactly 60 minutes and starts again at the hour', () => {
  const start = Date.parse('2026-12-21T17:00:00Z'); // 10 AM in Phoenix
  assert.equal(hourglassState(start).label, '60:00');
  assert.equal(hourglassState(start + 1800000).label, '30:00');
  assert.equal(hourglassState(start + 3599999).label, '00:01');
  assert.equal(hourglassState(start + 3600000).label, '60:00');
  assert.equal(hourglassState(start + 3600000).progress, 0);
});

test('refresh, sleeping tabs, and Arizona midnight use the current hour', () => {
  const time = Date.parse('2026-12-22T06:45:00Z');
  assert.equal(hourglassState(time).progress, .75);
  assert.equal(hourglassState(time).label, '15:00');
  assert.equal(hourglassState(time + 3 * 3600000).label, '15:00');
  assert.equal(hourglassState(Date.parse('2026-12-22T07:00:00Z')).label, '60:00');
});

function fixture(t, reduced = false) {
  const elements = new Map();
  for (const id of ['#hourglassVessel', '#hourglassUpperSand', '#hourglassLowerSand', '#hourglassRemaining', '#hourglassPeriod', '.hourglass-stream']) {
    const classes = new Set();
    const attributes = new Map();
    elements.set(id, {
      textContent: '', style: {}, attributes, classes,
      setAttribute: (key, value) => attributes.set(key, value),
      classList: { add: value => classes.add(value), remove: value => classes.delete(value) },
      addEventListener() {}
    });
  }
  const oldWindow = globalThis.window;
  const oldDocument = globalThis.document;
  globalThis.window = { matchMedia: () => ({ matches: reduced, addEventListener() {} }) };
  globalThis.document = { hidden: false, addEventListener() {} };
  t.after(() => {
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
    if (oldDocument === undefined) delete globalThis.document; else globalThis.document = oldDocument;
  });
  const root = { dataset: {}, querySelector: selector => elements.get(selector) };
  return { render: startHourglass(root), elements, root };
}

test('visible hour rollover turns the vessel once and returns to draining', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { render, elements } = fixture(t);
  const boundary = Date.parse('2026-12-22T07:00:00Z');
  const vessel = elements.get('#hourglassVessel');
  render(boundary - 1000);
  render(boundary);
  assert(vessel.classes.has('is-turning'));
  assert.equal(elements.get('#hourglassRemaining').textContent, '60:00');
  assert.equal(elements.get('#hourglassPeriod').textContent, '12 AM–1 AM · MST');
  t.mock.timers.tick(900);
  assert(!vessel.classes.has('is-turning'));
  assert.equal(elements.get('#hourglassUpperSand').attributes.get('height'), '60.000');
  assert.equal(elements.get('#hourglassLowerSand').attributes.get('height'), '0.000');
  render(boundary + 1000);
  assert(!vessel.classes.has('is-turning'));
  assert.equal(elements.get('#hourglassRemaining').textContent, '59:59');
});

test('missed hours catch up without replaying flips; reduced motion still keeps time', t => {
  const { render, elements } = fixture(t, true);
  const boundary = Date.parse('2026-12-22T07:00:00Z');
  render(boundary - 1000);
  render(boundary);
  assert(!elements.get('#hourglassVessel').classes.has('is-turning'));
  render(boundary + 3 * 3600000 + 1800000);
  assert.equal(elements.get('#hourglassRemaining').textContent, '30:00');
  assert.equal(elements.get('#hourglassPeriod').textContent, '3 AM–4 AM · MST');
  assert(!elements.get('#hourglassVessel').classes.has('is-turning'));
});

test('clock works on pages without an hourglass', () => {
  assert.doesNotThrow(() => startHourglass(null)(Date.now()));
});
