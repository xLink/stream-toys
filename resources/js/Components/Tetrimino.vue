<template>
  <div 
    class="flex flex-row rounded-md border-2 cursor-pointer"
    :class="{
      // only set when inactive: border-transparent sorts after some colours in the built css and would win
      'border-transparent': !active,
      'p-2 gap-[0.2rem]': !small,
      'p-1 gap-[0.1rem]': small,
      'border-yellow-500': active && !ghost,
      'border-fuchsia-400': active && ghost,
    }"
  >
    <div 
      v-for="(rows, x) in activePiece" 
      class="flex flex-col"
      :class="small ? 'gap-[0.1rem]' : 'gap-[0.2rem]'"
    >
      <div 
        v-for="(block, y) in rows"
        class="w-[--size] h-[--size] rounded-sm border-2 border-[--borderColor] bg-[--backgroundColor] transition-all ease-in-out"
        :class="{ 'p-1': !small }"
        :style="blockStyle(block)"
      />
    </div>
  </div>
</template>

<script>
export default {
  name: 'Tetrimino',

  props: {
    type: {
      type: String,
      required: true,
      validate: function(value) {
        return Object.keys(this.pieceDef).includes(value);
      },
    },
    rotation: {
      type: Number,
      required: true,
      validate: function(value) {
        return [0, 1, 2, 3].includes(value);
      },
    },
    active: {
      type: Boolean,
      default: false,
    },
    pieceDef: {
      type: Object,
      required: true,
    },
    colors: {
      type: Object,
      required: true,
    },
    // compact rendering, used by the ghost piece picker
    small: {
      type: Boolean,
      default: false,
    },
    // draw filled blocks as outlines, matching how ghosts look on the board
    ghost: {
      type: Boolean,
      default: false,
    },
  },

  methods: {
    blockStyle(block) {
      const filled = block === 1;
      return {
        '--size': this.small ? '10px' : '20px',
        '--backgroundColor': filled && !this.ghost ? this.blockColor : 'rgba(0,0,0,0.4)',
        '--borderColor': filled && this.ghost ? this.blockColor : 'transparent',
      };
    },
  },

  computed: {
    blockColor() {
      if (!this.type) { return '#000000'; }
      if (!this.pieceDef || !this.pieceDef[this.type]) {
        return '#000000';
      }

      if (this.type === '.') {
        return this.colors.singleSelect;
      }

      return this.pieceDef[this.type].color;
    },

    activePiece() {
      if (!this.type || !this.pieceDef || !this.pieceDef[this.type]) {
        return this.activePiece;
      }
      return this.pieceDef[this.type].blocks[this.rotation];
    },
  },
};
</script>