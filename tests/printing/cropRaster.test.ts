import { describe, expect, it } from "vitest";
import { cropRasterX, encodeRows } from "@/lib/printing/escpos";

/** 64 dots wide (8 bytes), 2 rows, black only in bytes 3..4 (the middle). */
function img() {
  const bits = new Uint8Array(16);
  bits[3] = 0xff;
  bits[4] = 0x0f;
  bits[8 + 3] = 0x10;
  return { w: 64, h: 2, bits };
}

describe("raster pictures send no blank space", () => {
  it("centred text: cut evenly from both sides, stays centred", () => {
    const c = cropRasterX(img(), 1);
    expect(c.w).toBe(16); // bytes 3..4 only
    expect(c.align).toBe(1);
    expect(Array.from(c.bits)).toEqual([0xff, 0x0f, 0x10, 0x00]);
  });

  it("left text keeps its left edge, only the right side is cut", () => {
    const c = cropRasterX(img(), 0);
    expect(c.w).toBe(40); // bytes 0..4
    expect(c.align).toBe(0);
  });

  it("right text keeps its right edge", () => {
    const c = cropRasterX(img(), 2);
    expect(c.w).toBe(40); // bytes 3..7
    expect(c.align).toBe(2);
  });

  it("a Tamil row becomes a smaller picture than full width", () => {
    const W = 48 * 12; // 80 mm
    const bits = new Uint8Array((W / 8) * 10);
    for (let y = 0; y < 10; y++) for (let b = 30; b < 42; b++) bits[y * (W / 8) + b] = 0xff; // centred text
    const raster = () => ({ w: W, h: 10, bits });
    const bytes = encodeRows([{ kind: "text", text: "நன்றி", align: "center" } as never], 48, raster);
    // header (5) + ESC a + GS v 0 header (11) + 12 bytes x 10 rows — not 72 x 10
    expect(bytes.length).toBeLessThan(5 + 11 + 72 * 10);
    expect(bytes.length).toBe(5 + 11 + 12 * 10);
  });
});
