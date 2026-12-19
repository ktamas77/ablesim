// node --test
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { once } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { apply, fresh, notePad, pad, pressed, shows } from './state.js';

const pkg = JSON.parse(fs.readFileSync(new URL('package.json', import.meta.url)));
const demo = fs.readFileSync(new URL('demo.jsonl', import.meta.url), 'utf8').trim().split('\n');

const clip = (track, slot, more = {}) => ({ track, slot, name: '', color: 0x123456, is_recording: false, ...more });
const track = (id, more = {}) => ({ id, name: id, color: 0xabcdef, arm: false, fired_slot_index: -1, playing_slot_index: -2, clips: {}, ...more });
const snapshot = (tracks, scenes = 20) => ({ e: 'snapshot', tempo: 120, song: { is_playing: false }, scenes: Array(scenes).fill(''), tracks });
const run = (...events) => events.reduce(apply, fresh());

test('a clip shows its colour, then blinks when launched and pulses when it plays', () => {
  const s = run(snapshot([track('t0', { clips: { 0: clip('t0', 0) } }), track('r0'), track('master')]));
  assert.equal(s.tracks.length, 1, 'returns and master are not on the pads');
  assert.deepEqual(pad(s, 0, 0), { color: 0x123456, mode: 'on' });
  assert.equal(pad(s, 0, 1), null, 'an empty slot is dark');
  assert.equal(pad(s, 1, 0), null, 'so is a column with no track');
  apply(s, { e: 'track', track: 't0', prop: 'fired_slot_index', value: 0 });
  assert.equal(pad(s, 0, 0).mode, 'fire');
  apply(s, { e: 'track', track: 't0', prop: 'fired_slot_index', value: -1 });
  apply(s, { e: 'track', track: 't0', prop: 'playing_slot_index', value: 0 });
  assert.equal(pad(s, 0, 0).mode, 'play');
  apply(s, { e: 'track', track: 't0', prop: 'playing_slot_index', value: -2 });
  assert.equal(pad(s, 0, 0).mode, 'on');
});

test('recording: the armed track is dim red, the new clip is red until it is done', () => {
  const s = run(snapshot([track('t0')]), { e: 'track', track: 't0', prop: 'arm', value: true });
  assert.equal(pad(s, 0, 3).mode, 'arm');
  apply(s, { e: 'clip_added', ...clip('t0', 3, { is_recording: true }) });
  assert.equal(pad(s, 0, 3).mode, 'rec');
  apply(s, { e: 'clip', ...clip('t0', 3) });
  assert.equal(pad(s, 0, 3).mode, 'on');
  apply(s, { e: 'clip_removed', track: 't0', slot: 3 });
  assert.equal(pad(s, 0, 3).mode, 'arm');
});

test('the 8x8 window follows launches and the selection, and moves no further than it must', () => {
  const s = run(snapshot(Array.from({ length: 12 }, (_, i) => track(`t${i}`))));
  apply(s, { e: 'select', track: 't9' });
  assert.equal(s.x, 2, 'track 9 becomes the last column');
  apply(s, { e: 'select', track: 't5' });
  assert.equal(s.x, 2, 'track 5 is in view already');
  apply(s, { e: 'select', track: 't0' });
  assert.equal(s.x, 0);
  apply(s, { e: 'track', track: 't0', prop: 'fired_slot_index', value: 10 });
  assert.equal(s.y, 3);
  apply(s, { e: 'scene', scene: 1, triggered: true });
  assert.equal(s.y, 1);
  assert.equal(s.triggered[1], true);
  apply(s, { e: 'track', track: 't0', prop: 'fired_slot_index', value: -2 }); // the stop button
  assert.equal(s.y, 1);
});

test('one launched clip pulls the window sideways, a scene of them does not', () => {
  const s = run(snapshot(Array.from({ length: 12 }, (_, i) => track(`t${i}`))));
  const set = (id, prop, value, t) => apply(s, { e: 'track', track: id, prop, value, t });
  set('t9', 'fired_slot_index', 0, 10);
  assert.equal(s.x, 2, 'track 9 becomes the last column');
  set('t0', 'fired_slot_index', 0, 20); // a scene: three tracks in one moment, the first out of view
  set('t5', 'fired_slot_index', 0, 20);
  set('t11', 'fired_slot_index', 0, 20.05);
  assert.equal(s.x, 2, 'the window is back where it was');
  set('t0', 'fired_slot_index', 0, 21);
  assert.equal(s.x, 0);
  set('t11', 'playing_slot_index', 3, 30); // no launch quantization: it plays at once, never fired
  assert.equal(s.x, 4);
  set('t0', 'fired_slot_index', 0, 40);
  apply(s, { e: 'select', track: 't11' });
  set('t0', 'fired_slot_index', -1, 41);
  set('t0', 'playing_slot_index', 0, 41);
  assert.equal(s.x, 4, 'a fired clip moved the window when it was fired, not again when it starts');
});

test('a knob knows its track, the master too', () => {
  const s = run(snapshot([track('t0', { name: 'Bass' }), track('master', { name: 'Main' })]));
  apply(s, { e: 'param', track: 'master', device: 'mixer', param: 'Track Volume', value: 0.5 });
  apply(s, { e: 'param', track: 't0', device: '0', device_name: 'Operator', param: 'Tone', value: 1 });
  assert.deepEqual(s.knobs.slice(0, 2).map((k) => k.track.name), ['Main', 'Bass']);
  apply(s, { e: 'track', track: 'master', prop: 'name', value: 'Out' });
  assert.equal(s.knobs[0].track.name, 'Out', 'a new name shows on the knob');
  assert.equal(s.tracks.length, 1, 'and the master still has no column');
});

test('a macro and the parameters it moves take one encoder', () => {
  const s = run(snapshot([track('t0')]));
  const turn = (device, param, t) => apply(s, { e: 'param', track: 't0', device, param, value: 1, t });
  turn('1', 'Fade', 10); // the macro of the rack at 1
  turn('1/0/0', 'FreqLo', 10); // what it is mapped to, in the rack
  turn('1/0/1', 'Dry/Wet', 10.001);
  assert.deepEqual(s.knobs.filter(Boolean).map((k) => k.name), ['Fade']);
  turn('1/0/1', 'Dry/Wet', 12); // the same parameter under a hand of its own
  turn('10/0', 'Tone', 12); // device 10 is not in the rack at 1
  assert.deepEqual(s.knobs.filter(Boolean).map((k) => k.name), ['Fade', 'Dry/Wet', 'Tone']);
});

test('sixteen tracks: the window is sixteen wide, and stays so when a log starts over', () => {
  const s = [snapshot(Array.from({ length: 20 }, (_, i) => track(`t${i}`)))].reduce(apply, fresh(16));
  apply(s, { e: 'select', track: 't14' });
  assert.equal(s.x, 0, 'track 15 is in view');
  apply(s, { e: 'track', track: 't19', prop: 'fired_slot_index', value: 0, t: 1 });
  assert.equal(s.x, 4, 'track 20 becomes the last of sixteen columns');
  assert.equal(pad(s, 15, 0), null);
  for (let i = 0; i < 17; i++) apply(s, { e: 'param', track: 't0', device: '0', param: `P${i}`, value: i });
  assert.deepEqual([s.knobs.length, s.knobs[15].name, s.knobs[0].name], [16, 'P15', 'P16'], 'and sixteen encoders above them');
  apply(s, { e: 'session' });
  assert.deepEqual([s.cols, s.knobs.length], [16, 16]);
});

test('sixteen scenes: the window is sixteen deep, and stays so when a log starts over', () => {
  const s = [snapshot([track('t0', { clips: { 15: clip('t0', 15) } })], 30)].reduce(apply, fresh(8, 16));
  apply(s, { e: 'track', track: 't0', prop: 'fired_slot_index', value: 15, t: 1 });
  assert.equal(s.y, 0, 'scene 16 is in view');
  assert.equal(pad(s, 0, 15).mode, 'fire');
  apply(s, { e: 'scene', scene: 20, triggered: true });
  assert.equal(s.y, 5, 'scene 21 becomes the last of sixteen rows');
  apply(s, { e: 'select', scene: 2 });
  assert.equal(s.y, 2);
  apply(s, { e: 'session' });
  assert.deepEqual([s.cols, s.rows, s.knobs.length], [8, 16, 8]);
});

test('applying a log leaves its events as they were, so a replay can go back', () => {
  const events = [
    ...demo.map((line) => JSON.parse(line)),
    snapshot([track('t0')]),
    { e: 'tracks', order: ['t0', 't1'], added: [track('t1')], removed: [] },
    { e: 'scenes', scenes: ['a'], clips: { t0: {}, t1: {} } },
    { e: 'clip_added', ...clip('t0', 0) },
    { e: 'track', track: 't1', prop: 'mute', value: true },
  ];
  const before = JSON.stringify(events);
  const s = events.reduce(apply, fresh());
  assert.ok(s.tracks[0].clips[0], 'the clip is in the state');
  assert.equal(s.tracks[1].mute, true);
  assert.equal(JSON.stringify(events), before);
});

test('abledump 0.3: a `tracks` event reorders, adds and removes, and ids stay with their track', () => {
  const s = run(snapshot([track('t0'), track('t1', { clips: { 0: clip('t1', 0) } })]));
  apply(s, { e: 'tracks', order: ['t2', 't1'], added: [track('t2', { mixer: [['Track Volume', 0.5, 0, 1]] })], removed: ['t0'] });
  assert.deepEqual(s.tracks.map((t) => t.id), ['t2', 't1']);
  assert.equal(pad(s, 1, 0).mode, 'on', 't1 kept its clip and is now the second column');
  apply(s, { e: 'param', track: 't2', device: 'mixer', device_name: 'Mixer', param: 'Track Volume', value: 0.25 });
  assert.equal(s.knobs[0].norm, 0.25, 'the range of a new track is known');
});

test('abledump 0.2: a second snapshot replaces the tracks; `scenes` replaces the clip grid', () => {
  const s = run(snapshot([track('t0')]), snapshot([track('t0'), track('t1')]));
  assert.equal(s.tracks.length, 2);
  apply(s, { e: 'scenes', scenes: ['a', 'b'], clips: { t1: { 1: clip('t1', 1) } } });
  assert.equal(s.scenes.length, 2);
  assert.equal(pad(s, 1, 1).mode, 'on');
});

test('eight knobs: a parameter keeps its knob, a ninth takes the one not moved for longest', () => {
  const dev = { device: '0', name: 'Rack', params: [['Cutoff', 0, 20, 120]], chains: [{ devices: [{ device: '0/0/0', params: [['Deep', 0, -1, 1]] }] }] };
  const s = run(snapshot([track('t0', { devices: [dev] })]));
  const move = (param, value, device = '0') => apply(s, { e: 'param', track: 't0', device, device_name: 'Rack', param, value });
  move('Cutoff', 70);
  assert.equal(s.knobs[0].norm, 0.5);
  move('Deep', 0.5, '0/0/0');
  assert.equal(s.knobs[1].norm, 0.75, 'a device inside a rack chain has its range too');
  move('Cutoff', 500);
  assert.equal(s.knobs[0].norm, 1, 'clamped');
  assert.equal(s.knobs[2], null, 'no second knob for the same parameter');
  for (let i = 0; i < 6; i++) move(`P${i}`, i);
  assert.equal(s.knobs[7].norm, null, 'no bar for a range that is not known');
  move('Cutoff', 20);
  move('Ninth', 1);
  assert.equal(s.knobs[1].name, 'Ninth', 'Deep was the stalest');
  apply(s, { e: 'params', changes: [{ track: 't0', device: '0', param: 'Loaded', value: 1 }] });
  assert.ok(!s.knobs.some((k) => k.name === 'Loaded'), 'a preset that loads does not take a knob');
});

// abledump 0.6: what a Push 3 sent on its own port, as seen in a log
const PUSH = 'Ableton Push 3 Live Port';
const midi = (more, port = PUSH) => ({ e: 'midi', port, at: 1, channel: 0, ...more });

test('a pad under a finger is lit where it is on the device, as hard as it is pressed', () => {
  const s = run(snapshot([track('t0')]));
  apply(s, midi({ channel: 5, note: 36, velocity: 127 }));
  assert.equal(pressed(s, 0, 7), 1, 'pad 36 is the lower left one');
  apply(s, midi({ channel: 6, note: 99, velocity: 64 }));
  assert.equal(pressed(s, 7, 0).toFixed(2), '0.50', 'pad 99 is the upper right one');
  apply(s, midi({ channel: 7, note: 45, velocity: 127 }));
  assert.equal(pressed(s, 1, 6), 1, 'a row is 8 pads: 45 is the second pad of the second row from below');
  assert.equal(pressed(s, 1, 7), undefined);
  apply(s, midi({ channel: 6, pressure: 32, n: 6 }));
  assert.equal(pressed(s, 7, 0).toFixed(2), '0.25', 'pressure comes by channel, for the pad held on it');
  assert.deepEqual([pressed(s, 0, 7), pressed(s, 1, 6)], [1, 1], 'and leaves the other pads as they are');
  apply(s, midi({ channel: 6, note: 99, velocity: 0 }));
  apply(s, midi({ channel: 6, pressure: 0, n: 10 })); // a Push sends this after the release
  assert.equal(pressed(s, 7, 0), undefined, 'let go');
  assert.deepEqual(s.pressed, { 36: 1, 45: 1 }, 'and the pressure after the release is nobody\'s');
});

test('pressure for one key, as some controllers send it, finds its pad by the key', () => {
  const s = run(snapshot([track('t0')]), midi({ channel: 2, note: 40, velocity: 100 }), midi({ channel: 2, note: 40, pressure: 127, n: 1 }));
  assert.equal(pressed(s, 4, 7), 1);
});

test('only the pads of the Push light: not a keyboard, not its User Port, not the Input port', () => {
  const s = run(snapshot([track('t0')]));
  apply(s, midi({ channel: 1, note: 36, velocity: 100 }, 'Keys'));
  apply(s, midi({ channel: 1, note: 37, velocity: 100 }, 'Ableton Push 3 User Port'));
  apply(s, { e: 'midi', channel: 1, note: 38, velocity: 100 }); // abledump's Input port: no `port`
  assert.deepEqual(s.pressed, {});
  apply(s, midi({ channel: 1, note: 39, velocity: 100 }, 'Ableton Push 2 Live Port'));
  assert.equal(pressed(s, 3, 7).toFixed(2), '0.79');
});

test('a grid that is not 8 x 8 shows no presses: a Push has 64 pads', () => {
  for (const [cols, rows] of [[16, 8], [8, 16], [16, 16]]) {
    const s = [midi({ channel: 1, note: 36, velocity: 100 })].reduce(apply, fresh(cols, rows));
    assert.equal(pressed(s, 0, rows - 1), undefined, `${cols} x ${rows}`);
  }
});

test('a touched encoder and a held button are known for as long as they are held', () => {
  const s = run(snapshot([track('t0')]), midi({ note: 3, velocity: 127 }), midi({ cc: 85, value: 127, n: 1 }));
  assert.deepEqual([s.touched, s.buttons], [{ 3: true }, { 85: true }]);
  assert.deepEqual(s.pressed, {}, 'a touch is on channel 0: no pad');
  apply(s, midi({ note: 3, velocity: 0 }));
  apply(s, midi({ cc: 85, value: 0, n: 1 }));
  assert.deepEqual([s.touched, s.buttons], [{}, {}]);
});

test('a parameter takes the encoder that was turned for it', () => {
  const s = run(snapshot([track('t0')]));
  const move = (param, t) => apply(s, { e: 'param', track: 't0', device: '0', param, value: 1, t });
  const turn = (encoder, t) => apply(s, midi({ cc: 71 + encoder, value: 1, n: 3, t }));
  turn(4, 10);
  move('Decay', 10); // abledump writes the turn first, in the same tick
  turn(2, 10.5);
  move('Tone', 10.6); // or the parameter a tick later
  assert.deepEqual(s.knobs.map((k) => k?.name ?? null), [null, null, 'Tone', null, 'Decay', null, null, null]);
  move('Cutoff', 20); // long after any turn: a mouse, so a free knob as before
  assert.equal(s.knobs[0].name, 'Cutoff');
  turn(6, 30);
  move('Decay', 30); // a parameter that has a knob keeps it
  assert.equal(s.knobs[4].name, 'Decay');
  assert.equal(s.knobs[6], null);
  turn(4, 40);
  move('Sweep', 40); // another parameter under that encoder now: the device or its page changed
  assert.equal(s.knobs[4].name, 'Sweep');
  assert.deepEqual(s.buttons, {}, 'a turn is not a button');
});

// A Drum Rack as abledump 0.7 logs it: the sixteen pitches it shows, and the pitch that plays each chain.
const rack = (pads, chains) => ({ device: '0', name: 'Kit', class: 'DrumGroupDevice', pads, chains });
const from = (first) => Array.from({ length: 16 }, (_, i) => first + i);
const chain = (name, in_note, devices = []) => ({ name, in_note, devices });
const select = (id) => ({ e: 'select', track: id });

test('the pads show what the buttons of the Push put them in, or what was asked for', () => {
  const s = run(snapshot([track('t0')]));
  assert.equal(shows(s), 'session', 'before the first of them: the clip grid');
  apply(s, midi({ cc: 50, value: 127, n: 1 }));
  assert.equal(shows(s), 'note', 'the Note button');
  apply(s, midi({ cc: 50, value: 0, n: 1 }));
  assert.equal(shows(s), 'note', 'letting go of it changes nothing');
  apply(s, midi({ cc: 51, value: 127, n: 1 }));
  assert.equal(shows(s), 'session', 'the Session button');
  assert.deepEqual([shows(s, 'note'), shows(s, 'session'), shows(s, 'auto')], ['note', 'session', 'session']);
  apply(s, midi({ cc: 50, value: 127, n: 1 }, 'Some Keyboard'));
  assert.equal(shows(s), 'session', 'a controller of another port is no button of the Push');
  apply(s, midi({ cc: 50, value: 127, n: 1 }));
  apply(s, { e: 'session' });
  assert.equal(shows(s), 'session', 'a new log knows no mode yet');
  apply(s, midi({ note: 92, velocity: 107, channel: 0 }));
  assert.deepEqual([shows(s), pressed(s, 0, 0), s.touched[92]], ['session', 107 / 127, undefined], 'a pad that launches');
  apply(s, midi({ note: 92, velocity: 0, channel: 0 }));
  assert.equal(pressed(s, 0, 0), undefined);
  apply(s, midi({ note: 36, velocity: 100, channel: 3 }));
  assert.equal(shows(s), 'note', 'a pad that plays a note: no button was needed');
  apply(s, midi({ note: 3, velocity: 127, channel: 0 }));
  assert.deepEqual([shows(s), s.touched[3]], ['note', true], 'an encoder is no pad');
  for (const [cols, rows] of [[16, 8], [8, 16]]) {
    const wide = apply(fresh(cols, rows), midi({ cc: 50, value: 127, n: 1 }));
    assert.deepEqual([shows(wide), shows(wide, 'note')], ['session', 'session'], 'not the pads of a Push');
  }
});

test('Note mode on a Drum Rack: its sixteen pads in the lower left, lit where a pitch has a sound', () => {
  const kit = rack(from(52), [chain('Kick', 52), chain('Hat', 55), chain('Clap', 67), chain('Far', 99)]);
  const s = run(snapshot([track('t0', { devices: [kit] })]), select('t0'));
  assert.deepEqual(notePad(s, 0, 7), { color: 0xabcdef, mode: 'drum' }, 'pad 36 plays 52: Kick');
  assert.equal(notePad(s, 1, 7).mode, 'empty', '53 has no sound');
  assert.equal(notePad(s, 3, 7).mode, 'drum', 'pad 39 plays 55');
  assert.equal(notePad(s, 3, 4).mode, 'drum', 'pad 63, in the fourth row from below, plays 67');
  assert.deepEqual([notePad(s, 4, 7), notePad(s, 0, 3)], [null, null], 'the other pads play no pitch');
  apply(s, { e: 'pads', track: 't0', device: '0', pads: from(84) }); // Octave Up
  assert.equal(notePad(s, 0, 7).mode, 'empty');
  assert.equal(notePad(s, 3, 4).mode, 'drum', 'pad 63 now plays 99');
});

test('abledump 0.8: a snapshot says what is selected, so the first pads have a track', () => {
  const kit = rack(from(52), [chain('Kick', 52)]);
  const s = run({ ...snapshot([track('t0'), track('t1', { devices: [kit] })]), selected: { track: 't1', scene: 3 } });
  assert.deepEqual([s.selTrack, s.selScene], ['t1', 3]);
  assert.equal(notePad(s, 0, 7).mode, 'drum');
  apply(s, snapshot([track('t0'), track('t1')]));
  assert.deepEqual([s.selTrack, s.selScene], ['t1', 3], 'an older log says nothing: what is selected stays');
});

test('a Drum Rack inside a Drum Rack: the outer one has the pads, the inner one the sounds', () => {
  const inner = { device: '0/0/0', name: 'Kicks', class: 'DrumGroupDevice', pads: [], chains: [chain('Low', 36), chain('High', 38)] };
  const s = run(snapshot([track('t0', { devices: [rack(from(36), [chain('All', -1, [inner])])] })]), select('t0'));
  assert.deepEqual([0, 1, 2].map((col) => notePad(s, col, 7).mode), ['drum', 'empty', 'drum']);
  apply(s, midi({ channel: 2, note: 38, velocity: 100 }));
  assert.deepEqual(s.hit, { track: 't0', pitch: 38, name: 'High' });
});

test('a pad that plays a Drum Rack names its sound, until another track is selected', () => {
  const s = run(snapshot([track('t0', { devices: [rack(from(52), [chain('Kick', 52)])] }), track('t1')]), select('t0'));
  apply(s, midi({ channel: 1, note: 36, velocity: 90 }));
  assert.deepEqual(s.hit, { track: 't0', pitch: 52, name: 'Kick' });
  apply(s, midi({ channel: 2, note: 37, velocity: 90 }));
  assert.deepEqual(s.hit, { track: 't0', pitch: 53, name: undefined }, 'a pitch without a sound has no name');
  apply(s, midi({ channel: 3, note: 40, velocity: 90 }));
  apply(s, midi({ channel: 3, note: 68, velocity: 90 }));
  assert.equal(s.hit.pitch, 53, 'a pad outside the sixteen plays nothing');
  apply(s, select('t0'));
  assert.equal(s.hit.pitch, 53, 'the same track, selected again');
  apply(s, select('t1'));
  assert.equal(s.hit, null);
});

test('Note mode on any other instrument: every pad the same, for no log has its layout', () => {
  const synth = { device: '0', name: 'Synth', class: 'InstrumentVector' };
  const s = run(snapshot([track('t0', { devices: [synth] }), track('t1')]), select('t0'));
  assert.deepEqual([notePad(s, 0, 7), notePad(s, 7, 0)], Array(2).fill({ color: 0xffffff, mode: 'key' }));
  apply(s, midi({ channel: 1, note: 36, velocity: 90 }));
  assert.equal(s.hit, null, 'and no pad has a sound to name');
  apply(s, select('t1'));
  assert.equal(notePad(s, 0, 7), null, 'a track without devices plays nothing');
  assert.equal(notePad(fresh(), 0, 7), null, 'and neither does no track');
});

test('a Drum Rack of a Live before 12.3 does not say which pitches have a sound: all sixteen are lit', () => {
  const s = run(snapshot([track('t0', { devices: [rack(from(36), [{ name: 'Kick', devices: [] }])] })]), select('t0'));
  assert.deepEqual([notePad(s, 0, 7).mode, notePad(s, 3, 4).mode], ['drum', 'drum']);
});

test('`devices` gives a track its devices anew, a Drum Rack and its pads with them', () => {
  const s = run(snapshot([track('t0', { devices: [] })]), select('t0'));
  assert.equal(notePad(s, 0, 7), null);
  apply(s, { e: 'devices', track: 't0', devices: [rack(from(36), [chain('Kick', 36)])] });
  assert.equal(notePad(s, 0, 7).mode, 'drum');
  apply(s, { e: 'pads', track: 't0', device: '9', pads: from(52) });
  apply(s, { e: 'pads', track: 'gone', device: '0', pads: from(52) });
  assert.equal(notePad(s, 0, 7).mode, 'drum', 'pads for a device or a track that is not there do no harm');
});

test('`session` lets go of everything: a log can end with a pad held', () => {
  const s = run(
    midi({ channel: 1, note: 36, velocity: 100 }),
    midi({ note: 0, velocity: 127 }),
    midi({ cc: 86, value: 127, n: 1 }),
    midi({ cc: 71, value: 1, n: 1, t: 5 }),
    { e: 'session' },
  );
  assert.deepEqual([s.pressed, s.voices, s.touched, s.buttons, s.turn], [{}, {}, {}, {}, null]);
});

test('events for things that are gone do no harm, and `session` starts over', () => {
  const s = run(snapshot([track('t0')]));
  for (const e of ['track', 'clip', 'clip_added', 'clip_removed', 'devices', 'param', 'select']) {
    apply(s, { e, track: 't9', slot: 0, prop: 'arm', value: 1, devices: [], param: 'x' });
  }
  for (const e of ['notes', 'midi', 'error', 'set', 'end', 'something new']) apply(s, { e });
  assert.equal(s.tracks.length, 1);
  apply(s, { e: 'session' });
  assert.deepEqual({ ...s, rev: 0 }, fresh());
});

// What abledump writes, for every version that changed it: a session with a Push 3, with every
// name made up and its clock moved. ablebuild runs its tests on the same file.
test('a log of abledump 0.7 replays: the modes of the pads, a launch from a pad, the drum sounds', () => {
  const file = new URL('samples/abledump-0.7.jsonl', import.meta.url);
  const events = fs.readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.equal(events[0].version, '0.7.0');
  const s = fresh();
  const modes = [], sounds = new Set();
  for (const ev of events) {
    apply(s, ev);
    if (modes.at(-1) !== shows(s)) modes.push(shows(s));
    if (s.hit?.name) sounds.add(s.hit.name);
  }
  // pads are recorded into a clip, the clip is launched from a pad, pads are played over it
  assert.deepEqual(modes, ['session', 'note', 'session', 'note']);
  assert.equal(pad(s, 0, 0).mode, 'play', 'the clip that was recorded plays in the top left');
  assert.ok(sounds.size > 10, 'a pad that was hit has the name of its sound');
  assert.deepEqual([s.pressed, s.touched], [{}, {}], 'no finger is left on it');
});

test('the demo log replays to its last scene', () => {
  const events = demo.map((line) => JSON.parse(line));
  assert.equal(events[0].e, 'session');
  assert.equal(events.at(-1).e, 'end');
  events.forEach((ev, i) => assert.equal(ev.seq, i + 1));
  const s = events.reduce(apply, fresh());
  assert.equal(s.tracks.length, 8);
  assert.equal(s.y, 2, 'ten scenes: the window has scrolled to show the last');
  assert.equal(pad(s, 0, 7).mode, 'play', 'Kick plays in Outro');
  assert.equal(pad(s, 4, 0).mode, 'on', 'the clip recorded on Keys is there');
  assert.equal(s.knobs.filter(Boolean).length, 7, 'each parameter that was swept has a knob');
});

test('the bridge passes a log from TCP to a browser, and the last sender wins', { timeout: 20000 }, async (t) => {
  const dumps = fs.mkdtempSync(path.join(os.tmpdir(), 'ablesim-dumps-'));
  fs.writeFileSync(path.join(dumps, 'a log.jsonl'), '{}\n');
  fs.writeFileSync(path.join(dumps, 'secret.txt'), 'no');
  fs.mkdirSync(path.join(dumps, 'sub'));
  fs.writeFileSync(path.join(dumps, 'sub', 'a.jsonl'), '{}\n');
  const child = spawn(process.execPath, [fileURLToPath(new URL('server.js', import.meta.url))], { env: { ...process.env, PORT: '0', TCP_PORT: '0', DUMPS: dumps } });
  t.after(() => child.kill());
  let banner = '';
  child.stdout.setEncoding('utf8');
  while (!/abledump\s+\S+:\d+/.test(banner)) banner += (await once(child.stdout, 'data'))[0];
  const page = banner.match(/page\s+(\S+)/)[1];
  const tcpPort = Number(banner.match(/abledump\s+\S+:(\d+)/)[1]);
  assert.match(banner, new RegExp(`ablesim ${pkg.version.replaceAll('.', '\\.')}`));

  const send = async (chunks) => {
    const sock = net.connect(tcpPort, '127.0.0.1');
    await once(sock, 'connect');
    for (const chunk of chunks) {
      sock.write(chunk);
      await new Promise((r) => setTimeout(r, 20));
    }
    return sock;
  };
  // an event stream never ends: read until `count` lines have come
  const read = async (count) => {
    const res = await fetch(`${page}events`);
    assert.equal(res.headers.get('content-type'), 'text/event-stream');
    const got = [];
    let text = '';
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      text += chunk;
      const messages = text.split('\n\n');
      text = messages.pop();
      for (const m of messages) for (const line of m.split('\n')) got.push(line.replace(/^data: /, ''));
      if (got.length >= count) break;
    }
    return got;
  };

  const first = await send(['{"seq":1,"e":"sess', 'ion"}\n{"seq":2,"e":"song","name":"é"}\n\n{"seq":3,', '"e":"end"}\n{"seq":4']);
  assert.deepEqual(await read(3), ['{"seq":1,"e":"session"}', '{"seq":2,"e":"song","name":"é"}', '{"seq":3,"e":"end"}'], 'lines cut anywhere arrive whole, a late browser gets them all');
  const dropped = once(first, 'close');
  const second = await send(['{"seq":1,"e":"session","again":true}\n']);
  await dropped; // the bridge hangs up on the old sender
  assert.deepEqual(await read(1), ['{"seq":1,"e":"session","again":true}'], 'a new connection is a new copy of the log');
  second.destroy();

  const get = async (path) => (await fetch(page + path)).status;
  for (const file of ['', 'index.html', 'state.js', 'demo.jsonl', 'vendor/three.module.js', 'vendor/three.core.js', 'vendor/OrbitControls.js', 'dumps/a%20log.jsonl']) {
    assert.equal(await get(file), 200, file);
  }
  // only the page's own files and the logs: no dotfiles, no other folder, on any OS's separators
  for (const file of ['server.js', 'package.json', '.git/HEAD', '%5c.git%5cHEAD', '..%2f..%2fetc%2fpasswd', 'vendor/..%2fserver.js',
    'dumps/', 'dumps/secret.txt', 'dumps/..%2fa%20log.jsonl', 'dumps/sub%2fa.jsonl', 'dumps/sub%5ca.jsonl', 'dumps/missing.jsonl']) {
    assert.equal(await get(file), 404, file);
  }
  assert.equal(await get('%'), 400);

  // a website that points its own name at this machine (DNS rebinding) gets nothing
  const as = (host, path = '/events') =>
    new Promise((resolve, reject) => {
      const { hostname, port } = new URL(page);
      const req = http.get({ hostname, port, path, headers: { Host: host } }, (res) => {
        resolve(res.statusCode);
        res.destroy(); // /events never ends
      });
      req.on('error', reject);
    });
  assert.equal(await as('evil.example:9101'), 403);
  assert.equal(await as('evil.example', '/'), 403);
  for (const host of ['localhost:9101', '127.0.0.1', '192.168.1.20:9101', '[::1]:9101']) assert.equal(await as(host), 200, host);
});

test('the script in the page parses', () => {
  // the page itself is checked by eye in a browser; this catches a typo before it gets there
  const html = fs.readFileSync(new URL('index.html', import.meta.url), 'utf8');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ablesim-')), 'page.mjs');
  fs.writeFileSync(file, html.match(/<script type="module">([^]*?)<\/script>/)[1]);
  const check = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
});

test('the changelog has an entry for the version, so CI can release it', () => {
  const newest = fs.readFileSync(new URL('CHANGELOG.md', import.meta.url), 'utf8').match(/^## \[(.+?)\]/m)[1];
  assert.equal(newest, pkg.version);
});
