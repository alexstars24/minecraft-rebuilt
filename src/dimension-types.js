export const dimensionTypes = {
  overworld: {
    id: "overworld",
    name: "Overworld",
    minY: -64,
    maxY: 319,
    sky: true,
    scale: 1,
    ambient: 0.025,
  },
  nether: {
    id: "nether",
    name: "The Nether",
    minY: 0,
    maxY: 255,
    sky: false,
    scale: 8,
    ambient: 0.1,
  },
  end: {
    id: "end",
    name: "The End",
    minY: 0,
    maxY: 255,
    sky: false,
    scale: 1,
    ambient: 0.22,
  },
};

export function dimensionType(id = "overworld") {
  id = id.replace?.(/^minecraft:/, "") || id;
  return (
    dimensionTypes[
      id === "the_nether" ? "nether" : id === "the_end" ? "end" : id
    ] || dimensionTypes.overworld
  );
}

export function portalCoordinates(position, source, destination) {
  const ratio = dimensionType(source).scale / dimensionType(destination).scale;
  return {
    x: Math.max(-29999984, Math.min(29999983, Math.floor(position.x * ratio))),
    y: position.y,
    z: Math.max(-29999984, Math.min(29999983, Math.floor(position.z * ratio))),
  };
}
