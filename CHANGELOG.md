# Changelog

Changes to ablesim, newest first. Versions follow [semantic versioning](https://semver.org).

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
