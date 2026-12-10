import { beforeEach, describe, expect, test } from 'bun:test';
import tetris2 from '@/Stores/modules/tetris2';
import { makeBoard, makeStore, pieceDefs, set } from './helpers';

let store;
const state = () => store.state.tetris2;
const dispatch = (action, payload) => store.dispatch(`tetris2/${action}`, payload);

beforeEach(() => {
  store = makeStore('tetris2', tetris2);
  set(store, 'tetris2', 'pieceDef', pieceDefs());
  set(store, 'tetris2', 'selectionType', 'tetris');
  set(store, 'tetris2', 'perRow', 10);
  set(store, 'tetris2', 'board', makeBoard(10, 10));
});

describe('tetris2 ghost pieces', () => {
  test('starts with no ghosts', () => {
    expect(state().ghostPieces).toEqual([]);
  });

  test('placing a ghost stores it and marks its cells as ghosted', async () => {
    await dispatch('placeGhostPiece', { type: 'o', rotation: 0, x: 2, y: 2 });

    expect(state().ghostPieces).toHaveLength(1);
    const cells = store.getters['tetris2/getGhostCells'](state().ghostPieces[0]);
    expect(cells).toHaveLength(4);
    cells.forEach(({ x, y }) => expect(store.getters['tetris2/isCellGhosted'](x, y)).toBe(true));
    expect(store.getters['tetris2/isCellGhosted'](9, 9)).toBe(false);
  });

  test('placing the same ghost twice removes it', async () => {
    const g = { type: 't', rotation: 1, x: 4, y: 4 };
    await dispatch('placeGhostPiece', g);
    await dispatch('placeGhostPiece', { ...g });
    expect(state().ghostPieces).toEqual([]);
  });

  test('invalid ghosts are ignored', async () => {
    await dispatch('placeGhostPiece', null);
    await dispatch('placeGhostPiece', { type: 'o' });
    await dispatch('placeGhostPiece', { type: 'nope', rotation: 0, x: 1, y: 1 });
    expect(state().ghostPieces).toEqual([]);
  });

  test('ghosts can be placed over selected cells and outside the hover bounds', async () => {
    // ghost cells ignore the placement checks a real piece gets
    set(store, 'tetris2', 'hoverCell', { x: -1, y: -1 });
    await dispatch('placeGhostPiece', { type: 'o', rotation: 0, x: 0, y: 0 });
    expect(state().ghostPieces).toHaveLength(1);
  });

  test('removeGhostPiecesAt clears the ghost under a cell', async () => {
    await dispatch('placeGhostPiece', { type: '.', rotation: 0, x: 1, y: 1 });
    await dispatch('placeGhostPiece', { type: '.', rotation: 0, x: 5, y: 5 });
    await dispatch('removeGhostPiecesAt', { x: 1, y: 1 });
    expect(state().ghostPieces).toEqual([{ type: '.', rotation: 0, x: 5, y: 5 }]);
  });

  test('a real piece placed over a ghost removes it, one placed elsewhere does not', async () => {
    await dispatch('placeGhostPiece', { type: '.', rotation: 0, x: 1, y: 1 });
    await dispatch('placeGhostPiece', { type: '.', rotation: 0, x: 8, y: 8 });

    set(store, 'tetris2', 'hoverCell', { x: 3, y: 3 });
    await dispatch('addSelectedCell', { type: '.', rotation: 0, x: 3, y: 3 });
    expect(state().ghostPieces).toHaveLength(2);

    set(store, 'tetris2', 'hoverCell', { x: 1, y: 1 });
    await dispatch('addSelectedCell', { type: '.', rotation: 0, x: 1, y: 1 });
    expect(state().ghostPieces).toEqual([{ type: '.', rotation: 0, x: 8, y: 8 }]);
  });

  test('placing a real piece leaves tracked cells alone unless it covers them', async () => {
    set(store, 'tetris2', 'trackedCells', [{ x: 1, y: 1 }, { x: 6, y: 6 }]);
    set(store, 'tetris2', 'hoverCell', { x: 1, y: 1 });
    await dispatch('addSelectedCell', { type: '.', rotation: 0, x: 1, y: 1 });
    expect(state().trackedCells).toEqual([{ x: 6, y: 6 }]);
  });

  test('clearGhostPieces and clearBoard both remove every ghost', async () => {
    await dispatch('placeGhostPiece', { type: 'o', rotation: 0, x: 0, y: 0 });
    await dispatch('clearGhostPieces');
    expect(state().ghostPieces).toEqual([]);

    await dispatch('placeGhostPiece', { type: 'o', rotation: 0, x: 0, y: 0 });
    set(store, 'tetris2', 'seed', 1234);
    await dispatch('clearBoard');
    expect(state().ghostPieces).toEqual([]);
  });

  test('in single selection mode ghosts are single cells whatever the type', async () => {
    set(store, 'tetris2', 'selectionType', 'single');
    await dispatch('placeGhostPiece', { type: 'i', rotation: 0, x: 3, y: 3 });
    expect(store.getters['tetris2/getGhostCells'](state().ghostPieces[0])).toEqual([{ x: 3, y: 3 }]);
  });
});
