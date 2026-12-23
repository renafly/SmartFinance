import { dropIndex, moveItem } from "./reorder";

describe("moveItem", () => {
  const ids = ["a", "b", "c", "d"];

  it("moves to the first, last and a middle place", () => {
    expect(moveItem(ids, "c", 0)).toEqual(["c", "a", "b", "d"]);
    expect(moveItem(ids, "a", 3)).toEqual(["b", "c", "d", "a"]);
    expect(moveItem(ids, "a", 1)).toEqual(["b", "a", "c", "d"]);
  });

  it("returns the same array when nothing changes", () => {
    expect(moveItem(ids, "b", 1)).toBe(ids);
    expect(moveItem(ids, "a", -1)).toBe(ids);
    expect(moveItem(ids, "d", 4)).toBe(ids);
    expect(moveItem(ids, "missing", 0)).toBe(ids);
  });
});

describe("dropIndex", () => {
  // "b" is open and much taller than the others.
  const heights = [30, 200, 30, 30];

  it("stays in place until the handle passes the middle of a neighbour", () => {
    expect(dropIndex(heights, 0, 0, 15)).toBe(0);
    expect(dropIndex(heights, 0, 110, 15)).toBe(0);
    expect(dropIndex(heights, 0, 120, 15)).toBe(1);
    expect(dropIndex(heights, 1, 0, 15)).toBe(1);
  });

  it("reaches the first and last places, and no further", () => {
    expect(dropIndex(heights, 3, -1000, 15)).toBe(0);
    expect(dropIndex(heights, 0, 1000, 15)).toBe(3);
  });

  it("gives the same order as Move down when dragged past one row", () => {
    const ids = ["a", "b", "c", "d"];
    expect(moveItem(ids, "c", dropIndex(heights, 2, 31, 15))).toEqual(moveItem(ids, "c", 3));
  });
});
