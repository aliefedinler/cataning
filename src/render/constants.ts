/**
 * World-space measurements for the board. One world unit = one hex circumradius.
 * Heights are measured from the water surface (y = 0).
 */
export const HEX_SIZE = 1;
export const SQRT3 = Math.sqrt(3);
/** Distance from a hex center to the middle of a side. */
export const APOTHEM = (HEX_SIZE * SQRT3) / 2;

/** Each tile is shrunk by this much so neighbouring tiles show a thin carved groove. */
export const TILE_GAP = 0.035;
/** Width of the sloped edge between a tile's top and its side wall. */
export const TILE_BEVEL = 0.07;
/** Height of a tile's flat rim; terrain bumps rise above this. */
export const TILE_TOP = 0.26;
export const TILE_BOTTOM = -0.1;

/** The plate the tiles sit in, flush with the coast. */
export const PLATE_TOP = 0.05;
/** The sand ring around the coast. */
export const SAND_TOP = 0.045;
export const SAND_RING: readonly { offset: number; y: number }[] = [
  { offset: 0, y: SAND_TOP },
  { offset: 0.22, y: SAND_TOP - 0.025 },
  { offset: 0.42, y: -0.06 },
  { offset: 0.62, y: -0.22 },
];

export const WATER_LEVEL = 0;
/** The ocean is a round tray, like a diorama base. */
export const OCEAN_RADIUS = 7.6;

/** Number tokens. */
export const TOKEN_RADIUS = 0.29;
export const TOKEN_HEIGHT = 0.05;
/** Tokens stand on a short peg above the clearing so nearby props never hide them. */
export const TOKEN_LIFT = 0.07;
/** Terrain is flattened inside this radius so tokens (and the robber) sit level. */
export const CLEARING_INNER = 0.34;
export const CLEARING_OUTER = 0.5;
/** Props keep this far from a tile center. */
export const PROP_CLEAR = 0.37;
/** Props stay inside this fraction of the tile's top (hex-norm), clear of roads on the edges. */
export const PROP_MAX_NORM = 0.84;

/** Docks sit this far out from the coast edge midpoint. */
export const DOCK_DISTANCE = 0.52;
