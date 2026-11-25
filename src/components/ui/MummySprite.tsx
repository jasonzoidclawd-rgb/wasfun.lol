/**
 * The Donate mascot: an original pixel mummy, starved to the bone, begging
 * with an empty mug (the joke beside it says the owner is starving and asks
 * for a coffee). Idle, it sways, blinks, moans and drools while a moth
 * flutters out of the empty mug. When the element with `mascot-host` around it
 * is hovered, focused or carries `data-happy`, it startles, beams, and a coin
 * drops into the mug.
 *
 * One frame is 52 x 36 and always shown 52 px wide, so one sprite pixel is one
 * CSS pixel. Every frame sits side by side in one small PNG
 * (src/styles/mascot/mummy-sheet.png) that `.mummy-sprite` in globals.css
 * steps through; scripts/draw_donate_mascot.py writes both, never edit them by
 * hand. Under prefers-reduced-motion it holds one frame.
 */
export const MUMMY_FRAME = { width: 52, height: 36 } as const;

export function MummySprite() {
  return <span aria-hidden="true" className="mummy-sprite" />;
}
