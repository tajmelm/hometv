/** Port of the GMBL TV add-on's TV interface. */
export const SERVER_PORT = 8765;

/**
 * Addresses tried first when searching for the add-on.
 * The Home Assistant address is pre-filled for this household; change it here if HA moves.
 */
export const SERVER_HINTS = ['10.0.11.253', 'homeassistant.local', 'homeassistant'];

/** Pre-filled value for "Manuell verbinden". */
export const MANUAL_DEFAULT = '10.0.11.253';
