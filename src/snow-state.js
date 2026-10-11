export function snowLayers(state = {}) {
  const layers = Number(state.layers);
  return Number.isFinite(layers)
    ? Math.max(1, Math.min(8, Math.floor(layers)))
    : 1;
}
