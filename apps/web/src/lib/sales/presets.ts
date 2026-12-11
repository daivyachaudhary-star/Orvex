/**
 * Common café items offered as one-tap chips when building the menu. Names are stored in the
 * language the owner picked them in; the owner can rename them. Drinks are made to order
 * (no leftovers); food is prepared ahead.
 */
export const MENU_PRESETS = [
  { key: "latte", category: "drink", madeAhead: false },
  { key: "cappuccino", category: "drink", madeAhead: false },
  { key: "blackCoffee", category: "drink", madeAhead: false },
  { key: "tea", category: "drink", madeAhead: false },
  { key: "croissant", category: "food", madeAhead: true },
  { key: "cinnamonBun", category: "food", madeAhead: true },
  { key: "sandwich", category: "food", madeAhead: true },
  { key: "soup", category: "food", madeAhead: true },
  { key: "cake", category: "food", madeAhead: true },
  { key: "salad", category: "food", madeAhead: true },
] as const;

export type MenuPresetKey = (typeof MENU_PRESETS)[number]["key"];
