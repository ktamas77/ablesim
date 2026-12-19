# ablesim

[![CI](https://github.com/ktamas77/ablesim/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ktamas77/ablesim/actions/workflows/ci.yml)

**A 3D Ableton Push in your browser that plays along with your Live Set.**

![ablesim showing a set of eight tracks](screenshot.png)

ablesim draws a Push and lights it the way the Push is lit: the clip grid on the pads in Session
mode, the Drum Rack you play in Note mode, the parameters you move on the encoders and the
display, the transport on its buttons.
With a log that has them, it shows your hands too: the pads you press, the encoders you touch.
The background is transparent, so it drops into OBS as a browser source on top of your stream.

It shows what [abledump](https://github.com/ktamas77/abledump) logs, either while you play or
afterwards from the log file.

## How it works

```mermaid
flowchart LR
    L[Ableton Live] --> A[abledump]
    A -- "TCP, port 9100" --> B[ablesim]
    A --> F[("~/abledump/*.jsonl")]
    B -- "http://127.0.0.1:9101" --> O[OBS or a browser]
    F -- "replay" --> O
```

abledump runs inside Live and sends its log over TCP. A browser cannot listen on TCP, so `ablesim`
is a small bridge: it takes the stream and serves the page that draws it. It needs Node 20.11 or
newer and nothing else. The page has no build step, and three.js is in `vendor/`, so it works
without a network.

## Install

With [Homebrew](https://brew.sh):

    brew install ktamas77/tap/ablesim
    ablesim

Or from the source, anywhere Node runs:

    git clone https://github.com/ktamas77/ablesim
    node ablesim/server.js

Then open <http://127.0.0.1:9101/?file=demo.jsonl&bg=111&loop> to see it play a made-up set.

`brew services start ablesim` keeps the bridge running and starts it at login, so there is
nothing to start before a show.

## Live

1. Start `ablesim`.
2. Tell abledump where it is. In `~/abledump/config.json`:

   ```json
   {"host": "127.0.0.1", "port": 9100}
   ```

3. Open a set in Live. abledump reads its config when a set opens.
4. Open <http://127.0.0.1:9101/>.

abledump sends its whole log on every connection, so it does not matter which side starts first
or which one restarts: the page always catches up to the state of the set.

Only one program can listen on a port. If `nc -lk 9100` or anything else still has port 9100,
stop it first.

When Live and OBS are on different machines, run ablesim on the OBS machine with `HOST=0.0.0.0`,
and put that machine's IP address in abledump's config. Open the page by IP address too: the
bridge does not answer to a host name, so that no website can reach it under a name of its own.
The stream and the page are plain text with no password, so do this on a network you trust.

| Variable | Default | Meaning |
|---|---|---|
| `HOST` | `127.0.0.1` | Address to listen on, for both ports. |
| `PORT` | `9101` | The page. |
| `TCP_PORT` | `9100` | Where abledump connects. |
| `DUMPS` | `~/abledump` | Folder of logs. Its `.jsonl` files are served at `/dumps/` for replay. |

## Replay a log

Drop a `.jsonl` file on the page, or name it in the address:

    http://127.0.0.1:9101/?file=/dumps/20261218-202713%20my%20set.jsonl

The log plays in its own time. Move the mouse for pause, seek, speed and the size of the grid;
Space pauses too.

## In OBS

Add a **Browser** source with the address of the page, and a size such as 1280 × 720. Keep the
custom CSS that OBS suggests. If the source stays empty, turn on *Enable Browser Source Hardware
Acceleration* in OBS under Settings > Advanced.

To choose the angle, open the same address in a normal browser first and drag: left button to
turn, right button to move, wheel to zoom. The address then ends in something like
`#0.0,44.0,33.0,0.0,0.0,2.0`. Copy the whole address into OBS and the source has that view.

| In the address | Meaning |
|---|---|
| `?file=<url>` | Replay this log. Without it the page shows the live stream. |
| `&speed=4` | Replay speed. |
| `&loop` | Start again when the log ends. |
| `&tracks=16` | Sixteen tracks on the pads instead of eight, and sixteen encoders. See below. |
| `&scenes=16` | Sixteen scenes on the pads instead of eight. See below. |
| `&mode=note` | What the pads show: `session` is the clip grid, `note` is the pads of the selected track's instrument. Without it they follow the Push. See [Session and Note mode](#session-and-note-mode). |
| `&bg=111` | Background colour, for a normal browser. Leave it out in OBS. |
| `#x,y,z,x,y,z` | Where the camera is and what it looks at. Written for you when you drag. |

## What you see

- **Pads.** Eight tracks by eight scenes, or sixteen of either with `tracks=16` and `scenes=16`.
  A clip has its own colour. It blinks green from the moment you launch it until it starts,
  pulses green while it plays, and pulses red while it records. Empty slots of an armed track
  are dim red.
- **Scene buttons**, right of the pads. They blink while a scene launch is pending. The selected
  scene is brighter.
- **Display and encoders.** The last eight parameters you moved (sixteen with `tracks=16`), each
  on its own encoder, with its track, name, value and device. The track is there because the pads may show other tracks,
  and the master has no pads at all. A macro of a rack shows as one parameter, without the
  parameters it moves. Below them are the tracks in view, with the selected one filled.
- **Buttons under the display.** The track colours. A muted track is dark.
- **Play, record and metronome**, in the left column.
- **Your hands**, when the log has `midi` events from the Push's own port. abledump 0.6 writes
  them on macOS.
  - A pad you press turns white where your finger is, brighter the harder you press.
  - An encoder you touch glows.
  - Play, Record and the buttons under the display turn white while you hold them.
  - A parameter sits on the encoder you turned for it. Without those events ablesim cannot know
    the encoder, and gives the parameter a free one.

## Session and Note mode

A Push shows clips on its pads in Session mode and the instrument of the selected track in Note
mode. ablesim does the same, with the **Auto / Session / Note** menu at the top or `&mode=` in
the address:

- **Auto**, the default. The pads follow the Push: its Note and Session buttons, and the pads
  themselves, for a pad that plays a note and a pad that launches a clip arrive differently.
  Before the first of these the pads show the clip grid. This needs the `midi` events of
  abledump 0.6. A log without them stays on the clip grid.
- **Session.** Always the clip grid.
- **Note.** Always the pads of the selected track.

In Note mode:

- **A Drum Rack** has its sixteen pads in the lower left, in the colour of the track. A pad with
  a sound is lit, a pad without one is dark. The tab of the selected track on the display names
  the sound you hit last. This needs abledump 0.7, which logs the pitches of the pads.
- **Any other instrument** has every pad dimly lit: where its notes are depends on the scale and
  the octave of the Push, which no log has.
- A pad you press is white under your finger, as in Session mode.

The scene buttons, the display, the encoders and the transport are the same in both modes.

## Sixteen tracks

A Push shows eight tracks. A set often has more, and then clips play where the pads are not. With
`tracks=16` in the address the pads are sixteen columns, in the same body: the pads are narrower,
and the jog wheel and the block of buttons right of the pads are gone. Nothing in a log lights
those. Each column has its own encoder, so there are sixteen, and the display is as wide as the
pads, with sixteen parameters above sixteen track names.

    http://127.0.0.1:9101/?tracks=16

With `scenes=16` the pads are sixteen rows, half as deep, with sixteen scene buttons. Both
together are a grid of 16 × 16:

    http://127.0.0.1:9101/?tracks=16&scenes=16

In a replay the same choice is a menu next to the speed. It loads the page again with the grid in
the address, and the replay goes on where it was.

None of these is a device that exists.

## Limits

- **The window is a guess.** Push runs outside Live's scripts, so no log can say which part
  of the set your Push shows. ablesim follows the action instead: the window moves to the clip
  you launch and to the track and scene you select. A scene launch moves it up or down only: a
  scene says nothing about columns. In a set with more tracks than the pads have columns, clips
  also play where the window is not: see [Sixteen tracks](#sixteen-tracks).
- **Note mode knows a Drum Rack.** For any other instrument the pads are lit evenly: the layout
  of its notes is in no log. In a Drum Rack only the sixteen pads are drawn, not the loop length
  and the other pads a real Push shows beside them. Push's menus are not in the log either.
- **Auto mode needs a pad or a button.** Until you press a pad or the Note or Session button, the
  pads show the clip grid, whatever your Push shows. The mode the Push starts in is not in the
  log. A log of abledump 0.8 says which track is selected when it begins. An older one says it
  when you first select a track, and until then Note mode has no instrument to show.
- **Hands are for 8 × 8, and need the Push's own port.** With sixteen tracks or scenes the pads
  are not those of a Push: no press is shown, and the pads stay on the clip grid. Notes from a
  keyboard, or from abledump's Input port, light nothing. Of the buttons, only Play, Record and the eight under the display
  are drawn as pressed. Seen with a Push 3.
- **The device is drawn by eye.** It should read as a Push, not pass for one.

## Development

    node --test

runs the tests: the state against made-up events and `demo.jsonl`, and the bridge against real
TCP and HTTP. They need nothing but Node. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

| File | What it is |
|---|---|
| `state.js` | abledump events in, the state of the pads out. No DOM, so node can test it. |
| `index.html` | The page: the 3D device, the replay clock, the live stream. |
| `server.js` | The bridge: TCP in, server-sent events and the page out. |
| `vendor/` | [three.js](https://threejs.org) 0.187.0, MIT. |

A release is made by a pull request that raises `version` in `package.json` and adds the entry to
`CHANGELOG.md`. Once it is merged and the tests have passed on `main`, CI makes the tag and the
[GitHub release](https://github.com/ktamas77/ablesim/releases). The Homebrew formula in
[ktamas77/homebrew-tap](https://github.com/ktamas77/homebrew-tap) follows within the hour.

Pull requests are welcome. The maintainer reviews and merges them by hand.

## Related

- [abledump](https://github.com/ktamas77/abledump) writes the log that ablesim shows.
- [ablebuild](https://github.com/ktamas77/ablebuild) reads the same log and rebuilds the performance in
  Arrangement View.

## License

[MIT](LICENSE). ablesim is not made or endorsed by Ableton. Ableton, Live and Push are trademarks
of Ableton AG.
