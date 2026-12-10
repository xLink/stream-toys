import { beforeEach, describe, expect, mock, test } from 'bun:test';

// capture ghost saves instead of hitting the network
const posts = [];
let failNext = false;
mock.module('@/Helpers/API/PostRequest', () => ({
  default: (url, formData, success, failure) => {
    posts.push({ url, ghostPieces: JSON.parse(formData.get('ghostPieces')) });
    if (failNext) {
      failNext = false;
      failure(new Error('nope'));
    } else {
      success({ data: {} });
    }
  },
}));

const { default: tetrismp } = await import('@/Stores/modules/tetrismp');
const { makeBoard, makeStore, pieceDefs, set } = await import('./helpers');

let store;
const state = () => store.state.tetrismp;
const dispatch = (action, payload) => store.dispatch(`tetrismp/${action}`, payload);

beforeEach(() => {
  posts.length = 0;
  failNext = false;
  store = makeStore('tetrismp', tetrismp);
  set(store, 'tetrismp', 'uuid', 'room-1');
  set(store, 'tetrismp', 'currentPlayer', 'Alice');
  set(store, 'tetrismp', 'pieceDef', pieceDefs());
  set(store, 'tetrismp', 'board', makeBoard(10, 10));
  set(store, 'tetrismp', 'mode', 'coop');
});

describe('tetrismp ghost pieces', () => {
  test('placing a ghost saves the full list to the room', async () => {
    await dispatch('placeGhostPiece', { type: 'o', rotation: 0, x: 1, y: 1 });

    expect(state().ghostPieces).toEqual([{ type: 'o', rotation: 0, x: 1, y: 1 }]);
    expect(posts).toEqual([{ url: '/tetris-mp/room-1/save-ghosts', ghostPieces: [{ type: 'o', rotation: 0, x: 1, y: 1 }] }]);
  });

  test('a failed save rejects', async () => {
    failNext = true;
    await expect(dispatch('placeGhostPiece', { type: 'o', rotation: 0, x: 1, y: 1 })).rejects.toThrow('nope');
  });

  test('read only viewers cannot place, remove or save ghosts', async () => {
    set(store, 'tetrismp', 'readOnly', true);
    set(store, 'tetrismp', 'ghostPieces', [{ type: '.', rotation: 0, x: 0, y: 0 }]);

    await dispatch('placeGhostPiece', { type: 'o', rotation: 0, x: 4, y: 4 });
    await dispatch('removeGhostPiecesAt', { x: 0, y: 0 });
    await dispatch('saveGhostPieces');

    expect(state().ghostPieces).toHaveLength(1);
    expect(posts).toEqual([]);
  });

  test('nothing is saved before the room is known', async () => {
    set(store, 'tetrismp', 'uuid', null);
    await dispatch('placeGhostPiece', { type: 'o', rotation: 0, x: 4, y: 4 });
    expect(state().ghostPieces).toHaveLength(1);
    expect(posts).toEqual([]);
  });

  test('invalid ghosts are ignored without saving', async () => {
    await dispatch('placeGhostPiece', { type: 'o', x: 1 });
    await dispatch('placeGhostPiece', { type: 'nope', rotation: 0, x: 1, y: 1 });
    expect(state().ghostPieces).toEqual([]);
    expect(posts).toEqual([]);
  });

  test('removing only saves when a ghost was actually removed', async () => {
    set(store, 'tetrismp', 'ghostPieces', [{ type: '.', rotation: 0, x: 2, y: 2 }]);

    await dispatch('removeGhostPiecesAt', { x: 7, y: 7 });
    expect(posts).toEqual([]);

    await dispatch('removeGhostPiecesAt', { x: 2, y: 2 });
    expect(state().ghostPieces).toEqual([]);
    expect(posts).toHaveLength(1);
    expect(posts[0].ghostPieces).toEqual([]);
  });

  test('setGhostPieces normalizes server data and tolerates junk', async () => {
    await dispatch('setGhostPieces', [{ type: 'z', rotation: '2', x: '3', y: '4', extra: true }]);
    expect(state().ghostPieces).toEqual([{ type: 'z', rotation: 2, x: 3, y: 4 }]);

    await dispatch('setGhostPieces', null);
    expect(state().ghostPieces).toEqual([]);
    expect(posts).toEqual([]);
  });

  test('pruning drops ghosts under any placed piece in coop and saves', async () => {
    set(store, 'tetrismp', 'ghostPieces', [
      { type: '.', rotation: 0, x: 1, y: 1 },
      { type: '.', rotation: 0, x: 5, y: 5 },
    ]);
    set(store, 'tetrismp', 'selectedCells', [{ x: 1, y: 1, username: 'Bob' }]);

    await dispatch('pruneGhostPieces');
    expect(state().ghostPieces).toEqual([{ type: '.', rotation: 0, x: 5, y: 5 }]);
    expect(posts).toHaveLength(1);
  });

  test('pruning in vs only counts the current player\'s pieces', async () => {
    set(store, 'tetrismp', 'mode', 'vs');
    set(store, 'tetrismp', 'ghostPieces', [
      { type: '.', rotation: 0, x: 1, y: 1 },
      { type: '.', rotation: 0, x: 2, y: 2 },
    ]);
    set(store, 'tetrismp', 'selectedCells', [
      { x: 1, y: 1, username: 'Bob' },
      { x: 2, y: 2, username: 'alice' },
    ]);

    expect(store.getters['tetrismp/ghostBlockingCells']).toEqual([{ x: 2, y: 2, username: 'alice' }]);

    await dispatch('pruneGhostPieces');
    expect(state().ghostPieces).toEqual([{ type: '.', rotation: 0, x: 1, y: 1 }]);
  });

  test('pruning with nothing to remove does not save', async () => {
    set(store, 'tetrismp', 'ghostPieces', [{ type: '.', rotation: 0, x: 5, y: 5 }]);
    set(store, 'tetrismp', 'selectedCells', [{ x: 1, y: 1, username: 'Alice' }]);

    await dispatch('pruneGhostPieces');
    expect(posts).toEqual([]);
  });
});
