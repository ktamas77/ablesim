// What a Push in Session mode would show, rebuilt from abledump events. No DOM here, so node can
// test it. Reads the logs of abledump 0.2 (a new snapshot when tracks change) and 0.3 (a `tracks`
// event and ids that stay with the track).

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

function turnKnob(s, ev) {
  const key = `${ev.track}|${ev.device}|${ev.param}`;
  const [min, max] = s.ranges[key] || [];
  let i = s.knobs.findIndex((k) => k?.key === key);
  // a parameter that has no knob yet takes a free one, or the one that was not moved for longest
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
    case 'devices':
      if (track) learnRanges(s, { id: ev.track, devices: ev.devices });
      break;
    case 'select':
      if ('scene' in ev) {
        s.selScene = ev.scene;
        s.y = into(ev.scene, s.y, s.rows);
      } else {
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
    // `params` is a set or a preset loading, not a hand on a knob: the encoders stay as they are.
    // `midi` is not shown: abledump's input tap has not yet been seen working in Live.
  }
  return s;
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
