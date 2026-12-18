/** Opens the palette from anywhere (e.g. the sidebar search button). */
export const OPEN_COMMAND_PALETTE_EVENT = 'signal-path:open-command-palette';

export function openCommandPalette(): void {
  window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT));
}
