// Relevance ranking for product search. Pure functions, no database.

export interface SearchableProduct {
  _id: number;
  name: string;
  brand?: string;
  category?: string;
  subCategory?: string;
  barCode?: string;
}

export interface SearchResult {
  /** Everything worth showing, best first. */
  ids: number[];
  /** Only the close matches: used when sorting by price or date, or for boosts. */
  strongIds: number[];
}

const STOP_WORDS = new Set(["a", "an", "and", "for", "in", "of", "on", "or", "plus", "the", "to", "with"]);

// Words shoppers use for the same thing. Written singular.
const SYNONYMS = [
  ["tv", "television"],
  ["fridge", "refrigerator"],
  ["phone", "smartphone", "mobile"],
  ["gen", "generator"],
  ["ac", "airconditioner"],
  ["earphone", "earpiece", "earbud", "headset", "headphone"],
  ["laptop", "notebook"],
  ["speaker", "loudspeaker"],
  ["sneaker", "shoe"],
];

const UNITS = "inch|inches|kg|kw|kwh|kva|hp|gb|tb|mah|w|l|ml|cm|mm|ch";
const NUMBER_WITH_UNIT = new RegExp(`(\\d)(${UNITS})\\b`, "g");

const stem = (word: string) => {
  if (word.length <= 3 || /\d/.test(word)) return word;
  if (word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|ss|x)es$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
};

export function tokenize(text: string): string[] {
  return String(text ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'\u2019]/g, "")
    .toLowerCase()
    .replace(NUMBER_WITH_UNIT, "$1 $2")
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !STOP_WORDS.has(word))
    .map(stem);
}

/** True when one can be turned into the other with at most `max` typos. */
export function withinEdits(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let older: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      // Two neighbouring letters swapped counts as one typo.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        current[j] = Math.min(current[j], older[j - 2] + 1);
      }
    }
    if (Math.min(...current) > max) return false;
    older = previous;
    previous = current;
  }
  return previous[b.length] <= max;
}

const MAX_RESULTS = 1000;

export function buildIndex(products: SearchableProduct[]) {
  // word -> product position -> how much that word says about the product
  const postings = new Map<string, Map<number, number>>();
  const names: string[] = [];
  const add = (word: string, doc: number, weight: number) => {
    let docs = postings.get(word);
    if (!docs) postings.set(word, (docs = new Map()));
    docs.set(doc, Math.max(weight, docs.get(doc) ?? 0));
  };

  products.forEach((product, doc) => {
    const name = tokenize(product.name);
    names.push(` ${name.join(" ")} `);
    const fields: [string[], number][] = [
      [name, 1],
      [tokenize(product.brand), 0.9],
      [tokenize(product.subCategory), 0.6],
      [tokenize(product.category), 0.5],
    ];
    for (const [words, weight] of fields) {
      words.forEach((word, i) => {
        add(word, doc, weight);
        // "sound bar" is also findable as "soundbar".
        if (i > 0) add(words[i - 1] + word, doc, weight * 0.9);
      });
    }
    if (product.barCode) add(product.barCode.toLowerCase(), doc, 1);
  });
  const vocabulary = [...postings.keys()];

  /** Products matching one word of the search, with how good the match is. */
  const matchWord = (word: string) => {
    const matches = new Map<number, number>();
    const use = (term: string, quality: number) =>
      postings.get(term)?.forEach((weight, doc) => {
        matches.set(doc, Math.max(quality * weight, matches.get(doc) ?? 0));
      });

    const useWithSynonyms = (term: string, quality: number) => {
      use(term, quality);
      SYNONYMS.filter((group) => group.includes(term)).forEach((group) =>
        group.forEach((other) => use(other, quality * 0.9)),
      );
    };

    useWithSynonyms(word, 1);
    const isNumber = /^\d+$/.test(word);
    if (word.length >= 3 && !isNumber) {
      vocabulary.filter((term) => term.startsWith(word)).forEach((term) => use(term, 0.75));
    }
    // Look for typos only when nothing matched as typed.
    if (!matches.size && word.length >= 4 && !isNumber) {
      const edits = word.length >= 8 ? 2 : 1;
      [...vocabulary, ...SYNONYMS.flat()]
        .filter((term) => withinEdits(word, term, edits))
        .forEach((term) => useWithSynonyms(term, 0.7));
    }
    return matches;
  };

  return function search(query: string): SearchResult {
    const words = [...new Set(tokenize(query))];
    const matched = words.map(matchWord);
    // "sound bar" typed, "soundbar" listed.
    words.slice(1).forEach((word, i) => {
      postings.get(words[i] + word)?.forEach((weight, doc) => {
        for (const map of [matched[i], matched[i + 1]]) {
          map.set(doc, Math.max(0.9 * weight, map.get(doc) ?? 0));
        }
      });
    });

    // Rare words (a brand, a model number) say more than common ones.
    const importance = matched.map((map) => (map.size ? Math.log(1 + products.length / map.size) : 0));
    const total = importance.reduce((sum, value) => sum + value, 0);
    if (!total) return { ids: [], strongIds: [] };

    const coverage = new Map<number, number>();
    matched.forEach((map, i) =>
      map.forEach((quality, doc) => {
        coverage.set(doc, (coverage.get(doc) ?? 0) + (quality * importance[i]) / total);
      }),
    );

    const phrase = ` ${tokenize(query).join(" ")} `;
    const ranked = [...coverage]
      .filter(([, covered]) => covered >= 0.25)
      .map(([doc, covered]) => ({
        _id: Number(products[doc]._id),
        covered,
        score: covered * 100 + (names[doc].includes(phrase) ? 20 : 0),
      }))
      .sort((a, b) => b.score - a.score || b._id - a._id)
      .slice(0, MAX_RESULTS);

    const best = Math.max(0, ...ranked.map((item) => item.covered));
    return {
      ids: ranked.map((item) => item._id),
      strongIds: ranked.filter((item) => item.covered >= best * 0.8).map((item) => item._id),
    };
  };
}
