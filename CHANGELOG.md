# Changelog

Changes to ablesim, newest first. Versions follow [semantic versioning](https://semver.org).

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
