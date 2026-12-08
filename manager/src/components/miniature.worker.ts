// Renders a map miniature off the main thread (it takes a second or two at full size).
import { renderMiniature, THEMES, DEFAULT_THEME } from "../game/data/miniature";

self.onmessage = (e: MessageEvent<{ mapId: string; px: Uint8ClampedArray; size: number }>) => {
  const { mapId, px, size } = e.data;
  const { rgba } = renderMiniature(px, size, THEMES[mapId] ?? DEFAULT_THEME);
  (self as unknown as Worker).postMessage(rgba, [rgba.buffer]);
};
