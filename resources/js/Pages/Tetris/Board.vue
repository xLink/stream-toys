<template> 
  <div class="flex flex-col border border-white" :class="{ 'flex-1 min-h-0 h-full': boardPopout }">
    <div class="flex w-full bg-slate-800 p-2 gap-2 items-center">
      <div 
        v-if="selectionType === 'tetris'"
        class="flex flex-col gap-1" 
      >
        <div class="flex flex-row gap-2">
          <Tetrimino
            v-for="(piece, index) in pieceGeneration"
            :key="index"
            :type="piece.type"
            :rotation="rotation === null ? piece.rotation : rotation"
            :active="ghostSelection === null && pieceSelection === index"
            :pieceDef="pieceDef"
            :colors="colors"
            @click="selectNormalPiece(index)"
          />
        </div>
        <div v-if="showGhostPicker" class="flex flex-row gap-1 items-center" data-testid="ghost-picker">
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
            small
            ghost
            @click="selectGhostPiece(index)"
          />
        </div>
      </div>

      <!-- popped out there's no room below the board, so search sits top right in the toolbar -->
      <div v-if="boardPopout" class="search ml-auto w-60 self-start">
        <input
          id="searchInput"
          v-model="searchText"
          placeholder="Search Pokémon..."
          class="w-full text-white p-2 rounded bg-slate-900 border-white ring-transparent focus:ring-0 focus:ring-offset-0"
          data-testid="popout-search"
          @click="() => { search = true; }"
          @keyup.enter="() => { searchText = ''; }"
          @blur="() => { search = false; searchText = ''; }"
        />
      </div>

      <div class="flex flex-row text-3xl" :class="boardPopout ? 'self-start' : 'ml-auto'">
        <GhostIcon
          v-if="selectionType === 'tetris'"
          :title="(showGhostPicker ? 'Hide' : 'Show') + ' Ghost Pieces' + (ghostMode ? ' (Ghost Mode: On)' : '')"
          class="cursor-pointer"
          :class="{ 'opacity-50': !showGhostPicker, 'text-fuchsia-400': ghostMode }"
          data-testid="ghost-picker-toggle"
          @click="toggleGhostPicker"
        />
        <RotateIcon title="Rotate Tetriminos" class="cursor-pointer" @click="$store.dispatch('tetris2/rotateTetrimino')" />
        <component :is="saveIcon" 
          :title="`Last Saved: ${lastSaved}`" 
          class="cursor-pointer text-green-500" 
          @click="$store.dispatch('tetris2/saveBoard')" 
        />
        <DeleteIcon title="Clear Board" class="cursor-pointer text-red-500" @click="clearBoard" /> 
        <span v-if="boardPopout" title="Close Popup" class="cursor-pointer text-yellow-400" data-testid="popout-toggle" @click="$emit('toggle-popout')"><CompressIcon /></span>
        <span v-else title="Pop Out Board" class="cursor-pointer text-yellow-400" data-testid="popout-toggle" @click="$emit('toggle-popout')"><ExpandIcon /></span>
      </div>

    </div>

    <div class="flex flex-row overflow-auto scrollbar-thin"
      :class="{ 'flex-1 min-h-0': boardPopout }"
      :style="{
        '--calcHeight': 'calc((var(--cellSize) * (var(--rows) + 0.6)) + var(--cellSpacing) + (var(--extraPadding) * 3) + 2rem)',
        '--rows': Math.ceil(selectedPokedexLength / perRow),
        '--cellSize': cellSize + 'px',
        '--extraPadding': (cellSpacing / 4) + 'rem',
        '--cellSpacing': 'calc(var(--extraPadding) * var(--rows))',
      }"
    >
      <div 
        id="pokeboard" 
        class="flex flex-col w-full p-2 overflow-auto scrollbar-thin"
        :class="boardPopout ? 'max-h-full' : 'max-h-[--calcHeight]'"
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
                :style="{'--backgroundColor': colors.singleSelect}"
              ></span>
              {{ selectedCells.length }} Caught
            </div>
            <div class="flex gap-1 items-center justify-center">
              <span
                class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor]"
                :style="{'--backgroundColor': colors.background}"
              ></span>
              {{ selectedPokedexLength - selectedCells.length - trackedCells.length }} Unknown
            </div>
            <div class="flex gap-1 items-center justify-center">
              <span
                class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor] items-center justify-center"
                :style="{'--backgroundColor': colors.background}"
              >%</span>
              {{ ((selectedCells.length / selectedPokedexLength) * 100).toFixed(0) }}% Complete
            </div>
          </div>
          <div class="flex ml-auto">
            ({{ hoverCell.x.toString().padStart(2, '0') }}, {{ hoverCell.y.toString().padStart(2, '0') }})
          </div>
        </div>

        <div
          class="flex flex-col gap-[--extraPadding]"
          @contextmenu.prevent="() => {}"
          :style="{
            '--width': this.cellSize + 'px',
            '--height': this.cellSize + 'px',
            '--borderColor': 'transparent',
            '--hoverBorderColor': this.colors.hoverBorder,
            '--halfCellSize': (this.cellSize / 2) + 'px',
          }"
        >
          <div v-if="parseInt(showGridCoords) === 1" class="flex flex-row gap-[--extraPadding]">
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
            <div v-if="parseInt(showGridCoords) === 1" class="flex justify-center items-center min-w-[--halfCellSize]">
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
                @mouseover="$store.dispatch('tetris2/setHoverCell', { x: parseInt(x), y: parseInt(y) })"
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
                :style="{'--backgroundColor': colors.singleSelect}"
              ></span>
              {{ selectedCells.length }} Caught
            </div>
            <div class="flex gap-1 items-center justify-center">
              <span
                class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor]"
                :style="{'--backgroundColor': colors.background}"
              ></span>
              {{ selectedPokedexLength - selectedCells.length - trackedCells.length }} Unknown
            </div>
            <div class="flex gap-1 items-center justify-center">
              <span
                class="flex rounded !w-[--width] h-[--height] bg-[--backgroundColor] border border-[--borderColor] items-center justify-center"
                :style="{'--backgroundColor': colors.background}"
              >%</span>
              {{ ((selectedCells.length / selectedPokedexLength) * 100).toFixed(0) }}% Complete
            </div>
          </div>
          <div class="flex ml-auto">
            ({{ hoverCell.x.toString().padStart(2, '0') }}, {{ hoverCell.y.toString().padStart(2, '0') }})
          </div>
        </div>

      </div>

      <div 
        v-if="!boardPopout"
        ref="history"
        class="flex flex-col grow-0 w-2/12 p-2 bg-slate-800 text-white overflow-auto scrollbar-thin max-h-[--calcHeight] transition-all duration-200 ease-in-out"
        :class="{
          '!w-0': showHistory === '0',
        }"
        @mouseleave="() => { selectedHistoryId = null; }"
      >
        <div class="flex flex-col">
          <p>Seed: {{ seed +':'+ step }}</p>
          <p>History:</p>
        </div>
        <ul>
          <li 
            v-for="(item, index) in getReverseHistory" 
            :key="index"
            class="flex flex-row p-1 rounded-md cursor-pointer hover:bg-blue-800 w-full"
            :class="{
              'bg-blue-500': selectedHistoryId === getReverseHistory.length - (index+1)
            }"
            :data-index="getReverseHistory.length - (index+1)"
            @mouseover="toggleHistorySelect(parseInt(getReverseHistory.length - (index+1)))"
          >
            <div @mouseover="toggleHistorySelect(parseInt(getReverseHistory.length - (index+1)))">
              {{ (getReverseHistory.length - index).toString().padStart(2, '0') }}: 
              <strong class="inline-block w-8">{{ item.type.toUpperCase() }}({{ item.rotation }})</strong> 
              : {{ item.x.toString().padStart(2, '0') }}, {{ item.y.toString().padStart(2, '0') }} 
            </div>
          </li>
        </ul>
      </div>
    </div>
  </div>

  <div v-if="!boardPopout" class="search absolute top-[3.5rem] w-60">
    <input
      id="searchInput"
      v-model="searchText"
      placeholder="Search Pokémon..."
      class="w-full mb-2 text-white p-2 rounded-t bg-slate-800 border-white border-b-transparent ring-transparent focus:ring-0 focus:ring-offset-0 "
      @click="() => { search = true; }"
      @keyup.enter="() => { searchText = ''; }"
      @blur="() => { search = false; searchText = ''; }"
    />
  </div>

  <div v-if="!boardPopout" class="search absolute top-[3.5rem] right-[1rem]">
    <div class="flex text-white p-2 rounded-t bg-slate-800 border border-white border-b-transparent">
      v{{ catchEmAllVersion }}
    </div>
  </div>

  <div v-if="!boardPopout" class="flex flex-col ml-auto opacity-30">
    <h3>Key Binds: </h3>
    <ul class="flex flex-col gap-1">
      <li>Left Click: Select</li>
      <li>Right Click: Track</li>
      <li v-if="selectionType === 'tetris'">R: Rotate</li>
      <li v-if="selectionType === 'tetris'">F: Flip</li>
      <li v-if="selectionType === 'tetris'">1-9: Select Tetrimino</li>
      <li>G: Toggle Ghost Mode</li>
      <li v-if="selectionType === 'tetris'">Shift + 1-9: Select Ghost Piece</li>
      <li>Shift + Left Click: Place / Remove Ghost</li>
      <li>Ctrl + Z: Undo</li>
      <li>Ctrl + F: Search</li>
    </ul>
  </div>
</template>

<script>
import { mapGetters } from 'vuex';
import { mapFields } from 'vuex-map-fields';
import { buildGhostCellMap } from '@/Helpers/GhostPieces';

export default {
  name: 'Board',

  props: {
    pokedexData: {
      type: Object,
      required: true,
    },
    boardPopout: {
      type: Boolean,
      default: false,
    },
    inputDisabled: {
      type: Boolean,
      default: false,
    },
    lastSeenPokemon: {
      type: String,
      default: '',
    },
    apSeen: {
      type: Array,
      default: () => [],
    },
    apCaught: {
      type: Array,
      default: () => [],
    },
  },

  emits: ['toggle-popout'],

  data() {
    return {
      search: false,
      searchText: '',
      selectedHistoryId: null,
      saveIcon: 'SaveIcon',
      ghostMode: false,
      // index into ghostPalette; null means ghosts use the normal selected piece
      ghostSelection: null,
      // whether the ghost piece picker row is shown (toolbar ghost icon), remembered in localStorage
      showGhostPicker: true,
    }
  },

  created() {
    this.showGhostPicker = localStorage.getItem('tetris_showGhostPicker') !== 'false';
    window.addEventListener('keydown', this.handleKeydown);

    if (this.seed === null) {
      this.$store.dispatch('tetris2/setSeed', Math.floor(Math.random() * 1000000));
      this.$store.dispatch('tetris2/setRNG');
      this.$store.dispatch('tetris2/regeneratePieces');
    }
  },

  destroyed() {
    window.removeEventListener('keydown', this.handleKeydown);
  },

  methods: {
    handleKeydown(e) {
      if (!e.key || this.inputDisabled) {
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
          document.getElementById('searchInput')?.blur();
        }
        if (e.ctrlKey && key === 'f') {
          e.preventDefault();
          document.getElementById('searchInput')?.focus();
        }
        return;
      }

      e.preventDefault();
      
      // detect ctrl + f for search
      if (e.ctrlKey && key === 'f') {
        this.search = true;
        setTimeout(() => {
          document.getElementById('searchInput')?.focus();
        }, 100);
        return;
      }   

      // detect ctrl + z for undo
      if (e.ctrlKey && key === 'z') {
        this.$store.dispatch('tetris2/undoLastAction');
        return;
      }

      if (key === 'g') {
        this.setGhostMode(!this.ghostMode);
        return;
      }

      if (this.selectionType === 'tetris' && key === 'r') {
        this.$store.dispatch('tetris2/rotateTetrimino');
        return;
      }

      if (this.selectionType === 'tetris' && key === 'f') {
        this.$store.dispatch('tetris2/flipTetrimino');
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
      if (!this.ghostPalette[index]) return;
      this.ghostSelection = index;
      this.ghostMode = true;
    },

    selectNormalPiece(index) {
      if (!this.pieceGeneration[index]) return;
      this.$store.dispatch('tetris2/setPieceSelection', index);
      this.setGhostMode(false);
    },

    clearBoard() {
      if (!confirm('Are you sure you want to clear the board?')) {
        return;
      }

      this.$store.dispatch('tetris2/clearBoard');
    },

    selectCell(x, y, event = null) {
      if (this.ghostMode || event?.shiftKey) {
        this.placeGhost(x, y);
        return;
      }

      let lastHistoryAction = this.getReverseHistory[0];
      if (lastHistoryAction && lastHistoryAction.x === x && lastHistoryAction.y === y) {
        // if the last action is the same cell, we can just remove it
        this.$store.dispatch('tetris2/undoLastAction');
        return;
      }

      if (this.getHighlightedCells.length === 0) {
        return;
      }


      let cell = {
        type: this.selectionType === 'tetris' ? this.pieceGeneration[this.pieceSelection].type : '.',
        rotation: this.rotation,
        x: parseInt(x),
        y: parseInt(y),
      };
      this.$store.dispatch('tetris2/increaseStep');
      this.$store.dispatch('tetris2/addSelectedCell', cell);    
      
      this.$store.dispatch('tetris2/addHistory', cell);
      this.$store.dispatch('tetris2/regeneratePieces');
      this.$store.dispatch('tetris2/rotateTetrimino', parseInt(0));
      this.$store.dispatch('tetris2/saveBoard');
    },

    placeGhost(x, y) {
      if (this.getHighlightedCells.length === 0) {
        // the piece doesn't fit here, but clicking a ghost still clears it
        this.$store.dispatch('tetris2/removeGhostPiecesAt', { x: parseInt(x), y: parseInt(y) });
      } else {
        this.$store.dispatch('tetris2/placeGhostPiece', {
          type: this.selectionType === 'tetris' ? this.activePiece.type : '.',
          rotation: this.rotation,
          x: parseInt(x),
          y: parseInt(y),
        });
      }
      this.$store.dispatch('tetris2/saveBoard');
    },

    ghostColor(ghost) {
      if (parseInt(this.useTetrisColors) === 1 && ghost.type !== '.' && this.pieceDef[ghost.type]?.color) {
        return this.pieceDef[ghost.type].color;
      }
      return this.colors.singleSelect;
    },

    trackCell(x, y) {
      this.$store.dispatch('tetris2/toggleTrackCell', { x: parseInt(x), y: parseInt(y) });
      this.$store.dispatch('tetris2/saveBoard');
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
      if ((this.colorBlanks === true || this.colorBlanks === 1) && this.board?.[y]?.[x] === null) {
        return this.colors.singleSelect;
      }

      // default background color
      return this.colors.background;
    },

    toggleHistorySelect(index) {
      if (this.selectedHistoryId === index) {
        this.selectedHistoryId = null;
      } else {
        this.selectedHistoryId = index;
      }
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
    }
  },

  computed: {
    ...mapGetters('tetris2', [
      'isCellSelected',
      'isCellTracked',
      'isCellHovered',
      'getSelectedCellColor',
      'sortPokedex',
      'getTetriminoCoords',
      'selectedPiece',
      'getReverseHistory',
      'getGhostCells',
    ]),
    ...mapFields('app', [
      'catchEmAllVersion',
    ]),
    ...mapFields('tetris2', [
      'step',
      'seed',
      'lastSaved',
      'rng',
      'pieceDef',
      'pokedex',
      'selectedPokedexLength',
      'board',
      'perRow',
      'sort',
      'cellSize',
      'cellSpacing',
      'history',
      'hoverCell',
      'showHistory',
      'showGridCoords',
      'boardStatsPosition',
      'colorBlanks',

      'colors',
      'pieceGeneration',
      'pieceSelection',
      'rotation',
      'apHideUnseen',
      'selectionType',

      'selectedCells',
      'trackedCells',
      'ghostPieces',
      'useTetrisColors',
    ]),

    ghostCellMap() {
      return buildGhostCellMap(this.ghostPieces, this.getGhostCells, this.ghostColor);
    },

    apSeenSet() {
      return new Set(this.apSeen.map(p => p.toLowerCase()));
    },

    apCaughtSet() {
      return new Set(this.apCaught.map(p => p.toLowerCase()));
    },

    renderCells() {
      this.$store.dispatch('tetris2/generateBoard', this.pokedexData);

      return this.board?.map((row, y) =>
        row.map((cell, x) => {
          const pokemon = cell || {};
          const name = pokemon.name || '';
          const hideUnseen = parseInt(this.apHideUnseen) === 1
            && name
            && !this.apSeenSet.has(name.toLowerCase());
          return {
            ...pokemon,
            image: hideUnseen ? undefined : pokemon.image,
            key: [x, y].join(','),
            ghost: this.ghostCellMap.get([x, y].join(',')) || null,
            class: {
              'border-[--hoverBorderColor]': this.getHighlightedCells.some(cell => cell.x === x && cell.y === y),
              'border-dashed': this.ghostMode,
              'opacity-30': (this.search && !name.toLowerCase().includes(this.searchText.toLowerCase()))
                || (this.selectedHistoryId !== null && !this.historyCheck(x, y)),
              'ring-2 ring-yellow-400 ring-offset-1 ring-offset-transparent': this.lastSeenPokemon && name.toLowerCase() === this.lastSeenPokemon.toLowerCase(),
              'border-2 border-green-400': name && this.apCaughtSet.has(name.toLowerCase()) && !this.selectedCells.some(c => c.x === x && c.y === y),
            },
            style: {
              '--backgroundColor': this.figureBgColor(x, y),
            },
          };
        })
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
      return this.getTetriminoCoords(this.activePiece.type, this.rotation, this.hoverCell.x, this.hoverCell.y);
    },

    selectedCells2Html() {
      if (!this.selectedCells || this.selectedCells.length === 0) {
        return '';
      }

      return this.selectedCells.map(cell => `[${cell.x}, ${cell.y}]`).join(',');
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

    perRowKeys() {
      let keys = [];

      for (let i = 0; i < this.perRow; i++) {
        keys.push(i);
      }

      return keys;
    },
  },

  watch: {
    // a picked ghost tetrimino means nothing once we're off tetris pieces
    selectionType(val) {
      if (val !== 'tetris') {
        this.ghostSelection = null;
      }
    },

    lastSaved(newVal) {
      this.saveIcon = 'CheckIcon';
      setTimeout(() => {
        this.saveIcon = 'SaveIcon';
      }, 500);
    },

    '$store.state.tetris2.shuffleBlanks'() {
      this.$store.dispatch('tetris2/generateBoard', this.pokedexData);
    },

    '$store.state.tetris2.blankRows'() {
      this.$store.dispatch('tetris2/generateBoard', this.pokedexData);
    },

    '$store.state.tetris2.sort'() {
      this.$store.dispatch('tetris2/generateBoard', this.pokedexData);
    },
  },
};
</script>