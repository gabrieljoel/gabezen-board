// The filter bar's rule (static/board.js, static/tools.js), in a module of its own so Node can test it (test/filter.test.mjs).

/** Case and accents don't matter: "Señal" and "senal" are the same word. */
export const fold = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** The search box's words. */
export const words = (query) => fold(query).split(/\s+/).filter(Boolean);

/**
 * A card (or a tool, static/tools.js) shows when it wears one of the chosen labels and is one of the chosen kinds
 * (anything, when none is chosen) and holds every searched word.
 */
export const shows = ({ search = '', label, kind }, { words: wanted = [], labels = [], kinds = [] }) =>
  (!labels.length || labels.includes(label)) && (!kinds.length || kinds.includes(kind)) && wanted.every((w) => fold(search).includes(w));
