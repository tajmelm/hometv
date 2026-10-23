export type Action =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'ok'
  | 'back'
  | 'chUp'
  | 'chDown'
  | 'red'
  | 'play'
  | 'pause'
  | 'playpause'
  | 'stop'
  | 'ff'
  | 'rw';

/**
 * Remote control key codes differ per platform:
 * Tizen: back 10009, CH+/- 427/428, red 403, play/pause 10252
 * VIDAA / Titan / browser: Backspace 8 or Escape 27
 * Media keys (Tizen, VIDAA, Titan, webOS): play 415, pause 19, stop 413, ▶▶ 417, ◀◀ 412
 * Android WebView (wrapper): back mapped to Escape
 * Keyboard while testing: F = favourite, PageUp/PageDown = channel +/-,
 * Space = play/pause, S = stop, J/L = ◀◀ / ▶▶
 */
export function toAction(e: KeyboardEvent): Action | null {
  switch (e.keyCode) {
    case 38:
      return 'up';
    case 40:
      return 'down';
    case 37:
      return 'left';
    case 39:
      return 'right';
    case 13:
      return 'ok';
    case 8:
    case 27:
    case 10009:
    case 461:
      return 'back';
    case 33:
    case 427:
      return 'chUp';
    case 34:
    case 428:
      return 'chDown';
    case 403:
    case 70: // F
      return 'red';
    case 415:
    case 250:
      return 'play';
    case 19:
      return 'pause';
    case 10252:
    case 179:
    case 32: // Space
      return 'playpause';
    case 413:
    case 178:
    case 83: // S
      return 'stop';
    case 417:
    case 228:
    case 76: // L
      return 'ff';
    case 412:
    case 227:
    case 74: // J
      return 'rw';
    default:
      return null;
  }
}
