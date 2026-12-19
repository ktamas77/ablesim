# Changelog

Changes to ablesim, newest first. Versions follow [semantic versioning](https://semver.org).

## [0.5.0] - 2026-12-19

Note mode: the pads of the instrument you play, as a Push shows them.

### Added

- The pads show the clip grid or the instrument of the selected track. **Auto**, the default,
  follows the Push: its Note and Session buttons, and the pads themselves, since a pad that plays
  a note and a pad that launches a clip arrive on different MIDI channels. **Session** and
  **Note** keep the pads in one mode. The choice is in the menu at the top and in the address, as
  `&mode=session` or `&mode=note`.
- In Note mode a Drum Rack has its sixteen pads in the lower left, in the colour of its track: lit
  where a pad has a sound, dark where it has none. This reads the `pads` and the `in_note` that
  abledump 0.7 logs, also for a Drum Rack inside a Drum Rack.
- The tab of the selected track on the display names the drum sound you hit last.
- Any other instrument has every pad dimly lit in Note mode, with your presses on top.
- A log of abledump 0.8 says which track is selected when it begins. It is read, so the first
  pads you play have their instrument.

### Fixed

- A pad pressed in Session mode was taken for a touched encoder, and no pad lit under the finger.

## [0.4.0] - 2026-12-19

Your hands on the Push, from the `midi` events that abledump 0.6 logs on macOS.

### Added

- A pad you press turns white where your finger is, and brighter the harder you press. Only on
  the grid of 8 × 8: that is the pads a Push has.
- An encoder you touch glows.
- Play, Record and the buttons under the display turn white while they are held.

### Changed

- A parameter takes the encoder that was turned for it, when the log has the turn. Before, and
  still with a log that has no `midi` events, it took a free encoder, or the one that was not
  moved for longest. In a log from Live, five macros of a rack came out on the five encoders
  that moved them, in the rack's order.

## [0.3.0] - 2026-12-19

### Added

- `?scenes=16` in the address: sixteen scenes on the pads instead of eight, in the same body. The
  pads are half as deep, and there are sixteen scene buttons. With `tracks=16` that is a grid of
  16 × 16.
- A menu in the replay controls for the grid: 8 × 8, 16 × 8, 16 × 16 or 8 × 16. It loads the page
  again with the grid in the address, and the replay goes on where it was, paused if it was.

### Changed

- With `tracks=16` the device has sixteen encoders, one above each column, and the display shows
  sixteen parameters. Before, eight encoders stood across the sixteen columns, so a parameter was
  as wide as two tracks.

## [0.2.0] - 2026-12-19

### Added

- `?tracks=16` in the address: sixteen tracks on the pads instead of eight, in the same body. The
  pads are narrower, and the jog wheel and the block of buttons right of the pads, which nothing
  in a log lights, are gone. A set of fifteen tracks is then seen whole: in a 96-minute set of
  that size every playing clip is in view, where two thirds of them were with eight tracks.

### Changed

- A macro of a rack takes one encoder. Before, each parameter that the macro moves took one too,
  so one turn of a macro filled the display: in that set, 3,092 of 10,106 parameter changes were
  such followers.

## [0.1.2] - 2026-12-19

### Added

- A parameter on the display shows the track it belongs to, in the track's colour, above its
  name. Before, a knob that was turned on track 10 or on the master looked like any other.

### Fixed

- The window follows a launched clip sideways too, as the README said it did. Before, it moved up
  or down to the clip's row and stayed on its eight tracks, so a clip that was launched on track
  10 was not seen. A scene launch still moves it up or down only. In a 96-minute set with 15
  tracks the window now moves sideways 49 times, where it moved 19 times, and 71% of the clips
  start in view, where 64% did.
- A clip that starts with no wait, with launch quantization off or from a follow action, moves
  the window like any launched clip. It was not seen as a launch.
- Going back in a replay, and the second round of `&loop`, show the set as it was at that time.
  Before, they started from tracks that the first pass had changed: in the demo, the second
  round began with four tracks playing and with the clip that is recorded later.

## [0.1.1] - 2026-12-19

### Security

- The bridge answers only a request whose `Host` is an IP address or `localhost`. Before, a
  website could point its own domain at 127.0.0.1 (DNS rebinding) and read the log of the open
  set from `/events`: its track, clip and device names and its file paths.
- The bridge serves the six files of the page and the `.jsonl` logs in the dumps folder, and
  nothing else. Before, it served any file of its folder that did not start with a dot. On
  Windows a path written with backslashes got past that rule, so a clone's `.git` was readable.

So open the page by IP address or as `localhost`, not by a host name such as `studio.local`.

## [0.1.0] - 2026-12-18

First release.

### Added

- A 3D Push in the browser, on a transparent background, that shows a Live Set as
  [abledump](https://github.com/ktamas77/abledump) logs it: the clip grid on the pads, the
  parameters you move on the encoders and the display, the transport on its buttons.
- Live: `ablesim` listens for abledump's TCP stream and passes it on to the page.
- Replay: a log file plays back in its own time, from `?file=` or dropped on the page, with
  pause, seek and speed.
- Reads the logs of abledump 0.2 and 0.3.
- The camera position is kept in the address, so the view you frame is the view OBS gets.
- `demo.jsonl`, a made-up set of one minute, to try it without Live.
