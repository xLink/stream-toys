import { getField, updateField } from 'vuex-map-fields';
import { prng_alea as RNG } from 'esm-seedrandom';
import { placeGhost, pruneGhosts, removeGhostsAt } from '@/Helpers/GhostPieces';

const debug = !true;

const state = {
  room: '',
  seed: null,
  rng: null,
  step: 0,
  lastSaved: new Date().toISOString(),

  pokedex: ['gen1'],
  selectedPokedexLength: 151,
  board: [],
  perRow: 20,
  sort: 'random',
  cellSize: 60,
  cellSpacing: 1,
  boardStatsPosition: 'top',
  shuffleBlanks: false,
  blankRows: false,
  colorBlanks: false,
  uniquePieces: false,

  history: [],
  showHistory: 1,  
  showGridCoords: 1,
  selectedCells: [],
  trackedCells: [],
  ghostPieces: [],
  hoverCell: { x: -1, y: -1 },

  colors: {
    background: '#000000',
    hoverBorder: '#FF00EC',
    singleSelect: '#138e57',
    trackColor: '#133437',
  },

  selectionType: 'tetris',
  useTetrisColors: 1,
  tetriminosToGenerate: 2,
  pieceSelection: 0,
  rotation: 0,
  pieceGeneration: [
    { type: 'i', rotation: 0 },
    { type: 'j', rotation: 0 },
    { type: 'l', rotation: 0 },
    { type: 'o', rotation: 0 },
    { type: 's', rotation: 0 },
    { type: 't', rotation: 0 },
    { type: 'z', rotation: 0 },
    { type: '.', rotation: 0 },
  ],
  pieceDef: {},
  apHideUnseen: 0,

};

const getters = {
  getField,
  settingsStr: (state) => {
    return JSON.stringify(state);
  },
  step: (state) => {
    return state.step;
  },
  isCellSelected: (state) => (x, y) => {
    let cells = [];

    state.selectedCells.forEach((cell) => {
      if (cell.x === x && cell.y === y) {
        cells.push(cell);
      }
    });

    return cells.length > 0;
  },
  isCellTracked: (state) => (x, y) => {
    return state.trackedCells.some(cell => cell.x === x && cell.y === y);
  },
  isCellHovered: (state) => (x, y) => {
    return state.hoverCell.x === x && state.hoverCell.y === y;
  },
  getSelectedCellColor: (state) => (x, y) => {
    if (parseInt(state.useTetrisColors) !== 1) {
      return state.colors.singleSelect;
    }

    const cell = state.selectedCells?.find(cell => cell.x === x && cell.y === y);
    if (cell?.type === '.') {
      return state.colors.singleSelect;
    }

    const cellType = state.pieceDef[cell?.type];
    return cellType?.color ?? state.colors.singleSelect;
  },
  sortPokedex: (state) => (pokedex) => {
    if (!pokedex || pokedex.length === 0) {
      return [];
    }

    let sorted = [...pokedex];

    switch (state.sort) {
      case 'byId':
        sorted.sort((a, b) => a.id - b.id);
        break;

      case 'byName':
        sorted.sort((a, b) => a.name.localeCompare(b.name));
        break;

      case 'random':
      default:
        let rng = new RNG('dex' + state.seed);
        for (let i = sorted.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
        }
      break;
    }

    return sorted;
  },
  getRandomPiece: (state) => (index) => {
    let rng = new RNG('piece' + state.seed + state.step + index);
    let number = rng();
    
    const types = Object.keys(state.pieceDef).filter(type => type !== '.');
    if (types.length === 0) {
      return { 
        type: '.', 
        rotation: 0 
      }; 
    }

    return { 
      type: types[Math.floor(number * types.length)], 
      rotation: state.rotation,
    };
  },
  selectedPiece: (state) => {
    if (state.pieceGeneration.length === 0) {
      return { type: '.', rotation: state.rotation };
    }
    return state.pieceGeneration[state.pieceSelection] || { type: '.', rotation: state.rotation };
  },
  getTetriminoCoords: (state, getters) => (type, rotation, x, y, ignoreChecks=false) => {
    if (state.selectionType !== 'tetris') {
      type = '.';
      rotation = 0;
    }

    // console.log('Generating Tetrimino Coords:', type, rotation, x, y);
    let activePiece = state.pieceDef[type];
    if (!activePiece) {
      if (debug) console.error('No active piece defined for Tetrimino:', activePiece);
      return [];
    }
    let activePieceType = type;

    rotation = rotation || 0;
    x = parseInt(x) || 0;
    y = parseInt(y) || 0;

    if (x === null || y === null) {
      if (debug) console.error('Invalid coordinates provided for Tetrimino:', x, y);
      return [];
    }
    if (x < 0 || y < 0) {
      if (debug) console.error('Coordinates cannot be negative:', x, y);
      return [];
    }

    if (!state.pieceDef[activePieceType]) {
      if (debug) console.error('Piece definition not found for type:', activePieceType, Object.keys(state.pieceDef));
      return [];
    }

    let startPos = state.pieceDef[activePieceType].start[rotation] || [0, 0];
    x -= startPos[0];
    y -= startPos[1];

    let row = 0;
    let col = 0;
    let returnCells = [];

    let blocks = state.pieceDef[activePieceType].blocks[rotation];
    for (let i = 0; i < blocks.length; i++) {
      for (let j = 0; j < blocks[i].length; j++) {
        if (blocks[i][j]) {
          returnCells.push({ x: row + x, y: col + y });
        }
        if (++col === 4) {
          col = 0;
          ++row;
        }
      }
    }

    if (returnCells.length === 0) {
      if (debug) console.error('No valid hover cells generated for Tetrimino:', returnCells.map(cell => `${cell.x}, ${cell.y}`));
      return [];
    }

    if (ignoreChecks) {
      return returnCells;
    }

    // if any of the returnCells are out of bounds, return empty array
    // console.info('Checking hover cell bounds:', state.hoverCell.x < 0, state.hoverCell.y < 0);
    if (state.hoverCell.x < 0 || state.hoverCell.y < 0) {
      if (debug) console.error('Hover cell is out of bounds:', state.hoverCell);
      return [];
    }

    // console.info('Hover cell x:', state.hoverCell.x, 'perRow:', state.perRow, state.hoverCell.x > state.perRow)
    if (state.hoverCell.x > state.perRow) {
      if (debug) console.error('Hover cell is out of bounds:', state.hoverCell.x, state.perRow);
      return [];
    }

    let rowLength = state.board ? state.board.length : Math.ceil(state.selectedPokedexLength / state.perRow);
    if (state.hoverCell.y >= rowLength) {
      if (debug) console.error('Hover cell is out of bounds:', state.hoverCell.y, rowLength);
      return [];
    }

    // if any of the returnCells are already selected, return empty array
    if (state.selectedCells.length && returnCells.some(cell => getters.isCellSelected(cell.x, cell.y))) {
      if (debug) console.error(
        'Some return cells are already selected:', 
        returnCells.map(cell => `${cell.x}, ${cell.y}`), 
        state.selectedCells.map(cell => `${cell.x}, ${cell.y}`)
      );
      return [];
    }

    // make sure all returnCells are in the grid bounds
    if (returnCells.some(cell => cell.x < 0 || cell.y < 0 || cell.x >= state.perRow || cell.y >= rowLength)) {
      if (debug) console.error('Some return cells are out of bounds:', returnCells.map(cell => `${cell.x}, ${cell.y}`));
      return [];
    }

    // get a list of null cells in the board
    if (state.board && Array.isArray(state.board)) {
      let nullCells = [];
      state.board.forEach((row, cellY) => {
        if (!row.some((cell) => cell === null)) {
          return;
        }

        row.forEach((cell, cellX) => {
          if (cell === null) {
            nullCells.push({ x: cellX, y: cellY });
          }
        });
      });

      if (nullCells.length !== 0) {
        // check each returnCell against the nullCells
        let emptyCellCheck = returnCells.filter(cell => 
          nullCells.some(nullCell => nullCell.x === cell.x && nullCell.y === cell.y)
        );
        if (emptyCellCheck.length !== 0) {
          if (debug) console.error('Tetrimino intrudes on null cells:', returnCells.map(cell => `${cell.x}, ${cell.y}`));
          return [];
        }
      }
    }

    return returnCells;
  },
  getReverseHistory: (state) => {
    return [...state.history].reverse();
  },
  getGhostCells: (state, getters) => (ghost) => {
    return getters.getTetriminoCoords(ghost.type, ghost.rotation, ghost.x, ghost.y, true);
  },
  isCellGhosted: (state, getters) => (x, y) => {
    return state.ghostPieces.some(ghost => getters.getGhostCells(ghost).some(cell => cell.x === x && cell.y === y));
  },
};

const actions = {
  setPokedex({ commit }, pokedex) {
    commit('updateField', { path: 'pokedex', value: pokedex });
  },

  setSeed({ commit }, seed) {
    if (typeof seed !== 'number' || seed < 0) {
      if (debug) console.error('Invalid seed value provided');
      return;
    }

    commit('updateField', { path: 'seed', value: seed });
  },

  setRNG({ state, commit }) {
    let rng = new RNG(state.seed);
    // try and catch the RNG calls up...
    if (state.step > 0) {
      for (let i = 0; i < state.step -1; i++) { rng(); }
    }

    commit('updateField', { path: 'rng', value: rng });
  },

  setPieceDef({ commit }, pieceDef) {
    if (typeof pieceDef !== 'object' || Object.keys(pieceDef).length === 0) {
      if (debug) console.error('Invalid piece definition provided');
      return;
    }
    commit('updateField', { path: 'pieceDef', value: pieceDef });
  },

  setPieceSelection({ state, commit }, index) {
    if (typeof index !== 'number' || index < 0) {
      if (debug) console.error('Invalid piece selection index provided');
      return;
    }
    if (!Object.keys(state.pieceGeneration).map((key) => parseInt(key)).includes(index)) {
      if (debug) console.error('Piece selection index out of bounds');
      return;
    }
    commit('updateField', { path: 'pieceSelection', value: index });
  },

  setHoverCell({ commit }, { x, y }) {
    if (typeof x !== 'number' || typeof y !== 'number') {
      if (debug) console.error('Invalid hover cell coordinates provided');
      return;
    }
    commit('updateField', { path: 'hoverCell', value: { x: x, y: y } });
  },

  setSelectedPokedexLength({ commit }, length) {
    if (typeof length !== 'number' || length < 0) {
      if (debug) console.error('Invalid selected Pokedex length provided');
      return;
    }
    commit('updateField', { path: 'selectedPokedexLength', value: length });
  },

  increaseStep({ state, commit }) {
    return new Promise((resolve) => {
      let step = state.step + 1;
      commit('updateField', { path: 'step', value: step });
      resolve(step);
    });
  },

  addHistory({ state, commit }, historyItem) {
    if (!historyItem || typeof historyItem !== 'object' || !('x' in historyItem) || !('y' in historyItem) || !('type' in historyItem)) {
      return;
    }
    if (historyItem.x < 0 || historyItem.y < 0) {
      return;
    }

    let history = [...state.history];
    history.push(historyItem);
    commit('updateField', { path: 'history', value: history });
  },

  regeneratePieces({ state, getters, commit }) {
    if (!state.rng || !state.pieceDef) {
      if (debug) console.error('RNG or piece definition not set');
      return;
    }

    const pieces = [];
    const uniqueEnabled = state.uniquePieces === true || state.uniquePieces === 1;
    const usedTypes = new Set();
    const maxTypes = Object.keys(state.pieceDef).filter(t => t !== '.').length;
    let index = 0;
    const maxAttempts = state.tetriminosToGenerate * 20;
    while (pieces.length < state.tetriminosToGenerate && index < maxAttempts) {
      let piece = getters.getRandomPiece(index);
      index++;
      if (uniqueEnabled && usedTypes.has(piece.type)) continue;
      usedTypes.add(piece.type);
      pieces.push(piece);
      if (uniqueEnabled && usedTypes.size >= maxTypes) break;
    }
    pieces.push({ type: '.', rotation: 0 });
    if (debug) {
      pieces.push({ type: 't', rotation: 0 });
      pieces.push({ type: 'o', rotation: 0 });
      pieces.push({ type: 'i', rotation: 0 });
      pieces.push({ type: 's', rotation: 0 });
      pieces.push({ type: 'z', rotation: 0 });
      pieces.push({ type: 'j', rotation: 0 });
      pieces.push({ type: 'l', rotation: 0 });
    }
    commit('updateField', { path: 'pieceGeneration', value: pieces });
  },

  rotateTetrimino({ state, commit }, rotation) {
    let newRotation;
    if (typeof rotation !== 'number') {
      newRotation = (state.rotation + 1);
    } else {
      newRotation = rotation;
    }
    if (newRotation >= 4) {
      newRotation = 0;
    }
    if (newRotation < 0) {
      newRotation = 0;
    }  
    commit('updateField', { path: 'rotation', value: newRotation });
  },

  flipTetrimino({ dispatch }) {
    dispatch('rotateTetrimino');
    dispatch('rotateTetrimino');
  },

  setSettings({ state, commit }, settings) {
    if (typeof settings !== 'object') {
      if (debug) console.error('Settings must be an object');
      return;
    }

    if (Object.keys(settings).length === 0) {
      console.warn('No settings provided to update');
      return;
    }

    Object.keys(state).forEach((key) => {
      if (settings.hasOwnProperty(key)) {
        commit('updateField', { 
          path: key, 
          value: settings[key] 
        });
      }
    });
  },

  addSelectedCell({ state, commit, getters }, cell) {
    if (!cell || typeof cell !== 'object' || !('x' in cell) || !('y' in cell) || !('type' in cell) || !('rotation' in cell)) {
      if (debug) console.error('Invalid cell object provided', cell);
      return;
    }

    let newCells;
    if (state.selectionType !== 'tetris') {
      newCells = getters.getTetriminoCoords('.', 0, cell.x, cell.y);
    } else {
      if (!state.pieceDef[cell.type]) {
        cell.type = '.';
      }
      newCells = getters.getTetriminoCoords(cell.type, cell.rotation, cell.x, cell.y);
    } 

    let selectedCells = [...state.selectedCells];
    let trackedCells = [...state.trackedCells];
    newCells.forEach(newCell => { 
      newCell.type = cell.type || '.';
      selectedCells.push(newCell);

      // remove from trackedCells
      if (trackedCells.findIndex(trackedCell => trackedCell.x === newCell.x && trackedCell.y === newCell.y) > -1) {
        trackedCells = trackedCells.filter(trackedCell => trackedCell.x !== newCell.x || trackedCell.y !== newCell.y);
      }
    });

    commit('updateField', { path: 'selectedCells', value: selectedCells });
    commit('updateField', { path: 'trackedCells', value: trackedCells });

    // any piece placed over a ghost removes that ghost
    const ghostPieces = pruneGhosts(state.ghostPieces, newCells, getters.getGhostCells);
    if (ghostPieces.length !== state.ghostPieces.length) {
      commit('updateField', { path: 'ghostPieces', value: ghostPieces });
    }
  },

  placeGhostPiece({ state, commit, getters }, ghost) {
    if (!ghost || typeof ghost !== 'object' || !('x' in ghost) || !('y' in ghost) || !('type' in ghost)) {
      if (debug) console.error('Invalid ghost object provided', ghost);
      return;
    }

    const cells = getters.getGhostCells(ghost);
    if (cells.length === 0) {
      return;
    }

    commit('updateField', {
      path: 'ghostPieces',
      value: placeGhost(state.ghostPieces, ghost, cells, getters.getGhostCells),
    });
  },

  clearGhostPieces({ commit }) {
    commit('updateField', { path: 'ghostPieces', value: [] });
  },

  removeGhostPiecesAt({ state, commit, getters }, { x, y }) {
    commit('updateField', {
      path: 'ghostPieces',
      value: removeGhostsAt(state.ghostPieces, x, y, getters.getGhostCells),
    });
  },

  toggleTrackCell({ state, commit }, cell) {
    if (!cell || typeof cell !== 'object' || !('x' in cell) || !('y' in cell)) {
      if (debug) console.error('Invalid cell object provided for tracking', cell);
      return;
    }

    let trackedCells = [...state.trackedCells];
    const index = trackedCells.findIndex(trackedCell => trackedCell.x === cell.x && trackedCell.y === cell.y);
    
    if (index > -1) {
      // Cell is already tracked, remove it
      trackedCells.splice(index, 1);
    } else {
      // Cell is not tracked, add it
      trackedCells.push({ x: cell.x, y: cell.y });
    }

    commit('updateField', { path: 'trackedCells', value: trackedCells });
  },

  trackByName({ state, commit }, name) {
    if (!name || !state.board) return;
    const lower = name.toLowerCase();
    for (let y = 0; y < state.board.length; y++) {
      for (let x = 0; x < state.board[y].length; x++) {
        const cell = state.board[y][x];
        if (cell?.name?.toLowerCase() === lower) {
          const already = state.trackedCells.some(c => c.x === x && c.y === y);
          if (!already) {
            commit('updateField', { path: 'trackedCells', value: [...state.trackedCells, { x, y }] });
          }
          return;
        }
      }
    }
  },

  generateBoard({ state, commit, getters, dispatch }, pokedexData) {
    if (!pokedexData || !state.pokedex || state.pokedex.length === 0) {
      return [];
    }

    let dexByGen = {
      gen1: [0, 151],
      gen2: [151, 251],
      gen3: [251, 386],
      gen4: [386, 493],
      gen5: [493, 649],
      gen6: [649, 721],
      gen7: [721, 809],
      gen8: [809, 905],
      gen9: [905, 1025],
    };

    // Filter dexByGen based on state.pokedex
    let selectedGens = state?.pokedex.map(gen => {
        if (!dexByGen[gen]) {
          console.warn(`Unknown generation: ${gen}`);
          return [];
        }

        return Object.values(pokedexData).slice(dexByGen[gen][0], dexByGen[gen][1]);
      })
      .flat()
    ;
    dispatch('setSelectedPokedexLength', selectedGens.length);

    // Sort the selected pokedex based on the selected sort option
    let sorted = getters.sortPokedex(selectedGens);
    let numPerRow = parseInt(state.perRow) || 20;
    let paddingBlanks = sorted.length % numPerRow === 0 ? 0 : numPerRow - (sorted.length % numPerRow);
    let extraBlanks = (state.blankRows === true || state.blankRows === 'true' || state.blankRows === 1) ? numPerRow : 0;
    let blanksCount = paddingBlanks + extraBlanks;

    let flat;
    if ((state.shuffleBlanks === true || state.shuffleBlanks === 'true' || state.shuffleBlanks === 1) && blanksCount > 0) {
      let totalCells = sorted.length + blanksCount;
      let rng = new RNG('blanks' + state.seed);

      let nullPositions = new Set();
      let attempts = 0;
      let maxAttempts = totalCells * 10;
      while (nullPositions.size < blanksCount && attempts < maxAttempts) {
        attempts++;
        let pos = Math.floor(rng() * totalCells);
        if (nullPositions.has(pos)) continue;
        let col = pos % numPerRow;
        let left = col > 0 ? pos - 1 : -1;
        let right = col < numPerRow - 1 ? pos + 1 : -1;
        let above = pos - numPerRow;
        let below = pos + numPerRow;
        let adjacent = false;
        if (left >= 0 && nullPositions.has(left)) adjacent = true;
        if (right >= 0 && right < totalCells && nullPositions.has(right)) adjacent = true;
        if (above >= 0 && nullPositions.has(above)) adjacent = true;
        if (below < totalCells && nullPositions.has(below)) adjacent = true;
        if (!adjacent) {
          nullPositions.add(pos);
        }
      }

      flat = new Array(totalCells);
      let pokemonIdx = 0;
      for (let i = 0; i < totalCells; i++) {
        if (nullPositions.has(i)) {
          flat[i] = null;
        } else {
          flat[i] = sorted[pokemonIdx++] || null;
        }
      }
    } else {
      flat = [...sorted];
      for (let i = 0; i < blanksCount; i++) {
        flat.push(null);
      }
    }

    let updateBoard = flat.reduce((acc, curr, index) => {
      if (index % numPerRow === 0) {
        acc.push([]);
      }
      acc[acc.length - 1].push(curr);
      return acc;
    }, []);

    commit('updateField', { path: 'board', value: updateBoard });
  },

  saveBoard({ state, commit }) {
    let saveData = {...state };
    delete saveData.rng; // Remove RNG from save data
    delete saveData.selectedCells;
    
    saveData = JSON.stringify(saveData);
    saveData = btoa(saveData);

    localStorage.setItem('tetris2_save', saveData);
    commit('updateField', { path: 'lastSaved', value: new Date().toISOString() });
  },

  loadBoard({ state, commit, dispatch }) {
    let saveData = localStorage.getItem('tetris2_save');
    if (saveData) {
      saveData = atob(saveData);
      saveData = JSON.parse(saveData);
      
      let keys = Object.keys(state);

      // restore the data from the save to the state
      Object.keys(saveData).forEach((key) => {
        let values = saveData[key];
        if (keys.includes(key)) {
          commit('updateField', { path: key, value: values });
        }
      });

      // reinitialize the RNG
      dispatch('setRNG');
      dispatch('regeneratePieces');

      // regenerate the pieces
      saveData.history.forEach((item) => {
        dispatch('addSelectedCell', item);
      });
    } else {
      throw new Error('No saved board found');
    }
  },

  clearBoard({ commit, dispatch }) {
    commit('updateField', { path: 'selectedCells', value: [] });
    commit('updateField', { path: 'trackedCells', value: [] });
    commit('updateField', { path: 'ghostPieces', value: [] });
    commit('updateField', { path: 'hoverCell', value: { x: -1, y: -1 } });
    commit('updateField', { path: 'history', value: [] });
    commit('updateField', { path: 'step', value: 0 });
    commit('updateField', { path: 'pieceSelection', value: 0 });
    commit('updateField', { path: 'rotation', value: 0 });
    commit('updateField', { path: 'pieceGeneration', value: [] });
    dispatch('setRNG');
    dispatch('regeneratePieces');
  },

  setDefaults({ commit, dispatch }) {
    let defaultState = {
      name: 'Slot 1',
      rng: null,
      step: 0,
      lastSaved: null,
      pokedex: ['gen1'],
      selectedPokedexLength: 151,
      board: [],
      perRow: 20,
      sort: 'random',
      cellSize: 60,
      cellSpacing: 1,
      boardStatsPosition: 'top',
      shuffleBlanks: false,
      blankRows: false,
      colorBlanks: false,
      uniquePieces: false,
      history: [],
      showHistory: 1,
      showGridCoords: 1,
      selectedCells: [],
      trackedCells: [],
      ghostPieces: [],
      hoverCell: { x: -1, y: -1 },
      colors: {
        background: '#000000',
        hoverBorder: '#FF00EC',
        singleSelect: '#138e57',
        trackColor: '#133437',
      },
      selectionType: 'tetris',
      useTetrisColors: 1,
      tetriminosToGenerate: 2,
      pieceSelection: 0,
      rotation: 0,
      pieceGeneration: [
        { type: 'i', rotation: 0 },
        { type: 'j', rotation: 0 },
        { type: 'l', rotation: 0 },
        { type: 'o', rotation: 0 },
        { type: 's', rotation: 0 },
        { type: 't', rotation: 0 },
        { type: 'z', rotation: 0 },
        { type: '.', rotation: 0 },
      ],
    };

    // reset the state to default values
    Object.keys(defaultState).forEach((key) => {
      commit('updateField', { path: key, value: defaultState[key] });
    });
    dispatch('setSeed', Math.floor(Math.random() * 1000000));
    dispatch('setRNG');
    dispatch('regeneratePieces');
    dispatch('clearBoard');

    dispatch('saveBoard');
  },

  undoLastAction({ state, commit, dispatch, getters }) {
    if (state.history.length === 0) {
      return;
    }

    let history = [...state.history];
    let lastAction = history.pop();
    commit('updateField', { path: 'history', value: history });

    commit('updateField', { path: 'hoverCell', value: { x: lastAction.x, y: lastAction.y } });
    let selectedCells = [...state.selectedCells];
    commit('updateField', { path: 'selectedCells', value: [] });

    let lastActionCells = getters.getTetriminoCoords(lastAction.type, lastAction.rotation, lastAction.x, lastAction.y);
    // remove the selected cells from the board
    lastActionCells.forEach(cell => {
      selectedCells = selectedCells.filter(selectedCell => !(selectedCell.x === cell.x && selectedCell.y === cell.y));
    });
    commit('updateField', { path: 'selectedCells', value: selectedCells });

    // decrement step
    if (state.step > 0) {
      commit('updateField', { path: 'step', value: state.step - 1 });
    }

    // regenerate pieces
    dispatch('setRNG');
    dispatch('regeneratePieces');
  }
};

const mutations = {
  updateField,
};

export default {
  namespaced: true,
  state,
  getters,
  actions,
  mutations,
};
