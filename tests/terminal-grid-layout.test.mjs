import test from "node:test";
import assert from "node:assert/strict";
import { isSingleRowTerminalGrid } from "../src/features/terminal/grid-layout.mjs";

test("four panes in a four-column grid use a full-height single row", () => {
  assert.equal(isSingleRowTerminalGrid(4, 4), true);
});

test("a fifth pane in a four-column grid keeps the two-row layout", () => {
  assert.equal(isSingleRowTerminalGrid(5, 4), false);
});

test("all panes remain in one row when the column count can fit them", () => {
  assert.equal(isSingleRowTerminalGrid(5, 6), true);
});

test("an empty grid is not considered a single-row terminal grid", () => {
  assert.equal(isSingleRowTerminalGrid(0, 4), false);
});
