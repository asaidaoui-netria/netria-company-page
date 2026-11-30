# Card share: the card breaks into pixels that become its QR code

Short design, 2026-11-30. Branch `feat/contact-card`. Prototypes: `~/Development/scratch/card-share-prototypes` (B is the pick).

## Intent

The owner shares their contact in person by holding up their phone. The contact card at `/card/` should turn into a large QR code on one tap, in Netria's LED-pixel language, and turn back on another. It replaces the small static QR at the bottom of the card. It's also a small showpiece of the craft, like the homepage moth.

## Goals

- **Share button.** It sits beside Save contact, in one row.
  - It shows the pixel-QR glyph only, with no text.
  - Its accessible name is "Share this card as a QR code".
- **The morph.**
  - Tapping Share breaks the card (photo, name, role, intro, both buttons, link rows) into 2 px LED pixels, about 8,500 at phone width.
  - The pixels fly in about 1.1 s into a QR code with the Netria moth in its middle.
  - The QR fills most of the screen and is the only thing visible: the header and footer fade out.
- **Going back.** A tap anywhere, or Escape, sends the pixels back (0.8 s) and the card returns. Either direction can be reversed mid-flight.

## Non-goals

- **NFC:** dropped. A page can't act as a tag for another phone.
- **The phone's share sheet.**
- **Query-string tracking.**
- **The static QR figure:** removed from the page. `assets/card-qr.svg` stays as the print file.

## Anti-goals

- Janky or laggy motion.
- A result that doesn't scan.
- Any state that strands the visitor without the card or the QR.
- A page that breaks without JS or WebGL.

## Approaches

- **A · Canvas 2D:** about 2,100 pixels of 4 px drawn by plain JS.
- **B · WebGL:** the same flight on the GPU with finer 2 px pixels. **Picked by the owner**, for the finer disintegration.
- **C · CSS only:** the card fades out in steps while the QR's squares grow in; nothing flies.

## Decided

- **QR code.**
  - Encodes `https://www.netria.dev/card/` at error-correction level H, 33×33 modules, generated with macOS CoreImage.
  - Ships as 33 strings of 0/1 in the page script; no QR library.
  - The centre 9×9 modules are left to the moth.
  - The rendered code decodes with CoreImage in both looks, with and without the moth.
- **Look** (the owner's call, during the build): a lit panel. LEDs in green `#63ff72` light the light modules and a 4-module quiet zone round the code, and the code's dark modules are left dark: a normal, not inverted, code.
- **Layout.**
  - The panel (the code and its quiet zone, 41 modules a side) spans `min(90% of the width, 72% of the height)` and is centred.
  - Each module is one LED, 86% of the module, so gaps show.
- **Moth.**
  - Drawn from `netria-logo-navbar-transparent.png`, cropped to its outline and sampled 24×24.
  - It fills the centre 8×8 modules, with half a module of margin, on the dark hole.
  - Its colours are brightened 1.35×, as on the homepage.
- **Turning the card into pixels.**
  - The card is redrawn on a 2D canvas: backgrounds, borders, the photo, the glyph's path, and every word in its own font. A word that wraps at a hyphen is drawn letter by letter.
  - The canvas is sampled every 2 CSS px, and pixels darker than luminance 18 are skipped.
- **Flight.**
  - Card pixels and QR LEDs are both read top to bottom, then paired; the shorter list repeats.
  - Each pixel starts at a random moment in the first 45% of the run.
  - Each bends slightly off a straight line and fades from its own colour to its target's.
  - Each pixel's progress uses `cubic-bezier(0.77, 0, 0.175, 1)`.
  - Forward 1100 ms, back 800 ms.
  - Drawn as WebGL2 points, with device pixel ratio capped at 2.
- **Fallback** (my call, agreed in conversation):
  - It applies when WebGL2 is missing, a shader fails, the context is lost, or the visitor's device asks for reduced motion.
  - The QR's LEDs are drawn once on a 2D canvas and fade in over 200 ms, and back out the same way.
  - If the context is lost mid-flight, it jumps to whichever end it was heading for.
- **Page behaviour while the QR shows.**
  - The card is hidden and the header and footer fade (200 ms), on the 2D fallback too, so nothing peeks under iPhone Safari's toolbar.
  - The visit-count ask waits until the QR closes.
  - The QR layer blocks scrolling, and the page keeps its scroll position.
  - It is a `role="dialog"` with `aria-modal`, labelled with the address and how to go back.
  - Focus moves to it, then returns to the Share button.
- **Without JS:** the Share button is hidden, and the card works as it does today.
- **Files.**
  - New `card.js`, loaded only by `card.njk`, listed in `STATIC` and `VERSIONED`.
  - Styles in `styles.css`.
  - Tests in `tests/card.test.mjs`: the Share button is present, the static figure is gone, the QR data is pinned by hash with a note to scan it after any change, and `card.js` is published.
  - A README line.

## Checks before it ships

- **Decode the finished QR** from a screenshot, after both the WebGL path and the fallback.
- **iPhone simulator:** tap Share, then go back.
- **Reduced motion:** confirm the fade.
- **WebGL off:** confirm the fallback.
- **320 px:** confirm the layout.
- **Interrupting:** turn it around mid-flight in both directions.

## Left to the builder

- How `card.js` is split into functions.
- Exact names.
