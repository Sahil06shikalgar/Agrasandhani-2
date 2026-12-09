/**
 * Infinite workspace canvas geometry.
 *
 * The stage is a large square (12,000 x 12,000 stage units) with the
 * original (0,0) origin migrated to the centre, so cards can be placed in
 * every direction from the starting view — effectively unbounded for
 * note-making, while keeping the proven scroll/pan viewport model.
 */
export const CANVAS_SIZE = 12000;
export const CANVAS_CENTER = CANVAS_SIZE / 2;
