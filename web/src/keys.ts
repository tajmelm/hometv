export type Action =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'ok'
  | 'back'
  | 'chUp'
  | 'chDown'
  | 'red';

/**
 * Remote control key codes differ per platform:
 * Tizen: back 10009, CH+/- 427/428, red 403
 * VIDAA / Titan / browser: Backspace 8 or Escape 27
 * Android WebView (wrapper): back mapped to Escape
 * Keyboard while testing: F = favourite, PageUp/PageDown = channel +/-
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
    default:
      return null;
  }
}
