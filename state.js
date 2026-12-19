// What a Push in Session mode would show, rebuilt from abledump events. No DOM here, so node can
// test it. Reads the logs of abledump 0.2 (a new snapshot when tracks change), 0.3 (a `tracks`
// event and ids that stay with the track), 0.6 (`midi`: what the hands do on the Push) and 0.7
// (`pads`: the pitches that the pads of a Drum Rack play).

export const fresh = (cols = 8, rows = 8) => ({
  cols, // how many tracks the pads show, and how many encoders there are: 8, or 16
  rows, // how many scenes: 8, or 16
  tracks: [], // the set's tracks in their order, as in a snapshot; no returns, no master
  others: [], // the returns and the master: no column on the pads, but a knob can be theirs
  scenes: [], // scene names
  song: {}, // is_playing, tempo, metronome, session_record...
  triggered: {}, // scene index -> true while its launch is pending
  selTrack: null, // track id
  selScene: 0,
  x: 0, // first track and
  y: 0, // first scene of the window the pads show
  launch: {}, // the last launch: its time and track, and where the window was before it
  knobs: Array(cols).fill(null), // the parameters on the encoders, one above each column
  hand: {}, // the parameter that took an encoder last: its track, device and time
  ranges: {}, // "track|device|param" -> [min, max]
  pressed: {}, // pad number (36 is the lower left one, a row is 8) -> how hard it is held, 0 to 1
  voices: {}, // MIDI channel -> the pad held on it: a press has a channel of its own, and its pressure comes by channel
  touched: {}, // encoder, 0 for the left one -> true while a finger is on it
  buttons: {}, // a button's controller number -> true while it is held
  turn: null, // the encoder that was turned last, and when
  mode: null, // what the Push shows, as its buttons tell: 'session' or 'note', null before the first of them
  hit: null, // the sound of a Drum Rack that a pad played last: its track, pitch and name
  rev: 0, // counts events, so a view knows when to redraw
});

// ponytail: the log cannot say where Push's own 8x8 window is, because Push runs outside Live's
// scripts. So the window follows the action: it moves just far enough to show v.
const into = (v, first, n) => (v < first ? v : v > first + n - 1 ? v - n + 1 : first);

// A clip that a pad launched is in Push's window, so the window goes to it. Tracks that launch in
// the same moment are a scene, and a scene says nothing about columns: the window then goes back
// to where it was, sideways.
// ponytail: when the tracks of a scene come more than a frame apart, the first one pulls the window
// over until the second one arrives: 7 times in a 96-minute set. To end that, wait 0.1 s before
// moving, which needs a clock in here.
function launched(s, ev, track) {
  s.y = into(ev.value, s.y, s.rows);
  if (!(ev.t - s.launch.t < 0.1)) {
    s.launch = { t: ev.t, track: ev.track, x: s.x };
    s.x = into(s.tracks.indexOf(track), s.x, s.cols);
  } else {
    s.launch.t = ev.t; // the tracks of one scene can come some milliseconds apart
    if (ev.track !== s.launch.track) s.x = s.launch.x;
  }
}

// A replay applies the same parsed lines again after a seek, so what is kept and changed later
// is a copy. Everything in a log is JSON.
const copy = (v) => JSON.parse(JSON.stringify(v));
const grid = (t) => /^t\d/.test(t.id);
const find = (s, id) => s.tracks.find((t) => t.id === id) ?? s.others.find((t) => t.id === id);

function learnRanges(s, track) {
  const learn = (device, params) => {
    for (const [name, , min, max] of params || []) s.ranges[`${track.id}|${device}|${name}`] = [min, max];
  };
  const walk = (devices) => {
    for (const d of devices || []) {
      learn(d.device, d.params);
      for (const chain of d.chains || []) walk(chain.devices);
    }
  };
  learn('mixer', track.mixer);
  walk(track.devices);
}

const TURN_S = 0.3; // how long after a turn of an encoder a parameter is taken to be its doing
const NOTE = 50, SESSION = 51; // controller numbers of the two mode buttons, as a Push 3 sent them

function* devicesOf(list) {
  for (const d of list || []) {
    yield d;
    for (const chain of d.chains || []) yield* devicesOf(chain.devices);
  }
}
// The Drum Rack whose pads a Push plays on this track: the outermost one. A Drum Rack inside it
// has no pads of its own.
const drumRack = (track) => [...devicesOf(track?.devices)].find((d) => d.pads?.length);

// The chain that a pitch plays in a Drum Rack, through the racks inside it. A chain takes the
// pitch that is its in_note, or every pitch when that is -1.
function sound(rack, pitch) {
  const chains = rack.chains || [];
  const chain = chains.find((c) => c.in_note === pitch) ?? chains.find((c) => c.in_note === -1);
  const inner = chain?.devices?.find((d) => d.chains?.some((c) => 'in_note' in c));
  return inner ? sound(inner, pitch) : chain;
}

// The pitch that a pad of the Push plays on a Drum Rack: its lower left 4 x 4 are the sixteen
// pads the rack shows, row by row from below. The other pads play no pitch.
function pitchOf(rack, note) {
  const col = (note - 36) % 8, row = Math.floor((note - 36) / 8);
  if (note >= 36 && col < 4 && row < 4) return rack.pads[4 * row + col];
}

// abledump 0.6 logs what the Push itself sends, as seen with a Push 3: pads are notes 36 to 99, an
// encoder that is touched is a lower note on channel 0, a turn is controller 71 to 78, and a
// button is a controller that is 127 while it is held. A pad that plays a note is on a channel of
// its own, 1 to 15. A pad that launches a clip is on channel 0: so a pad tells the mode it is in.
function hands(s, ev) {
  if (!/push.*live port/i.test(ev.port ?? '')) return; // a keyboard, or the script's Input: no pads
  if (ev.channel > 0) {
    if ('velocity' in ev) {
      if (ev.velocity) {
        s.mode = 'note';
        s.voices[ev.channel] = ev.note;
        s.pressed[ev.note] = ev.velocity / 127;
        const rack = drumRack(find(s, s.selTrack));
        const pitch = rack && pitchOf(rack, ev.note);
        if (pitch != null) s.hit = { track: s.selTrack, pitch, name: sound(rack, pitch)?.name };
      } else {
        delete s.pressed[ev.note];
        if (s.voices[ev.channel] === ev.note) delete s.voices[ev.channel];
      }
    } else if ('pressure' in ev) {
      const note = ev.note ?? s.voices[ev.channel];
      if (note in s.pressed) s.pressed[note] = ev.pressure / 127; // not the 0 that follows a release
    }
  } else if ('velocity' in ev && ev.note >= 36) {
    if (ev.velocity) {
      s.mode = 'session';
      s.pressed[ev.note] = ev.velocity / 127;
    } else delete s.pressed[ev.note];
  } else if ('velocity' in ev) {
    if (ev.velocity) s.touched[ev.note] = true;
    else delete s.touched[ev.note];
  } else if (ev.cc >= 71 && ev.cc <= 78) {
    s.turn = { i: ev.cc - 71, t: ev.t };
  } else if ('cc' in ev) {
    if (ev.value) s.buttons[ev.cc] = true;
    else delete s.buttons[ev.cc];
    if (ev.value && (ev.cc === NOTE || ev.cc === SESSION)) s.mode = ev.cc === NOTE ? 'note' : 'session';
  }
}

function turnKnob(s, ev) {
  const key = `${ev.track}|${ev.device}|${ev.param}`;
  const [min, max] = s.ranges[key] || [];
  let i = s.knobs.findIndex((k) => k?.key === key);
  // A parameter that has no knob yet takes the encoder that was just turned, if the log has the
  // Push's own MIDI: abledump writes a turn before the parameter it moved, in the same tick or the
  // one before. In a real log 101 of 103 moves came 0.1 s or less after a turn of their encoder.
  if (i < 0 && s.turn && s.turn.i < s.cols && ev.t - s.turn.t < TURN_S) i = s.turn.i;
  // else a free one, or the one that was not moved for longest
  if (i < 0) i = s.knobs.reduce((best, k, j) => ((k?.rev ?? -1) < (s.knobs[best]?.rev ?? -1) ? j : best), 0);
  s.knobs[i] = {
    key,
    track: find(s, ev.track), // for its name: the window may not show that track
    name: ev.param,
    device: ev.device_name ?? 'Mixer', // volume, pan and sends come without a device name
    value: ev.value,
    norm: max > min ? Math.min(1, Math.max(0, (ev.value - min) / (max - min))) : null,
    rev: s.rev,
  };
}

export function apply(s, ev) {
  const track = s.tracks.find((t) => t.id === ev.track);
  s.rev++;
  switch (ev.e) {
    case 'session': // first line of a log: also what a stream sends again when it reconnects
      Object.assign(s, fresh(s.cols, s.rows));
      break;
    case 'snapshot': {
      const tracks = copy(ev.tracks);
      s.tracks = tracks.filter(grid);
      s.others = tracks.filter((t) => !grid(t));
      s.scenes = ev.scenes;
      s.song = { ...ev.song, tempo: ev.tempo };
      // abledump 0.8: what is selected when the log begins. Before, a log had it once it moved.
      s.selTrack = ev.selected?.track ?? s.selTrack;
      s.selScene = ev.selected?.scene ?? s.selScene;
      s.ranges = {};
      ev.tracks.forEach((t) => learnRanges(s, t));
      break;
    }
    case 'tracks': {
      const known = new Map([...s.tracks, ...copy(ev.added)].map((t) => [t.id, t]));
      s.tracks = ev.order.map((id) => known.get(id)).filter(Boolean);
      ev.added.forEach((t) => learnRanges(s, t));
      break;
    }
    case 'song':
      s.song[ev.prop] = ev.value;
      break;
    case 'track': {
      const any = find(s, ev.track);
      if (any) any[ev.prop] = ev.value;
      if (!track) break; // a return or the master: a name to keep, no column
      const waits = ev.prop === 'fired_slot_index';
      const starts = ev.prop === 'playing_slot_index';
      // A clip that starts with no wait (no launch quantization, a follow action) is never fired.
      if (ev.value >= 0 && (waits || (starts && track.launching !== ev.value))) launched(s, ev, track);
      if (waits && ev.value >= 0) track.launching = ev.value;
      if (starts) delete track.launching;
      break;
    }
    case 'scene':
      s.triggered[ev.scene] = ev.triggered;
      if (ev.triggered) s.y = into(ev.scene, s.y, s.rows);
      break;
    case 'clip_added':
    case 'clip':
      if (track) (track.clips ||= {})[ev.slot] = ev;
      break;
    case 'clip_removed':
      delete track?.clips?.[ev.slot];
      break;
    case 'scenes':
      s.scenes = ev.scenes;
      for (const t of s.tracks) if (ev.clips[t.id]) t.clips = copy(ev.clips[t.id]);
      break;
    case 'devices': {
      const any = find(s, ev.track);
      if (any) any.devices = copy(ev.devices);
      if (track) learnRanges(s, { id: ev.track, devices: ev.devices });
      break;
    }
    case 'pads': { // a Drum Rack shows other pads, as after the octave buttons
      const rack = [...devicesOf(find(s, ev.track)?.devices)].find((d) => d.device === ev.device);
      if (rack) rack.pads = ev.pads;
      break;
    }
    case 'select':
      if ('scene' in ev) {
        s.selScene = ev.scene;
        s.y = into(ev.scene, s.y, s.rows);
      } else {
        if (ev.track !== s.selTrack) s.hit = null;
        s.selTrack = ev.track;
        if (track) s.x = into(s.tracks.indexOf(track), s.x, s.cols);
      }
      break;
    case 'param': {
      // The macro of a rack moves the parameters it is mapped to, and the log has them right after
      // it. That is one hand on one knob, so they take no encoders of their own.
      const { track: id, device, t } = s.hand;
      if (id === ev.track && String(ev.device).startsWith(device + '/') && ev.t - t < 0.02) break;
      s.hand = { track: ev.track, device: ev.device, t: ev.t };
      turnKnob(s, ev);
      break;
    }
    case 'midi':
      hands(s, ev);
      break;
    // `params` is a set or a preset loading, not a hand on a knob: the encoders stay as they are.
  }
  return s;
}

// How hard the pad at a column and row of the window is pressed, 0 to 1, or undefined. The pads of
// a Push are 8 x 8, so a wider or deeper grid shows no presses.
export function pressed(s, col, row) {
  if (s.cols === 8 && s.rows === 8) return s.pressed[36 + (7 - row) * 8 + col];
}

// The pad at a column and row of the window (row 0 is the top): null when dark, else its colour and state.
export function pad(s, col, row) {
  const track = s.tracks[s.x + col];
  const slot = s.y + row;
  const clip = track?.clips?.[slot];
  if (!track) return null;
  if (!clip) return track.arm ? { color: 0xff0000, mode: 'arm' } : null;
  const mode = clip.is_recording
    ? 'rec'
    : track.fired_slot_index === slot
      ? 'fire'
      : track.playing_slot_index === slot
        ? 'play'
        : 'on';
  return { color: clip.color, mode };
}

// What the pads show: the mode that was asked for, or with 'auto' the one that the buttons of the
// Push put it in. Before the first of them that is the clip grid, and so is it on a grid that is
// not 8 x 8: those are not the pads of a Push.
export function shows(s, want = 'auto') {
  if (s.cols !== 8 || s.rows !== 8) return 'session';
  return want === 'session' || want === 'note' ? want : (s.mode ?? 'session');
}

// The pad at a column and row in Note mode (row 0 is the top): null when dark. On a track with a
// Drum Rack the sixteen pads in the lower left are the rack's: 'drum' where the pitch has a sound,
// 'empty' where it has none. A log of Live before 12.3 does not say which pitches have one: then
// all sixteen are 'drum'. For any other instrument the layout is in no log, so every pad is the
// same: 'key'. That is also all a log of abledump before 0.7 gives for a Drum Rack.
export function notePad(s, col, row) {
  const track = find(s, s.selTrack);
  const rack = drumRack(track);
  if (!rack) return track?.devices?.length ? { color: 0xffffff, mode: 'key' } : null;
  const pitch = pitchOf(rack, 36 + (7 - row) * 8 + col);
  if (pitch == null) return null;
  const told = rack.chains?.some((c) => 'in_note' in c);
  return { color: track.color, mode: !told || sound(rack, pitch) ? 'drum' : 'empty' };
}
