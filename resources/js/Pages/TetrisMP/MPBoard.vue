<template>
  <div class="flex flex-col flex-1 min-h-0 h-full">
  <div class="flex w-full bg-slate-800 p-2 gap-2 items-center shrink-0">
    <div
      v-if="selectionType === 'tetris'"
      class="flex flex-col gap-1 min-w-0"
    >
      <div class="flex flex-row gap-2 overflow-x-auto scrollbar-thin">
        <Tetrimino
          v-for="(piece, index) in displayPieceGeneration"
          :key="index"
          :type="piece.type"
          :rotation="rotation === null ? piece.rotation : rotation"
          :active="(isReadOnly || ghostSelection === null) && displayPieceSelection === index"
          :pieceDef="pieceDef"
          :colors="colors"
          @click="!readOnly && selectNormalPiece(index)"
          :class="readOnly ? 'bg-slate-700 pointer-events-none' : 'bg-slate-700'"
        />
      </div>
      <div
        v-if="!isReadOnly && showGhostPicker"
        class="flex flex-row gap-1 items-center overflow-x-auto scrollbar-thin"
        data-testid="ghost-picker"
      >
        <GhostIcon title="Ghost Pieces (Shift + 1-9)" class="text-sm opacity-50" />
        <Tetrimino
          v-for="(piece, index) in ghostPalette"
          :key="'ghost-' + piece.type"
          :type="piece.type"
          :rotation="rotation"
          :active="ghostSelection === index"
          :pieceDef="pieceDef"
          :colors="colors"
          :title="`Ghost ${piece.type.toUpperCase()} (Shift + ${index + 1})`"
          :data-testid="`ghost-picker-${index}`"
          class="bg-slate-700"
          small
          ghost
          @click="selectGhostPiece(index)"
        />
      </div>
    </div>

    <div class="flex flex-row text-3xl ml-auto">
      <template v-if="!readOnly">
        <GhostIcon
          v-if="selectionType === 'tetris'"
          :title="(showGhostPicker ? 'Hide' : 'Show') + ' Ghost Pieces' + (ghostMode ? ' (Ghost Mode: On)' : '')"
          class="cursor-pointer"
          :class="{ 'opacity-50': !showGhostPicker, 'text-fuchsia-400': ghostMode }"
          data-testid="ghost-picker-toggle"
          @click="toggleGhostPicker"
        />
        <RotateIcon
          title="Rotate Tetriminos"
          class="cursor-pointer"
          @click="$store.dispatch('tetrismp/rotateTetrimino')"
        />
        <SaveIcon
          :title="`Last Saved: ${lastSaved}`"
          class="cursor-pointer text-green-500"
          @click="$store.dispatch('tetrismp/saveBoard')"
        />
        <DeleteIcon v-if="isOwner" title="Clear Board" class="cursor-pointer text-red-500" @click="clearBoard" />
      </template>
      <span v-if="boardPopout" title="Close Popup" class="cursor-pointer text-yellow-400" @click="$emit('toggle-popout')"><CompressIcon /></span>
      <span v-else title="Pop Out Board" class="cursor-pointer text-yellow-400" @click="$emit('toggle-popout')"><ExpandIcon /></span>
    </div>
  </div>

  <div v-if="isReadOnly && !readOnly" class="text-center text-yellow-400 text-sm py-1 bg-slate-900 shrink-0">
    Viewing {{ viewingPlayer }}'s board (read-only)
  </div>

  <div class="flex flex-row flex-1 overflow-auto scrollbar-thin min-h-0">
    <div
      id="pokeboard"
      class="flex flex-col w-full p-2 overflow-auto scrollbar-thin"
      :style="{ '--extraPadding': (cellSpacing / 4) + 'rem' }"
    >
      <div v-if="boardStatsPosition === 'top'" class="flex flex-row mb-2">
        <div class="flex flex-row gap-2" :style="{
          '--width': '30px',
          '--height': '30px',
          '--borderColor': colors.selectedBorder,
        }">
          <div class="flex gap-1 items-center justify-center">
            <span
              class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor]"
              :style="{'--backgroundColor': colors.trackColor}"
            ></span>
            {{ trackedCells.length }} Tracked
          </div>
          <div class="flex gap-1 items-center justify-center">
            <span
              class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor]"
              :style="{'--backgroundColor': caughtColor}"
            ></span>
            {{ viewedSelectedCells.length }} Caught
          </div>
          <div class="flex gap-1 items-center justify-center">
            <span
              class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor]"
              :style="{'--backgroundColor': colors.background}"
            ></span>
            {{ selectedPokedexLength - selectedCells.length - trackedCells.length }} Unknown
          </div>
          <div v-if="mode === 'coop' || mode === null" class="flex gap-1 items-center justify-center">
            <span
              class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor] items-center justify-center"
              :style="{'--backgroundColor': colors.background}"
            >%</span>
            {{ ((selectedCells.length / selectedPokedexLength) * 100).toFixed(0) }}% Complete
          </div>
          <div v-if="mode !== 'coop'" class="flex gap-1 items-center justify-center">
            <template v-for="(value, color) in percentByColors">
              <span
                class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor] items-center justify-center"
                :style="{'--backgroundColor': color}"
              ></span>
              {{ value.toFixed(0) }}% Complete
            </template>
          </div>
        </div>
        <div v-if="!readOnly" class="flex ml-auto w-fit gap-2">
          <div class="flex items-center">
            ({{ hoverCell.x.toString().padStart(2, '0') }}, {{ hoverCell.y.toString().padStart(2, '0') }})
          </div>
          <div class="flex">
            <input
              id="searchInputTop"
              ref="searchInput"
              v-model="searchText"
              placeholder="Search Pokémon..."
              class="w-full mb-2 text-white p-2 rounded bg-slate-800 ring-transparent focus:ring-0 focus:ring-offset-0 "
              @click="() => { search = true; }"
              @keyup.enter="() => { searchText = ''; }"
              @blur="() => { search = false; searchText = ''; }"
            />
          </div>
        </div>
      </div>

      <div
        class="flex flex-col gap-[--extraPadding] w-fit min-w-full"
        @contextmenu.prevent="() => {}"
        :style="{
          '--width': this.cellSize + 'px',
          '--height': this.cellSize + 'px',
          '--borderColor': 'transparent',
          '--hoverBorderColor': this.colors.hoverBorder,
          '--halfCellSize': (this.cellSize / 2) + 'px',
        }"
      >
        <div v-if="showGridCoords === true || showGridCoords === 'true'" class="flex flex-row gap-[--extraPadding]">
          <div class="flex min-w-[--halfCellSize]">&nbsp;</div>
          <div
            v-for="i in perRowKeys"
            :key="i.toString().padStart(2, '0')"
            class="flex justify-center items-center min-w-[--width]"
          >
            {{ i.toString().padStart(2, '0') }}
          </div>
        </div>
        <div v-for="(col, y) in renderCells"
          class="flex flex-row gap-[--extraPadding]"
          :data-row="y"
        >
          <div v-if="showGridCoords === true || showGridCoords === 'true'" class="flex justify-center items-center min-w-[--halfCellSize]">
            {{ y.toString().padStart(2, '0') }}
          </div>

          <div v-for="(pokemon, x) in col"
            class="relative flex rounded min-w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor] transition-all duration-200 ease-in-out"
            :key="pokemon.key"
            :class="pokemon.class"
            :style="pokemon.style"
            :data-x="x"
            :data-y="y"
            :data-testid="`cell-${x}-${y}`"
            :data-pokemon="pokemon.name || ''"
            :data-ghost="pokemon.ghost ? 'true' : null"
          >
            <div
              v-if="pokemon.ghost"
              class="absolute inset-0 pointer-events-none"
              :style="pokemon.ghost"
            ></div>
            <img
              v-if="typeof pokemon.image !== 'undefined'"
              :src="pokemon?.image"
              :alt="pokemon?.name"
              class="w-full h-full object-contain"
              @click="selectCell(x, y, $event)"
              @contextmenu.prevent="trackCell(x, y)"
              @mouseover="$store.dispatch('tetrismp/setHoverCell', { x: parseInt(x), y: parseInt(y) })"
            />
            <div v-else>&nbsp;</div>
          </div>
        </div>
      </div>

      <div v-if="boardStatsPosition === 'bottom'" class="flex flex-row mt-2">
        <div class="flex flex-row gap-2" :style="{
          '--width': '30px',
          '--height': '30px',
          '--borderColor': colors.selectedBorder,
        }">
          <div class="flex gap-1 items-center justify-center">
            <span
              class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor]"
              :style="{'--backgroundColor': colors.trackColor}"
            ></span>
            {{ trackedCells.length }} Tracked
          </div>
          <div class="flex gap-1 items-center justify-center">
            <span
              class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor]"
              :style="{'--backgroundColor': caughtColor}"
            ></span>
            {{ viewedSelectedCells.length }} Caught
          </div>
          <div class="flex gap-1 items-center justify-center">
            <span
              class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor]"
              :style="{'--backgroundColor': colors.background}"
            ></span>
            {{ selectedPokedexLength - selectedCells.length - trackedCells.length }} Unknown
          </div>
          <div v-if="mode === 'coop' || mode === null" class="flex gap-1 items-center justify-center">
            <span
              class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor] items-center justify-center"
              :style="{'--backgroundColor': colors.background}"
            >%</span>
            {{ ((selectedCells.length / selectedPokedexLength) * 100).toFixed(0) }}% Complete
          </div>
          <div v-if="mode !== 'coop'" class="flex gap-1 items-center justify-center">
            <template v-for="(value, color) in percentByColors">
              <span
                class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor] items-center justify-center"
                :style="{'--backgroundColor': color}"
              ></span>
              {{ value.toFixed(0) }}% Complete
            </template>
          </div>
        </div>
        <div v-if="!readOnly" class="flex ml-auto w-fit gap-2">
          <div class="flex items-center">
            ({{ hoverCell.x.toString().padStart(2, '0') }}, {{ hoverCell.y.toString().padStart(2, '0') }})
          </div>
          <div class="flex">
            <input
              id="searchInput"
              ref="searchInput"
              v-model="searchText"
              placeholder="Search Pokémon..."
              class="w-full mb-2 text-white p-2 rounded bg-slate-800 ring-transparent focus:ring-0 focus:ring-offset-0 "
              @click="() => { search = true; }"
              @keyup.enter="() => { searchText = ''; }"
              @blur="() => { search = false; searchText = ''; }"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
  </div>
</template>

<script>
import { mapFields } from 'vuex-map-fields';
import { mapGetters } from 'vuex';
import { buildGhostCellMap } from '@/Helpers/GhostPieces';

export default {
  name: 'MPBoard',

  props: {
    boardPopout: {
      type: Boolean,
      default: false,
    },
    inputDisabled: {
      type: Boolean,
      default: false,
    },
    remoteInteractions: {
      type: Object,
      default: () => ({}),
    },
  },

  emits: ['toggle-popout', 'hover-change', 'search-change', 'pieces-change'],

  data() {
    return {
      search: false,
      searchText: '',
      cooldown: false,
      ghostMode: false,
      // index into ghostPalette; null means ghosts use the normal selected piece
      ghostSelection: null,
      // whether the ghost piece picker row is shown (toolbar ghost icon), remembered in localStorage
      showGhostPicker: true,
    }
  },

  watch: {
    // a picked ghost tetrimino means nothing once we're off tetris pieces
    selectionType(val) {
      if (val !== 'tetris') {
        this.ghostSelection = null;
      }
    },

    'hoverCell': {
      handler() {
        this.emitInteractionState();
      },
      deep: true,
    },
    rotation() {
      this.emitInteractionState();
    },
    pieceSelection() {
      this.emitInteractionState();
    },
    // keep the spectator hover outline in step when switching to or from a ghost piece
    'activePiece.type'() {
      this.emitInteractionState();
    },
    pieceGeneration: {
      handler(val) {
        this.$emit('pieces-change', val);
      },
      deep: true,
    },
    searchText(val) {
      this.$emit('search-change', val);
    },
  },

  created() {
    this.showGhostPicker = localStorage.getItem('tetris_showGhostPicker') !== 'false';
    window.addEventListener('keydown', this.handleKeydown);
  },

  unmounted() {
    window.removeEventListener('keydown', this.handleKeydown);
  },

  methods: {
    emitInteractionState() {
      const cells = this.isReadOnly ? [] : this.getTetriminoCoords(
        this.activePiece.type, this.rotation, this.hoverCell.x, this.hoverCell.y
      );
      this.$emit('hover-change', {
        x: this.hoverCell.x,
        y: this.hoverCell.y,
        highlightedCells: cells,
        pieceSelection: this.pieceSelection,
      });
    },

    handleKeydown(e) {
      // spectators have no search input or piece controls; leave the keyboard alone
      if (!e.key || this.inputDisabled || this.readOnly) {
        return;
      }
      let key = e?.key.toLowerCase();
      if (e.ctrlKey && key === 'r') {
        return;
      }
      if (key === 'f12') {
        return;
      }

      if (this.search) {
        if (key === 'escape') {
          this.$refs.searchInput?.blur();
        }
        if (e.ctrlKey && key === 'f') {
          e.preventDefault();
          this.focusSearch();
        }
        return;
      }

      e.preventDefault();

      // detect ctrl + f for search
      if (e.ctrlKey && key === 'f') {
        this.search = true;
        this.$nextTick(() => this.focusSearch());
        return;
      }

      // detect ctrl + z for undo
      if (e.ctrlKey && key === 'z') {
        this.$store.dispatch('tetrismp/undoLastAction');
        return;
      }

      if (key === 'g') {
        this.setGhostMode(!this.ghostMode);
        return;
      }

      if (this.selectionType === 'tetris' && key === 'r') {
        this.$store.dispatch('tetrismp/rotateTetrimino');
        return;
      }

      if (this.selectionType === 'tetris' && key === 'f') {
        this.$store.dispatch('tetrismp/flipTetrimino');
        return;
      }

      // shift + number selects a ghost piece (e.key is '!' etc. with shift held, so use e.code)
      const digit = /^(Digit|Numpad)([0-9])$/.exec(e.code || '');
      if (this.selectionType === 'tetris' && e.shiftKey && digit) {
        const num = parseInt(digit[2]);
        this.selectGhostPiece(num === 0 ? 9 : num - 1);
        return;
      }

      // ability to select the tetrimino by number key
      if (this.selectionType === 'tetris' && [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].includes(parseInt(key))) {
        this.selectNormalPiece(parseInt(key) === 0 ? 9 : parseInt(key) - 1);
      }
    },

    toggleGhostPicker() {
      this.showGhostPicker = !this.showGhostPicker;
      localStorage.setItem('tetris_showGhostPicker', this.showGhostPicker);
    },

    setGhostMode(enabled) {
      this.ghostMode = enabled;
      if (!enabled) {
        this.ghostSelection = null;
      }
    },

    selectGhostPiece(index) {
      if (this.isReadOnly || !this.ghostPalette[index]) return;
      this.ghostSelection = index;
      this.ghostMode = true;
    },

    selectNormalPiece(index) {
      if (!this.pieceGeneration[index]) return;
      this.$store.dispatch('tetrismp/setPieceSelection', index);
      this.setGhostMode(false);
    },

    // the search input is rendered above or below the board depending on boardStatsPosition
    focusSearch() {
      const input = this.$refs.searchInput;
      input?.focus();
      input?.select();
    },

    clearBoard() {
      if (!this.isOwner || !confirm('Are you sure you want to clear the board?')) {
        return;
      }

      this.$store.dispatch('tetrismp/clearBoard');
    },

    selectCell(x, y, event = null) {
      if (this.isReadOnly) return;
      if (this.ghostMode || event?.shiftKey) {
        this.placeGhost(x, y);
        return;
      }
      if (this.cooldown) return;
      this.cooldown = true;
      setTimeout(() => { this.cooldown = false; }, 500);

      let lastHistoryAction = this.getReverseHistory[0];
      if (lastHistoryAction && lastHistoryAction.x === x && lastHistoryAction.y === y) {
        // if the last action is the same cell, we can just remove it
        this.$store.dispatch('tetrismp/undoLastAction');
        return;
      }

      if (this.getHighlightedCells.length === 0) {
        return;
      }

      let cell = {
        type: this.selectionType === 'tetris' ? (this.pieceGeneration[this.pieceSelection]?.type ?? '.') : '.',
        rotation: this.rotation,
        x: parseInt(x),
        y: parseInt(y),
        username: this.currentPlayer,
      };
      this.$store.dispatch('tetrismp/increaseStep');
      this.$store.dispatch('tetrismp/addSelectedCell', cell);    
      this.$store.dispatch('tetrismp/pruneGhostPieces');
      
      this.$store.dispatch('tetrismp/addHistory', cell);
      this.$store.dispatch('tetrismp/regeneratePieces');
      this.$store.dispatch('tetrismp/rotateTetrimino', parseInt(0));
      this.$store.dispatch('tetrismp/sendNewCell', cell);
    },

    placeGhost(x, y) {
      if (this.getHighlightedCells.length === 0) {
        // the piece doesn't fit here, but clicking a ghost still clears it
        this.$store.dispatch('tetrismp/removeGhostPiecesAt', { x: parseInt(x), y: parseInt(y) });
        return;
      }

      this.$store.dispatch('tetrismp/placeGhostPiece', {
        type: this.selectionType === 'tetris' ? (this.activePiece?.type ?? '.') : '.',
        rotation: this.rotation,
        x: parseInt(x),
        y: parseInt(y),
      });
    },

    ghostColor(ghost) {
      if (this.useTetrisColors === 'tetrimino') {
        return this.pieceDef[ghost.type]?.color || this.colors.singleSelect;
      }
      if (this.useTetrisColors === 'player' || this.useTetrisColors === true) {
        const me = this.currentPlayer?.toLowerCase();
        const player = Object.values(this.players).find(p => p.username?.toLowerCase() === me);
        return player?.color || this.caughtColor;
      }
      return this.colors.singleSelect;
    },

    trackCell(x, y) {
      if (this.isReadOnly) return;
      this.$store.dispatch('tetrismp/toggleTrackCell', { x: parseInt(x), y: parseInt(y) });
      this.$store.dispatch('tetrismp/saveTrackedCells');
    },

    figureBgColor(x, y) {
      // selected cell above all others
      if (this.isCellSelected(x, y)) {
        return this.getSelectedCellColor(x, y);
      }

      // tracked cell next
      if (this.isCellTracked(x, y)) {
        return this.colors.trackColor;
      }

      // color blank cells like caught
      if ((this.colorBlanks === true || this.colorBlanks === 'true') && this.board?.[y]?.[x] === null) {
        return this.caughtColor;
      }

      // default background color
      return this.colors.background;
    },

    historyCheck(x, y) {
      if (this.selectedHistoryId === null) {
        return false;
      }
      
      return this.historyItemClass
        .map(cell => [cell.x, cell.y].join(','))
        .includes(
          [x, y].join(',')
        )
      ;
    },

    filterSelectedByUser(user) {
      return (this.selectedCells.filter(cell => cell.username === user).length / this.selectedPokedexLength) * 100;
    },
  },

  computed: {
    ...mapGetters('tetrismp', [
      'isOwner',
      'selectedPiece',
      'getTetriminoCoords',
      'isCellSelected',
      'isCellTracked',
      'isCellHovered',
      'getReverseHistory',
      'getSelectedCellColor',
      'viewingUsername',
      'getGhostCells',
    ]),
    ...mapFields('tetrismp', [
      'settings.perRow',
      'settings.sort',
      'settings.tetriminosToGenerate',
      'settings.pokedex',
      'settings.selectedPokedexLength',
      'settings.selectionType',
      'mode',
      'currentPlayer',
      'viewingPlayer',
      'playerColor',
      'lastSaved',
      'cellSize',
      'cellSpacing',
      'showGridCoords',
      'boardStatsPosition',
      'board',
      'hoverCell',
      'selectedCells',
      'trackedCells',
      'colors',
      'history',
      'selectedHistoryId',

      'pieceGeneration',
      'pieceSelection',
      'rotation',
      'pieceDef',

      'players',
      'readOnly',
      'useTetrisColors',
      'colorBlanks',
      'ghostPieces',
    ]),

    // ghosts belong to the current player, so hide them when viewing someone else's board
    ghostCellMap() {
      if (this.isReadOnly) return new Map();
      return buildGhostCellMap(this.ghostPieces, this.getGhostCells, this.ghostColor);
    },

    caughtColor() {
      if (this.useTetrisColors === 'player' || this.useTetrisColors === true) {
        return this.playerColor || this.colors.singleSelect;
      }
      return this.colors.singleSelect;
    },

    isReadOnly() {
      if (this.readOnly) return true;
      return this.mode === 'vs'
        && this.viewingPlayer !== null
        && this.viewingPlayer?.toLowerCase() !== this.currentPlayer?.toLowerCase();
    },

    viewedSelectedCells() {
      if (this.mode !== 'vs') return this.selectedCells;
      const viewer = this.viewingUsername?.toLowerCase();
      return this.selectedCells.filter(c => c.username?.toLowerCase() === viewer);
    },

    activeSearchText() {
      if (this.search && this.searchText) return this.searchText;
      const remote = Object.values(this.remoteInteractions).find(r => r.searchText);
      return remote?.searchText || '';
    },

    remoteHoverCells() {
      const cells = [];
      for (const r of Object.values(this.remoteInteractions)) {
        if (r.highlightedCells && r.highlightedCells.length > 0) {
          for (const c of r.highlightedCells) {
            cells.push({ x: c.x, y: c.y, username: r.username });
          }
        } else if (r.hoverCell && r.hoverCell.x >= 0 && r.hoverCell.y >= 0) {
          cells.push({ x: r.hoverCell.x, y: r.hoverCell.y, username: r.username });
        }
      }
      return cells;
    },

    displayPieceGeneration() {
      if (this.isReadOnly) {
        const remote = Object.values(this.remoteInteractions).find(r => r.pieceGeneration);
        if (remote?.pieceGeneration) return remote.pieceGeneration;
      }
      return this.pieceGeneration;
    },

    displayPieceSelection() {
      if (this.isReadOnly) {
        const remote = Object.values(this.remoteInteractions).find(r => r.pieceSelection !== undefined);
        if (remote?.pieceSelection !== undefined) return remote.pieceSelection;
      }
      return this.pieceSelection;
    },

    renderCells() {
      const searchText = this.activeSearchText;
      return this.board?.map((row, y) =>
        row.map((pokemon, x) => ({
          ...pokemon,
          key: [x, y].join(','),
          ghost: this.ghostCellMap.get([x, y].join(',')) || null,
          class: {
            'border-[--hoverBorderColor]': this.getHighlightedCells.some(cell => cell.x === x && cell.y === y)
              || this.remoteHoverCells.some(cell => cell.x === x && cell.y === y),
            'border-dashed': this.ghostMode && !this.isReadOnly,
            'opacity-30': (searchText && !(pokemon?.name ?? '').toLowerCase().includes(searchText.toLowerCase()))
              || (this.selectedHistoryId !== null && !this.historyCheck(x, y)),
          },
          style: {
            '--backgroundColor': this.figureBgColor(x, y),
          },
        }))
      );
    },

    // every piece type, for the ghost picker
    // the single block is left out: ghost mode already uses it when not playing with tetris pieces
    ghostPalette() {
      if (this.selectionType !== 'tetris') return [];
      return Object.keys(this.pieceDef || {})
        .filter(type => type !== '.')
        .map(type => ({ type }));
    },

    // the piece under the cursor: a picked ghost piece while ghosting, otherwise the normal selection
    activePiece() {
      if (this.ghostMode && this.selectionType === 'tetris' && this.ghostSelection !== null && this.ghostPalette[this.ghostSelection]) {
        return this.ghostPalette[this.ghostSelection];
      }
      return this.selectedPiece;
    },

    getHighlightedCells() {
      if (this.isReadOnly) return [];
      return this.getTetriminoCoords(this.activePiece.type, this.rotation, this.hoverCell.x, this.hoverCell.y);
    },

    selectedCells2Html() {
      if (!this.selectedCells || this.selectedCells.length === 0) {
        return '';
      }

      return this.selectedCells.map(cell => `[${cell.x}, ${cell.y}]`).join(',');
    },

    perRowKeys() {
      let keys = [];

      for (let i = 0; i < this.perRow; i++) {
        keys.push(i);
      }

      return keys;
    },

    percentByColors() {
      if (Object.values(this.players).length === 0) {
        return null;
      }

      let colors = {};
      Object.values(this.players).forEach(player => {
        if (!(player.color in colors)) {
          colors[player.color] = 0;
        }

        let userSelected = this.selectedCells
          .filter(cell => cell.username.toLowerCase() === player.username.toLowerCase())
          .length;
        colors[player.color] += userSelected;
      });

      Object.keys(colors).forEach(color => {
        colors[color] = (colors[color] / this.selectedPokedexLength) * 100;
      });

      return colors;
    },

    historyItemClass() {
      if (this.selectedHistoryId === null) {
        return [];
      }

      let item = this.history[this.selectedHistoryId];
      if (!item) {
        return [];
      }

      return this.getTetriminoCoords(item.type, item.rotation, item.x, item.y, true);
    },
  }
}
</script>