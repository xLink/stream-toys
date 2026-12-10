import { createStore } from 'vuex';
import app from '@/Stores/modules/app';

// store modules keep their state as a shared module-level object, so give each
// test a fresh deep copy to stop state leaking between tests
const fresh = (module) => ({ ...module, state: JSON.parse(JSON.stringify(module.state)) });

export const makeStore = (name, module) => createStore({
  modules: {
    app: fresh(app),
    [name]: fresh(module),
  },
});

export const pieceDefs = () => JSON.parse(JSON.stringify(app.state.defaultTetriminos));

// a perRow x rows board of placeholder pokemon
export const makeBoard = (perRow, rows) =>
  Array.from({ length: rows }, (_, y) => Array.from({ length: perRow }, (_, x) => ({ id: y * perRow + x, name: `mon${y * perRow + x}` })));

export const set = (store, ns, path, value) => store.commit(`${ns}/updateField`, { path, value });
