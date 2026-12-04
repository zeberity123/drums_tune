// Drums Tune: the page. It shows the kit, the head and its lugs, opens the microphone, and
// draws what the tuner in the shell hears. What a drum should be tuned to also comes from the
// shell (src-tauri/src/presets.rs); the page only keeps the choices.
import {API, errorText} from './api.js';
import {Microphone} from './mic.js';
import {LANGUAGES, LANGUAGE_NAMES, deviceLanguage, setLanguage, t} from './i18n.js';

const $ = id => document.getElementById(id);
const api = new API();
const STORE = 'drums-tune';
const MAX_DRUMS = 16;
const GAUGE_HZ = 10;   // the gauge shows this much to either side of the target
const HEADS = ['batter', 'resonant', 'note'];

/** What is chosen. Everything in `saved` survives a restart. */
const saved = {
  kit: [],            // {id, kind, size, lugs}
  current: 0,
  shell: 'maple', tuning: 'medium', sustain: 'long',
  head: 'batter',
  custom: {},         // "<drum id>:<head>" -> a target the user set, in Hz
  sensitivity: -45, autoNext: false,
  language: null, theme: null,
};
let catalog = null;
let plan = null;                 // the shell's targets for the kit
const readings = new Map();      // "<drum id>:<head>" -> what each lug read
let lug = 0;                     // the lug being tuned
let filter = null;               // null: off; true: around the target; a number: around that pitch
let last = null;                 // the last tap read
let listening = false;
let wanted = false;              // the microphone should be open when the app is in front
let loudAt = -Infinity;          // when the signal last hit the ceiling
let info = null;                 // the app: its version, and where its releases are
let update = null;               // a newer release: {version, url}
let lookedAt = -Infinity;        // when GitHub was last asked for one

function load() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORE) ?? 'null');
    if (stored && typeof stored === 'object') for (const key of Object.keys(saved)) if (key in stored) saved[key] = stored[key];
  } catch {}
}
function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify(saved));
    if (saved.theme) localStorage.setItem('drums-tune-theme', saved.theme); else localStorage.removeItem('drums-tune-theme');
  } catch {}
}

// ---------------------------------------------------------------- small things
const one = hz => (Math.round(hz * 10) / 10).toFixed(1);
const plain = hz => Number.isInteger(Math.round(hz * 10) / 10) ? String(Math.round(hz)) : one(hz);
const noteName = note => `${note.name.replace('#', '♯')}${note.octave}`;
const cents = note => `${note.cents >= 0 ? '+' : '−'}${Math.abs(Math.round(note.cents))}¢`;
const kindName = drum => drum.kind === 'tom' ? (drum.size >= 14 ? 'Floor tom' : 'Tom') : drum.kind === 'kick' ? 'Kick' : 'Snare';
const drumName = drum => `${t(kindName(drum))} ${drum.size}″`;
const headName = (drum, head) => head === 'note' ? 'Drum note' : head === 'batter' ? 'Batter head' : drum?.kind === 'snare' ? 'Snare side' : 'Resonant head';
const drum = () => saved.kit[saved.current];
const target = () => plan?.drums[saved.current];
const key = (head = saved.head) => `${drum()?.id}:${head}`;

function toast(text) {
  const element = document.createElement('div');
  element.className = 'toast';
  element.textContent = text;
  $('toasts').replaceChildren(element);
  setTimeout(() => element.remove(), 4200);
}

/** A row of choices of which one is taken. */
function segmented(element, values, label, chosen, pick) {
  if (values) {
    element.replaceChildren(...values.map(value => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'radio');
      button.dataset.value = value;
      return button;
    }));
  }
  for (const button of element.children) {
    button.textContent = t(label(button.dataset.value));
    button.setAttribute('aria-checked', String(button.dataset.value === chosen()));
    button.onclick = () => { if (button.dataset.value !== chosen()) pick(button.dataset.value); };
  }
}

// ---------------------------------------------------------------- the targets
/** What the head being tuned should read: the user's own value, or the shell's. */
function goal() {
  const now = target();
  if (!now) return null;
  const custom = saved.custom[key()];
  if (custom) return {hz: custom, custom: true};
  return {hz: saved.head === 'note' ? now.hz : saved.head === 'batter' ? now.batterHz : now.resonantHz, custom: false};
}

async function replan() {
  try {
    plan = await api.targets({shell: saved.shell, tuning: saved.tuning, sustain: saved.sustain, drums: saved.kit.map(({kind, size}) => ({kind, size}))});
  } catch (error) {
    plan = null;
    toast(errorText(error));
  }
  // A drum that was just added does not know its lugs yet: the shell says how many are usual.
  saved.kit.forEach((item, index) => { if (!item.lugs) item.lugs = plan?.drums[index]?.lugs ?? 8; });
}

/** Tells the tuner what to listen for: the range of this drum, and the filter. */
function tune(fresh = false) {
  const now = target();
  const range = now ? (saved.head === 'note' ? now.noteRange : now.lugRange) : [30, 1000];
  const focusHz = filter === true ? goal()?.hz ?? null : filter;
  return api.listen({minHz: range[0], maxHz: range[1], focusHz, lowest: saved.head === 'note', thresholdDb: saved.sensitivity}, fresh).catch(error => console.error('listen:', errorText(error)));
}

// ---------------------------------------------------------------- drawing
function drawKit() {
  $('kit').replaceChildren(...saved.kit.map((item, index) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'drum-chip';
    chip.setAttribute('role', 'tab');
    chip.setAttribute('aria-selected', String(index === saved.current));
    const size = document.createElement('b');
    size.textContent = `${item.size}″`;
    const name = document.createElement('span');
    name.textContent = t(item.kind === 'tom' && item.size >= 14 ? 'Floor' : kindName(item));
    chip.append(size, name);
    chip.onclick = () => choose(index);
    return chip;
  }));
  $('kit').children[saved.current]?.scrollIntoView({block: 'nearest', inline: 'nearest'});
}

function drawChoices() {
  segmented($('head'), null, value => headName(drum(), value), () => saved.head, value => {
    saved.head = value;
    changed();
  });
  segmented($('shell'), catalog.shells.map(item => item.shell), value => value[0].toUpperCase() + value.slice(1), () => saved.shell, value => {
    saved.shell = value;
    retarget();
  });
  segmented($('tuning'), catalog.tunings, value => value[0].toUpperCase() + value.slice(1), () => saved.tuning, value => {
    saved.tuning = value;
    retarget();
  });
  segmented($('sustain'), catalog.sustains, value => value[0].toUpperCase() + value.slice(1), () => saved.sustain, value => {
    saved.sustain = value;
    retarget();
  });
  const shellNote = {
    maple: 'Maple: even highs and mids, warm lows, long sustain. The published tunings are used as they are.',
    birch: 'Birch: boosted highs, punchy lows, a short and focused note. Set a semitone higher.',
    oak: 'Oak: a loud, low note with a quick decay. Set a semitone lower.',
  }[saved.shell];
  $('shell-note').textContent = `${t(shellNote)} ${t('No one publishes tuning numbers for shell woods. The semitone is where this app starts, not a measurement.')}`;
  const step = {3: 'Toms a minor third apart.', 4: 'Toms a major third apart.', 5: 'Toms a fourth apart.', 7: 'Toms a fifth apart.'}[plan?.tomStep];
  $('tuning-note').textContent = [t({low: 'Low: deep and fat, for rock.', medium: 'Medium: the all-round starting point.', high: 'High: open and singing, for jazz.'}[saved.tuning]), step && t(step)].filter(Boolean).join(' ');
  $('sustain-note').textContent = `${t({
    max: 'Both heads the same: the tom rings longest.',
    long: 'Resonant head slightly higher: a long, clear note.',
    medium: 'Resonant head a fourth higher: a controlled note, good for recording.',
    short: 'Resonant head far higher: a short, punchy note.',
  }[saved.sustain])} ${t('Snare and kick use the head intervals of the published tables.')}`;
  $('how').textContent = t('Lug pitch: lay the drum on a stool or carpet so the other head is muted, and tap lightly an inch from each lug. Drum note: put the drum on its stand, both heads free, and hit the centre.');
  $('sources').textContent = t('Targets: Tune-Bot Drum-Set Tuning Guide and tuning calculator (Overtone Labs). They are starting points; your ears decide.');
  $('language').textContent = LANGUAGE_NAMES[saved.language];
}

function drawTargets() {
  const now = target();
  const item = drum();
  const cells = now ? [
    ['Drum note', 'note', `${noteName(now.note)}`, `${one(now.hz)} Hz`],
    ['Batter head', 'batter', plain(saved.custom[key('batter')] ?? now.batterHz), saved.custom[key('batter')] ? t('yours') : 'Hz'],
    [headName(item, 'resonant'), 'resonant', plain(saved.custom[key('resonant')] ?? now.resonantHz), saved.custom[key('resonant')] ? t('yours') : 'Hz'],
  ] : [];
  $('targets').replaceChildren(...cells.map(([label, head, value, small]) => {
    const cell = document.createElement('div');
    cell.dataset.current = String(head === saved.head);
    const term = document.createElement('dt');
    term.textContent = t(label);
    const data = document.createElement('dd');
    data.textContent = value;
    const under = document.createElement('small');
    under.textContent = small;
    data.append(under);
    cell.append(term, data);
    cell.onclick = () => { if (saved.head !== head) { saved.head = head; changed(); } };
    return cell;
  }));
  $('target-note').hidden = !now?.estimated;
  $('target-note').textContent = now?.estimated ? t('No table is published for this size; the values are carried over from the 14″ snare.') : '';
  const aim = goal();
  $('target-value').textContent = aim ? `${plain(aim.hz)} Hz` : '–';
  $('target-reset').hidden = !aim?.custom;
  $('target-text').textContent = aim ? t('Target {hz} Hz', {hz: plain(aim.hz)}) : '';
  // The mint band of the gauge is as wide as "in tune".
  document.querySelector('.gauge-zone').style.width = `${catalog.goodHz / GAUGE_HZ * 100}%`;
}

/** How a reading stands to the target. */
function grade(hz, aim) {
  if (!aim) return 'none';
  const off = Math.abs(hz - aim.hz);
  return off <= catalog.goodHz ? 'good' : off <= catalog.nearHz ? 'near' : 'far';
}

function drawLugs() {
  const item = drum();
  const map = $('lug-map');
  if (!item) { map.replaceChildren(); return; }
  const centreHit = saved.head === 'note';
  const count = item.lugs;
  const read = readings.get(key()) ?? [];
  const aim = goal();
  map.classList.toggle('many', count > 8);
  map.classList.toggle('centre-hit', centreHit);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.innerHTML = '<circle class="hoop" cx="50" cy="50" r="39"/><circle class="head" cx="50" cy="50" r="27"/>';
  const buttons = Array.from({length: count}, (unused, index) => {
    const angle = -Math.PI / 2 + index * 2 * Math.PI / count;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'lug';
    button.style.left = `${50 + 39 * Math.cos(angle)}%`;
    button.style.top = `${50 + 39 * Math.sin(angle)}%`;
    button.setAttribute('aria-pressed', String(!centreHit && index === lug));
    button.setAttribute('aria-label', t('Lug {n}', {n: index + 1}));
    const hz = read[index];
    if (hz) {
      const value = document.createElement('b');
      value.textContent = one(hz);
      button.append(value);
      if (aim) {
        const off = document.createElement('small');
        const difference = hz - aim.hz;
        off.textContent = `${difference >= 0 ? '+' : '−'}${one(Math.abs(difference))}`;
        button.append(off);
        button.dataset.state = grade(hz, aim);
      }
    } else {
      const number = document.createElement('span');
      number.className = 'index';
      number.textContent = String(index + 1);
      button.append(number);
    }
    button.onclick = () => { lug = index; drawLugs(); };
    return button;
  });
  const centre = document.createElement('div');
  centre.className = 'lug-centre';
  const label = document.createElement('span');
  label.textContent = t(centreHit ? 'Drum note' : 'Lug pitch');
  const value = document.createElement('b');
  value.textContent = aim ? (centreHit && !aim.custom ? noteName(target().note) : plain(aim.hz)) : '–';
  const small = document.createElement('small');
  small.textContent = aim ? (centreHit ? `${one(aim.hz)} Hz · ${t('both heads free')}` : 'Hz') : '';
  centre.append(label, value, small);
  map.replaceChildren(svg, ...buttons, centre);

  $('lug-count').textContent = t('{n} lugs', {n: count});
  const heard = read.filter(Boolean);
  $('spread').textContent = !centreHit && heard.length > 1 ? t('Spread {hz} Hz', {hz: one(Math.max(...heard) - Math.min(...heard))}) : '';
  $('clear-lugs').disabled = centreHit || !heard.length;
}

function drawMeter() {
  const item = drum();
  const aim = goal();
  const meter = $('meter');
  $('meter-label').textContent = item ? `${drumName(item)} · ${t(headName(item, saved.head))}` : '';
  $('filter').textContent = filter === null ? t('Filter') : t('Filter · {hz} Hz', {hz: plain(filter === true ? aim?.hz ?? 0 : filter)});
  $('filter').setAttribute('aria-pressed', String(filter !== null));
  const needle = $('needle');
  const partials = $('partials');
  if (!last) {
    $('hz').textContent = '—';
    $('hz').classList.add('empty');
    $('note').replaceChildren();
    needle.hidden = true;
    partials.hidden = true;
    meter.dataset.state = listening ? 'waiting' : 'idle';
    $('advice').textContent = !item ? t('Add a drum to the kit first.') : !listening ? t('Press Listen, then tap the drum.')
      : t(saved.head === 'note' ? 'Hit the centre of the head.' : 'Tap the head lightly, an inch from the lug.');
    return;
  }
  if (last.unclear) {
    meter.dataset.state = 'waiting';
    needle.hidden = true;
    $('advice').textContent = t(saved.head === 'note' ? 'No clear pitch. Hit the centre again.' : 'No clear pitch. Tap again, closer to the lug.');
    return;
  }
  $('hz').textContent = one(last.hz);
  $('hz').classList.remove('empty');
  const name = document.createTextNode(noteName(last.note));
  const off = document.createElement('small');
  off.textContent = cents(last.note);
  $('note').replaceChildren(name, off);
  const state = grade(last.hz, aim);
  meter.dataset.state = state;
  if (aim) {
    const difference = last.hz - aim.hz;
    needle.hidden = false;
    needle.style.left = `${Math.max(1.5, Math.min(98.5, 50 + difference / GAUGE_HZ * 50))}%`;
    $('advice').textContent = state === 'good' ? t('In tune')
      : difference < 0 ? t('Tighten · {hz} Hz low', {hz: one(-difference)}) : t('Loosen · {hz} Hz high', {hz: one(difference)});
  } else {
    needle.hidden = true;
    $('advice').textContent = '';
  }
  if (last.clipped) $('advice').textContent = t('Too loud: tap more lightly or move the phone away.');
  // The other partials of the tap: a press makes the tuner listen near that one.
  const others = last.partials.filter(partial => Math.abs(partial.hz - last.hz) > 0.05);
  partials.hidden = !others.length;
  const label = document.createElement('span');
  label.textContent = t('Also heard');
  partials.replaceChildren(label, ...others.map(partial => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = one(partial.hz);
    button.title = t('Listen near {hz} Hz', {hz: one(partial.hz)});
    button.onclick = () => { filter = Math.round(partial.hz * 10) / 10; tune(); drawMeter(); };
    return button;
  }));
}

// ---------------------------------------------------------------- new versions
/** Asks GitHub for the latest release, at most once an hour: when the app starts and when it comes back to the front. */
async function lookForUpdate() {
  if (!info?.updates || Date.now() - lookedAt < 3600e3) return;
  lookedAt = Date.now();
  try {
    const response = await fetch(info.updates, {headers: {Accept: 'application/vnd.github+json'}, cache: 'no-store'});
    if (!response.ok) return;   // no release yet, or GitHub has had enough questions for this hour
    const found = await api.findUpdate(await response.json());
    if (found?.version !== update?.version) { update = found; drawUpdate(); }
  } catch {
    // Without a network there is no update to offer, and nothing to say about it.
  }
}

function drawUpdate() {
  $('update').hidden = !update;
  $('update-text').textContent = update ? t('Version {version} is out.', {version: update.version}) : '';
}

function drawListen() {
  const button = $('listen');
  button.setAttribute('aria-pressed', String(listening));
  $('listen-text').textContent = t(listening ? 'Stop' : 'Listen');
}

function draw() {
  drawKit();
  drawChoices();
  drawTargets();
  drawLugs();
  drawMeter();
  drawListen();
  drawUpdate();
}

// ---------------------------------------------------------------- what the user does
/** The drum, the head or the filter changed: nothing heard so far belongs to it. */
function changed() {
  last = null;
  lug = Math.min(lug, Math.max(0, (drum()?.lugs ?? 1) - 1));
  save();
  tune();
  draw();
}

/** The shell, the tuning or the kit changed: the targets are worked out again. */
async function retarget() {
  await replan();
  changed();
}

function choose(index) {
  if (index === saved.current) return;
  saved.current = index;
  lug = 0;
  if (typeof filter === 'number') filter = null;
  changed();
}

function setLugs(change) {
  const item = drum();
  if (!item) return;
  item.lugs = Math.max(4, Math.min(12, item.lugs + change));
  for (const head of HEADS) readings.get(key(head))?.splice(item.lugs);
  changed();
}

function nudge(step) {
  const aim = goal();
  if (!aim) return;
  saved.custom[key()] = Math.max(20, Math.min(1000, Math.round((aim.hz + step) * 2) / 2));
  save();
  drawTargets();
  drawLugs();
  drawMeter();
  if (filter === true) tune();
}

function heard(result) {
  const level = $('level');
  level.style.width = `${Math.max(0, Math.min(100, (result.levelDb + 60) / 60 * 100))}%`;
  level.parentElement.classList.toggle('over', result.levelDb > -1);
  if (result.levelDb > -1) loudAt = performance.now();
  if (result.hit) {
    // A tap that hit the ceiling of the microphone is flattened, and reads wrong.
    last = {...result.hit, clipped: performance.now() - loudAt < 700};
    if (saved.head !== 'note' && drum()) {
      const read = readings.get(key()) ?? [];
      read[lug] = result.hit.hz;
      readings.set(key(), read);
      if (saved.autoNext) lug = (lug + 1) % drum().lugs;
      drawLugs();
    }
    drawMeter();
    const meter = $('meter');
    meter.classList.remove('flash');
    void meter.offsetWidth;
    meter.classList.add('flash');
  } else if (result.unclear) {
    last = {unclear: true};
    drawMeter();
  }
}

const microphone = new Microphone(api, heard, () => {
  listening = wanted = false;
  toast(t('The microphone went away.'));
  draw();
});

async function start() {
  const button = $('listen');
  button.disabled = true;
  $('listen-text').textContent = t('Opening the microphone…');
  try {
    await tune(true);
    await microphone.start();
    listening = true;
  } catch (error) {
    listening = wanted = false;
    const name = error?.name ?? '';
    toast(name === 'NotAllowedError' || name === 'SecurityError' ? t('The microphone is not allowed. Allow it for Drums Tune in the settings.')
      : name === 'NotFoundError' || error?.message === 'no-microphone' ? t('No microphone was found.')
      : t('Could not open the microphone: {error}', {error: errorText(error)}));
  } finally {
    button.disabled = false;
    last = null;
    drawListen();
    drawMeter();
  }
}

function stop() {
  microphone.stop();
  listening = false;
  $('level').style.width = '0';
  drawListen();
  drawMeter();
}

function wire() {
  $('listen').onclick = () => {
    if (!drum()) { toast(t('Add a drum to the kit first.')); return; }
    wanted = !listening;
    if (wanted) start(); else stop();
  };
  // Behind another app the phone takes the microphone away anyway; it comes back with the app.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (listening) stop(); return; }
    if (wanted && !listening) start();
    lookForUpdate();
  });
  $('update-go').onclick = () => api.openUpdate(update.url).catch(error => toast(t('Could not open the download: {error}', {error: errorText(error)})));
  $('update-later').onclick = () => { $('update').hidden = true; };

  $('filter').onclick = () => { filter = filter === null ? true : null; tune(); drawMeter(); };
  $('fewer-lugs').onclick = () => setLugs(-1);
  $('more-lugs').onclick = () => setLugs(1);
  $('clear-lugs').onclick = () => { readings.delete(key()); lug = 0; last = null; drawLugs(); drawMeter(); };
  $('target-down').onclick = () => nudge(-0.5);
  $('target-up').onclick = () => nudge(0.5);
  $('target-reset').onclick = () => { delete saved.custom[key()]; changed(); };

  $('sensitivity').value = String(-90 - saved.sensitivity);
  $('sensitivity').oninput = event => { saved.sensitivity = -90 - Number(event.target.value); save(); tune(); };
  $('auto-next').checked = saved.autoNext;
  $('auto-next').onchange = event => { saved.autoNext = event.target.checked; save(); };

  $('language').onclick = () => {
    saved.language = LANGUAGES[(LANGUAGES.indexOf(saved.language) + 1) % LANGUAGES.length];
    setLanguage(saved.language);
    save();
    draw();
    drawKitSheet();
  };
  $('theme').onclick = () => {
    const dark = saved.theme ? saved.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    saved.theme = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = saved.theme;
    save();
  };

  // The kit sheet
  $('edit-kit').onclick = () => { drawKitSheet(); $('kit-dialog').showModal(); };
  $('add-kind').onchange = drawSizes;
  $('add-drum').onclick = () => {
    if (saved.kit.length >= MAX_DRUMS) { toast(t('A kit holds up to {n} drums.', {n: MAX_DRUMS})); return; }
    const kind = $('add-kind').value;
    const size = Number($('add-size').value);
    saved.kit.push({id: newId(), kind, size, lugs: 0});
    saved.current = saved.kit.length - 1;
    lug = 0;
    retarget().then(drawKitSheet);
  };
}

const newId = () => Math.random().toString(36).slice(2, 10);

function drawSizes() {
  const sizes = catalog.kinds.find(item => item.kind === $('add-kind').value)?.sizes ?? [];
  $('add-size').replaceChildren(...sizes.map(size => new Option(`${size}″`, String(size))));
  const usual = {kick: 22, snare: 14, tom: 12}[$('add-kind').value];
  if (sizes.includes(usual)) $('add-size').value = String(usual);
}

function drawKitSheet() {
  const kind = $('add-kind').value;
  $('add-kind').replaceChildren(...catalog.kinds.map(item => new Option(t(kindName({kind: item.kind, size: 0})), item.kind)));
  if (kind) $('add-kind').value = kind;
  drawSizes();
  $('kit-list').replaceChildren(...saved.kit.map((item, index) => {
    const row = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = drumName(item);
    const now = plan?.drums[index];
    if (now) {
      const note = document.createElement('small');
      note.textContent = `${noteName(now.note)} · ${plain(now.batterHz)} / ${plain(now.resonantHz)} Hz`;
      name.append(note);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', t('Remove {drum}', {drum: drumName(item)}));
    remove.onclick = () => {
      for (const head of HEADS) { readings.delete(`${item.id}:${head}`); delete saved.custom[`${item.id}:${head}`]; }
      saved.kit.splice(index, 1);
      if (saved.current >= index) saved.current = Math.max(0, saved.current - (saved.current === index && index < saved.kit.length ? 0 : 1));
      lug = 0;
      retarget().then(drawKitSheet);
    };
    row.append(name, remove);
    return row;
  }));
}

/** Fills in what the shell knows about each drum and drops what it does not offer. */
function settle() {
  const offered = item => catalog.kinds.find(kind => kind.kind === item?.kind)?.sizes.includes(item.size);
  if (!Array.isArray(saved.kit)) saved.kit = [];
  saved.kit = saved.kit.filter(offered).slice(0, MAX_DRUMS).map(item => ({id: String(item.id || newId()), kind: item.kind, size: item.size, lugs: Number(item.lugs) || 0}));
  if (!saved.kit.length && !localStorage.getItem(STORE)) saved.kit = catalog.kit.map(item => ({id: newId(), ...item, lugs: 0}));
  saved.current = Math.max(0, Math.min(saved.kit.length - 1, Number(saved.current) || 0));
  if (!catalog.shells.some(item => item.shell === saved.shell)) saved.shell = 'maple';
  if (!catalog.tunings.includes(saved.tuning)) saved.tuning = 'medium';
  if (!catalog.sustains.includes(saved.sustain)) saved.sustain = 'long';
  if (!HEADS.includes(saved.head)) saved.head = 'batter';
  if (!saved.custom || typeof saved.custom !== 'object') saved.custom = {};
  saved.sensitivity = Math.max(-65, Math.min(-25, Number(saved.sensitivity) || -45));
  if (!LANGUAGES.includes(saved.language)) saved.language = deviceLanguage();
}

(async () => {
  load();
  try {
    info = await api.info();
    catalog = await api.catalog();
  } catch (error) {
    document.body.textContent = errorText(error);
    return;
  }
  settle();
  setLanguage(saved.language);
  await replan();
  wire();
  changed();
  lookForUpdate();
})();
