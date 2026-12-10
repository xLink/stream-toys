<template>
  <layout>
    <div class="absolute top-4 right-4 cursor-pointer z-50 flex items-center gap-3">
      <span
        class="font-bold text-sm px-2 py-1 rounded select-none"
        :class="wsConnected ? 'bg-green-600 text-white' : 'bg-red-600 text-white'"
        :title="'WebSocket: ' + wsState"
      >
        WS
      </span>
      <OptionsIcon class="text-white" @click="toggleOptions" />
      <MenuOpenIcon v-if="showSidebar" class="text-white" @click="toggleSidebar" />
      <MenuCloseIcon v-if="!showSidebar" class="text-white" @click="toggleSidebar" />
    </div>

    <div class="flex items-center justify-center bg-slate-700 h-20 gap-x-2">
      <div class="flex flex-col">
        <h1 class="text-4xl font-bold text-center">xLinks Catch 'em all</h1>
        <h5 v-if="loadedUserInfo" class="text-lg text-center">{{ mode }} - {{ state.name }} - {{ username }}</h5>
      </div>
    </div>

    <section 
      v-if="loadedUserInfo === null || !loadedUserInfo" 
      class="flex flex-col gap-2 mt-6 items-center justify-center"
    >
      <div class="flex flex-col">
        <h2 class="text-2xl font-bold text-center">
          Welcome to Multiplayer Tetris!
        </h2>
        <p class="text-center">
          Please enter a username and select a color to join the game. Your username and color will be saved for future sessions.
        </p>
      </div>

      <div class="flex flex-col rounded-lg bg-slate-800 p-4 gap-4 mb-4">

        <TextField
          v-model="state.name"
          name="roomname"
          label="Room Name"
          :disabled="true"
          float-label
          class="w-64"
        />

        <TextField
          v-model="getOwner"
          name="createdby"
          label="Created By"
          :disabled="true"
          float-label
          class="w-64"
        />

        <a 
          v-if="$attrs.auth.user === null"
          class="flex py-2 bg-indigo-500 hover:bg-indigo-700 cursor-pointer justify-center items-center gap-1 text-2xl rounded-md" 
          :href="route('auth.discord')"
        >
          <fa icon="fa-brands fa-discord" size="sm" class="text-white" />
          Login with Discord
        </a>

        <TextField
          v-else
          v-model="username"
          name="username"
          label="Username"
          :disabled="true"
          float-label
          class="w-64"
        />

        <Btn type="success" @click="saveUserToLS()">
          Join Room
        </Btn>
      </div>
    </section>
    <section v-else class="flex flex-row w-full overflow-hidden" style="height: calc(100vh - 5rem)">
      <div class="flex flex-col h-full overflow-hidden transition-all"
        :class="{
          'w-10/12': showSidebar,
          'w-full': !showSidebar,
        }"
      >
        <MPOptions v-if="showOptions" :options-objects="optionsObjects" />
        <Teleport to="body" :disabled="!boardPopout">
          <div
            :class="boardPopout
              ? 'fixed inset-0 z-50 bg-slate-900 flex flex-col'
              : 'flex flex-col flex-1 min-h-0'"
          >
            <MPBoard
              :board-popout="boardPopout"
              :input-disabled="showOptions"
              :remote-interactions="remoteInteractions"
              @toggle-popout="boardPopout = !boardPopout"
              @hover-change="onHoverChange"
              @search-change="onSearchChange"
              @pieces-change="onPiecesChange"
            />
          </div>
        </Teleport>
      </div>
      <div v-if="showSidebar" class="relative bg-slate-700 w-2/12 overflow-y-auto">
        <MPSidebar />
      </div>
    </section>
    

  </layout>
</template>

<script>
import { mapFields } from 'vuex-map-fields';
import axios from 'axios';
import MPSidebar from '@/Pages/TetrisMP/MPSidebar.vue';
import MPBoard from '@/Pages/TetrisMP/MPBoard.vue';
import MPOptions from '@/Pages/TetrisMP/MPOptions.vue';

export default {
  name: 'MPIndex',
  components: {
    MPSidebar, MPBoard, MPOptions,
  },

  props: {
    pokedexData: {
      type: Object,
      required: true,
    },
    optionsObjects: {
      type: Object,
      required: true,
    },
    uuid: {
      type: String,
      required: true,
    },
    players: {
      type: Object,
      required: true,
    },
    state: {
      type: Object,
      required: true,
    },
    debug: {
      type: Object,
      required: false,
      default: null,
    }
  },

  data() {
    return {
      username: '',
      color: '#ff0000',
      showOptions: false,
      showSidebar: true,
      wsState: 'disconnected',
      boardPopout: false,

      onlineUsers: [],
      remoteInteractions: {},
      _syncThrottle: null,
    };
  },

  mounted() {
    if (window.Echo?.connector?.pusher) {
      const pusher = window.Echo.connector.pusher;
      this.wsState = pusher.connection?.state || 'disconnected';
      pusher.connection.bind('state_change', ({ current }) => {
        this.wsState = current;
      });
    }
  },

  beforeMount() {
    this.username = this.$attrs.auth.user?.username || '';
    this.$store.dispatch('tetrismp/setCurrentPlayer', this.username);

    this.$store.dispatch('tetrismp/setPieceDef', this.defaultTetriminos);
    this.$store.dispatch('tetrismp/setUuid', this.uuid);
    this.$store.dispatch('tetrismp/setPlayers', this.players);
    this.$store.dispatch('tetrismp/setState', this.state);
    this.$store.dispatch('tetrismp/setBoard', {
      board: Object.values(this.pokedexData),
      perRow: this.state.perRow,
    });

    this.$store.dispatch('tetrismp/regeneratePieces');


    if (this.username !== '') {
      // check this.players for username
      let userInPlayers = false;
      Object.values(this.players).forEach(player => {
        if (player.username === this.username) {
          userInPlayers = true;
        }
      });

      this.color = localStorage.getItem('color') || this.color;

      if (!userInPlayers) {
        this.$store.dispatch('tetrismp/newPlayer', {
          room: this.uuid,
          player: {
            username: this.username,
            color: this.color,
          },
        });
      }
    }

    this.showSidebar = (localStorage.getItem('showSidebar') === 'true');
    this.boardPopout = window.location.hash === '#popout';

    const lsKey = ['tetrismp', this.uuid, 'settings'].join('-');
    const savedSettings = localStorage.getItem(lsKey);
    if (savedSettings) {
      try {
        this.$store.dispatch('tetrismp/setSettings', JSON.parse(savedSettings));
      } catch (e) {}
    }

    window.addEventListener('hashchange', this.onHashChange);

    this.joinRoom();
  },

  unmounted() {
    window.removeEventListener('hashchange', this.onHashChange);
  },

  methods: {
    joinRoom() {
      let channelString = ['App', 'TetrisMP', this.uuid].join('.');
      this._echoChannel = window.Echo.join(channelString);
      this._echoChannel
        .here((users) => {
          this.onlineUsers = users;
        })
        .joining((user) => {
          this.onlineUsers.push(user);
        })
        .leaving((user) => {
          this.onlineUsers = this.onlineUsers.filter(u => u.id !== user.id);
        })
        .listen('Tetris\\UpdateBoard', (event) => {
          const oldPokedex = JSON.stringify(this.$store.state.tetrismp.settings.pokedex);
          this.$store.dispatch('tetrismp/setState', event.objRoom.state);
          this.$store.dispatch('tetrismp/setPlayers', event.objRoom.players);
          this.$store.dispatch('tetrismp/regeneratePieces');
          if (JSON.stringify(event.objRoom.state.pokedex) !== oldPokedex) {
            this.$inertia.reload({ only: ['pokedexData'] });
          }
        })
        .listen('Tetris\\ClearBoard', (event) => {
          this.$store.dispatch('tetrismp/clearBoard');
        })
        .listen('Tetris\\UpdateHistory', (event) => {
          this.$store.dispatch('tetrismp/setHistory', event.history);
        })
        .listen('Tetris\\UpdateUsers', (event) => {
          this.$store.dispatch('tetrismp/setPlayers', event.users);
        })
        .listen('Tetris\\NewCell', (event) => {
          this.$store.dispatch('tetrismp/addSelectedCell', { ...event.cell, ignoreChecks: true });
          // another player's piece landing on one of our ghosts removes it
          this.$store.dispatch('tetrismp/pruneGhostPieces');
          this.$store.dispatch('tetrismp/addHistory', event.cell);
          const currentPlayer = this.$store.state.tetrismp.currentPlayer;
          if (event.cell.username?.toLowerCase() === currentPlayer?.toLowerCase()) {
            this.$store.dispatch('tetrismp/increaseStep');
          }
          this.$store.dispatch('tetrismp/regeneratePieces');
        })
        .listen('Tetris\\UpdateTrackedCells', (event) => {
          this.$store.commit('tetrismp/updateField', { path: 'trackedCells', value: event.trackedCells });
        })
        .listenForWhisper('interaction', (data) => {
          if (data.username !== this.username) {
            this.remoteInteractions = { ...this.remoteInteractions, [data.username]: data };
          }
        })
      ;
    },

    onHoverChange(data) {
      this.broadcastInteraction({
        hoverCell: { x: data.x, y: data.y },
        highlightedCells: data.highlightedCells,
        pieceSelection: data.pieceSelection,
      });
    },

    onSearchChange(searchText) {
      this.broadcastInteraction({ searchText });
    },

    onPiecesChange(pieces) {
      this.broadcastInteraction({ pieceGeneration: pieces });
    },

    broadcastInteraction(data) {
      const payload = { username: this.username, ...data };
      if (this._echoChannel) {
        this._echoChannel.whisper('interaction', payload);
      }
      clearTimeout(this._syncThrottle);
      this._syncThrottle = setTimeout(() => {
        axios.post(`/tetris-mp/${this.uuid}/interaction-sync`, payload).catch(() => {});
      }, 150);
    },

    saveUserToLS() {
      localStorage.setItem('color', this.color);
    },

    toggleSidebar() {
      localStorage.setItem('showSidebar', !this.showSidebar);
      this.showSidebar = !this.showSidebar;
    },

    toggleOptions() {
      localStorage.setItem('showOptions', !this.showOptions);
      this.showOptions = !this.showOptions;
    },

    onHashChange() {
      this.boardPopout = window.location.hash === '#popout';
    },
  },

  watch: {
    boardPopout(val) {
      if (val) {
        history.replaceState(null, '', '#popout');
      } else {
        history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    },
    '$store.state.tetrismp.seed'() {
      this.$store.dispatch('tetrismp/setBoard', {
        board: Object.values(this.pokedexData),
        perRow: this.$store.state.tetrismp.settings.perRow,
      });
    },

    '$store.state.tetrismp.settings.perRow'(perRow) {
      this.$store.dispatch('tetrismp/setBoard', {
        board: Object.values(this.pokedexData),
        perRow,
      });
    },

    pokedexData(newData) {
      this.$store.dispatch('tetrismp/setBoard', {
        board: Object.values(newData),
        perRow: this.$store.state.tetrismp.settings.perRow,
      });
    },

    '$store.state.tetrismp.shuffleBlanks'() {
      this.$store.dispatch('tetrismp/setBoard', {
        board: Object.values(this.pokedexData),
        perRow: this.$store.state.tetrismp.settings.perRow,
      });
    },

    '$store.state.tetrismp.blankRows'() {
      this.$store.dispatch('tetrismp/setBoard', {
        board: Object.values(this.pokedexData),
        perRow: this.$store.state.tetrismp.settings.perRow,
      });
    },

    '$store.state.tetrismp.settings.sort'() {
      this.$store.dispatch('tetrismp/setBoard', {
        board: Object.values(this.pokedexData),
        perRow: this.$store.state.tetrismp.settings.perRow,
      });
    },
  },

  computed: {
    ...mapFields('app', ['defaultTetriminos']),
    ...mapFields('tetrismp', [
      'mode',
      'pieceDef',
      'pieceGeneration',
      'currentPlayer',
    ]),

    wsConnected() {
      return this.wsState === 'connected';
    },

    loadedUserInfo() {
      if (Object.values(this.$attrs.auth).length === 0 || this.$attrs.auth.user === null) {
        return false;
      }

      return true;
    },

    getOwner() {
      return Object.values(this.players)
        .find(player => player.owner === true)
        ?.username || '';
    }
  }
};
</script>