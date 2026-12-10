import { describe, expect, test } from 'bun:test';
import {
  buildGhostCellMap,
  normalizeGhost,
  placeGhost,
  pruneGhosts,
  removeGhostsAt,
} from '@/Helpers/GhostPieces';

// simple shapes keyed by type, offset by the ghost's x/y
const SHAPES = {
  '.': [[0, 0]],
  o: [[0, 0], [1, 0], [0, 1], [1, 1]],
  i: [[0, 0], [1, 0], [2, 0], [3, 0]],
};
const getCells = (ghost) => SHAPES[ghost.type].map(([dx, dy]) => ({ x: ghost.x + dx, y: ghost.y + dy }));
const ghost = (type, x, y, rotation = 0) => ({ type, rotation, x, y });

describe('normalizeGhost', () => {
  test('parses numeric strings and defaults missing values', () => {
    expect(normalizeGhost({ type: 'o', rotation: '2', x: '3', y: '4' })).toEqual({ type: 'o', rotation: 2, x: 3, y: 4 });
    expect(normalizeGhost({ x: 1, y: 1 })).toEqual({ type: '.', rotation: 0, x: 1, y: 1 });
    expect(normalizeGhost({ type: 'i', rotation: 'junk', x: 0, y: 0 }).rotation).toBe(0);
  });

  test('drops extra keys', () => {
    expect(normalizeGhost({ type: 'o', rotation: 0, x: 0, y: 0, username: 'x' })).toEqual({ type: 'o', rotation: 0, x: 0, y: 0 });
  });
});

describe('placeGhost', () => {
  test('adds a ghost to an empty board', () => {
    const g = ghost('o', 0, 0);
    expect(placeGhost([], g, getCells(g), getCells)).toEqual([g]);
  });

  test('keeps ghosts that do not overlap', () => {
    const a = ghost('o', 0, 0);
    const b = ghost('o', 5, 5);
    expect(placeGhost([a], b, getCells(b), getCells)).toEqual([a, b]);
  });

  test('placing the same footprint again toggles it off', () => {
    const a = ghost('o', 2, 2);
    expect(placeGhost([a], { ...a }, getCells(a), getCells)).toEqual([]);
  });

  test('a partial overlap replaces the old ghost', () => {
    const a = ghost('o', 0, 0);
    const b = ghost('o', 1, 1);
    expect(placeGhost([a], b, getCells(b), getCells)).toEqual([b]);
  });

  test('a new ghost can replace several overlapped ghosts at once', () => {
    const a = ghost('.', 0, 0);
    const b = ghost('.', 3, 0);
    const c = ghost('.', 9, 9);
    const line = ghost('i', 0, 0);
    expect(placeGhost([a, b, c], line, getCells(line), getCells)).toEqual([c, line]);
  });

  test('a different shape with the same cells as part of the footprint is not a toggle', () => {
    const single = ghost('.', 0, 0);
    const square = ghost('o', 0, 0);
    expect(placeGhost([single], square, getCells(square), getCells)).toEqual([square]);
  });

  test('stores the ghost normalized', () => {
    const raw = { type: 'o', rotation: '1', x: '4', y: '4' };
    const cells = getCells({ ...raw, x: 4, y: 4 });
    expect(placeGhost([], raw, cells, getCells)).toEqual([{ type: 'o', rotation: 1, x: 4, y: 4 }]);
  });

  test('does not mutate the input array', () => {
    const list = [ghost('o', 0, 0)];
    const b = ghost('o', 0, 0);
    placeGhost(list, b, getCells(b), getCells);
    expect(list).toHaveLength(1);
  });
});

describe('removeGhostsAt', () => {
  test('removes only ghosts covering the cell', () => {
    const a = ghost('o', 0, 0);
    const b = ghost('o', 4, 4);
    expect(removeGhostsAt([a, b], 1, 1, getCells)).toEqual([b]);
    expect(removeGhostsAt([a, b], 3, 3, getCells)).toEqual([a, b]);
  });
});

describe('pruneGhosts', () => {
  test('removes ghosts intersecting any placed cell', () => {
    const a = ghost('o', 0, 0);
    const b = ghost('i', 0, 5);
    const c = ghost('.', 9, 9);
    expect(pruneGhosts([a, b, c], [{ x: 1, y: 0 }, { x: 3, y: 5 }], getCells)).toEqual([c]);
  });

  test('returns the same array when there is nothing to prune', () => {
    const list = [ghost('o', 0, 0)];
    expect(pruneGhosts(list, [], getCells)).toBe(list);
    const empty = [];
    expect(pruneGhosts(empty, [{ x: 0, y: 0 }], getCells)).toBe(empty);
  });
});

describe('buildGhostCellMap', () => {
  test('maps every ghost cell with its colour', () => {
    const map = buildGhostCellMap([ghost('o', 0, 0), ghost('.', 5, 5)], getCells, (g) => (g.type === 'o' ? 'red' : 'blue'));
    expect([...map.keys()].sort()).toEqual(['0,0', '0,1', '1,0', '1,1', '5,5']);
    expect(map.get('0,0').borderColor).toBe('red');
    expect(map.get('5,5').borderColor).toBe('blue');
  });

  test('only draws the outer edges of a piece and rounds its corners', () => {
    const map = buildGhostCellMap([ghost('o', 0, 0)], getCells, () => 'red');
    const topLeft = map.get('0,0');
    expect(topLeft).toMatchObject({
      borderTopWidth: '3px',
      borderLeftWidth: '3px',
      borderRightWidth: 0,
      borderBottomWidth: 0,
      borderTopLeftRadius: '0.25rem',
      borderTopRightRadius: 0,
      borderBottomLeftRadius: 0,
      borderBottomRightRadius: 0,
    });
    expect(map.get('1,1')).toMatchObject({
      borderTopWidth: 0,
      borderLeftWidth: 0,
      borderRightWidth: '3px',
      borderBottomWidth: '3px',
      borderBottomRightRadius: '0.25rem',
    });
  });

  test('a lone cell is outlined on every side', () => {
    const cell = buildGhostCellMap([ghost('.', 2, 2)], getCells, () => 'red').get('2,2');
    for (const side of ['Top', 'Bottom', 'Left', 'Right']) {
      expect(cell[`border${side}Width`]).toBe('3px');
    }
  });

  test('middle cells of a line only get the long edges', () => {
    const cell = buildGhostCellMap([ghost('i', 0, 0)], getCells, () => 'red').get('1,0');
    expect(cell).toMatchObject({ borderTopWidth: '3px', borderBottomWidth: '3px', borderLeftWidth: 0, borderRightWidth: 0 });
  });
});
