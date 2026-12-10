import { beforeEach, describe, expect, test } from 'bun:test';
import tetris2 from '@/Stores/modules/tetris2';
import { makeBoard, makeStore, pieceDefs, set } from './helpers';

let store;
const state = () => store.state.tetris2;
const getters = (name) => store.getters[`tetris2/${name}`];
const dispatch = (action, payload) => store.dispatch(`tetris2/${action}`, payload);

beforeEach(() => {
  store = makeStore('tetris2', tetris2);
  set(store, 'tetris2', 'pieceDef', pieceDefs());
  set(store, 'tetris2', 'selectionType', 'tetris');
  set(store, 'tetris2', 'perRow', 10);
  set(store, 'tetris2', 'board', makeBoard(10, 10));
  set(store, 'tetris2', 'seed', 4242);
});

describe('rotation', () => {
  test('rotate steps through 0-3 and wraps', async () => {
    const seen = [];
    for (let i = 0; i < 5; i++) {
      await dispatch('rotateTetrimino');
      seen.push(state().rotation);
    }
    expect(seen).toEqual([1, 2, 3, 0, 1]);
  });

  test('explicit rotations are clamped', async () => {
    await dispatch('rotateTetrimino', 2);
    expect(state().rotation).toBe(2);
    await dispatch('rotateTetrimino', 7);
    expect(state().rotation).toBe(0);
    await dispatch('rotateTetrimino', -1);
    expect(state().rotation).toBe(0);
  });

  test('flip is a half turn', async () => {
    await dispatch('rotateTetrimino', 1);
    await dispatch('flipTetrimino');
    expect(state().rotation).toBe(3);
  });
});

describe('piece generation and selection', () => {
  test('generates the configured number of pieces plus a single block, deterministically per seed', async () => {
    set(store, 'tetris2', 'tetriminosToGenerate', 3);
    await dispatch('setRNG');
    await dispatch('regeneratePieces');
    const first = state().pieceGeneration.map(p => p.type);

    expect(first).toHaveLength(4);
    expect(first[3]).toBe('.');

    await dispatch('regeneratePieces');
    expect(state().pieceGeneration.map(p => p.type)).toEqual(first);
  });

  test('unique pieces never repeats a type', async () => {
    set(store, 'tetris2', 'tetriminosToGenerate', 7);
    set(store, 'tetris2', 'uniquePieces', true);
    await dispatch('setRNG');
    await dispatch('regeneratePieces');

    const types = state().pieceGeneration.map(p => p.type).filter(t => t !== '.');
    expect(new Set(types).size).toBe(types.length);
  });

  test('regenerating without an rng does nothing', async () => {
    set(store, 'tetris2', 'pieceGeneration', []);
    await dispatch('regeneratePieces');
    expect(state().pieceGeneration).toEqual([]);
  });

  test('setPieceSelection only accepts indexes of generated pieces', async () => {
    set(store, 'tetris2', 'pieceGeneration', [{ type: 'o', rotation: 0 }, { type: '.', rotation: 0 }]);

    await dispatch('setPieceSelection', 1);
    expect(state().pieceSelection).toBe(1);
    expect(getters('selectedPiece')).toEqual({ type: '.', rotation: 0 });

    for (const bad of [5, -1, '0']) {
      await dispatch('setPieceSelection', bad);
      expect(state().pieceSelection).toBe(1);
    }
  });

  test('selectedPiece falls back to a single block with no generation', () => {
    // the default state ships with one of every piece, so empty it first
    set(store, 'tetris2', 'pieceGeneration', []);
    set(store, 'tetris2', 'rotation', 2);
    expect(getters('selectedPiece')).toEqual({ type: '.', rotation: 2 });
  });
});

describe('getTetriminoCoords', () => {
  const coords = (type, rotation, x, y, ignore = false) => getters('getTetriminoCoords')(type, rotation, x, y, ignore);

  test('returns the four cells of a piece inside the board', () => {
    set(store, 'tetris2', 'hoverCell', { x: 2, y: 2 });
    expect(coords('o', 0, 2, 2)).toHaveLength(4);
  });

  test('rejects unknown types and negative coords', () => {
    expect(coords('nope', 0, 1, 1, true)).toEqual([]);
    expect(coords('o', 0, -1, 1, true)).toEqual([]);
  });

  test('rejects pieces when the hover cell is off the board', () => {
    set(store, 'tetris2', 'hoverCell', { x: -1, y: -1 });
    expect(coords('.', 0, 1, 1)).toEqual([]);
    set(store, 'tetris2', 'hoverCell', { x: 1, y: 99 });
    expect(coords('.', 0, 1, 1)).toEqual([]);
  });

  test('rejects pieces that hang off the edge', () => {
    set(store, 'tetris2', 'hoverCell', { x: 9, y: 0 });
    expect(coords('i', 0, 9, 0)).toEqual([]);
  });

  test('rejects pieces over selected cells', () => {
    set(store, 'tetris2', 'hoverCell', { x: 3, y: 3 });
    set(store, 'tetris2', 'selectedCells', [{ x: 3, y: 3, type: '.' }]);
    expect(coords('.', 0, 3, 3)).toEqual([]);
  });

  test('rejects pieces over blank (null) board cells', () => {
    const board = makeBoard(10, 10);
    board[4][4] = null;
    set(store, 'tetris2', 'board', board);
    set(store, 'tetris2', 'hoverCell', { x: 4, y: 4 });
    expect(coords('.', 0, 4, 4)).toEqual([]);
  });

  test('ignoreChecks skips the board checks', () => {
    set(store, 'tetris2', 'hoverCell', { x: -1, y: -1 });
    expect(coords('o', 0, 50, 50, true)).toHaveLength(4);
  });

  test('single selection mode always gives one cell', () => {
    set(store, 'tetris2', 'selectionType', 'single');
    set(store, 'tetris2', 'hoverCell', { x: 2, y: 2 });
    expect(coords('i', 0, 2, 2)).toEqual([{ x: 2, y: 2 }]);
  });
});

describe('history, tracking and undo', () => {
  test('addHistory ignores invalid items', async () => {
    await dispatch('addHistory', null);
    await dispatch('addHistory', { x: 1, y: 1 });
    await dispatch('addHistory', { type: '.', x: -1, y: 0 });
    expect(state().history).toEqual([]);

    await dispatch('addHistory', { type: '.', rotation: 0, x: 1, y: 1 });
    expect(state().history).toHaveLength(1);
    expect(getters('getReverseHistory')[0]).toMatchObject({ x: 1, y: 1 });
  });

  test('toggleTrackCell adds then removes', async () => {
    await dispatch('toggleTrackCell', { x: 2, y: 3 });
    expect(getters('isCellTracked')(2, 3)).toBe(true);
    await dispatch('toggleTrackCell', { x: 2, y: 3 });
    expect(getters('isCellTracked')(2, 3)).toBe(false);
    await dispatch('toggleTrackCell', 'junk');
    expect(state().trackedCells).toEqual([]);
  });

  test('trackByName finds a pokemon case-insensitively and only tracks it once', async () => {
    await dispatch('trackByName', 'MON23');
    await dispatch('trackByName', 'mon23');
    await dispatch('trackByName', 'missingno');
    expect(state().trackedCells).toEqual([{ x: 3, y: 2 }]);
  });

  test('undo removes the last piece and steps back', async () => {
    set(store, 'tetris2', 'hoverCell', { x: 1, y: 1 });
    await dispatch('addSelectedCell', { type: 'o', rotation: 0, x: 1, y: 1 });
    await dispatch('addHistory', { type: 'o', rotation: 0, x: 1, y: 1 });
    await dispatch('increaseStep');
    expect(state().selectedCells).toHaveLength(4);

    await dispatch('undoLastAction');
    expect(state().selectedCells).toEqual([]);
    expect(state().history).toEqual([]);
    expect(state().step).toBe(0);

    // nothing left to undo
    await dispatch('undoLastAction');
    expect(state().step).toBe(0);
  });
});

describe('colours', () => {
  test('uses the piece colour only when tetris colours are on', () => {
    set(store, 'tetris2', 'selectedCells', [{ x: 0, y: 0, type: 'o' }, { x: 1, y: 0, type: '.' }]);
    const colour = getters('getSelectedCellColor');

    expect(colour(0, 0)).toBe(state().pieceDef.o.color);
    expect(colour(1, 0)).toBe(state().colors.singleSelect);

    set(store, 'tetris2', 'useTetrisColors', 0);
    expect(colour(0, 0)).toBe(state().colors.singleSelect);
  });
});
