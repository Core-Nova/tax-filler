/** Shapes shared by the capture models. Points are normalised: 0 to 1 across the width and height of the picture. */
export interface Point {
  x: number;
  y: number;
}

/** The four corners of a page in the order top-left, top-right, bottom-right, bottom-left. */
export type Quad = readonly [Point, Point, Point, Point];

/** A grey-scale preview frame, one byte per pixel, row after row. */
export interface GrayFrame {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Colour pixels, four bytes (red, green, blue, alpha) per pixel. */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array;
}

/** The full-frame quad: used when no page edge was found or the person turned detection off. */
export const FULL_FRAME: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];
