import { buildIndex, tokenize, withinEdits } from "./search-ranking";

const catalogue = [
  { _id: 1, name: "Hisense 50-inch QLED Smart TV", category: "Electronics" },
  { _id: 2, name: "Hisense 177L Single Door Refrigerator + Water Dispenser" },
  { _id: 3, name: "Hisense Soundbar with Subwoofer 540W 5.1CH" },
  { _id: 4, name: "LG 43 inch Smart Television" },
  { _id: 5, name: "Silver Crest 15L Extra Large Capacity Air Fryer & Oven" },
  { _id: 6, name: "MeWe 12L Dual Basket Digital Air Fryer" },
  { _id: 7, name: "Men\u2019s Long Zipper Wallet" },
  { _id: 8, name: "AILIPU SOUND BAR HOMETHEARTER SYSTEM" },
  { _id: 9, name: "Cooling unit", subCategory: "Refrigerators" },
];
const search = buildIndex(catalogue);
const top = (query: string) => search(query).ids[0];

describe("product search ranking", () => {
  it("puts the exact product first for its full name", () => {
    for (const product of catalogue.slice(0, 8)) {
      expect(top(product.name)).toBe(product._id);
    }
  });

  it("ignores word order and understands other words for the same thing", () => {
    expect(top("Hisense TV")).toBe(1);
    expect(top("hisense fridge")).toBe(2);
    expect(top("air fryer silver crest")).toBe(5);
    expect(top("Hisense 50 inch smart television")).toBe(1);
    expect(top("mens wallets")).toBe(7);
  });

  it("forgives typos and joined or split words", () => {
    expect(search("Hisence").ids.sort()).toEqual([1, 2, 3]);
    expect(search("soundbar").ids).toEqual(expect.arrayContaining([3, 8]));
    expect(search("frigde").strongIds).toContain(2);
  });

  it("shows related products after the close ones", () => {
    const { ids, strongIds } = search("hisense fridge");
    expect(strongIds).toEqual([2]);
    expect(ids).toEqual(expect.arrayContaining([1, 3, 9]));
  });

  it("returns nothing for something unrelated", () => {
    expect(search("bicycle").ids).toEqual([]);
    expect(search("   ").ids).toEqual([]);
  });

  it("reads units and typos consistently", () => {
    expect(tokenize("50inch Men's TVs")).toEqual(["50", "inch", "men", "tvs"]);
    expect(withinEdits("frigde", "fridge", 1)).toBe(true);
    expect(withinEdits("cat", "dog", 1)).toBe(false);
  });
});
