import { MC_BLOCK_RENDERS, MC_ITEM_TEXTURES, MC_BLOCK_TEXTURES } from "./minecraftAssets.generated";

export type MinecraftAssetCandidate = { src: string; kind: "render" | "texture" | "fallback" };

const WOODS = new Set(["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "bamboo", "crimson", "warped"]);
const COLORS = new Set([
  "white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray",
  "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"
]);
const METAL_BLOCKS: Record<string, string> = {
  diamond_block: "block_of_diamond",
  gold_block: "block_of_gold",
  iron_block: "block_of_iron",
  emerald_block: "block_of_emerald",
  coal_block: "block_of_coal",
  copper_block: "block_of_copper",
  lapis_block: "block_of_lapis",
  redstone_block: "block_of_redstone",
  amethyst_block: "block_of_amethyst",
  netherite_block: "block_of_netherite",
  oxidized_copper: "block_of_copper_oxidized",
  oxidized_copper_block: "block_of_copper_oxidized"
};

const BLOCK_ALIASES: Record<string, string> = {
  grass_block: "natural_grass_block",
  grass: "natural_grass_block",
  dirt: "natural_dirt",
  coarse_dirt: "natural_dirt",
  rooted_dirt: "natural_dirt",
  farmland: "natural_farmland",
  mud: "natural_mud",
  clay: "natural_clay",
  gravel: "natural_gravel",
  sand: "natural_sand",
  red_sand: "natural_sand_red",
  snow: "natural_snow",
  snow_block: "natural_snow",
  powder_snow: "natural_snow",
  mycelium: "natural_mycelium",
  podzol: "natural_podzol",
  stone: "masonry_stone",
  cobblestone: "masonry_cobblestone",
  mossy_cobblestone: "masonry_cobblestone",
  deepslate: "masonry_deepslate",
  cobbled_deepslate: "masonry_deepslate",
  andesite: "masonry_andesite",
  diorite: "masonry_diorite",
  granite: "masonry_granite",
  basalt: "masonry_basalt",
  smooth_basalt: "masonry_basalt",
  blackstone: "masonry_blackstone",
  polished_blackstone: "polished_blackstone",
  calcite: "masonry_calcite",
  obsidian: "masonry_obsidian",
  crying_obsidian: "nether_crying_obsidian",
  bedrock: "masonry_bedrock",
  sandstone: "masonry_sandstone",
  red_sandstone: "masonry_sandstone_red",
  smooth_stone: "masonry_smooth_stone",
  terracotta: "masonry_terracotta",
  tuff: "masonry_tuff",
  reinforced_deepslate: "masonry_reinforced_deepslate",
  bricks: "bricks",
  stone_bricks: "bricks_stone",
  mossy_stone_bricks: "bricks_mossy_stone",
  mud_bricks: "bricks_mud",
  nether_bricks: "bricks_nether",
  red_nether_bricks: "bricks_nether",
  quartz_bricks: "bricks_quartz",
  chiseled_quartz_block: "masonry_chiselsed_quartz_block",
  purpur_block: "end_purpur_block",
  purpur_pillar: "end_purpur_block",
  end_stone: "endstone",
  shulker_box: "end_shulker_box",
  glass: "transparent_glass",
  tinted_glass: "transparent_tinted_glass",
  slime_block: "transparent_slime_block",
  honey_block: "transparent_honey_block",
  scaffolding: "transparent_scaffolding",
  glowstone: "nether_glowstone",
  magma_block: "nether_magma",
  soul_sand: "nether_soul_sand",
  soul_soil: "nether_soul_sand",
  netherrack: "netherrack",
  shroomlight: "nether_shroomlight",
  ancient_debris: "ore_ancient_debris",
  beacon: "utility_beacon",
  barrel: "utility_barrel",
  bookshelf: "utility_bookshelf",
  chiseled_bookshelf: "utility_chiseled_bookshelf_full",
  crafting_table: "utility_crafting_table",
  furnace: "utility_furnace_off",
  blast_furnace: "utility_blast_furnace_off",
  smoker: "utility_smoker_off",
  smithing_table: "utility_smithing_table",
  fletching_table: "utility_fletcher_table",
  cartography_table: "utility_cartography_table",
  loom: "utility_loom",
  lodestone: "utility_lodestone",
  spawner: "utility_spawner",
  trial_spawner: "utility_trial_spawner_inactive",
  vault: "utility_vault",
  crafter: "technical_crafter",
  note_block: "technical_note_block",
  observer: "technical_observer",
  piston: "technical_piston",
  sticky_piston: "technical_sticky_piston",
  redstone_lamp: "technical_redstone_lamp_off",
  tnt: "technical_tnt",
  target: "technical_target",
  hay_block: "farmable_hay_block",
  melon: "farmable_melon",
  pumpkin: "farmable_pumpkin",
  carved_pumpkin: "farmable_carved_pumpkin",
  bone_block: "farmable_bone_block",
  honeycomb_block: "farmable_honeycomb",
  sculk: "farmable_sculk",
  mushroom_stem: "farmable_mushroom_stem",
  red_mushroom_block: "farmable_red_mushroom_block",
  brown_mushroom_block: "farmable_red_mushroom_block",
  ice: "ice",
  packed_ice: "ice_packed",
  blue_ice: "ice_blue",
  prismarine: "sea_prismarine",
  dark_prismarine: "sea_dark_prismarine",
  sea_lantern: "sea_lantern",
  sponge: "sea_sponge",
  wet_sponge: "sea_wet_sponge",
  command_block: "command_block",
  chain_command_block: "command_block_chain",
  repeating_command_block: "command_block_repeating",
  raw_copper_block: "raw_copper_block",
  raw_gold_block: "raw_gold_block",
  raw_iron_block: "raw_iron_block"
};

const ITEM_ALIASES: Record<string, string> = {
  enchanted_golden_apple: "golden_apple",
  tipped_arrow: "arrow",
  spectral_arrow: "arrow",
  music_disc_otherside: "music_disc_13",
  redstone: "redstone_dust",
  lapis_lazuli: "lapis_lazuli"
};

function normalize(raw: string): string {
  return raw.trim().toLowerCase().replace(/^minecraft:/, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function blockCandidates(id: string): string[] {
  const out: string[] = [];
  const add = (name: string | undefined | null) => { if (name && !out.includes(name)) out.push(name); };
  add(BLOCK_ALIASES[id]);
  add(METAL_BLOCKS[id]);
  if (id in BLOCK_ALIASES || id in METAL_BLOCKS) return out;

  if (id.startsWith("stripped_")) {
    const rest = id.slice("stripped_".length);
    if (rest.endsWith("_log") || rest.endsWith("_wood")) {
      const wood = rest.replace(/_(log|wood)$/, "");
      add(`log_${wood}`);
    }
  }
  if (id.endsWith("_planks")) add(`planks_${id.replace(/_planks$/, "")}`);
  else if (id.endsWith("_log") || id.endsWith("_wood")) {
    const wood = id.replace(/_(log|wood)$/, "");
    if (WOODS.has(wood)) add(`log_${wood}`);
  } else if (id.endsWith("_leaves")) {
    const wood = id.replace(/_leaves$/, "").replace(/^stripped_/, "");
    add(`leaves_${wood}`);
  } else if (id.endsWith("_wool")) {
    const color = id.replace(/_wool$/, "");
    if (COLORS.has(color)) add(`wool_${color}`);
  } else if (id.endsWith("_glazed_terracotta")) {
    const color = id.replace(/_glazed_terracotta$/, "");
    if (COLORS.has(color)) add(`glazed_terracotta_${color}`);
  } else if (id.endsWith("_froglight")) {
    const color = id.replace(/_froglight$/, "");
    add(`froglight_${color === "pearlescent" ? "pearlsecent" : color}`);
  } else if (id.endsWith("_bricks")) {
    const base = id.replace(/_bricks$/, "");
    if (base === "stone") add("bricks_stone");
    else if (base === "mossy_stone") add("bricks_mossy_stone");
    else if (base === "mud") add("bricks_mud");
    else if (base === "nether") add("bricks_nether");
    else if (base === "red_nether") add("bricks_nether");
    else if (base === "quartz") add("bricks_quartz");
  } else if (id.endsWith("_ore")) {
    const base = id.replace(/^deepslate_/, "").replace(/_ore$/, "");
    if (id.startsWith("nether_")) add(`nether_ore_${base.replace(/^nether_/, "")}`);
    else add(`ore_${base}`);
  } else if (id.endsWith("_block")) {
    const base = id.replace(/_block$/, "");
    if (["diamond", "gold", "iron", "emerald", "coal", "copper", "lapis", "redstone", "amethyst", "netherite"].includes(base)) add(`block_of_${base}`);
  }
  return out;
}

export function minecraftAssetCandidates(rawId: string, rawName?: string | null): MinecraftAssetCandidate[] {
  const candidates: MinecraftAssetCandidate[] = [];
  const seen = new Set<string>();
  const push = (src: string, kind: MinecraftAssetCandidate["kind"]) => {
    if (!seen.has(src)) { seen.add(src); candidates.push({ src, kind }); }
  };

  const ids = [rawId, rawName || ""].map(normalize).filter(Boolean);
  // Ícones 128x128 de public/mc/items têm prioridade (pacote de itens/blocos).
  for (const id of ids) {
    if (MC_ITEM_TEXTURES.has(id)) push(`/mc/items/${id}.png`, "render");
    const alias = ITEM_ALIASES[id];
    if (alias && MC_ITEM_TEXTURES.has(alias)) push(`/mc/items/${alias}.png`, "render");
  }
  for (const id of ids) {
    for (const block of blockCandidates(id)) {
      if (MC_ITEM_TEXTURES.has(block)) push(`/mc/items/${block}.png`, "render");
    }
  }
  for (const id of ids) {
    for (const block of blockCandidates(id)) {
      if (MC_BLOCK_RENDERS.has(block)) push(`/mc/blocks/${block}.png`, "render");
    }
  }
  for (const id of ids) {
    if (MC_BLOCK_RENDERS.has(id)) push(`/mc/blocks/${id}.png`, "render");
  }
  for (const id of ids) {
    const alias = ITEM_ALIASES[id];
    if (alias && MC_BLOCK_TEXTURES.has(alias)) push(`/mc/textures/block/${alias}.png`, "texture");
    if (MC_BLOCK_TEXTURES.has(id)) push(`/mc/textures/block/${id}.png`, "texture");
  }
  for (const id of ids) {
    for (const block of blockCandidates(id)) {
      if (MC_BLOCK_TEXTURES.has(block)) push(`/mc/textures/block/${block}.png`, "texture");
    }
  }
  push("/minecraft-gold.png", "fallback");
  return candidates;
}
