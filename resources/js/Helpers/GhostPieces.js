// Ghost pieces are planned placements: an outline of a tetrimino drawn on the
// board that doesn't catch anything or touch tracked cells. A ghost is stored as
// { type, rotation, x, y } and its cells are resolved through the store's
// getTetriminoCoords getter (passed in as `getCells`).

const cellKey = (cell) => `${cell.x},${cell.y}`;

const sameFootprint = (a, b) => {
  if (a.length !== b.length) return false;
  const keys = new Set(a.map(cellKey));
  return b.every(cell => keys.has(cellKey(cell)));
};

export const normalizeGhost = (ghost) => ({
  type: ghost.type ?? '.',
  rotation: parseInt(ghost.rotation) || 0,
  x: parseInt(ghost.x),
  y: parseInt(ghost.y),
});

// Place a ghost. Any existing ghost it overlaps is removed; if the new ghost
// lands exactly on an existing one, that ghost is removed and nothing is added
// (placing the same ghost twice toggles it off).
export const placeGhost = (ghosts, newGhost, newCells, getCells) => {
  const newKeys = new Set(newCells.map(cellKey));
  let toggledOff = false;

  const kept = ghosts.filter(ghost => {
    const cells = getCells(ghost);
    if (!cells.some(cell => newKeys.has(cellKey(cell)))) {
      return true;
    }
    if (sameFootprint(cells, newCells)) {
      toggledOff = true;
    }
    return false;
  });

  if (!toggledOff) {
    kept.push(normalizeGhost(newGhost));
  }
  return kept;
};

// Remove every ghost that covers the given cell.
export const removeGhostsAt = (ghosts, x, y, getCells) => {
  return ghosts.filter(ghost => !getCells(ghost).some(cell => cell.x === x && cell.y === y));
};

// Remove every ghost that intersects any of the given cells.
export const pruneGhosts = (ghosts, cells, getCells) => {
  if (!ghosts.length || !cells.length) return ghosts;
  const occupied = new Set(cells.map(cellKey));
  return ghosts.filter(ghost => !getCells(ghost).some(cell => occupied.has(cellKey(cell))));
};

// Map "x,y" -> overlay style for every ghost cell. Borders are only drawn on
// the sides facing away from the rest of the same ghost, so each ghost reads
// as a single piece-shaped outline rather than a set of boxes.
export const buildGhostCellMap = (ghosts, getCells, getColor) => {
  const map = new Map();
  const width = '3px';
  const radius = '0.25rem';

  ghosts.forEach(ghost => {
    const cells = getCells(ghost);
    const keys = new Set(cells.map(cellKey));
    const color = getColor(ghost);

    cells.forEach(({ x, y }) => {
      const top = !keys.has(`${x},${y - 1}`);
      const bottom = !keys.has(`${x},${y + 1}`);
      const left = !keys.has(`${x - 1},${y}`);
      const right = !keys.has(`${x + 1},${y}`);

      map.set(`${x},${y}`, {
        borderColor: color,
        borderStyle: 'solid',
        borderTopWidth: top ? width : 0,
        borderBottomWidth: bottom ? width : 0,
        borderLeftWidth: left ? width : 0,
        borderRightWidth: right ? width : 0,
        borderTopLeftRadius: top && left ? radius : 0,
        borderTopRightRadius: top && right ? radius : 0,
        borderBottomLeftRadius: bottom && left ? radius : 0,
        borderBottomRightRadius: bottom && right ? radius : 0,
      });
    });
  });

  return map;
};
