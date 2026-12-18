// What a Push in Session mode would show, rebuilt from abledump events. No DOM here, so node can
// test it. Reads the logs of abledump 0.2 (a new snapshot when tracks change) and 0.3 (a `tracks`
// event and ids that stay with the track).

export const fresh = () => ({
  tracks: [], // the set's tracks in their order, as in a snapshot; no returns, no master
  scenes: [], // scene names
  song: {}, // is_playing, tempo, metronome, session_record...
  triggered: {}, // scene index -> true while its launch is pending
  selTrack: null, // track id
  selScene: 0,
  x: 0, // first track and
  y: 0, // first scene of the 8x8 window the pads show
  knobs: Array(8).fill(null), // the parameters on the eight encoders
  ranges: {}, // "track|device|param" -> [min, max]
  rev: 0, // counts events, so a view knows when to redraw
});

// ponytail: the log cannot say where Push's own 8x8 window is, because Push runs outside Live's
// scripts. So the window follows the action: it moves just far enough to show v.
const into = (v, first) => (v < first ? v : v > first + 7 ? v - 7 : first);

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
      Object.assign(s, fresh());
      break;
    case 'snapshot':
      s.tracks = ev.tracks.filter((t) => /^t\d/.test(t.id));
      s.scenes = ev.scenes;
      s.song = { ...ev.song, tempo: ev.tempo };
      s.ranges = {};
      ev.tracks.forEach((t) => learnRanges(s, t));
      break;
    case 'tracks': {
      const known = new Map([...s.tracks, ...ev.added].map((t) => [t.id, t]));
      s.tracks = ev.order.map((id) => known.get(id)).filter(Boolean);
      ev.added.forEach((t) => learnRanges(s, t));
      break;
    }
    case 'song':
      s.song[ev.prop] = ev.value;
      break;
    case 'track':
      if (!track) break;
      track[ev.prop] = ev.value;
      if (ev.prop === 'fired_slot_index' && ev.value >= 0) s.y = into(ev.value, s.y);
      break;
    case 'scene':
      s.triggered[ev.scene] = ev.triggered;
      if (ev.triggered) s.y = into(ev.scene, s.y);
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
      for (const t of s.tracks) if (ev.clips[t.id]) t.clips = ev.clips[t.id];
      break;
    case 'devices':
      if (track) learnRanges(s, { id: ev.track, devices: ev.devices });
      break;
    case 'select':
      if ('scene' in ev) {
        s.selScene = ev.scene;
        s.y = into(ev.scene, s.y);
      } else {
        s.selTrack = ev.track;
        if (track) s.x = into(s.tracks.indexOf(track), s.x);
      }
      break;
    case 'param':
      turnKnob(s, ev);
      break;
    // `params` is a set or a preset loading, not a hand on a knob: the encoders stay as they are.
    // `midi` is not shown: abledump's input tap has not yet been seen working in Live.
  }
  return s;
}

// The pad at column 0-7, row 0-7 (row 0 is the top): null when dark, else its colour and state.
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
