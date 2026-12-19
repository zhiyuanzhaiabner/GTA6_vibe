import * as THREE from 'three';
import { COLLISION_GROUPS, makeCollisionGroups, WORLD } from '../core/config';
import type { PhysicsWorld } from '../core/physics';
import type { FacadeTextureSet, TextureLibrary } from '../core/textures';
import type { GraphicsPreset } from '../core/types';
import {
  BUILDING_FOOTPRINTS,
  COUNTRYSIDE_PADS,
  getTerrainHeight,
  isOnAnyRoad,
} from './cityLayout';
import type { DestructibleManager } from './destructibles';

export interface StoreOccupiedRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface StoreLocationInfo {
  id: string;
  name: string;
  district: string;
  theme: string;
  entryPos: [number, number, number];
}

export interface WalkInStoreStats {
  totalStores: number;
  chinatownStoreCount: number;
  chinatownUniqueThemes: number;
  allModeledWalkIn: boolean;
  districtsCovered: string[];
  storeThemes: string[];
}

type StoreDistrict = 'chinatown' | 'financial' | 'wharf' | 'mission' | 'countryside';
type FloorKind = 'wood' | 'tile' | 'terrazzo' | 'diner' | 'marble';

type InteriorArchetype =
  | 'dim_sum'
  | 'apothecary'
  | 'bakery'
  | 'curio_jewelry'
  | 'noodle_chowder'
  | 'roast_duck'
  | 'bookstore'
  | 'tailor_boutique'
  | 'produce_market'
  | 'acupuncture_clinic'
  | 'mahjong_parlor'
  | 'electronics_tech'
  | 'laundromat'
  | 'pharmacy_minimart'
  | 'cafe_boba'
  | 'seafood'
  | 'arcade'
  | 'calligraphy'
  | 'vinyl_records'
  | 'taqueria_diner'
  | 'tackle_gear'
  | 'wine_room';

interface BilingualSignSpec {
  chinese: string;
  english: string;
  bg: string;
  text: string;
  border: string;
}

interface StoreDef {
  id: string;
  name: string;
  district: StoreDistrict;
  theme: string;
  archetype: InteriorArchetype;
  cx: number;
  cz: number;
  width: number;
  depth: number;
  rotY: number;
  stories: number;
  facadeStyle: string;
  facadeTintHex: string;
  trimHex: string;
  wallColorHex: string;
  awningA: string;
  awningB: string;
  floorKind: FloorKind;
  accentHex: string;
  lightHex: number;
  menuTitle: string;
  menuItems: string[];
  shelfPalette: string[];
  sign?: BilingualSignSpec;
  sign2?: BilingualSignSpec;
  hasPagodaEave?: boolean;
  hasFireEscape?: boolean;
  hasSidewalkStall?: boolean;
  isDiner?: boolean;
  isJewelry?: boolean;
  useCustomPadY?: number;
}

interface StoreRuntime {
  id: string;
  cx: number;
  cy: number;
  cz: number;
  lightHex: number;
  finePropGroup: THREE.Group;
  visible: boolean;
}

const GROUND_TOTAL_H = 4.6;
const INNER_CEILING_Y = 4.35;
const WALL_T = 0.28;
const DOOR_W = 3.0;
const DOOR_H = 3.05;
const WAINSCOT_H = 0.68;
const STORY_H = 3.65;
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const WORLD_MASK = makeCollisionGroups(COLLISION_GROUPS.WORLD, 0xffff);

const CULL_DIST_BY_PRESET: Record<GraphicsPreset, number> = {
  low: 75,
  medium: 110,
  high: 160,
  ultra: 220,
};

const LIGHT_BUDGET_BY_PRESET: Record<GraphicsPreset, number> = {
  low: 0,
  medium: 2,
  high: 6,
  ultra: 10,
};

const MAX_LIGHT_POOL = 10;

interface SharedGeoPool {
  unitBox: THREE.BoxGeometry;
  cyl8: THREE.CylinderGeometry;
  cyl12: THREE.CylinderGeometry;
  sphere8: THREE.SphereGeometry;
  hemi8: THREE.SphereGeometry;
  unitPlane: THREE.PlaneGeometry;
  ring8: THREE.TorusGeometry;
}

function createStoreCatalog(): StoreDef[] {
  const dinerPad = COUNTRYSIDE_PADS[0];
  const winePad = COUNTRYSIDE_PADS[1];

  return [
    // =========================================================================
    // CHINATOWN — ROW A: Block (6,3) North edge, facing -Z onto Z = -376
    // Tightly abutted 6 × 14m multi-height 3–6 story buildings
    // =========================================================================
    {
      id: 'ct_dim_sum',
      name: 'Golden Palace Dim Sum',
      district: 'chinatown',
      theme: 'dim_sum_tea_house',
      archetype: 'dim_sum',
      cx: 26,
      cz: -356,
      width: 14,
      depth: 12,
      rotY: Math.PI,
      stories: 5,
      facadeStyle: 'brick-0',
      facadeTintHex: '#d87a6a',
      trimHex: '#f59e0b',
      wallColorHex: '#4f1e1a',
      awningA: '#b91c1c',
      awningB: '#fde047',
      floorKind: 'tile',
      accentHex: '#f59e0b',
      lightHex: 0xffb36b,
      menuTitle: 'DIM SUM & TEA',
      menuItems: ['Har Gow $6.50', 'Siu Mai $6.00', 'Char Siu Bao $5.50', 'Egg Tart $4.25', 'Jasmine Pot $4.00', 'Turnip Cake $5.75'],
      shelfPalette: ['#dc2626', '#f59e0b', '#fef3c7', '#15803d', '#991b1b'],
      sign: { chinese: '金宮茶樓', english: 'DIM SUM', bg: '#b91c1c', text: '#fde047', border: '#f59e0b' },
      sign2: { chinese: '港式點心', english: 'TEA HOUSE', bg: '#facc15', text: '#991b1b', border: '#b91c1c' },
      hasPagodaEave: true,
      hasFireEscape: true,
    },
    {
      id: 'ct_herbalist',
      name: 'Wing Sun Herbalist',
      district: 'chinatown',
      theme: 'herbal_apothecary_ginseng',
      archetype: 'apothecary',
      cx: 40,
      cz: -356,
      width: 14,
      depth: 12,
      rotY: Math.PI,
      stories: 4,
      facadeStyle: 'stucco-0',
      facadeTintHex: '#c6b89e',
      trimHex: '#15803d',
      wallColorHex: '#3f2e21',
      awningA: '#166534',
      awningB: '#fef9c3',
      floorKind: 'wood',
      accentHex: '#34d399',
      lightHex: 0xffc88a,
      menuTitle: 'HERBS & GINSENG',
      menuItems: ['Red Ginseng $28.00', 'Goji Berries $9.50', 'Chrysanthemum $7.00', 'Cordyceps $45.00', 'Herbal Soup $12.00', 'Lotus Seed $8.50'],
      shelfPalette: ['#78350f', '#166534', '#d97706', '#fef3c7', '#991b1b'],
      sign: { chinese: '永生參茸', english: 'HERBALS', bg: '#15803d', text: '#fef08a', border: '#f8fafc' },
      sign2: { chinese: '名貴藥材', english: 'GINSENG', bg: '#f8fafc', text: '#166534', border: '#15803d' },
      hasFireEscape: true,
    },
    {
      id: 'ct_bakery',
      name: 'Lotus Golden Bakery',
      district: 'chinatown',
      theme: 'lotus_golden_bakery',
      archetype: 'bakery',
      cx: 54,
      cz: -356,
      width: 14,
      depth: 12,
      rotY: Math.PI,
      stories: 3,
      facadeStyle: 'terracotta-bay',
      facadeTintHex: '#eab676',
      trimHex: '#b91c1c',
      wallColorHex: '#593c28',
      awningA: '#d97706',
      awningB: '#fffbeb',
      floorKind: 'terrazzo',
      accentHex: '#fbbf24',
      lightHex: 0xffcf88,
      menuTitle: 'GOLDEN BAKERY',
      menuItems: ['Egg Tart $2.25', 'Pineapple Bun $2.75', 'BBQ Pork Bun $3.00', 'Wife Cake $2.50', 'Sponge Cake $6.50', 'Mooncake $8.00'],
      shelfPalette: ['#f59e0b', '#fcd34d', '#b45309', '#fff7ed', '#dc2626'],
      sign: { chinese: '蓮香餅家', english: 'BAKERY', bg: '#facc15', text: '#991b1b', border: '#b91c1c' },
      hasSidewalkStall: true,
    },
    {
      id: 'ct_jade_antiques',
      name: 'Jade Dynasty Curios',
      district: 'chinatown',
      theme: 'jade_antiques_curios',
      archetype: 'curio_jewelry',
      cx: 68,
      cz: -356,
      width: 14,
      depth: 12,
      rotY: Math.PI,
      stories: 6,
      facadeStyle: 'stucco-sage',
      facadeTintHex: '#9ec5ab',
      trimHex: '#facc15',
      wallColorHex: '#1f362d',
      awningA: '#0f766e',
      awningB: '#fde68a',
      floorKind: 'marble',
      accentHex: '#2dd4bf',
      lightHex: 0xffe0b2,
      menuTitle: 'JADE & CURIOS',
      menuItems: ['Jade Bangle $180', 'Carved Seal $65', 'Silk Scroll $95', 'Bronze Bell $140', 'Tea Set $85', 'Amber Beads $70'],
      shelfPalette: ['#0f766e', '#10b981', '#d97706', '#f8fafc', '#991b1b'],
      sign: { chinese: '玉龍古玩', english: 'ANTIQUES', bg: '#f8fafc', text: '#166534', border: '#0f766e' },
      sign2: { chinese: '翡翠精品', english: 'JADE SHOP', bg: '#15803d', text: '#f8fafc', border: '#facc15' },
      hasPagodaEave: true,
      hasFireEscape: true,
    },
    {
      id: 'ct_noodle_bar',
      name: 'Bamboo Noodle Bar',
      district: 'chinatown',
      theme: 'hand_pulled_noodle_bar',
      archetype: 'noodle_chowder',
      cx: 82,
      cz: -356,
      width: 14,
      depth: 12,
      rotY: Math.PI,
      stories: 4,
      facadeStyle: 'brick-1',
      facadeTintHex: '#c95c48',
      trimHex: '#f8fafc',
      wallColorHex: '#33221a',
      awningA: '#991b1b',
      awningB: '#f8fafc',
      floorKind: 'tile',
      accentHex: '#fb7185',
      lightHex: 0xffaa66,
      menuTitle: 'NOODLE BAR',
      menuItems: ['Beef Brisket $14.50', 'Dan Dan $13.00', 'Wonton Soup $12.50', 'Spicy Chili $13.50', 'Scallion Oil $11.00', 'Pork Dumpling $9.50'],
      shelfPalette: ['#dc2626', '#facc15', '#f8fafc', '#166534', '#78350f'],
      sign: { chinese: '竹林拉麵', english: 'NOODLES', bg: '#dc2626', text: '#ffffff', border: '#fde047' },
      hasFireEscape: true,
    },
    {
      id: 'ct_roast_duck',
      name: 'Canton Roast Duck',
      district: 'chinatown',
      theme: 'canton_roast_duck_bbq',
      archetype: 'roast_duck',
      cx: 96,
      cz: -356,
      width: 14,
      depth: 12,
      rotY: Math.PI,
      stories: 5,
      facadeStyle: 'stucco-coral',
      facadeTintHex: '#d87d65',
      trimHex: '#facc15',
      wallColorHex: '#47211a',
      awningA: '#b91c1c',
      awningB: '#f59e0b',
      floorKind: 'tile',
      accentHex: '#f97316',
      lightHex: 0xffbd75,
      menuTitle: 'ROAST BBQ',
      menuItems: ['Whole Duck $38.00', 'Half Duck $21.00', 'Char Siu $16.50', 'Roast Pork $18.00', 'Soy Chicken $15.50', 'BBQ Rice Box $12.00'],
      shelfPalette: ['#991b1b', '#b45309', '#f59e0b', '#fef3c7', '#dc2626'],
      sign: { chinese: '粵味燒臘', english: 'ROAST BBQ', bg: '#facc15', text: '#b91c1c', border: '#991b1b' },
      sign2: { chinese: '明爐烤鴨', english: 'DUCK HOUSE', bg: '#b91c1c', text: '#ffffff', border: '#facc15' },
      hasFireEscape: true,
    },

    // =========================================================================
    // CHINATOWN — ROW B: Block (7,1) South edge, facing +Z onto Z = -504
    // =========================================================================
    {
      id: 'ct_bookstore',
      name: 'Golden Lantern Books',
      district: 'chinatown',
      theme: 'golden_lantern_bookstore',
      archetype: 'bookstore',
      cx: 152,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 4,
      facadeStyle: 'stucco-ochre',
      facadeTintHex: '#d8b46c',
      trimHex: '#166534',
      wallColorHex: '#3b2d22',
      awningA: '#15803d',
      awningB: '#facc15',
      floorKind: 'wood',
      accentHex: '#facc15',
      lightHex: 0xffcf94,
      menuTitle: 'LANTERN BOOKS',
      menuItems: ['Poetry Scroll $14', 'History Atlas $26', 'Calligraphy $19', 'Folk Tales $12', 'Tea Guide $16', 'City Map $6'],
      shelfPalette: ['#b91c1c', '#1d4ed8', '#15803d', '#d97706', '#6b21a8', '#fef3c7'],
      sign: { chinese: '金燈書局', english: 'BOOKSTORE', bg: '#166534', text: '#fde047', border: '#facc15' },
      hasFireEscape: true,
    },
    {
      id: 'ct_silk_tailor',
      name: 'Grant Ave Silk Tailor',
      district: 'chinatown',
      theme: 'silk_bespoke_tailor',
      archetype: 'tailor_boutique',
      cx: 166,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 5,
      facadeStyle: 'stucco-cream',
      facadeTintHex: '#e6dcc8',
      trimHex: '#991b1b',
      wallColorHex: '#422c34',
      awningA: '#9f1239',
      awningB: '#fef2f2',
      floorKind: 'wood',
      accentHex: '#fb7185',
      lightHex: 0xffe4c4,
      menuTitle: 'SILK & TAILOR',
      menuItems: ['Cheongsam $240', 'Silk Shirt $95', 'Bespoke Suit $480', 'Embroidered Robe $165', 'Scarf $38', 'Hemming $20'],
      shelfPalette: ['#dc2626', '#be185d', '#f59e0b', '#0e7490', '#7c3aed', '#fef3c7'],
      sign: { chinese: '錦繡裁縫', english: 'SILK TAILOR', bg: '#f8fafc', text: '#991b1b', border: '#b91c1c' },
      sign2: { chinese: '蘇杭絲綢', english: 'BESPOKE', bg: '#dc2626', text: '#fef08a', border: '#ffffff' },
      hasFireEscape: true,
    },
    {
      id: 'ct_produce',
      name: 'Chinatown Produce Market',
      district: 'chinatown',
      theme: 'fresh_produce_market',
      archetype: 'produce_market',
      cx: 180,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 3,
      facadeStyle: 'stucco-1',
      facadeTintHex: '#b4c9a2',
      trimHex: '#15803d',
      wallColorHex: '#2f3d2a',
      awningA: '#15803d',
      awningB: '#ffffff',
      floorKind: 'tile',
      accentHex: '#4ade80',
      lightHex: 0xfff3d4,
      menuTitle: 'FRESH PRODUCE',
      menuItems: ['Bok Choy $2.50', 'Lychee $6.99', 'Napa Cabbage $2.25', 'Mandarins $3.99', 'Dragon Fruit $5.50', 'Gai Lan $2.75'],
      shelfPalette: ['#16a34a', '#ea580c', '#dc2626', '#facc15', '#84cc16'],
      sign: { chinese: '華埠鮮果', english: 'PRODUCE', bg: '#15803d', text: '#ffffff', border: '#fde047' },
      hasSidewalkStall: true,
    },
    {
      id: 'ct_clinic',
      name: 'Harmony Tonic Clinic',
      district: 'chinatown',
      theme: 'acupuncture_tonic_clinic',
      archetype: 'acupuncture_clinic',
      cx: 194,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 4,
      facadeStyle: 'art-deco-limestone',
      facadeTintHex: '#ded8ca',
      trimHex: '#0f766e',
      wallColorHex: '#d9e3df',
      awningA: '#0f766e',
      awningB: '#f0fdfa',
      floorKind: 'terrazzo',
      accentHex: '#14b8a6',
      lightHex: 0xfff5e4,
      menuTitle: 'TONIC CLINIC',
      menuItems: ['Acupuncture $75', 'Cupping $45', 'Herbal Tea Rx $18', 'Tuina Massage $65', 'Pulse Check $30', 'Balm Tin $12'],
      shelfPalette: ['#0f766e', '#f8fafc', '#d97706', '#22c55e', '#b45309'],
      sign: { chinese: '調和中醫', english: 'CLINIC', bg: '#ffffff', text: '#0f766e', border: '#15803d' },
      hasFireEscape: true,
    },
    {
      id: 'ct_mahjong',
      name: 'Dragon Mahjong Parlor',
      district: 'chinatown',
      theme: 'mahjong_tea_parlor',
      archetype: 'mahjong_parlor',
      cx: 208,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 6,
      facadeStyle: 'brick-0',
      facadeTintHex: '#9e3e34',
      trimHex: '#f59e0b',
      wallColorHex: '#28362a',
      awningA: '#b91c1c',
      awningB: '#f8fafc',
      floorKind: 'wood',
      accentHex: '#4ade80',
      lightHex: 0xffd088,
      menuTitle: 'MAHJONG PARLOR',
      menuItems: ['Table Hr $18', 'Oolong Service $6', 'Pu-erh Pot $9', 'Peanut Plate $4', 'Late Pass $35', 'Tile Rental $5'],
      shelfPalette: ['#15803d', '#b91c1c', '#facc15', '#f8fafc', '#78350f'],
      sign: { chinese: '九龍雀館', english: 'MAHJONG', bg: '#b91c1c', text: '#ffffff', border: '#facc15' },
      sign2: { chinese: '茗茶會館', english: 'LOUNGE', bg: '#facc15', text: '#166534', border: '#15803d' },
      hasPagodaEave: true,
      hasFireEscape: true,
    },
    {
      id: 'ct_electronics',
      name: 'Dragon Tech Repair',
      district: 'chinatown',
      theme: 'dragon_electronics_repair',
      archetype: 'electronics_tech',
      cx: 222,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 3,
      facadeStyle: 'stucco-slate',
      facadeTintHex: '#8d99a6',
      trimHex: '#facc15',
      wallColorHex: '#1f2937',
      awningA: '#eab308',
      awningB: '#111827',
      floorKind: 'tile',
      accentHex: '#38bdf8',
      lightHex: 0xdbeafe,
      menuTitle: 'PHONE REPAIR',
      menuItems: ['Screen Swap $79', 'Battery $49', 'USB-C Cable $12', 'Case $15', 'Unlock $35', 'SIM Card $20'],
      shelfPalette: ['#0284c7', '#facc15', '#111827', '#e2e8f0', '#dc2626'],
      sign: { chinese: '龍騰電器', english: 'PHONE FIX', bg: '#facc15', text: '#111827', border: '#b91c1c' },
    },

    // =========================================================================
    // CHINATOWN — ROW C: Block (5,1) South edge, facing +Z onto Z = -504
    // =========================================================================
    {
      id: 'ct_laundromat',
      name: 'Express Coin Laundry',
      district: 'chinatown',
      theme: 'express_coin_laundromat',
      archetype: 'laundromat',
      cx: -100,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 4,
      facadeStyle: 'stucco-cream',
      facadeTintHex: '#cfd8dc',
      trimHex: '#dc2626',
      wallColorHex: '#e2e8f0',
      awningA: '#dc2626',
      awningB: '#ffffff',
      floorKind: 'tile',
      accentHex: '#60a5fa',
      lightHex: 0xeff6ff,
      menuTitle: 'COIN LAUNDRY',
      menuItems: ['Small Wash $3.50', 'Large Wash $5.75', 'Dry 30 Min $2.25', 'Detergent $1.50', 'Dryer Sheet $1.00', 'Fluff & Fold $14'],
      shelfPalette: ['#3b82f6', '#ef4444', '#facc15', '#f8fafc', '#22c55e'],
      sign: { chinese: '快捷洗衣', english: 'LAUNDRY', bg: '#ffffff', text: '#dc2626', border: '#2563eb' },
      hasFireEscape: true,
    },
    {
      id: 'ct_pharmacy',
      name: 'Phoenix Pharmacy',
      district: 'chinatown',
      theme: 'phoenix_pharmacy',
      archetype: 'pharmacy_minimart',
      cx: -86,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 3,
      facadeStyle: 'warm-sandstone',
      facadeTintHex: '#d5c7a8',
      trimHex: '#15803d',
      wallColorHex: '#eef6f1',
      awningA: '#15803d',
      awningB: '#f8fafc',
      floorKind: 'terrazzo',
      accentHex: '#22c55e',
      lightHex: 0xf8fffb,
      menuTitle: 'PHOENIX RX',
      menuItems: ['Vitamins $14', 'Cold Relief $9', 'First Aid $12', 'Balm Patch $7', 'Electrolyte $4', 'Sunscreen $11'],
      shelfPalette: ['#15803d', '#0ea5e9', '#ffffff', '#dc2626', '#facc15'],
      sign: { chinese: '鳳凰藥房', english: 'PHARMACY', bg: '#15803d', text: '#ffffff', border: '#f8fafc' },
      sign2: { chinese: '中西成藥', english: 'RX DRUGS', bg: '#ffffff', text: '#15803d', border: '#dc2626' },
    },
    {
      id: 'ct_boba_lab',
      name: 'Boba & Matcha Lab',
      district: 'chinatown',
      theme: 'boba_matcha_lab',
      archetype: 'cafe_boba',
      cx: -72,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 5,
      facadeStyle: 'stucco-sage',
      facadeTintHex: '#a5c49b',
      trimHex: '#facc15',
      wallColorHex: '#2b3d2e',
      awningA: '#65a30d',
      awningB: '#fef9c3',
      floorKind: 'terrazzo',
      accentHex: '#a3e635',
      lightHex: 0xffeec2,
      menuTitle: 'BOBA & MATCHA',
      menuItems: ['Brown Sugar $6.50', 'Matcha Latte $6.25', 'Taro Milk $5.95', 'Mango Slush $6.75', 'Jasmine Foam $5.50', 'Mochi Puff $3.50'],
      shelfPalette: ['#84cc16', '#fde047', '#f5f5f4', '#a855f7', '#fb923c'],
      sign: { chinese: '珍奶茶研', english: 'BOBA LAB', bg: '#facc15', text: '#166534', border: '#15803d' },
      hasFireEscape: true,
    },
    {
      id: 'ct_coffee_roaster',
      name: 'Grant Ave Roasters',
      district: 'chinatown',
      theme: 'grant_ave_coffee_roaster',
      archetype: 'cafe_boba',
      cx: -58,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 4,
      facadeStyle: 'industrial-loft',
      facadeTintHex: '#8d5d4a',
      trimHex: '#f8fafc',
      wallColorHex: '#33261f',
      awningA: '#292524',
      awningB: '#f5f5f4',
      floorKind: 'wood',
      accentHex: '#f59e0b',
      lightHex: 0xffd29d,
      menuTitle: 'GRANT ROASTERS',
      menuItems: ['Espresso $3.75', 'Cortado $4.50', 'Pour Over $5.75', 'Oat Latte $5.50', 'Cold Brew $5.00', 'Almond Roll $4.25'],
      shelfPalette: ['#78350f', '#d97706', '#f5f5f4', '#1c1917', '#b45309'],
      sign: { chinese: '都板咖啡', english: 'ROASTERS', bg: '#ffffff', text: '#1c1917', border: '#b45309' },
      hasFireEscape: true,
    },
    {
      id: 'ct_seafood',
      name: 'Pacific Live Seafood',
      district: 'chinatown',
      theme: 'live_seafood_fish_market',
      archetype: 'seafood',
      cx: -44,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 3,
      facadeStyle: 'teal-curtain',
      facadeTintHex: '#7cb5bc',
      trimHex: '#facc15',
      wallColorHex: '#1f3640',
      awningA: '#0284c7',
      awningB: '#f0f9ff',
      floorKind: 'tile',
      accentHex: '#38bdf8',
      lightHex: 0xd9f3ff,
      menuTitle: 'LIVE SEAFOOD',
      menuItems: ['Dungeness Crab $14/lb', 'Live Lobster $22/lb', 'Rockfish $11/lb', 'Manila Clams $9/lb', 'Tiger Prawns $15/lb', 'Sea Bass $16/lb'],
      shelfPalette: ['#0284c7', '#38bdf8', '#e2e8f0', '#f97316', '#14b8a6'],
      sign: { chinese: '海寶活魚', english: 'SEAFOOD', bg: '#15803d', text: '#fef08a', border: '#38bdf8' },
      hasSidewalkStall: true,
    },
    {
      id: 'ct_porcelain',
      name: 'Ming Porcelain House',
      district: 'chinatown',
      theme: 'ming_porcelain_ceramics',
      archetype: 'curio_jewelry',
      cx: -30,
      cz: -523,
      width: 14,
      depth: 12,
      rotY: 0,
      stories: 6,
      facadeStyle: 'stucco-coral',
      facadeTintHex: '#d5a899',
      trimHex: '#1d4ed8',
      wallColorHex: '#25334a',
      awningA: '#1e3a8a',
      awningB: '#f8fafc',
      floorKind: 'marble',
      accentHex: '#60a5fa',
      lightHex: 0xf4ead8,
      menuTitle: 'MING CERAMICS',
      menuItems: ['Blue Vase $120', 'Porcelain Urn $290', 'Tea Bowl Set $48', 'Rice Dish $22', 'Incense Pot $36', 'Planter $68'],
      shelfPalette: ['#1d4ed8', '#f8fafc', '#93c5fd', '#d97706', '#0f172a'],
      sign: { chinese: '明清瓷藝', english: 'CERAMICS', bg: '#ffffff', text: '#1d4ed8', border: '#1e3a8a' },
      sign2: { chinese: '青花名瓷', english: 'PORCELAIN', bg: '#b91c1c', text: '#ffffff', border: '#fde047' },
      hasPagodaEave: true,
      hasFireEscape: true,
    },

    // =========================================================================
    // CHINATOWN — ROW D: Block (8,2) West edge, facing -X onto X = 252
    // =========================================================================
    {
      id: 'ct_arcade',
      name: 'Neon Retro Arcade',
      district: 'chinatown',
      theme: 'neon_retro_arcade',
      archetype: 'arcade',
      cx: 271,
      cz: -475,
      width: 14,
      depth: 12,
      rotY: -Math.PI / 2,
      stories: 4,
      facadeStyle: 'bronze-anodized',
      facadeTintHex: '#59425c',
      trimHex: '#f43f5e',
      wallColorHex: '#18142b',
      awningA: '#9d174d',
      awningB: '#fde047',
      floorKind: 'diner',
      accentHex: '#f472b6',
      lightHex: 0xff80d5,
      menuTitle: 'RETRO ARCADE',
      menuItems: ['Tokens x20 $5', 'Fighter Cab $1', 'Racing Rig $2', 'Claw Game $1', 'Soda Can $2.50', 'High Score FREE'],
      shelfPalette: ['#f43f5e', '#38bdf8', '#a855f7', '#facc15', '#22c55e'],
      sign: { chinese: '霓虹電玩', english: 'ARCADE', bg: '#dc2626', text: '#fde047', border: '#38bdf8' },
      sign2: { chinese: '懷舊遊戲', english: 'RETRO', bg: '#facc15', text: '#991b1b', border: '#dc2626' },
      hasFireEscape: true,
    },
    {
      id: 'ct_calligraphy',
      name: 'Ink & Brush Studio',
      district: 'chinatown',
      theme: 'brush_calligraphy_stationery',
      archetype: 'calligraphy',
      cx: 271,
      cz: -461,
      width: 14,
      depth: 12,
      rotY: -Math.PI / 2,
      stories: 3,
      facadeStyle: 'stucco-cream',
      facadeTintHex: '#dcd0ba',
      trimHex: '#1c1917',
      wallColorHex: '#ede3d1',
      awningA: '#991b1b',
      awningB: '#fef3c7',
      floorKind: 'wood',
      accentHex: '#ef4444',
      lightHex: 0xffdfab,
      menuTitle: 'INK & BRUSH',
      menuItems: ['Wolf Brush $18', 'Pine Inkstick $14', 'Rice Paper $12', 'Inkstone $38', 'Name Chop $42', 'Scroll Kit $29'],
      shelfPalette: ['#1c1917', '#dc2626', '#fef3c7', '#b45309', '#78350f'],
      sign: { chinese: '文房四寶', english: 'STATIONERY', bg: '#f8fafc', text: '#b91c1c', border: '#1c1917' },
    },
    {
      id: 'ct_wonton',
      name: 'Fortune Wonton House',
      district: 'chinatown',
      theme: 'fortune_wonton_dumpling_house',
      archetype: 'noodle_chowder',
      cx: 271,
      cz: -447,
      width: 14,
      depth: 12,
      rotY: -Math.PI / 2,
      stories: 5,
      facadeStyle: 'brick-1',
      facadeTintHex: '#b44f38',
      trimHex: '#fde047',
      wallColorHex: '#42201b',
      awningA: '#dc2626',
      awningB: '#ffffff',
      floorKind: 'tile',
      accentHex: '#fbbf24',
      lightHex: 0xffbe7a,
      menuTitle: 'WONTON HOUSE',
      menuItems: ['Shrimp Wonton $11.50', 'Pork Dumpling $9.75', 'Congee Bowl $8.50', 'Potstickers $10.00', 'Soy Egg $2.00', 'Hot Tea $2.50'],
      shelfPalette: ['#dc2626', '#facc15', '#ffffff', '#b45309', '#166534'],
      sign: { chinese: '福記雲吞', english: 'DUMPLINGS', bg: '#b91c1c', text: '#ffffff', border: '#fde047' },
      hasFireEscape: true,
    },
    {
      id: 'ct_minimart',
      name: 'Chinatown Corner Mart',
      district: 'chinatown',
      theme: 'chinatown_corner_minimart',
      archetype: 'pharmacy_minimart',
      cx: 271,
      cz: -433,
      width: 14,
      depth: 12,
      rotY: -Math.PI / 2,
      stories: 4,
      facadeStyle: 'stucco-ochre',
      facadeTintHex: '#d2b462',
      trimHex: '#15803d',
      wallColorHex: '#2e2b24',
      awningA: '#15803d',
      awningB: '#fde047',
      floorKind: 'tile',
      accentHex: '#facc15',
      lightHex: 0xffebbd,
      menuTitle: 'CORNER MART',
      menuItems: ['Ramen Pack $1.99', 'Pocky Box $2.75', 'Iced Tea $2.50', 'Rice Crackers $3.50', 'Soy Sauce $4.25', 'Hot Bun $2.25'],
      shelfPalette: ['#facc15', '#dc2626', '#16a34a', '#2563eb', '#f97316', '#f8fafc'],
      sign: { chinese: '華埠雜貨', english: 'MINI MART', bg: '#facc15', text: '#166534', border: '#b91c1c' },
      hasSidewalkStall: true,
    },
    {
      id: 'ct_jewelry',
      name: 'Imperial Gold Jewelry',
      district: 'chinatown',
      theme: 'imperial_gold_jewelry',
      archetype: 'curio_jewelry',
      cx: 271,
      cz: -419,
      width: 14,
      depth: 12,
      rotY: -Math.PI / 2,
      stories: 6,
      facadeStyle: 'terracotta-bay',
      facadeTintHex: '#b34b3b',
      trimHex: '#facc15',
      wallColorHex: '#3c1518',
      awningA: '#991b1b',
      awningB: '#facc15',
      floorKind: 'marble',
      accentHex: '#facc15',
      lightHex: 0xffd98a,
      menuTitle: '24K GOLD',
      menuItems: ['Gold Chain $650', 'Dragon Ring $420', 'Jade Pendant $280', 'Wedding Band $390', 'Earrings $190', 'Watch $540'],
      shelfPalette: ['#facc15', '#b91c1c', '#f59e0b', '#10b981', '#ffffff'],
      sign: { chinese: '御金珠寶', english: 'JEWELRY', bg: '#b91c1c', text: '#fde047', border: '#facc15' },
      sign2: { chinese: '足金玉器', english: '24K GOLD', bg: '#facc15', text: '#991b1b', border: '#f8fafc' },
      hasPagodaEave: true,
      hasFireEscape: true,
      isJewelry: true,
    },
    {
      id: 'ct_tea_ceremony',
      name: 'Oolong Tea Ceremony',
      district: 'chinatown',
      theme: 'oolong_tea_ceremony',
      archetype: 'dim_sum',
      cx: 271,
      cz: -405,
      width: 14,
      depth: 12,
      rotY: -Math.PI / 2,
      stories: 4,
      facadeStyle: 'stucco-0',
      facadeTintHex: '#c3b293',
      trimHex: '#15803d',
      wallColorHex: '#2f2920',
      awningA: '#166534',
      awningB: '#fef9c3',
      floorKind: 'wood',
      accentHex: '#84cc16',
      lightHex: 0xffd59c,
      menuTitle: 'OOLONG HOUSE',
      menuItems: ['Tie Guan Yin $8', 'Da Hong Pao $12', 'White Peony $9', 'Aged Pu-erh $14', 'Clay Pot $58', 'Gift Tin $32'],
      shelfPalette: ['#15803d', '#b45309', '#d97706', '#fef3c7', '#78350f'],
      sign: { chinese: '烏龍茶莊', english: 'TEA HOUSE', bg: '#15803d', text: '#fde047', border: '#f59e0b' },
      hasFireEscape: true,
    },

    // =========================================================================
    // FINANCIAL DISTRICT (4 stores — avoiding bank blocks (7,5) & (8,6))
    // =========================================================================
    {
      id: 'fin_tech_store',
      name: 'Downtown Tech & Cyber Store',
      district: 'financial',
      theme: 'downtown_tech_cyber_store',
      archetype: 'electronics_tech',
      cx: 448,
      cz: 29,
      width: 18,
      depth: 14,
      rotY: Math.PI,
      stories: 4,
      facadeStyle: 'teal-curtain',
      facadeTintHex: '#9fd3e8',
      trimHex: '#38bdf8',
      wallColorHex: '#e2e8f0',
      awningA: '#0f172a',
      awningB: '#38bdf8',
      floorKind: 'terrazzo',
      accentHex: '#38bdf8',
      lightHex: 0xe6f4ff,
      menuTitle: 'SOLIS TECH',
      menuItems: ['Ultrabook $1299', 'Phone Pro $899', 'Studio Buds $249', 'Cyber Tablet $699', 'Smart Watch $349', 'Repair Bench $79'],
      shelfPalette: ['#0ea5e9', '#1e293b', '#f8fafc', '#64748b', '#38bdf8'],
    },
    {
      id: 'fin_espresso_bakery',
      name: 'Market St Espresso & Bakery',
      district: 'financial',
      theme: 'market_st_espresso_bakery',
      archetype: 'cafe_boba',
      cx: 576,
      cz: 29,
      width: 16,
      depth: 14,
      rotY: Math.PI,
      stories: 4,
      facadeStyle: 'art-deco-limestone',
      facadeTintHex: '#dcd3c0',
      trimHex: '#78350f',
      wallColorHex: '#3a2c22',
      awningA: '#451a03',
      awningB: '#fef3c7',
      floorKind: 'terrazzo',
      accentHex: '#f59e0b',
      lightHex: 0xffd7a1,
      menuTitle: 'MARKET ESPRESSO',
      menuItems: ['Double Shot $4.00', 'Flat White $5.25', 'Cold Brew $5.00', 'Croissant $4.50', 'Brioche $4.75', 'Matcha $5.75'],
      shelfPalette: ['#b45309', '#f5f5f4', '#78350f', '#fbbf24', '#1c1917'],
    },
    {
      id: 'fin_tailor_watch',
      name: 'Executive Tailor & Watch Boutique',
      district: 'financial',
      theme: 'executive_tailor_watch_boutique',
      archetype: 'tailor_boutique',
      cx: 576,
      cz: -29,
      width: 16,
      depth: 14,
      rotY: 0,
      stories: 5,
      facadeStyle: 'bronze-anodized',
      facadeTintHex: '#8c7760',
      trimHex: '#d4af37',
      wallColorHex: '#252930',
      awningA: '#1e293b',
      awningB: '#d4af37',
      floorKind: 'marble',
      accentHex: '#fbbf24',
      lightHex: 0xffe6bd,
      menuTitle: 'TAILOR & WATCH',
      menuItems: ['Bespoke Suit $1250', 'Chronograph $3400', 'Dress Shirt $145', 'Cashmere Coat $890', 'Silk Tie $85', 'Watch Tune $120'],
      shelfPalette: ['#1e293b', '#475569', '#d4af37', '#f8fafc', '#7c2d12'],
    },
    {
      id: 'fin_corner_deli',
      name: 'Financial Corner Deli & Cafe',
      district: 'financial',
      theme: 'financial_corner_deli_cafe',
      archetype: 'bakery',
      cx: 448,
      cz: -29,
      width: 16,
      depth: 14,
      rotY: 0,
      stories: 4,
      facadeStyle: 'warm-sandstone',
      facadeTintHex: '#c8b490',
      trimHex: '#166534',
      wallColorHex: '#33302b',
      awningA: '#166534',
      awningB: '#f8fafc',
      floorKind: 'tile',
      accentHex: '#4ade80',
      lightHex: 0xfff0d4,
      menuTitle: 'CORNER DELI',
      menuItems: ['Reuben $13.50', 'Turkey Club $12.75', 'Bagel & Lox $11.50', 'Caesar Wrap $10.50', 'Soup Cup $6.50', 'Seltzer $2.75'],
      shelfPalette: ['#15803d', '#dc2626', '#facc15', '#f5f5f4', '#b45309'],
    },

    // =========================================================================
    // FISHERMAN'S WHARF (3 stores along Embarcadero east block x = 665)
    // =========================================================================
    {
      id: 'wharf_tackle',
      name: 'Waterfront Gear & Tackle Shop',
      district: 'wharf',
      theme: 'waterfront_gear_tackle_shop',
      archetype: 'tackle_gear',
      cx: 665,
      cz: -64,
      width: 16,
      depth: 14,
      rotY: -Math.PI / 2,
      stories: 2,
      facadeStyle: 'industrial-loft',
      facadeTintHex: '#9c7858',
      trimHex: '#0e7490',
      wallColorHex: '#3a3028',
      awningA: '#0e7490',
      awningB: '#f8fafc',
      floorKind: 'wood',
      accentHex: '#38bdf8',
      lightHex: 0xffdeb0,
      menuTitle: 'GEAR & TACKLE',
      menuItems: ['Spinning Rod $85', 'Tackle Box $34', 'Crab Pot $49', 'Rain Jacket $68', 'Lure Pack $12', 'Sea Rope $18'],
      shelfPalette: ['#0284c7', '#f97316', '#facc15', '#334155', '#22c55e'],
    },
    {
      id: 'wharf_sourdough',
      name: 'Wharf Sourdough Bakery',
      district: 'wharf',
      theme: 'wharf_sourdough_bakery',
      archetype: 'bakery',
      cx: 665,
      cz: 62,
      width: 16,
      depth: 14,
      rotY: -Math.PI / 2,
      stories: 2,
      facadeStyle: 'brick-0',
      facadeTintHex: '#b86852',
      trimHex: '#fef3c7',
      wallColorHex: '#4b3324',
      awningA: '#b91c1c',
      awningB: '#fffbeb',
      floorKind: 'wood',
      accentHex: '#fbbf24',
      lightHex: 0xffd08f,
      menuTitle: 'SOURDOUGH',
      menuItems: ['Round Loaf $9.00', 'Baguette $5.50', 'Crab Roll $16.50', 'Bread Bowl $4.50', 'Garlic Twist $4.25', 'Cinnamon Bun $4.75'],
      shelfPalette: ['#b45309', '#d97706', '#f59e0b', '#fef3c7', '#991b1b'],
    },
    {
      id: 'wharf_chowder',
      name: 'Pier 39 Clam Chowder House',
      district: 'wharf',
      theme: 'pier39_clam_chowder_house',
      archetype: 'noodle_chowder',
      cx: 665,
      cz: 188,
      width: 18,
      depth: 15,
      rotY: -Math.PI / 2,
      stories: 2,
      facadeStyle: 'stucco-slate',
      facadeTintHex: '#7d9cb5',
      trimHex: '#f8fafc',
      wallColorHex: '#23384a',
      awningA: '#1d4ed8',
      awningB: '#f8fafc',
      floorKind: 'wood',
      accentHex: '#fb923c',
      lightHex: 0xffcf94,
      menuTitle: 'CHOWDER HOUSE',
      menuItems: ['Clam Chowder $14.50', 'Bread Bowl $16.95', 'Fish & Chips $18.00', 'Crab Melt $19.50', 'Calamari $13.00', 'Root Beer $3.50'],
      shelfPalette: ['#0284c7', '#f97316', '#f8fafc', '#1e3a8a', '#facc15'],
    },

    // =========================================================================
    // MISSION / SOMA (4 stores facing Z=252 and Z=384)
    // =========================================================================
    {
      id: 'mission_coffee',
      name: 'Mission Coffee Roaster',
      district: 'mission',
      theme: 'mission_coffee_roaster',
      archetype: 'cafe_boba',
      cx: 188,
      cz: 276,
      width: 16,
      depth: 14,
      rotY: Math.PI,
      stories: 3,
      facadeStyle: 'brick-1',
      facadeTintHex: '#a5523b',
      trimHex: '#f59e0b',
      wallColorHex: '#33251e',
      awningA: '#78350f',
      awningB: '#fef3c7',
      floorKind: 'wood',
      accentHex: '#fb923c',
      lightHex: 0xffc88a,
      menuTitle: 'MISSION ROAST',
      menuItems: ['Single Origin $5.25', 'Espresso $3.50', 'Chai Latte $5.50', 'Horchata Cold $5.75', 'Whole Beans $18.00', 'Pan Dulce $3.75'],
      shelfPalette: ['#78350f', '#b45309', '#f59e0b', '#fef3c7', '#292524'],
      hasFireEscape: true,
    },
    {
      id: 'mission_bodega',
      name: 'Corner Bodega & Liquor Market',
      district: 'mission',
      theme: 'corner_bodega_liquor_market',
      archetype: 'pharmacy_minimart',
      cx: 318,
      cz: 276,
      width: 16,
      depth: 14,
      rotY: Math.PI,
      stories: 3,
      facadeStyle: 'stucco-coral',
      facadeTintHex: '#d47c62',
      trimHex: '#facc15',
      wallColorHex: '#2f2622',
      awningA: '#dc2626',
      awningB: '#facc15',
      floorKind: 'tile',
      accentHex: '#facc15',
      lightHex: 0xffe9bd,
      menuTitle: 'BODEGA 24/7',
      menuItems: ['Torta $9.50', 'Jarritos $2.50', 'Chips Bag $2.99', 'Tallboy $4.50', 'Coffee $2.00', 'Lotto Ticket $2.00'],
      shelfPalette: ['#dc2626', '#facc15', '#16a34a', '#2563eb', '#f97316', '#ffffff'],
      hasFireEscape: true,
    },
    {
      id: 'soma_vinyl',
      name: 'SoMa Vinyl & Hi-Fi Records',
      district: 'mission',
      theme: 'soma_vinyl_hifi_records',
      archetype: 'vinyl_records',
      cx: 188,
      cz: 408,
      width: 16,
      depth: 14,
      rotY: Math.PI,
      stories: 3,
      facadeStyle: 'brutalist-concrete',
      facadeTintHex: '#8d8b94',
      trimHex: '#c084fc',
      wallColorHex: '#231c2e',
      awningA: '#581c87',
      awningB: '#e9d5ff',
      floorKind: 'wood',
      accentHex: '#c084fc',
      lightHex: 0xe6b8ff,
      menuTitle: 'VINYL & HI-FI',
      menuItems: ['New LP $28.00', 'Used Crate $9.00', 'Turntable $299', 'Needle Cart $65', 'Cassette $8.00', 'Band Tee $24.00'],
      shelfPalette: ['#a855f7', '#ec4899', '#38bdf8', '#facc15', '#111827', '#f8fafc'],
      hasFireEscape: true,
    },
    {
      id: 'mission_taqueria',
      name: 'Mission Taqueria & Cantina',
      district: 'mission',
      theme: 'mission_taqueria_cantina',
      archetype: 'taqueria_diner',
      cx: 318,
      cz: 408,
      width: 16,
      depth: 14,
      rotY: Math.PI,
      stories: 3,
      facadeStyle: 'stucco-ochre',
      facadeTintHex: '#de9a45',
      trimHex: '#e11d48',
      wallColorHex: '#4f241c',
      awningA: '#e11d48',
      awningB: '#fde047',
      floorKind: 'tile',
      accentHex: '#fb7185',
      lightHex: 0xffc078,
      menuTitle: 'TAQUERIA',
      menuItems: ['Super Burrito $13.50', 'Al Pastor Taco $4.25', 'Carne Asada $4.50', 'Quesadilla $11.00', 'Agua Fresca $3.75', 'Chips & Guac $6.50'],
      shelfPalette: ['#e11d48', '#facc15', '#16a34a', '#f97316', '#f8fafc'],
      hasFireEscape: true,
    },

    // =========================================================================
    // COUNTRYSIDE (2 stores on COUNTRYSIDE_PADS[0] and COUNTRYSIDE_PADS[1])
    // =========================================================================
    {
      id: 'country_diner',
      name: 'Countryside Roadside Diner',
      district: 'countryside',
      theme: 'countryside_roadside_diner',
      archetype: 'taqueria_diner',
      cx: dinerPad.x,
      cz: dinerPad.z,
      width: 18,
      depth: 14,
      rotY: Math.PI, // faces Highway 101 to the north (-Z)
      stories: 1,
      facadeStyle: 'corrugated',
      facadeTintHex: '#cfd8dc',
      trimHex: '#dc2626',
      wallColorHex: '#dbe4ea',
      awningA: '#dc2626',
      awningB: '#f8fafc',
      floorKind: 'diner',
      accentHex: '#f43f5e',
      lightHex: 0xffd1b0,
      menuTitle: 'HWY 101 DINER',
      menuItems: ['Cheeseburger $11.50', 'Milkshake $6.50', 'Hotcake Stack $9.75', 'Cherry Pie $5.25', 'Black Coffee $2.75', 'Club Melt $12.25'],
      shelfPalette: ['#dc2626', '#f8fafc', '#0ea5e9', '#facc15', '#78350f'],
      isDiner: true,
      useCustomPadY: dinerPad.y,
    },
    {
      id: 'sonoma_wine_room',
      name: 'Sonoma Wine Tasting Room',
      district: 'countryside',
      theme: 'sonoma_wine_tasting_room',
      archetype: 'wine_room',
      cx: winePad.x,
      cz: winePad.z,
      width: 18,
      depth: 15,
      rotY: 0, // faces vineyard trail south (+Z)
      stories: 2,
      facadeStyle: 'barn-0',
      facadeTintHex: '#a3684a',
      trimHex: '#f5f0e6',
      wallColorHex: '#422c1f',
      awningA: '#5b2333',
      awningB: '#f5f0e6',
      floorKind: 'wood',
      accentHex: '#e11d48',
      lightHex: 0xffcfa0,
      menuTitle: 'SONOMA TASTING',
      menuItems: ['Flight of 5 $28.00', 'Cabernet $16.00', 'Chardonnay $14.00', 'Pinot Noir $15.00', 'Cheese Board $22.00', 'Reserve Btl $58.00'],
      shelfPalette: ['#5b2333', '#14532d', '#78350f', '#d97706', '#f5f0e6'],
      useCustomPadY: winePad.y,
    },
  ];
}

export class WalkInStoreBuilder {
  public readonly occupiedRects: StoreOccupiedRect[] = [];
  public readonly storeLocations: StoreLocationInfo[] = [];

  private stores: StoreRuntime[] = [];
  private storeDefs: StoreDef[] = [];
  private geo: SharedGeoPool;
  private matCache = new Map<string, THREE.Material>();
  private facadeMatCache = new Map<string, THREE.MeshStandardMaterial>();
  private nightMaterials: THREE.MeshStandardMaterial[] = [];
  private emissiveBasicMaterials: { mat: THREE.MeshBasicMaterial; base: THREE.Color; dayScale: number; nightScale: number }[] = [];

  private lightPool: THREE.PointLight[] = [];
  private lightPoolInScene = 0;
  private activeLightBudget = 0;
  private cullDistSq = CULL_DIST_BY_PRESET.low * CULL_DIST_BY_PRESET.low;
  private nightFactor = 0.0;
  private sortedCandidates: { idx: number; dSq: number }[] = [];

  constructor(
    private scene: THREE.Scene,
    private physics: PhysicsWorld,
    private textures: TextureLibrary,
    private destructibles: DestructibleManager
  ) {
    this.geo = {
      unitBox: new THREE.BoxGeometry(1, 1, 1),
      cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
      cyl12: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
      sphere8: new THREE.SphereGeometry(0.5, 8, 8),
      hemi8: new THREE.SphereGeometry(0.5, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      unitPlane: new THREE.PlaneGeometry(1, 1),
      ring8: new THREE.TorusGeometry(0.5, 0.09, 6, 10),
    };

    for (let i = 0; i < MAX_LIGHT_POOL; i++) {
      const l = new THREE.PointLight(0xffcf94, 0, 17, 1.8);
      l.visible = false;
      this.lightPool.push(l);
    }

    this.storeDefs = createStoreCatalog();
    for (const def of this.storeDefs) {
      this.buildStore(def);
    }

    this.buildChinatownOverheadLanterns();
    this.setGraphicsPreset('low');
    this.setNightFactor(0.0);
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    const dist = CULL_DIST_BY_PRESET[preset] ?? 110;
    this.cullDistSq = dist * dist;

    const targetBudget = Math.min(MAX_LIGHT_POOL, LIGHT_BUDGET_BY_PRESET[preset] ?? 0);
    this.activeLightBudget = targetBudget;

    // Physically attach/detach pooled lights so Base ('low') has 0 interior PointLights in scene graph
    while (this.lightPoolInScene < targetBudget) {
      this.scene.add(this.lightPool[this.lightPoolInScene]);
      this.lightPoolInScene++;
    }
    while (this.lightPoolInScene > targetBudget) {
      this.lightPoolInScene--;
      const l = this.lightPool[this.lightPoolInScene];
      l.visible = false;
      this.scene.remove(l);
    }
  }

  public setNightFactor(nightFactor: number): void {
    this.nightFactor = THREE.MathUtils.clamp(nightFactor, 0, 1);
    const emisInt = 0.55 + this.nightFactor * 1.15;
    for (const m of this.nightMaterials) {
      m.emissiveIntensity = emisInt;
    }
    for (const entry of this.emissiveBasicMaterials) {
      const s = THREE.MathUtils.lerp(entry.dayScale, entry.nightScale, this.nightFactor);
      entry.mat.color.copy(entry.base).multiplyScalar(s);
    }
  }

  public update(cameraPos: THREE.Vector3): void {
    const cx = cameraPos.x;
    const cy = cameraPos.y;
    const cz = cameraPos.z;
    const cullSq = this.cullDistSq;
    const lightBudget = this.activeLightBudget;
    const lightMaxSq = 55 * 55;

    this.sortedCandidates.length = 0;

    for (let i = 0; i < this.stores.length; i++) {
      const s = this.stores[i];
      const dx = s.cx - cx;
      const dy = s.cy - cy;
      const dz = s.cz - cz;
      const dSq = dx * dx + dy * dy + dz * dz;
      const shouldShow = dSq <= cullSq;
      if (s.visible !== shouldShow) {
        s.visible = shouldShow;
        s.finePropGroup.visible = shouldShow;
      }
      if (lightBudget > 0 && dSq <= lightMaxSq) {
        this.sortedCandidates.push({ idx: i, dSq });
      }
    }

    if (lightBudget > 0) {
      this.sortedCandidates.sort((a, b) => a.dSq - b.dSq);
      const intensity = 1.65 + this.nightFactor * 2.1;
      for (let i = 0; i < this.lightPoolInScene; i++) {
        const l = this.lightPool[i];
        if (i < this.sortedCandidates.length) {
          const st = this.stores[this.sortedCandidates[i].idx];
          l.position.set(st.cx, st.cy + 3.55, st.cz);
          l.color.setHex(st.lightHex);
          l.intensity = intensity;
          l.visible = true;
        } else {
          l.visible = false;
        }
      }
    }
  }

  public getStats(): WalkInStoreStats {
    const chinatownStores = this.storeDefs.filter((s) => s.district === 'chinatown');
    const uniqueChinatownThemes = new Set(chinatownStores.map((s) => s.theme));
    const districtsCovered = Array.from(new Set(this.storeDefs.map((s) => s.district)));
    return {
      totalStores: this.storeDefs.length,
      chinatownStoreCount: chinatownStores.length,
      chinatownUniqueThemes: uniqueChinatownThemes.size,
      allModeledWalkIn: true,
      districtsCovered,
      storeThemes: this.storeDefs.map((s) => s.theme),
    };
  }

  // ---------------------------------------------------------------------------
  // Material & Primitive Helpers (cached for minimal draw calls / memory)
  // ---------------------------------------------------------------------------

  private getStdMat(
    colorHex: string | number,
    roughness = 0.7,
    metalness = 0.08,
    map?: THREE.Texture
  ): THREE.MeshStandardMaterial {
    const key = `std:${colorHex}:${roughness.toFixed(2)}:${metalness.toFixed(2)}:${map?.uuid ?? 'none'}`;
    let m = this.matCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness,
        metalness,
        map,
      });
      this.matCache.set(key, m);
    }
    return m;
  }

  private getEmissiveBasic(hex: number, dayScale = 1.0, nightScale = 1.9): THREE.MeshBasicMaterial {
    const key = `eb:${hex}:${dayScale}:${nightScale}`;
    let m = this.matCache.get(key) as THREE.MeshBasicMaterial | undefined;
    if (!m) {
      const base = new THREE.Color(hex);
      m = new THREE.MeshBasicMaterial({ color: base.clone().multiplyScalar(dayScale) });
      this.matCache.set(key, m);
      this.emissiveBasicMaterials.push({ mat: m, base, dayScale, nightScale });
    }
    return m;
  }

  private getGlassMat(tintHex = 0xaad8f5, opacity = 0.36): THREE.MeshStandardMaterial {
    const key = `gls:${tintHex}:${opacity}`;
    let m = this.matCache.get(key) as THREE.MeshStandardMaterial | undefined;
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: tintHex,
        roughness: 0.08,
        metalness: 0.25,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
      });
      this.matCache.set(key, m);
    }
    return m;
  }

  private getFacadeMaterial(style: string, tintHex: string): THREE.MeshStandardMaterial {
    const key = `${style}:${tintHex}`;
    const cached = this.facadeMatCache.get(key);
    if (cached) return cached;

    let set: FacadeTextureSet | null = null;
    if (style === 'brick-0') {
      set = this.textures.brickFacades[0] ?? null;
    } else if (style === 'brick-1') {
      set = this.textures.brickFacades[1] ?? null;
    } else if (style === 'stucco-0') {
      set = this.textures.stuccoFacades[0] ?? null;
    } else if (style === 'stucco-1') {
      set = this.textures.stuccoFacades[1] ?? null;
    } else if (style === 'corrugated') {
      const m = new THREE.MeshStandardMaterial({
        color: tintHex,
        map: this.textures.corrugatedMetal.map,
        bumpMap: this.textures.corrugatedMetal.bumpMap,
        bumpScale: 0.12,
        roughness: 0.42,
        metalness: 0.55,
      });
      this.facadeMatCache.set(key, m);
      return m;
    } else if (style.startsWith('barn-')) {
      const idx = parseInt(style.split('-')[1] || '0', 10) % this.textures.barnWoodMaps.length;
      const m = new THREE.MeshStandardMaterial({
        color: tintHex,
        map: this.textures.barnWoodMaps[idx],
        roughness: 0.85,
        metalness: 0.04,
      });
      this.facadeMatCache.set(key, m);
      return m;
    } else {
      set = this.textures.makeFacadeVariant(4200, style);
    }

    const mat = set
      ? new THREE.MeshStandardMaterial({
          color: tintHex,
          map: set.map,
          roughnessMap: set.roughnessMap,
          bumpMap: set.bumpMap,
          bumpScale: 0.16,
          emissiveMap: set.emissiveMap,
          emissive: new THREE.Color(0xffe7b8),
          emissiveIntensity: 0.55,
          roughness: 0.92,
          metalness: 0.08,
        })
      : this.getStdMat(tintHex, 0.85, 0.05);

    if (set) this.nightMaterials.push(mat);
    this.facadeMatCache.set(key, mat);
    return mat;
  }

  private getFloorMaterial(kind: FloorKind): THREE.MeshStandardMaterial {
    let map: THREE.Texture;
    let rough = 0.65;
    switch (kind) {
      case 'wood':
        map = this.textures.woodFloorMap;
        rough = 0.58;
        break;
      case 'terrazzo':
        map = this.textures.terrazzoFloorMap;
        rough = 0.32;
        break;
      case 'diner':
        map = this.textures.dinerCheckFloorMap;
        rough = 0.35;
        break;
      case 'marble':
        map = this.textures.bankMarble.map;
        rough = 0.22;
        break;
      default:
        map = this.textures.tileFloorMap;
        rough = 0.42;
        break;
    }
    return this.getStdMat(0xffffff, rough, kind === 'marble' ? 0.12 : 0.04, map);
  }

  private addBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = false,
    receiveShadow = false
  ): THREE.Mesh {
    const m = new THREE.Mesh(this.geo.unitBox, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    parent.add(m);
    return m;
  }

  private addCyl(
    parent: THREE.Object3D,
    radius: number,
    h: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    hiRes = false
  ): THREE.Mesh {
    const m = new THREE.Mesh(hiRes ? this.geo.cyl12 : this.geo.cyl8, mat);
    m.scale.set(radius * 2, h, radius * 2);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  private addSphere(
    parent: THREE.Object3D,
    rx: number,
    ry: number,
    rz: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    hemi = false
  ): THREE.Mesh {
    const m = new THREE.Mesh(hemi ? this.geo.hemi8 : this.geo.sphere8, mat);
    m.scale.set(rx * 2, ry * 2, rz * 2);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }

  // ---------------------------------------------------------------------------
  // Building Assembly (Hollow Rapier3D Hull + Upper Stories + Exterior + Interior)
  // ---------------------------------------------------------------------------

  private buildStore(def: StoreDef): void {
    const halfW = def.width * 0.5;
    const halfD = def.depth * 0.5;
    const halfSpan = Math.max(halfW, halfD);

    if (isOnAnyRoad(def.cx, def.cz, 0.5)) {
      console.warn(`[WalkInStoreBuilder] Store "${def.id}" center (${def.cx},${def.cz}) overlaps road!`);
    }

    const sin = Math.sin(def.rotY);
    const cos = Math.cos(def.rotY);
    const toWorld = (lx: number, ly: number, lz: number, baseY: number): THREE.Vector3 =>
      new THREE.Vector3(def.cx + lx * cos + lz * sin, baseY + ly, def.cz - lx * sin + lz * cos);

    // Sample terrain across the building footprint & doorway threshold
    let minH = Infinity;
    let maxH = -Infinity;
    for (const sx of [-halfW, 0, halfW]) {
      for (const sz of [-halfD, 0, halfD]) {
        const p = toWorld(sx, 0, sz, 0);
        const h = getTerrainHeight(p.x, p.z);
        if (h < minH) minH = h;
        if (h > maxH) maxH = h;
      }
    }
    const doorGround = toWorld(0, 0, halfD + 0.4, 0);
    const frontH = def.useCustomPadY !== undefined ? def.useCustomPadY : getTerrainHeight(doorGround.x, doorGround.z);
    const isCountry = def.district === 'countryside';
    const outsideSurfaceY = isCountry ? frontH : frontH + WORLD.SIDEWALK_HEIGHT;
    const floorY = def.useCustomPadY !== undefined
      ? def.useCustomPadY + 0.04
      : Math.max(frontH, maxH) + (isCountry ? 0.04 : WORLD.SIDEWALK_HEIGHT + 0.05);

    const quat = new THREE.Quaternion().setFromAxisAngle(UP_AXIS, def.rotY);
    const storeGroup = new THREE.Group();
    storeGroup.position.set(def.cx, floorY, def.cz);
    storeGroup.rotation.y = def.rotY;
    this.scene.add(storeGroup);

    const addCollider = (
      lx: number,
      ly: number,
      lz: number,
      hx: number,
      hy: number,
      hz: number,
      material: 'concrete' | 'wood' | 'metal' = 'concrete'
    ): void => {
      const wp = toWorld(lx, ly, lz, floorY);
      this.physics.addStaticBox(
        wp.x,
        wp.y,
        wp.z,
        hx,
        hy,
        hz,
        { kind: 'building', id: def.id, material },
        0.9,
        WORLD_MASK,
        quat
      );
    };

    // Outer footprint registration (occupiedRects + BUILDING_FOOTPRINTS)
    const isRotated90 = Math.abs(Math.abs(def.rotY) - Math.PI * 0.5) < 0.25;
    const halfExtX = (isRotated90 ? halfD : halfW) + 0.35;
    const halfExtZ = (isRotated90 ? halfW : halfD) + 0.35;
    const totalH = GROUND_TOTAL_H + Math.max(0, def.stories - 1) * STORY_H;
    this.occupiedRects.push({
      minX: def.cx - halfExtX,
      maxX: def.cx + halfExtX,
      minZ: def.cz - halfExtZ,
      maxZ: def.cz + halfExtZ,
    });
    BUILDING_FOOTPRINTS.push({
      x: def.cx,
      z: def.cz,
      w: halfExtX * 2,
      d: halfExtZ * 2,
      h: totalH,
      color: def.facadeTintHex,
    });

    const entryWorld = toWorld(0, 0.2, halfD + 1.8, floorY);
    this.storeLocations.push({
      id: def.id,
      name: def.name,
      district: def.district,
      theme: def.theme,
      entryPos: [entryWorld.x, floorY, entryWorld.z],
    });

    // Materials for this store
    const extMat = this.getFacadeMaterial(def.facadeStyle, def.facadeTintHex);
    const groundWallMat = this.getStdMat(def.wallColorHex, 0.78, 0.05);
    const trimMat = this.getStdMat(def.trimHex, 0.48, 0.22);
    const darkMetalMat = this.getStdMat(0x1f242b, 0.38, 0.75);
    const floorMat = this.getFloorMaterial(def.floorKind);
    const ceilingMat = this.getStdMat(def.district === 'countryside' && !def.isDiner ? 0x5c3c28 : 0xe5e0d6, 0.88, 0.02);
    const concMat = this.getStdMat(0x888b8d, 0.9, 0.04, this.textures.concreteMap);

    // 1. Foundation Plinth (seals hill slope under building without blocking doorway)
    const minGroundLocal = Math.min(minH - 2.2 - floorY, -0.35);
    const plinthH = Math.max(0.5, -0.24 - minGroundLocal);
    this.addBox(storeGroup, def.width + 0.16, plinthH, def.depth + 0.16, 0, -0.24 - plinthH * 0.5, 0, concMat);

    // 2. Floor Slab (top strictly at local y = 0)
    this.addBox(storeGroup, def.width, 0.24, def.depth, 0, -0.12, 0, floorMat, false, true);
    addCollider(0, -0.14, 0, halfW, 0.14, halfD, def.floorKind === 'wood' ? 'wood' : 'concrete');

    // 3. Flush Sloped Entrance Apron Ramp from doorway (y=0) to sidewalk/ground outside
    const rise = Math.max(0.0, floorY - outsideSurfaceY);
    if (rise > 0.02) {
      const rampLen = THREE.MathUtils.clamp(rise * 3.0 + 1.0, 1.2, 2.7);
      const slopeAng = Math.atan2(rise, rampLen);
      const rampHyp = Math.hypot(rampLen, rise);
      const rampGeo = this.geo.unitBox;
      const rampMesh = new THREE.Mesh(rampGeo, concMat);
      rampMesh.scale.set(DOOR_W + 0.8, 0.18, rampHyp);
      rampMesh.position.set(0, -rise * 0.5 - 0.08, halfD + rampLen * 0.5 - 0.04);
      rampMesh.rotation.x = slopeAng;
      rampMesh.receiveShadow = true;
      storeGroup.add(rampMesh);

      const rampQuat = quat.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), slopeAng));
      const rw = toWorld(0, -rise * 0.5 - 0.08, halfD + rampLen * 0.5 - 0.04, floorY);
      this.physics.addStaticBox(
        rw.x,
        rw.y,
        rw.z,
        (DOOR_W + 0.8) * 0.5,
        0.09,
        rampHyp * 0.5,
        { kind: 'ground', id: `${def.id}_ramp`, material: 'concrete' },
        0.95,
        WORLD_MASK,
        rampQuat
      );
    }

    // 4. Ceiling / Upper-Story Base Slab (bottom at 4.35, top at 4.60)
    this.addBox(storeGroup, def.width, 0.25, def.depth, 0, 4.475, 0, ceilingMat);
    addCollider(0, 4.475, 0, halfW, 0.125, halfD, 'concrete');

    // 5. Left, Right, Back Solid Walls (hollow interior!)
    const wallH = INNER_CEILING_Y;
    this.addBox(storeGroup, WALL_T, wallH, def.depth, -halfW + WALL_T * 0.5, wallH * 0.5, 0, groundWallMat, true, true);
    addCollider(-halfW + WALL_T * 0.5, wallH * 0.5, 0, WALL_T * 0.5, wallH * 0.5, halfD);

    this.addBox(storeGroup, WALL_T, wallH, def.depth, halfW - WALL_T * 0.5, wallH * 0.5, 0, groundWallMat, true, true);
    addCollider(halfW - WALL_T * 0.5, wallH * 0.5, 0, WALL_T * 0.5, wallH * 0.5, halfD);

    this.addBox(storeGroup, def.width, wallH, WALL_T, 0, wallH * 0.5, -halfD + WALL_T * 0.5, groundWallMat, true, true);
    addCollider(0, wallH * 0.5, -halfD + WALL_T * 0.5, halfW, wallH * 0.5, WALL_T * 0.5);

    // 6. Front Wall with True Open Doorway (3.0m wide × 3.05m tall) + Shatterable Plate-Glass Windows!
    const frontZ = halfD - WALL_T * 0.5;
    const segW = halfW - DOOR_W * 0.5;
    const headerH = GROUND_TOTAL_H - DOOR_H;
    const headerY = DOOR_H + headerH * 0.5;
    const pilasterW = 0.52;
    const glassH = DOOR_H - WAINSCOT_H;
    const glassY = WAINSCOT_H + glassH * 0.5;

    // Doorway transom header above open entrance
    this.addBox(storeGroup, DOOR_W, headerH, WALL_T, 0, headerY, frontZ, groundWallMat, true);
    addCollider(0, headerY, frontZ, DOOR_W * 0.5, headerH * 0.5, WALL_T * 0.5);

    // Steel doorway jamb frame + open leaf glass doors swung flat inward (±84°)
    for (const side of [-1, 1]) {
      this.addBox(storeGroup, 0.12, DOOR_H, 0.34, side * (DOOR_W * 0.5 + 0.04), DOOR_H * 0.5, frontZ, darkMetalMat);
      // Open door leaf swung cleanly inside behind jamb so 3.0m opening stays fully clear
      const leaf = new THREE.Group();
      leaf.position.set(side * (DOOR_W * 0.5 - 0.05), DOOR_H * 0.48, frontZ - 0.14);
      leaf.rotation.y = side * (Math.PI * 0.47);
      const leafGlass = this.getGlassMat(0xcbe8ff, 0.32);
      this.addBox(leaf, 0.08, DOOR_H * 0.92, 0.9, 0, 0, -0.45, leafGlass);
      this.addBox(leaf, 0.1, DOOR_H * 0.94, 0.1, 0, 0, -0.05, darkMetalMat);
      this.addBox(leaf, 0.1, DOOR_H * 0.94, 0.1, 0, 0, -0.85, darkMetalMat);
      this.addBox(leaf, 0.1, 0.12, 0.9, 0, DOOR_H * 0.42, -0.45, darkMetalMat);
      this.addBox(leaf, 0.1, 0.12, 0.9, 0, -DOOR_H * 0.42, -0.45, darkMetalMat);
      storeGroup.add(leaf);

      // Flanking bay (left & right of doorway)
      const bayCenter = side * (DOOR_W * 0.5 + segW * 0.5);
      // Wainscot bulkhead below window
      this.addBox(storeGroup, segW, WAINSCOT_H, WALL_T, bayCenter, WAINSCOT_H * 0.5, frontZ, groundWallMat, true);
      addCollider(bayCenter, WAINSCOT_H * 0.5, frontZ, segW * 0.5, WAINSCOT_H * 0.5, WALL_T * 0.5);
      // Upper header above window
      this.addBox(storeGroup, segW, headerH, WALL_T, bayCenter, headerY, frontZ, groundWallMat, true);
      addCollider(bayCenter, headerY, frontZ, segW * 0.5, headerH * 0.5, WALL_T * 0.5);

      // Inner & outer masonry pilasters framing the plate-glass storefront window
      const innerPilasterX = side * (DOOR_W * 0.5 + pilasterW * 0.5);
      const outerPilasterX = side * (halfW - pilasterW * 0.5);
      this.addBox(storeGroup, pilasterW, glassH, WALL_T, innerPilasterX, glassY, frontZ, trimMat, true);
      addCollider(innerPilasterX, glassY, frontZ, pilasterW * 0.5, glassH * 0.5, WALL_T * 0.5);
      this.addBox(storeGroup, pilasterW, glassH, WALL_T, outerPilasterX, glassY, frontZ, trimMat, true);
      addCollider(outerPilasterX, glassY, frontZ, pilasterW * 0.5, glassH * 0.5, WALL_T * 0.5);

      // Window sill & slim mullions
      this.addBox(storeGroup, segW - pilasterW * 2, 0.08, 0.36, bayCenter, WAINSCOT_H + 0.02, frontZ, trimMat);

      // Shatterable plate-glass window registered via DestructibleManager.addGlassPane
      const winW = segW - pilasterW * 2;
      if (winW > 0.6) {
        const glassWorld = toWorld(bayCenter, glassY, frontZ, floorY);
        this.destructibles.addGlassPane(
          glassWorld.x,
          glassWorld.y,
          glassWorld.z,
          winW,
          glassH,
          def.rotY,
          undefined,
          8
        );
      }
    }

    // 7. Upper Stories (stories >= 2 sit cleanly above y = 4.6m)
    if (def.stories >= 2) {
      const upperH = (def.stories - 1) * STORY_H;
      const upperCY = GROUND_TOTAL_H + upperH * 0.5;
      this.addBox(storeGroup, def.width + 0.04, upperH, def.depth + 0.04, 0, upperCY, 0, extMat, true, true);
      addCollider(0, upperCY, 0, halfW, upperH * 0.5, halfD);

      // Cornice band & rooftop parapet
      this.addBox(storeGroup, def.width + 0.55, 0.48, def.depth + 0.55, 0, totalH + 0.14, 0, trimMat);
      this.addBox(storeGroup, def.width + 0.16, 0.72, 0.35, 0, totalH + 0.62, halfD - 0.1, extMat);
      this.addBox(storeGroup, def.width + 0.16, 0.72, 0.35, 0, totalH + 0.62, -halfD + 0.1, extMat);

      // Belt trim between ground floor & upper stories
      this.addBox(storeGroup, def.width + 0.38, 0.28, def.depth + 0.38, 0, GROUND_TOTAL_H + 0.08, 0, trimMat);

      // Rooftop HVAC box or water tank detail for skyline variety
      if (def.stories >= 4) {
        this.addBox(storeGroup, 2.2, 1.1, 1.8, -halfW * 0.35, totalH + 0.9, -halfD * 0.25, darkMetalMat);
      }
      if (def.district === 'chinatown' && def.stories >= 5) {
        // Classic rooftop water tank silhouette
        this.addCyl(storeGroup, 1.05, 1.85, halfW * 0.32, totalH + 1.85, -halfD * 0.2, this.getStdMat(0x6e4b2e, 0.85, 0.05), true);
        this.addBox(storeGroup, 0.14, 1.1, 0.14, halfW * 0.32 - 0.65, totalH + 0.65, -halfD * 0.2 - 0.65, darkMetalMat);
        this.addBox(storeGroup, 0.14, 1.1, 0.14, halfW * 0.32 + 0.65, totalH + 0.65, -halfD * 0.2 + 0.65, darkMetalMat);
      }
    } else {
      // Single-story roof parapet / retro streamline chrome trim (Countryside Diner)
      const roofTrimMat = def.isDiner ? this.getStdMat(0xe2e8f0, 0.2, 0.88) : trimMat;
      this.addBox(storeGroup, def.width + 0.5, 0.42, def.depth + 0.5, 0, GROUND_TOTAL_H + 0.18, 0, roofTrimMat);
      if (def.isDiner) {
        const neonBand = this.getEmissiveBasic(0xff3355, 1.0, 2.2);
        this.addBox(storeGroup, def.width + 0.56, 0.14, 0.12, 0, GROUND_TOTAL_H + 0.44, halfD + 0.28, neonBand);
      }
    }

    // Ornate Chinatown Pagoda Eave on select landmarks
    if (def.hasPagodaEave) {
      const greenTile = this.getStdMat(0x15803d, 0.38, 0.22);
      const goldTrim = this.getStdMat(0xf59e0b, 0.3, 0.65);
      this.addBox(storeGroup, def.width + 0.9, 0.38, 1.65, 0, GROUND_TOTAL_H + 0.26, halfD + 0.68, greenTile);
      this.addBox(storeGroup, def.width + 1.1, 0.12, 1.85, 0, GROUND_TOTAL_H + 0.08, halfD + 0.72, goldTrim);
      for (const side of [-1, 1]) {
        const tip = this.addBox(storeGroup, 0.9, 0.22, 1.4, side * (halfW + 0.58), GROUND_TOTAL_H + 0.46, halfD + 0.78, greenTile);
        tip.rotation.z = side * 0.42;
      }
    }

    // 8. Exterior Signage, Striped Awning & Vertical Overhanging Bilingual Signs
    this.buildExteriorSignageAndDetails(storeGroup, def, halfW, halfD, darkMetalMat);

    // 9. Realistic Multi-Part Interior inside distance-culled finePropGroup
    const finePropGroup = new THREE.Group();
    storeGroup.add(finePropGroup);
    storeGroup.updateMatrixWorld(true);

    this.buildInteriorLightingFixtures(finePropGroup, def, halfW, halfD);
    this.buildMenuBoardOnBackWall(finePropGroup, def, halfD);
    this.populateInteriorByArchetype(finePropGroup, storeGroup, def, halfW, halfD);

    // Initial visibility check will be updated every frame in update(cameraPos)
    this.stores.push({
      id: def.id,
      cx: def.cx,
      cy: floorY,
      cz: def.cz,
      lightHex: def.lightHex,
      finePropGroup,
      visible: true,
    });
  }

  private buildExteriorSignageAndDetails(
    storeGroup: THREE.Group,
    def: StoreDef,
    halfW: number,
    halfD: number,
    darkMetalMat: THREE.Material
  ): void {
    // Striped fabric awning over front facade (above 3.05m doorway)
    const awnTex = this.textures.makeAwningTexture(def.awningA, def.awningB);
    const awnMat = this.getStdMat(0xffffff, 0.85, 0.04, awnTex);
    const awnW = def.width - 0.5;
    const awning = this.addBox(storeGroup, awnW, 0.12, 1.9, 0, 3.36, halfD + 0.86, awnMat, true);
    awning.rotation.x = 0.24;
    // Scalloped front valance bar
    this.addBox(storeGroup, awnW, 0.28, 0.08, 0, 3.02, halfD + 1.76, this.getStdMat(def.awningA, 0.82, 0.04));

    // Horizontal fascia signboard directly above the awning on solid transom wall
    const fasciaTex = this.textures.makeStorefrontTexture(def.name.toUpperCase().slice(0, 22), def.menuTitle, def.accentHex, def.wallColorHex);
    const fasciaMat = new THREE.MeshStandardMaterial({
      map: fasciaTex.map,
      emissiveMap: fasciaTex.emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.65,
      roughness: 0.35,
      metalness: 0.15,
    });
    this.nightMaterials.push(fasciaMat);
    const fascia = new THREE.Mesh(this.geo.unitPlane, fasciaMat);
    fascia.scale.set(Math.min(def.width - 1.2, 10.6), 0.92, 1);
    fascia.position.set(0, 4.02, halfD + 0.08);
    storeGroup.add(fascia);
    // Fascia metal border frame
    this.addBox(storeGroup, Math.min(def.width - 1.0, 10.8), 1.0, 0.12, 0, 4.02, halfD + 0.01, darkMetalMat);

    // Dense Chinatown overhanging vertical bilingual signs (red, yellow, green, white)
    if (def.sign) {
      this.mountVerticalSign(storeGroup, def.sign, halfW - 1.6, 7.2, halfD + 1.45, 1.15, 4.3, darkMetalMat);
    }
    if (def.sign2) {
      this.mountVerticalSign(storeGroup, def.sign2, -halfW + 1.8, def.stories >= 5 ? 9.6 : 6.4, halfD + 1.85, 1.08, 3.9, darkMetalMat);
    }

    // Iron fire escapes on upper stories
    if (def.hasFireEscape && def.stories >= 3) {
      const floors = Math.min(4, def.stories - 1);
      for (let f = 1; f <= floors; f++) {
        const fy = GROUND_TOTAL_H + (f - 0.5) * STORY_H - 0.7;
        const fx = f % 2 === 0 ? -halfW * 0.25 : halfW * 0.25;
        // Balcony grating deck
        this.addBox(storeGroup, 3.4, 0.1, 1.05, fx, fy, halfD + 0.56, darkMetalMat);
        // Front & side railing bars
        this.addBox(storeGroup, 3.4, 0.08, 0.08, fx, fy + 0.85, halfD + 1.06, darkMetalMat);
        this.addBox(storeGroup, 0.08, 0.85, 0.08, fx - 1.65, fy + 0.42, halfD + 1.06, darkMetalMat);
        this.addBox(storeGroup, 0.08, 0.85, 0.08, fx + 1.65, fy + 0.42, halfD + 1.06, darkMetalMat);
        this.addBox(storeGroup, 0.08, 0.85, 0.08, fx, fy + 0.42, halfD + 1.06, darkMetalMat);
        // Angled drop ladder to floor below
        if (f > 1) {
          const ladder = this.addBox(storeGroup, 0.45, STORY_H + 0.2, 0.06, fx + 0.85, fy - STORY_H * 0.5, halfD + 0.78, darkMetalMat);
          ladder.rotation.z = 0.25;
        }
      }
    }

    // Chinatown sidewalk produce/flower stall neatly tucked beside window (never blocking doorway!)
    if (def.hasSidewalkStall) {
      const woodMat = this.getStdMat(0x7c5332, 0.88, 0.03);
      for (const side of [-1, 1]) {
        const sx = side * (halfW - 2.25);
        const sz = halfD + 0.92;
        this.addBox(storeGroup, 2.3, 0.65, 0.92, sx, 0.32, sz, woodMat);
        const fruitColors = side < 0 ? [0xf97316, 0xfacc15, 0xdc2626] : [0x22c55e, 0x84cc16, 0xef4444];
        for (let k = 0; k < 3; k++) {
          const crateX = sx + (k - 1) * 0.72;
          const tilted = this.addBox(storeGroup, 0.66, 0.18, 0.72, crateX, 0.72, sz, this.getStdMat(0x9a6f44, 0.9, 0.02));
          tilted.rotation.x = 0.22;
          const fMat = this.getStdMat(fruitColors[k], 0.55, 0.04);
          this.addSphere(storeGroup, 0.12, 0.11, 0.12, crateX - 0.14, 0.85, sz + 0.08, fMat);
          this.addSphere(storeGroup, 0.12, 0.11, 0.12, crateX + 0.12, 0.85, sz + 0.05, fMat);
          this.addSphere(storeGroup, 0.11, 0.1, 0.11, crateX, 0.89, sz - 0.12, fMat);
        }
      }
    }
  }

  private mountVerticalSign(
    storeGroup: THREE.Group,
    spec: BilingualSignSpec,
    lx: number,
    ly: number,
    lz: number,
    signW: number,
    signH: number,
    bracketMat: THREE.Material
  ): void {
    const tex = this.textures.makeVerticalBilingualSign(spec.chinese, spec.english, spec.bg, spec.text, spec.border);
    const faceMat = new THREE.MeshStandardMaterial({
      map: tex.map,
      emissiveMap: tex.emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.75,
      roughness: 0.3,
      metalness: 0.12,
    });
    this.nightMaterials.push(faceMat);

    // Projecting perpendicular box (so both sides facing up/down the street are clearly legible!)
    const signBox = new THREE.Mesh(this.geo.unitBox, [
      faceMat, // +X side
      faceMat, // -X side
      bracketMat,
      bracketMat,
      bracketMat,
      bracketMat,
    ]);
    signBox.scale.set(0.22, signH, signW);
    signBox.position.set(lx, ly, lz);
    signBox.castShadow = true;
    storeGroup.add(signBox);

    // Twin horizontal iron wall brackets anchoring sign to facade
    const bracketLen = Math.max(0.8, lz - (lz - signW * 0.5 - 0.85));
    this.addBox(storeGroup, 0.08, 0.08, bracketLen, lx, ly + signH * 0.34, lz - bracketLen * 0.45, bracketMat);
    this.addBox(storeGroup, 0.08, 0.08, bracketLen, lx, ly - signH * 0.34, lz - bracketLen * 0.45, bracketMat);
  }

  private buildInteriorLightingFixtures(
    finePropGroup: THREE.Group,
    def: StoreDef,
    halfW: number,
    halfD: number
  ): void {
    const cordMat = this.getStdMat(0x1f242b, 0.5, 0.7);
    const lampMat = this.getEmissiveBasic(def.lightHex, 1.15, 1.85);
    const isChinatownLantern = def.district === 'chinatown' && ['dim_sum', 'noodle_chowder', 'roast_duck', 'mahjong_parlor', 'calligraphy', 'curio_jewelry'].includes(def.archetype);

    if (isChinatownLantern) {
      const redSilk = this.getEmissiveBasic(0xff3b2f, 1.0, 2.0);
      const goldCap = this.getStdMat(0xf59e0b, 0.35, 0.7);
      for (const lx of [-halfW * 0.45, 0, halfW * 0.45]) {
        for (const lz of [-halfD * 0.28, halfD * 0.32]) {
          this.addCyl(finePropGroup, 0.015, 0.85, lx, INNER_CEILING_Y - 0.42, lz, cordMat);
          this.addSphere(finePropGroup, 0.34, 0.4, 0.34, lx, INNER_CEILING_Y - 0.96, lz, redSilk);
          this.addCyl(finePropGroup, 0.14, 0.08, lx, INNER_CEILING_Y - 0.58, lz, goldCap);
          this.addCyl(finePropGroup, 0.12, 0.08, lx, INNER_CEILING_Y - 1.32, lz, goldCap);
        }
      }
    } else if (def.district === 'financial' || def.archetype === 'laundromat' || def.archetype === 'pharmacy_minimart') {
      // Modern recessed linear LED ceiling troffers
      const trimMat = this.getStdMat(0xdbe2e8, 0.4, 0.5);
      for (const lx of [-halfW * 0.44, halfW * 0.44]) {
        for (const lz of [-halfD * 0.3, halfD * 0.25]) {
          this.addBox(finePropGroup, 1.5, 0.08, 0.65, lx, INNER_CEILING_Y - 0.04, lz, trimMat);
          this.addBox(finePropGroup, 1.38, 0.05, 0.54, lx, INNER_CEILING_Y - 0.07, lz, lampMat);
        }
      }
    } else {
      // Warm industrial/cafe pendant lamps with metal bell shades
      const shadeMat = this.getStdMat(def.isDiner ? 0xdc2626 : 0x26292e, 0.38, 0.62);
      for (const lx of [-halfW * 0.46, 0, halfW * 0.46]) {
        for (const lz of [-halfD * 0.25, halfD * 0.25]) {
          this.addCyl(finePropGroup, 0.015, 0.72, lx, INNER_CEILING_Y - 0.36, lz, cordMat);
          this.addSphere(finePropGroup, 0.26, 0.16, 0.26, lx, INNER_CEILING_Y - 0.74, lz, shadeMat, true);
          this.addSphere(finePropGroup, 0.11, 0.11, 0.11, lx, INNER_CEILING_Y - 0.82, lz, lampMat);
        }
      }
    }
  }

  private buildMenuBoardOnBackWall(finePropGroup: THREE.Group, def: StoreDef, halfD: number): void {
    const tex = this.textures.makeMenuBoardTexture(def.menuTitle, def.menuItems, def.accentHex, '#11161d');
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      emissiveMap: tex.emissiveMap,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.1,
    });
    this.nightMaterials.push(mat);

    const frame = this.getStdMat(0x1f242b, 0.4, 0.65);
    const mz = -halfD + WALL_T + 0.08;
    this.addBox(finePropGroup, 4.9, 2.05, 0.1, 0, 2.95, mz - 0.02, frame);
    const board = new THREE.Mesh(this.geo.unitPlane, mat);
    board.scale.set(4.7, 1.85, 1);
    board.position.set(0, 2.95, mz + 0.04);
    finePropGroup.add(board);
  }

  // ---------------------------------------------------------------------------
  // Multi-Part Interior Prop Builders (No bare box shapes!)
  // ---------------------------------------------------------------------------

  private buildCheckoutCounter(
    parent: THREE.Group,
    x: number,
    z: number,
    len: number,
    rotY: number,
    bodyHex: string | number,
    topHex: string | number,
    withPos = true
  ): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const kickMat = this.getStdMat(0x17191d, 0.75, 0.2);
    const bodyMat = this.getStdMat(bodyHex, 0.62, 0.08);
    const topMat = this.getStdMat(topHex, 0.25, 0.15);
    const metalMat = this.getStdMat(0x2d333b, 0.35, 0.8);
    const screenMat = this.getEmissiveBasic(0x38bdf8, 0.9, 1.35);

    this.addBox(g, len - 0.12, 0.12, 0.72, 0, 0.06, -0.04, kickMat);
    this.addBox(g, len, 0.82, 0.84, 0, 0.53, 0, bodyMat);
    // Decorative vertical panel slats along front face
    const slats = Math.max(3, Math.floor(len / 0.55));
    for (let i = 0; i < slats; i++) {
      const sx = -len * 0.45 + (i / Math.max(1, slats - 1)) * (len * 0.9);
      this.addBox(g, 0.04, 0.7, 0.04, sx, 0.52, 0.43, kickMat);
    }
    this.addBox(g, len + 0.14, 0.08, 1.02, 0, 0.98, 0.02, topMat);

    if (withPos) {
      // Cash drawer + POS swivel monitor + card terminal
      const px = len * 0.24;
      this.addBox(g, 0.44, 0.1, 0.38, px, 1.07, -0.06, metalMat);
      this.addCyl(g, 0.035, 0.22, px, 1.2, -0.1, metalMat);
      const mon = this.addBox(g, 0.38, 0.26, 0.04, px, 1.36, -0.08, metalMat);
      mon.rotation.x = -0.22;
      const scr = this.addBox(g, 0.33, 0.21, 0.01, px, 1.36, -0.055, screenMat);
      scr.rotation.x = -0.22;
      this.addBox(g, 0.14, 0.06, 0.2, px - 0.36, 1.05, 0.22, metalMat);
    }

    parent.add(g);
    return g;
  }

  private buildPastryCase(parent: THREE.Group, x: number, z: number, len: number, rotY: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const baseMat = this.getStdMat(0x523926, 0.65, 0.08);
    const frameMat = this.getStdMat(0xcbd5e1, 0.25, 0.85);
    const glassMat = this.getGlassMat(0xe2f3ff, 0.34);
    const trayMat = this.getStdMat(0xd6d3d1, 0.4, 0.45);
    const bunMat = this.getStdMat(0xd97706, 0.72, 0.02);
    const tartMat = this.getStdMat(0xfacc15, 0.55, 0.02);

    this.addBox(g, len, 0.76, 0.86, 0, 0.38, 0, baseMat);
    this.addBox(g, len + 0.06, 0.06, 0.9, 0, 0.78, 0, frameMat);
    // Glass vitrine enclosure
    this.addBox(g, len - 0.04, 0.62, 0.76, 0, 1.12, 0, glassMat);
    this.addBox(g, len, 0.04, 0.78, 0, 1.44, 0, frameMat);
    // Two stocked pastry trays inside
    for (const ty of [0.88, 1.18]) {
      this.addBox(g, len - 0.2, 0.025, 0.54, 0, ty, 0, trayMat);
      const cols = Math.max(3, Math.floor((len - 0.4) / 0.34));
      for (let i = 0; i < cols; i++) {
        const bx = -(len - 0.6) * 0.5 + (i / Math.max(1, cols - 1)) * (len - 0.6);
        this.addSphere(g, 0.1, 0.065, 0.1, bx, ty + 0.06, 0.1, i % 2 === 0 ? bunMat : tartMat);
        this.addSphere(g, 0.095, 0.06, 0.095, bx, ty + 0.055, -0.12, i % 2 === 0 ? tartMat : bunMat);
      }
    }
    // Pie dome cloche on top
    this.addCyl(g, 0.18, 0.03, -len * 0.25, 1.48, 0, trayMat, true);
    this.addSphere(g, 0.16, 0.14, 0.16, -len * 0.25, 1.5, 0, glassMat, true);
    parent.add(g);
  }

  private buildStockedShelf(
    parent: THREE.Group,
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rotY: number,
    seed: number,
    palette: string[]
  ): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const goodsTex = this.textures.makeShelfGoodsTexture(seed, palette);
    const goodsMat = this.getStdMat(0xffffff, 0.58, 0.06, goodsTex);
    const frameMat = this.getStdMat(0x2d241f, 0.62, 0.3);

    this.addBox(g, w, h, d - 0.04, 0, h * 0.5, 0, frameMat);
    const frontFace = new THREE.Mesh(this.geo.unitPlane, goodsMat);
    frontFace.scale.set(w - 0.12, h - 0.16, 1);
    frontFace.position.set(0, h * 0.5, d * 0.5 - 0.01);
    g.add(frontFace);
    // Double-sided goods texture when freestanding gondola
    if (d >= 0.6) {
      const backFace = new THREE.Mesh(this.geo.unitPlane, goodsMat);
      backFace.scale.set(w - 0.12, h - 0.16, 1);
      backFace.rotation.y = Math.PI;
      backFace.position.set(0, h * 0.5, -d * 0.5 + 0.01);
      g.add(backFace);
    }
    // Top cap overhang
    this.addBox(g, w + 0.08, 0.08, d + 0.08, 0, h + 0.04, 0, frameMat);
    parent.add(g);
  }

  private buildBeverageCooler(parent: THREE.Group, x: number, z: number, w: number, rotY: number, seed: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const steelMat = this.getStdMat(0xcbd5e1, 0.32, 0.78);
    const insideTex = this.textures.makeShelfGoodsTexture(seed + 77, ['#0ea5e9', '#22c55e', '#ef4444', '#facc15', '#f8fafc', '#f97316']);
    const insideMat = new THREE.MeshStandardMaterial({
      map: insideTex,
      emissiveMap: insideTex,
      emissive: new THREE.Color(0xdcf0ff),
      emissiveIntensity: 0.6,
      roughness: 0.35,
    });
    this.nightMaterials.push(insideMat);
    const glassMat = this.getGlassMat(0xdbeafe, 0.25);

    this.addBox(g, w, 2.25, 0.72, 0, 1.125, 0, steelMat);
    const goods = new THREE.Mesh(this.geo.unitPlane, insideMat);
    goods.scale.set(w - 0.18, 1.88, 1);
    goods.position.set(0, 1.14, 0.37);
    g.add(goods);
    this.addBox(g, w - 0.12, 1.92, 0.03, 0, 1.14, 0.39, glassMat);
    // Door center mullion & chrome pull handles
    this.addBox(g, 0.06, 1.96, 0.05, 0, 1.14, 0.41, steelMat);
    this.addBox(g, 0.03, 0.44, 0.06, -0.1, 1.15, 0.43, this.getStdMat(0x1f2937, 0.3, 0.8));
    this.addBox(g, 0.03, 0.44, 0.06, 0.1, 1.15, 0.43, this.getStdMat(0x1f2937, 0.3, 0.8));
    parent.add(g);
  }

  private buildEspressoMachine(parent: THREE.Group, x: number, y: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const steel = this.getStdMat(0xe2e8f0, 0.2, 0.9);
    const brass = this.getStdMat(0xd97706, 0.28, 0.85);
    const dark = this.getStdMat(0x1c1917, 0.5, 0.3);
    const cup = this.getStdMat(0xf8fafc, 0.28, 0.05);

    this.addBox(g, 0.78, 0.42, 0.48, 0, 0.21, 0, steel);
    this.addBox(g, 0.8, 0.06, 0.5, 0, 0.42, 0, brass);
    // Dual group heads & portafilters
    for (const gx of [-0.18, 0.18]) {
      this.addCyl(g, 0.065, 0.08, gx, 0.24, 0.26, brass);
      this.addCyl(g, 0.02, 0.16, gx, 0.22, 0.34, dark).rotation.x = Math.PI * 0.5;
    }
    // Steam wands
    this.addCyl(g, 0.012, 0.18, -0.32, 0.19, 0.27, steel).rotation.z = 0.2;
    this.addCyl(g, 0.012, 0.18, 0.32, 0.19, 0.27, steel).rotation.z = -0.2;
    // Cups on top warmer
    for (const cx of [-0.22, 0, 0.22]) {
      this.addCyl(g, 0.045, 0.07, cx, 0.49, -0.05, cup);
    }
    // Adjacent coffee grinder with clear bean hopper
    this.addBox(g, 0.22, 0.32, 0.24, 0.58, 0.16, 0, dark);
    this.addCyl(g, 0.09, 0.22, 0.58, 0.42, 0, this.getStdMat(0x451a03, 0.3, 0.2));
    parent.add(g);
  }

  private buildBarStool(parent: THREE.Group, x: number, z: number, seatHex: string | number, registerDestructible = true): THREE.Group {
    // Center group origin vertically at 0.39m so Rapier3D static/dynamic hitbox matches mesh exactly
    const g = new THREE.Group();
    g.position.set(x, 0.39, z);
    const chrome = this.getStdMat(0xe2e8f0, 0.18, 0.92);
    const seat = this.getStdMat(seatHex, 0.4, 0.08);
    this.addCyl(g, 0.2, 0.03, 0, -0.375, 0, chrome, true);
    this.addCyl(g, 0.03, 0.72, 0, -0.03, 0, chrome);
    const footRing = new THREE.Mesh(this.geo.ring8, chrome);
    footRing.scale.set(0.32, 0.32, 0.32);
    footRing.rotation.x = Math.PI * 0.5;
    footRing.position.y = -0.13;
    g.add(footRing);
    this.addCyl(g, 0.2, 0.09, 0, 0.35, 0, seat, true);
    parent.add(g);
    if (registerDestructible) {
      g.updateMatrixWorld(true);
      this.destructibles.addCustomProp(g, new THREE.Vector3(0.22, 0.39, 0.22), 7, 14, 'metal', 'Bar Stool');
    }
    return g;
  }

  private buildChair(parent: THREE.Group, x: number, z: number, rotY: number, woodHex: string | number, registerDestructible = false): THREE.Group {
    // Center group origin vertically at 0.455m so Rapier3D static/dynamic hitbox matches mesh exactly
    const g = new THREE.Group();
    g.position.set(x, 0.455, z);
    g.rotation.y = rotY;
    const mat = this.getStdMat(woodHex, 0.65, 0.05);
    this.addBox(g, 0.44, 0.06, 0.44, 0, 0.005, 0, mat);
    for (const lx of [-0.17, 0.17]) {
      for (const lz of [-0.17, 0.17]) {
        this.addBox(g, 0.05, 0.44, 0.05, lx, -0.235, lz, mat);
      }
    }
    this.addBox(g, 0.05, 0.46, 0.05, -0.17, 0.245, -0.18, mat);
    this.addBox(g, 0.05, 0.46, 0.05, 0.17, 0.245, -0.18, mat);
    this.addBox(g, 0.4, 0.18, 0.04, 0, 0.365, -0.18, mat);
    parent.add(g);
    if (registerDestructible) {
      g.updateMatrixWorld(true);
      this.destructibles.addCustomProp(g, new THREE.Vector3(0.24, 0.455, 0.24), 6, 12, 'wood', 'Wooden Chair');
    }
    return g;
  }

  private buildDinerBooth(parent: THREE.Group, x: number, z: number, rotY: number, vinylHex: string | number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const vinyl = this.getStdMat(vinylHex, 0.42, 0.08);
    const chrome = this.getStdMat(0xe2e8f0, 0.2, 0.9);
    const tableTop = this.getStdMat(0xf1f5f9, 0.28, 0.12);

    // Table with chrome edge trim & pedestal
    this.addCyl(g, 0.24, 0.04, 0, 0.02, 0, chrome);
    this.addCyl(g, 0.05, 0.74, 0, 0.37, 0, chrome);
    this.addBox(g, 1.32, 0.06, 0.82, 0, 0.75, 0, tableTop);
    this.addBox(g, 1.36, 0.04, 0.86, 0, 0.74, 0, chrome);
    // Condiment bottles on table
    this.addCyl(g, 0.035, 0.16, -0.35, 0.86, 0.1, this.getStdMat(0xdc2626, 0.4, 0.1));
    this.addCyl(g, 0.035, 0.15, -0.25, 0.855, 0.12, this.getStdMat(0xfacc15, 0.4, 0.1));

    // Twin padded benches with ribbed curved backs
    for (const side of [-1, 1]) {
      this.addBox(g, 1.32, 0.44, 0.5, 0, 0.22, side * 0.78, vinyl);
      this.addBox(g, 1.32, 0.58, 0.18, 0, 0.7, side * 0.98, vinyl);
      // Rounded crest bolster
      this.addCyl(g, 0.09, 1.32, 0, 1.0, side * 0.98, vinyl).rotation.z = Math.PI * 0.5;
    }
    parent.add(g);
  }

  private buildRoundTableSet(
    parent: THREE.Group,
    x: number,
    z: number,
    radius: number,
    topHex: string | number,
    chairHex: string | number,
    withLazySusan: boolean,
    registerChairDestructible: boolean
  ): void {
    const iron = this.getStdMat(0x27272a, 0.48, 0.75);
    const top = this.getStdMat(topHex, 0.35, 0.08);
    this.addCyl(parent, 0.28, 0.05, x, 0.025, z, iron, true);
    this.addCyl(parent, 0.055, 0.73, x, 0.37, z, iron);
    this.addCyl(parent, radius, 0.055, x, 0.75, z, top, true);

    if (withLazySusan) {
      this.addCyl(parent, radius * 0.48, 0.04, x, 0.795, z, this.getStdMat(0xf8fafc, 0.25, 0.1), true);
      // Stacked bamboo steamer baskets
      const bamboo = this.getStdMat(0xd6a760, 0.85, 0.02);
      for (const s of [0, 1]) {
        this.addCyl(parent, 0.13, 0.09, x - 0.1, 0.86 + s * 0.09, z + 0.06, bamboo, true);
      }
      this.addCyl(parent, 0.06, 0.13, x + 0.14, 0.88, z - 0.08, this.getStdMat(0xb91c1c, 0.35, 0.1));
    } else {
      // Ceramic mug / vase centerpiece
      this.addCyl(parent, 0.05, 0.12, x, 0.84, z, this.getStdMat(0xf5f5f4, 0.25, 0.08));
    }

    const dist = radius + 0.42;
    this.buildChair(parent, x - dist, z, Math.PI * 0.5, chairHex, registerChairDestructible);
    this.buildChair(parent, x + dist, z, -Math.PI * 0.5, chairHex, false);
  }

  private buildDestructibleVasePedestal(parent: THREE.Group, x: number, z: number, vaseHex: number, label: string): void {
    const ped = this.getStdMat(0x452c1e, 0.55, 0.1);
    this.addBox(parent, 0.62, 0.88, 0.62, x, 0.44, z, ped);
    this.addBox(parent, 0.7, 0.06, 0.7, x, 0.9, z, this.getStdMat(0xd6d3d1, 0.3, 0.15));

    const vase = new THREE.Group();
    // Center group vertically at pedestal top + 0.30m so hitbox wraps full vase height
    vase.position.set(x, 1.23, z);
    const ceramic = this.getStdMat(vaseHex, 0.18, 0.15);
    this.addCyl(vase, 0.12, 0.12, 0, -0.24, 0, ceramic, true);
    this.addSphere(vase, 0.18, 0.24, 0.18, 0, -0.04, 0, ceramic);
    this.addCyl(vase, 0.08, 0.18, 0, 0.19, 0, ceramic, true);
    this.addCyl(vase, 0.11, 0.03, 0, 0.28, 0, this.getStdMat(0xfacc15, 0.3, 0.7), true);
    parent.add(vase);
    vase.updateMatrixWorld(true);
    this.destructibles.addCustomProp(vase, new THREE.Vector3(0.2, 0.3, 0.2), 9, 8, 'glass', label);
  }

  private buildDestructibleCrateStack(parent: THREE.Group, x: number, z: number, matHex: number, label: string): void {
    const crate = new THREE.Group();
    crate.position.set(x, 0.32, z);
    this.addBox(crate, 0.64, 0.64, 0.64, 0, 0, 0, this.getStdMat(matHex, 0.86, 0.04, this.textures.boardwalkMap));
    parent.add(crate);
    crate.updateMatrixWorld(true);
    this.destructibles.addCustomProp(crate, new THREE.Vector3(0.32, 0.32, 0.32), 18, 16, 'wood', label);
  }

  // ---------------------------------------------------------------------------
  // Archetype-Specific Full Multi-Part Interior Furnishings
  // ---------------------------------------------------------------------------

  private populateInteriorByArchetype(
    fine: THREE.Group,
    _storeGroup: THREE.Group,
    def: StoreDef,
    halfW: number,
    halfD: number
  ): void {
    const backZ = -halfD + WALL_T + 0.55;
    const seed = Math.abs(Math.round(def.cx * 13 + def.cz * 7));

    switch (def.archetype) {
      case 'dim_sum': {
        this.buildCheckoutCounter(fine, -halfW * 0.42, backZ + 1.0, 4.2, 0, 0x5c1a16, 0xf1ece3, true);
        this.buildStockedShelf(fine, halfW * 0.42, backZ, 4.0, 2.25, 0.46, 0, seed, def.shelfPalette);
        this.buildRoundTableSet(fine, -halfW * 0.36, 1.35, 0.88, 0xf5f5f4, 0x6b2c20, true, true);
        this.buildRoundTableSet(fine, halfW * 0.36, 1.35, 0.88, 0xf5f5f4, 0x6b2c20, true, true);
        this.buildRoundTableSet(fine, 0, -1.25, 0.82, 0xf5f5f4, 0x6b2c20, true, false);
        break;
      }

      case 'apothecary': {
        // Iconic wall of 36 beveled herb drawers with brass pulls
        const cabMat = this.getStdMat(0x4a2e1a, 0.65, 0.08);
        const drawerMat = this.getStdMat(0x6e4425, 0.58, 0.08);
        const brass = this.getStdMat(0xd4af37, 0.3, 0.85);
        this.addBox(fine, def.width - 2.4, 2.8, 0.55, 0, 1.4, backZ - 0.15, cabMat);
        for (let col = 0; col < 9; col++) {
          for (let row = 0; row < 4; row++) {
            const dx = -((def.width - 3.2) * 0.5) + (col / 8) * (def.width - 3.2);
            const dy = 0.55 + row * 0.58;
            this.addBox(fine, 0.92, 0.46, 0.08, dx, dy, backZ + 0.16, drawerMat);
            this.addBox(fine, 0.16, 0.06, 0.06, dx, dy, backZ + 0.22, brass);
          }
        }
        this.buildCheckoutCounter(fine, 0, -1.0, 6.2, 0, 0x452817, 0xc9b491, true);
        // Ginseng glass jars along counter
        for (const jx of [-2.2, -1.7, -1.2]) {
          this.addCyl(fine, 0.11, 0.34, jx, 1.19, -0.82, this.getGlassMat(0xfef08a, 0.55), true);
          this.addCyl(fine, 0.09, 0.06, jx, 1.38, -0.82, brass, true);
        }
        this.buildStockedShelf(fine, -halfW + 0.65, 0.8, 4.6, 2.15, 0.45, Math.PI * 0.5, seed, def.shelfPalette);
        this.buildDestructibleVasePedestal(fine, halfW - 1.5, 1.8, 0x15803d, 'Ceramic Herb Jar');
        this.buildChair(fine, halfW - 2.2, 0.1, -Math.PI * 0.5, 0x4a2e1a, true);
        break;
      }

      case 'bakery': {
        this.buildPastryCase(fine, -1.8, -0.6, 4.2, 0);
        this.buildCheckoutCounter(fine, 2.4, -0.6, 3.2, 0, 0x5c3a21, 0xebe3d5, true);
        this.buildStockedShelf(fine, -halfW * 0.45, backZ, 4.2, 2.2, 0.46, 0, seed, def.shelfPalette);
        this.buildStockedShelf(fine, halfW * 0.45, backZ, 4.2, 2.2, 0.46, 0, seed + 5, def.shelfPalette);
        this.buildRoundTableSet(fine, -halfW * 0.38, 2.1, 0.58, 0xf8fafc, 0x78350f, false, true);
        this.buildRoundTableSet(fine, halfW * 0.38, 2.1, 0.58, 0xf8fafc, 0x78350f, false, true);
        break;
      }

      case 'curio_jewelry': {
        const velvetHex = def.isJewelry ? 0x7f1d1d : 0x0f766e;
        this.buildPastryCase(fine, -2.1, -1.1, 3.6, 0);
        this.buildCheckoutCounter(fine, 2.0, -1.1, 3.2, 0, 0x3b1a1d, 0xd4af37, true);
        this.buildStockedShelf(fine, 0, backZ, def.width - 4.0, 2.35, 0.46, 0, seed, def.shelfPalette);
        // Sculpted display pedestals with destructible porcelain vases
        this.buildDestructibleVasePedestal(fine, -halfW * 0.44, 1.85, def.isJewelry ? 0xfacc15 : 0x1d4ed8, 'Ming Porcelain Vase');
        this.buildDestructibleVasePedestal(fine, halfW * 0.44, 1.85, velvetHex, 'Jade Curio Urn');
        this.buildDestructibleVasePedestal(fine, 0, 0.65, 0xf8fafc, 'Dynasty Ceramic Vase');
        break;
      }

      case 'noodle_chowder': {
        // Long open bar counter with chrome bar stools & steaming soup cauldrons behind
        this.buildCheckoutCounter(fine, 0, -1.0, Math.min(8.6, def.width - 4.2), 0, 0x5c2b22, 0xd6cfc2, true);
        for (const sx of [-2.8, -1.6, -0.4, 0.8, 2.0]) {
          this.buildBarStool(fine, sx, -0.05, 0xb91c1c, sx === -2.8 || sx === 2.0);
        }
        // Stainless steaming stockpots behind bar
        const steel = this.getStdMat(0xdbe2e8, 0.25, 0.9);
        this.addBox(fine, 5.4, 0.86, 0.8, 0, 0.43, backZ + 0.1, this.getStdMat(0x475569, 0.35, 0.78));
        for (const px of [-1.6, 0, 1.6]) {
          this.addCyl(fine, 0.34, 0.56, px, 1.14, backZ + 0.1, steel, true);
        }
        this.buildDinerBooth(fine, -halfW + 1.8, 1.85, Math.PI * 0.5, 0x8f2424);
        this.buildDinerBooth(fine, halfW - 1.8, 1.85, -Math.PI * 0.5, 0x8f2424);
        break;
      }

      case 'roast_duck': {
        // Glass butcher display rack with hanging glazed ducks
        const steel = this.getStdMat(0xcbd5e1, 0.25, 0.88);
        const glass = this.getGlassMat(0xfff1dc, 0.3);
        const glaze = this.getStdMat(0x9a3412, 0.22, 0.15);
        this.addBox(fine, 5.8, 0.92, 0.9, -1.2, 0.46, -0.8, steel);
        this.addBox(fine, 5.7, 1.15, 0.8, -1.2, 1.5, -0.8, glass);
        this.addCyl(fine, 0.03, 5.5, -1.2, 1.92, -0.8, steel).rotation.z = Math.PI * 0.5;
        for (let i = 0; i < 6; i++) {
          const dx = -3.4 + i * 0.85;
          this.addCyl(fine, 0.015, 0.24, dx, 1.8, -0.8, steel);
          this.addSphere(fine, 0.14, 0.24, 0.12, dx, 1.48, -0.8, glaze);
          this.addCyl(fine, 0.045, 0.16, dx, 1.24, -0.8, glaze);
        }
        // Butcher chopping block
        this.addCyl(fine, 0.44, 0.82, -1.2, 0.41, backZ + 0.9, this.getStdMat(0xd6a760, 0.78, 0.02), true);
        this.buildCheckoutCounter(fine, 3.2, -0.8, 2.8, 0, 0x6b221a, 0xe7e5e4, true);
        this.buildRoundTableSet(fine, halfW * 0.38, 2.1, 0.65, 0xf8fafc, 0x7c2d12, false, true);
        this.buildRoundTableSet(fine, -halfW * 0.38, 2.1, 0.65, 0xf8fafc, 0x7c2d12, false, true);
        break;
      }

      case 'bookstore': {
        this.buildCheckoutCounter(fine, 0, backZ + 1.4, 4.0, 0, 0x452d1d, 0xd6c7b2, true);
        this.buildStockedShelf(fine, -halfW + 0.65, -0.5, 6.2, 2.45, 0.48, Math.PI * 0.5, seed, def.shelfPalette);
        this.buildStockedShelf(fine, halfW - 0.65, -0.5, 6.2, 2.45, 0.48, -Math.PI * 0.5, seed + 11, def.shelfPalette);
        // Freestanding double-sided aisle bookcases
        this.buildStockedShelf(fine, -2.5, 1.1, 3.4, 1.75, 0.66, 0, seed + 22, def.shelfPalette);
        this.buildStockedShelf(fine, 2.5, 1.1, 3.4, 1.75, 0.66, 0, seed + 33, def.shelfPalette);
        this.buildDestructibleCrateStack(fine, -halfW + 2.0, 2.6, 0x8a5a32, 'Book Crate');
        this.buildChair(fine, 0, 1.4, 0, 0x5c3c24, true);
        break;
      }

      case 'tailor_boutique': {
        // Long fabric bolt / suit racks
        const railMat = this.getStdMat(0xd4af37, 0.25, 0.88);
        const fabrics = [0x991b1b, 0x1d4ed8, 0x15803d, 0xfacc15, 0x6b21a8, 0x0f172a];
        for (const side of [-1, 1]) {
          const rx = side * (halfW - 1.6);
          this.addBox(fine, 0.08, 1.75, 0.08, rx, 0.875, -1.8, railMat);
          this.addBox(fine, 0.08, 1.75, 0.08, rx, 0.875, 2.2, railMat);
          this.addBox(fine, 0.06, 0.06, 4.08, rx, 1.72, 0.2, railMat);
          for (let i = 0; i < 6; i++) {
            this.addBox(fine, 0.44, 0.96, 0.14, rx, 1.18, -1.2 + i * 0.56, this.getStdMat(fabrics[i], 0.88, 0.02));
          }
        }
        // Dress form mannequin on stand
        this.addCyl(fine, 0.16, 0.05, -2.5, 0.025, 1.8, railMat);
        this.addCyl(fine, 0.03, 0.85, -2.5, 0.45, 1.8, railMat);
        this.addSphere(fine, 0.2, 0.36, 0.14, -2.5, 1.15, 1.8, this.getStdMat(0xe7dfd1, 0.9, 0.0));
        this.buildCheckoutCounter(fine, 0, -1.6, 4.6, 0, 0x26292e, 0xe2dcd2, true);
        this.buildChair(fine, 2.6, 1.8, -Math.PI * 0.4, 0x3b2a22, true);
        this.buildDestructibleVasePedestal(fine, -halfW + 3.2, 2.0, 0xd4af37, 'Boutique Vase');
        break;
      }

      case 'produce_market': {
        this.buildCheckoutCounter(fine, -halfW * 0.42, backZ + 1.2, 3.8, 0, 0x4b5c3b, 0xd6d3d1, true);
        this.buildBeverageCooler(fine, halfW * 0.42, backZ, 3.4, 0, seed);
        // Angled indoor produce crate tables loaded with oranges, limes, apples
        const wood = this.getStdMat(0x7c5332, 0.86, 0.03);
        const colors = [0xf97316, 0x22c55e, 0xdc2626, 0xfacc15];
        for (const rowX of [-2.8, 0, 2.8]) {
          this.addBox(fine, 1.8, 0.72, 2.8, rowX, 0.36, 1.2, wood);
          for (let c = 0; c < 4; c++) {
            const fm = this.getStdMat(colors[(c + Math.abs(Math.round(rowX))) % 4], 0.58, 0.02);
            const cz = 0.15 + c * 0.7;
            this.addSphere(fine, 0.16, 0.13, 0.16, rowX - 0.36, 0.82, cz, fm);
            this.addSphere(fine, 0.16, 0.13, 0.16, rowX + 0.36, 0.82, cz, fm);
            this.addSphere(fine, 0.15, 0.12, 0.15, rowX, 0.88, cz + 0.12, fm);
          }
        }
        this.buildDestructibleCrateStack(fine, -halfW + 1.6, 2.6, 0x9a6f44, 'Produce Crate');
        this.buildDestructibleCrateStack(fine, halfW - 1.6, 2.6, 0x9a6f44, 'Produce Crate');
        break;
      }

      case 'acupuncture_clinic': {
        this.buildCheckoutCounter(fine, -2.0, -1.6, 3.8, 0, 0xebe6dc, 0x0f766e, true);
        this.buildStockedShelf(fine, 2.2, backZ, 4.4, 2.2, 0.45, 0, seed, def.shelfPalette);
        // Folding privacy screen + treatment bed
        const screen = this.getStdMat(0xe7dfd1, 0.82, 0.02);
        const frame = this.getStdMat(0x5c3c24, 0.65, 0.05);
        for (let i = 0; i < 3; i++) {
          const panel = this.addBox(fine, 0.75, 1.85, 0.06, 2.6 + i * 0.7, 0.925, 0.2 + (i % 2) * 0.25, screen);
          panel.rotation.y = i % 2 === 0 ? 0.35 : -0.35;
          this.addBox(fine, 0.78, 0.08, 0.08, 2.6 + i * 0.7, 1.85, 0.2 + (i % 2) * 0.25, frame);
        }
        this.addBox(fine, 0.9, 0.18, 2.0, 3.6, 0.72, 1.9, this.getStdMat(0xf8fafc, 0.7, 0.02));
        this.addBox(fine, 0.78, 0.64, 1.8, 3.6, 0.32, 1.9, frame);
        this.buildChair(fine, -3.4, 1.6, 0.3, 0x5c3c24, true);
        this.buildChair(fine, -2.2, 1.6, -0.3, 0x5c3c24, true);
        break;
      }

      case 'mahjong_parlor': {
        this.buildCheckoutCounter(fine, 0, backZ + 1.0, 3.8, 0, 0x4b1d1a, 0xd4af37, true);
        const felt = this.getStdMat(0x166534, 0.92, 0.0);
        const rim = this.getStdMat(0x5c341f, 0.55, 0.08);
        const tiles = this.getStdMat(0xfef9c3, 0.35, 0.05);
        for (const [tx, tz] of [[-2.9, -0.4], [2.9, -0.4], [-2.9, 2.2], [2.9, 2.2]]) {
          this.addBox(fine, 1.38, 0.08, 1.38, tx, 0.74, tz, rim);
          this.addBox(fine, 1.16, 0.03, 1.16, tx, 0.78, tz, felt);
          this.addBox(fine, 0.85, 0.72, 0.85, tx, 0.36, tz, rim);
          // Tile walls on felt
          this.addBox(fine, 0.68, 0.05, 0.06, tx, 0.82, tz - 0.35, tiles);
          this.addBox(fine, 0.68, 0.05, 0.06, tx, 0.82, tz + 0.35, tiles);
          this.buildBarStool(fine, tx, tz + 0.96, 0x7f1d1d, tx < 0 && tz > 0);
          this.buildBarStool(fine, tx, tz - 0.96, 0x7f1d1d, false);
        }
        break;
      }

      case 'electronics_tech': {
        this.buildCheckoutCounter(fine, 0, backZ + 1.1, 4.6, 0, 0x1e293b, 0x38bdf8, true);
        this.buildStockedShelf(fine, -halfW + 0.6, 0, 5.2, 2.25, 0.44, Math.PI * 0.5, seed, def.shelfPalette);
        this.buildStockedShelf(fine, halfW - 0.6, 0, 5.2, 2.25, 0.44, -Math.PI * 0.5, seed + 17, def.shelfPalette);
        // Sleek minimalist laptop/phone display tables
        const top = this.getStdMat(0xe2e8f0, 0.25, 0.25);
        const leg = this.getStdMat(0x475569, 0.35, 0.8);
        const scr = this.getEmissiveBasic(0x38bdf8, 0.9, 1.4);
        for (const tx of [-2.8, 2.8]) {
          this.addBox(fine, 3.0, 0.08, 1.15, tx, 0.84, 1.2, top);
          this.addBox(fine, 0.08, 0.84, 0.9, tx - 1.2, 0.42, 1.2, leg);
          this.addBox(fine, 0.08, 0.84, 0.9, tx + 1.2, 0.42, 1.2, leg);
          for (const lx of [-0.9, 0, 0.9]) {
            this.addBox(fine, 0.42, 0.03, 0.28, tx + lx, 0.9, 1.25, leg);
            const lid = this.addBox(fine, 0.42, 0.26, 0.03, tx + lx, 1.03, 1.12, scr);
            lid.rotation.x = -0.25;
          }
        }
        this.buildBarStool(fine, 0, 2.3, 0x0f172a, true);
        break;
      }

      case 'laundromat': {
        const steel = this.getStdMat(0xdbe2e8, 0.28, 0.78);
        const glass = this.getGlassMat(0x93c5fd, 0.48);
        const drum = this.getStdMat(0x1e293b, 0.4, 0.8);
        // Two facing rows of front-load washers & dryers
        for (const side of [-1, 1]) {
          const rx = side * (halfW - 1.2);
          for (let i = 0; i < 6; i++) {
            const lz = -3.4 + i * 1.28;
            this.addBox(fine, 0.95, 1.15, 1.02, rx, 0.575, lz, steel);
            this.addBox(fine, 0.96, 0.22, 1.02, rx, 1.26, lz, this.getStdMat(0x334155, 0.4, 0.6));
            const door = this.addCyl(fine, 0.34, 0.08, rx - side * 0.49, 0.64, lz, drum, true);
            door.rotation.z = Math.PI * 0.5;
            const win = this.addCyl(fine, 0.26, 0.09, rx - side * 0.5, 0.64, lz, glass, true);
            win.rotation.z = Math.PI * 0.5;
          }
        }
        // Central folding table & coin machine
        this.addBox(fine, 1.6, 0.08, 4.6, 0, 0.86, 0.4, this.getStdMat(0xf8fafc, 0.35, 0.1));
        this.addBox(fine, 1.2, 0.82, 4.2, 0, 0.41, 0.4, this.getStdMat(0x64748b, 0.5, 0.6));
        this.buildDestructibleCrateStack(fine, -1.6, 2.5, 0x3b82f6, 'Laundry Basket');
        this.buildDestructibleCrateStack(fine, 1.6, 2.5, 0xef4444, 'Laundry Basket');
        break;
      }

      case 'pharmacy_minimart': {
        this.buildCheckoutCounter(fine, -halfW * 0.44, 2.3, 3.6, Math.PI * 0.18, 0x263238, 0xe2e8f0, true);
        this.buildBeverageCooler(fine, 0, backZ, Math.min(8.4, def.width - 4.0), 0, seed);
        this.buildStockedShelf(fine, -halfW * 0.36, -0.4, 4.2, 1.85, 0.72, Math.PI * 0.5, seed + 1, def.shelfPalette);
        this.buildStockedShelf(fine, 0.2, -0.4, 4.2, 1.85, 0.72, Math.PI * 0.5, seed + 9, def.shelfPalette);
        this.buildStockedShelf(fine, halfW * 0.38, -0.4, 4.2, 1.85, 0.72, Math.PI * 0.5, seed + 18, def.shelfPalette);
        this.buildDestructibleCrateStack(fine, halfW - 1.4, 2.8, 0xa17648, 'Stock Crate');
        this.buildDestructibleCrateStack(fine, -halfW + 1.4, 2.8, 0xa17648, 'Stock Crate');
        break;
      }

      case 'cafe_boba': {
        this.buildCheckoutCounter(fine, -0.6, -1.2, 5.8, 0, 0x452b1d, 0xf1ece3, true);
        this.buildEspressoMachine(fine, -1.9, 1.02, -1.22);
        this.buildPastryCase(fine, 1.4, -1.2, 2.0, 0);
        this.buildStockedShelf(fine, 0, backZ, def.width - 5.0, 2.25, 0.45, 0, seed, def.shelfPalette);
        this.buildRoundTableSet(fine, -halfW * 0.42, 2.15, 0.62, 0xf5f5f4, 0x3b2a22, false, true);
        this.buildRoundTableSet(fine, 0, 1.25, 0.62, 0xf5f5f4, 0x3b2a22, false, true);
        this.buildRoundTableSet(fine, halfW * 0.42, 2.15, 0.62, 0xf5f5f4, 0x3b2a22, false, false);
        break;
      }

      case 'seafood': {
        // Glowing blue live fish tanks along back wall + crushed ice trough
        const stand = this.getStdMat(0x1f2937, 0.55, 0.65);
        const waterGlow = this.getEmissiveBasic(0x38bdf8, 0.95, 1.65);
        const glass = this.getGlassMat(0xbae6fd, 0.25);
        for (const tx of [-3.1, 0, 3.1]) {
          this.addBox(fine, 2.6, 0.85, 0.9, tx, 0.425, backZ + 0.15, stand);
          this.addBox(fine, 2.45, 1.25, 0.72, tx, 1.48, backZ + 0.15, waterGlow);
          this.addBox(fine, 2.58, 1.32, 0.82, tx, 1.5, backZ + 0.15, glass);
        }
        // Crushed-ice fish display trough
        const ice = this.getStdMat(0xe0f2fe, 0.22, 0.08);
        this.addBox(fine, 5.6, 0.9, 1.45, -1.0, 0.45, 1.1, stand);
        this.addBox(fine, 5.4, 0.16, 1.25, -1.0, 0.95, 1.1, ice);
        const fishMat = this.getStdMat(0x94a3b8, 0.25, 0.65);
        for (let i = 0; i < 6; i++) {
          this.addSphere(fine, 0.26, 0.07, 0.09, -3.0 + i * 0.8, 1.04, 1.1 + (i % 2) * 0.22, fishMat);
        }
        this.buildCheckoutCounter(fine, 3.8, 1.1, 2.4, -Math.PI * 0.5, 0x334155, 0xe2e8f0, true);
        this.buildDestructibleCrateStack(fine, -halfW + 1.4, 2.7, 0x0284c7, 'Fish Ice Crate');
        break;
      }

      case 'arcade': {
        this.buildCheckoutCounter(fine, 0, backZ + 1.3, 3.2, 0, 0x1e1b4b, 0xf472b6, true);
        const cabColors = [0xdc2626, 0x2563eb, 0x9333ea, 0x16a34a, 0xea580c, 0xdb2777];
        const scrColors = [0x38bdf8, 0xfacc15, 0xf472b6, 0x4ade80, 0xff9f43, 0x818cf8];
        for (const side of [-1, 1]) {
          const rx = side * (halfW - 1.35);
          for (let i = 0; i < 4; i++) {
            const lz = -2.2 + i * 1.65;
            const cab = new THREE.Group();
            cab.position.set(rx, 0, lz);
            cab.rotation.y = side > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
            const cMat = this.getStdMat(cabColors[(i + (side > 0 ? 3 : 0)) % cabColors.length], 0.4, 0.25);
            const sMat = this.getEmissiveBasic(scrColors[(i + (side > 0 ? 2 : 0)) % scrColors.length], 1.15, 2.1);
            this.addBox(cab, 0.78, 1.88, 0.78, 0, 0.94, 0, cMat);
            this.addBox(cab, 0.74, 0.22, 0.86, 0, 1.78, 0.06, sMat); // marquee
            const crt = this.addBox(cab, 0.62, 0.52, 0.08, 0, 1.32, 0.36, sMat);
            crt.rotation.x = -0.25;
            this.addBox(cab, 0.76, 0.14, 0.38, 0, 0.92, 0.48, this.getStdMat(0x111827, 0.5, 0.5)); // control deck
            this.addSphere(cab, 0.04, 0.04, 0.04, -0.18, 1.03, 0.52, this.getStdMat(0xef4444, 0.3, 0.2));
            this.addSphere(cab, 0.04, 0.04, 0.04, 0.18, 1.03, 0.52, this.getStdMat(0x3b82f6, 0.3, 0.2));
            fine.add(cab);
          }
        }
        this.buildBarStool(fine, -2.5, 0.6, 0xdb2777, true);
        this.buildBarStool(fine, 2.5, 0.6, 0x2563eb, true);
        break;
      }

      case 'calligraphy': {
        this.buildCheckoutCounter(fine, 0, -1.6, 4.4, 0, 0x3b2619, 0xede3d1, true);
        this.buildStockedShelf(fine, -halfW + 0.65, 0, 5.2, 2.3, 0.44, Math.PI * 0.5, seed, def.shelfPalette);
        this.buildStockedShelf(fine, halfW - 0.65, 0, 5.2, 2.3, 0.44, -Math.PI * 0.5, seed + 13, def.shelfPalette);
        // Brush hanging rack & long calligraphy scroll display table
        const wood = this.getStdMat(0x452c1e, 0.55, 0.08);
        this.addBox(fine, 3.6, 0.08, 1.35, 0, 0.84, 1.5, wood);
        this.addBox(fine, 0.12, 0.82, 1.15, -1.5, 0.41, 1.5, wood);
        this.addBox(fine, 0.12, 0.82, 1.15, 1.5, 0.41, 1.5, wood);
        this.addBox(fine, 2.6, 0.02, 0.9, 0, 0.89, 1.5, this.getStdMat(0xfef9e7, 0.9, 0.0));
        this.addBox(fine, 0.9, 0.52, 0.06, -0.8, 1.24, 1.0, wood);
        for (let b = 0; b < 5; b++) {
          this.addCyl(fine, 0.015, 0.34, -1.14 + b * 0.17, 1.26, 1.02, this.getStdMat(0xd6a760, 0.7, 0.02));
        }
        this.buildDestructibleVasePedestal(fine, -halfW + 2.2, 2.2, 0x1c1917, 'Inkstone Jar');
        this.buildChair(fine, 0, 2.55, Math.PI, 0x452c1e, true);
        break;
      }

      case 'vinyl_records': {
        this.buildCheckoutCounter(fine, 0, backZ + 1.2, 4.6, 0, 0x26212c, 0xc084fc, true);
        // Hi-fi speaker towers beside desk
        const spk = this.getStdMat(0x18181b, 0.55, 0.25);
        const cone = this.getStdMat(0xfacc15, 0.35, 0.4);
        for (const sx of [-3.3, 3.3]) {
          this.addBox(fine, 0.65, 1.55, 0.55, sx, 0.775, backZ + 0.6, spk);
          this.addCyl(fine, 0.2, 0.06, sx, 1.15, backZ + 0.89, cone, true).rotation.x = Math.PI * 0.5;
          this.addCyl(fine, 0.22, 0.06, sx, 0.62, backZ + 0.89, cone, true).rotation.x = Math.PI * 0.5;
        }
        // Wooden vinyl record flip-bins packed with colored LP sleeves
        const wood = this.getStdMat(0x6e472a, 0.65, 0.05);
        const sleeveColors = [0xef4444, 0x3b82f6, 0xfacc15, 0xa855f7, 0x10b981, 0xf8fafc, 0x111827];
        for (const bx of [-3.2, 0, 3.2]) {
          this.addBox(fine, 2.2, 0.34, 0.85, bx, 0.92, 1.2, wood);
          this.addBox(fine, 0.08, 0.78, 0.72, bx - 0.95, 0.39, 1.2, spk);
          this.addBox(fine, 0.08, 0.78, 0.72, bx + 0.95, 0.39, 1.2, spk);
          for (let s = 0; s < 7; s++) {
            const lp = this.addBox(fine, 0.55, 0.52, 0.05, bx - 0.6 + (s % 3) * 0.58, 1.14, 0.9 + Math.floor(s / 3) * 0.25, this.getStdMat(sleeveColors[s], 0.55, 0.05));
            lp.rotation.x = -0.22;
          }
        }
        this.buildDestructibleCrateStack(fine, -halfW + 1.8, 2.8, 0x6e472a, 'Record Crate');
        this.buildBarStool(fine, 0, -1.6, 0x581c87, true);
        break;
      }

      case 'taqueria_diner': {
        const vinylHex = def.isDiner ? 0xdc2626 : 0xe11d48;
        const counterBody = def.isDiner ? 0xdbe2e8 : 0x6b281a;
        const counterTop = def.isDiner ? 0xf8fafc : 0xeab308;
        this.buildCheckoutCounter(fine, 0, -1.45, Math.min(10.0, def.width - 4.4), 0, counterBody, counterTop, true);
        for (const sx of [-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6]) {
          this.buildBarStool(fine, sx, -0.5, vinylHex, sx === -3.6 || sx === 3.6);
        }
        // Classic curved-back vinyl diner booths flanking the dining floor
        this.buildDinerBooth(fine, -halfW + 2.1, 2.1, Math.PI * 0.5, vinylHex);
        this.buildDinerBooth(fine, halfW - 2.1, 2.1, -Math.PI * 0.5, vinylHex);
        if (def.isDiner) {
          // Retro pie dome display on diner counter
          this.addCyl(fine, 0.22, 0.04, -3.1, 1.04, -1.4, this.getStdMat(0xe2e8f0, 0.2, 0.9), true);
          this.addSphere(fine, 0.2, 0.16, 0.2, -3.1, 1.06, -1.4, this.getGlassMat(0xffffff, 0.3), true);
        }
        this.buildStockedShelf(fine, 0, backZ, def.width - 5.2, 2.1, 0.45, 0, seed, def.shelfPalette);
        break;
      }

      case 'tackle_gear': {
        this.buildCheckoutCounter(fine, -halfW * 0.38, backZ + 1.1, 4.0, 0, 0x4b3b2e, 0xd6d3d1, true);
        this.buildStockedShelf(fine, halfW * 0.35, backZ, 4.6, 2.2, 0.48, 0, seed, def.shelfPalette);
        // Vertical fishing rod rack
        const wood = this.getStdMat(0x5c3c24, 0.78, 0.04);
        const rodMat = this.getStdMat(0x1f2937, 0.35, 0.65);
        this.addBox(fine, 3.2, 0.18, 0.42, -halfW + 0.9, 0.09, 0.8, wood).rotation.y = Math.PI * 0.5;
        this.addBox(fine, 3.2, 0.12, 0.3, -halfW + 0.9, 1.25, 0.8, wood).rotation.y = Math.PI * 0.5;
        for (let r = 0; r < 6; r++) {
          this.addCyl(fine, 0.02, 2.65, -halfW + 0.9, 1.38, -0.4 + r * 0.48, rodMat);
        }
        // Iconic red-white nautical lifebuoy ring on right wall
        const ring = new THREE.Mesh(this.geo.ring8, this.getStdMat(0xf97316, 0.5, 0.1));
        ring.scale.set(0.75, 0.75, 0.75);
        ring.rotation.y = -Math.PI * 0.5;
        ring.position.set(halfW - 0.35, 2.1, 0.8);
        fine.add(ring);
        this.buildDestructibleCrateStack(fine, -1.6, 1.6, 0x9a6f44, 'Tackle Crate');
        this.buildDestructibleCrateStack(fine, 1.6, 1.6, 0x0e7490, 'Gear Box');
        break;
      }

      case 'wine_room': {
        // Long walnut tasting bar + stemmed wine glass clusters
        this.buildCheckoutCounter(fine, 0, -0.8, 7.6, 0, 0x452b1c, 0x7a4e32, true);
        for (const sx of [-2.8, -1.4, 0, 1.4, 2.8]) {
          this.buildBarStool(fine, sx, 0.15, 0x5b2333, sx === -2.8 || sx === 2.8);
        }
        const glassMat = this.getGlassMat(0xffffff, 0.45);
        const wineMat = this.getStdMat(0x5b2333, 0.15, 0.1);
        for (const gx of [-1.8, -0.6, 0.6, 1.8]) {
          this.addCyl(fine, 0.04, 0.1, gx, 1.08, -0.78, glassMat);
          this.addCyl(fine, 0.055, 0.34, gx + 0.18, 1.2, -0.92, wineMat, true);
        }
        // Floor-to-ceiling wine bottle racks along back wall
        this.buildStockedShelf(fine, 0, backZ, def.width - 4.0, 2.65, 0.5, 0, seed, def.shelfPalette);
        // Stacked oak wine barrels on timber cradles along flanking walls
        const oak = this.getStdMat(0x6e472a, 0.82, 0.04);
        const hoop = this.getStdMat(0x1f242b, 0.4, 0.85);
        for (const side of [-1, 1]) {
          const bx = side * (halfW - 1.55);
          for (const bz of [-1.2, 0.9, 2.6]) {
            const barrel = this.addCyl(fine, 0.42, 0.92, bx, 0.52, bz, oak, true);
            barrel.rotation.z = Math.PI * 0.5;
            this.addCyl(fine, 0.435, 0.06, bx - 0.28, 0.52, bz, hoop, true).rotation.z = Math.PI * 0.5;
            this.addCyl(fine, 0.435, 0.06, bx + 0.28, 0.52, bz, hoop, true).rotation.z = Math.PI * 0.5;
          }
        }
        this.buildDestructibleCrateStack(fine, -halfW + 3.4, 2.4, 0x7c5332, 'Wine Case');
        this.buildDestructibleCrateStack(fine, halfW - 3.4, 2.4, 0x7c5332, 'Wine Case');
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Overhead Chinatown Red/Gold Silk Lantern Strings across Cultural Streets
  // ---------------------------------------------------------------------------

  private buildChinatownOverheadLanterns(): void {
    const wireMat = new THREE.LineBasicMaterial({ color: 0x1e2024 });
    const redCol = new THREE.Color(0xff2d20);
    const goldCol = new THREE.Color(0xffb824);
    const spans: [number, number, number, number, number][] = [
      // Across Z = -504 between Row B (7,1) / Row C (5,1) and south sidewalks
      [-86, -516, -86, -492, 10.6],
      [-58, -516, -58, -492, 10.6],
      [-30, -516, -30, -492, 10.6],
      [158, -516, 158, -492, 10.6],
      [186, -516, 186, -492, 10.6],
      [214, -516, 214, -492, 10.6],
      // Across Z = -376 in front of Row A (6,3)
      [34, -363, 34, -388, 10.6],
      [62, -363, 62, -388, 10.6],
      [90, -363, 90, -388, 10.6],
      // Across X = 252 in front of Row D (8,2)
      [264, -468, 240, -468, 10.6],
      [264, -440, 240, -440, 10.6],
      [264, -412, 240, -412, 10.6],
      // Along sidewalks directly above Chinatown rows (clear of overhanging vertical signs)
      [20, -366.5, 102, -366.5, 9.8],
      [146, -512.5, 228, -512.5, 9.8],
      [-106, -512.5, -24, -512.5, 9.8],
      [260.5, -482, 260.5, -398, 9.8],
    ];

    const lanternGroup = new THREE.Group();
    const matList: THREE.Matrix4[] = [];
    const colList: THREE.Color[] = [];
    const dummy = new THREE.Object3D();

    for (const [x0, z0, x1, z1, h] of spans) {
      const y0 = getTerrainHeight(x0, z0) + h;
      const y1 = getTerrainHeight(x1, z1) + h;
      const count = Math.abs(x1 - x0) + Math.abs(z1 - z0) > 40 ? 13 : 7;
      const wirePts: THREE.Vector3[] = [];
      for (let i = 0; i <= count + 1; i++) {
        const t = i / (count + 1);
        const sag = Math.sin(t * Math.PI) * 1.1;
        const px = x0 + (x1 - x0) * t;
        const pz = z0 + (z1 - z0) * t;
        const py = y0 + (y1 - y0) * t - sag;
        wirePts.push(new THREE.Vector3(px, py, pz));
        if (i > 0 && i <= count) {
          dummy.position.set(px, py - 0.45, pz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(0.66, 0.88, 0.66);
          dummy.updateMatrix();
          matList.push(dummy.matrix.clone());
          colList.push(i % 3 === 0 ? goldCol.clone() : redCol.clone());
        }
      }
      lanternGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(wirePts), wireMat));
    }

    if (matList.length > 0) {
      const instMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const inst = new THREE.InstancedMesh(this.geo.sphere8, instMat, matList.length);
      for (let i = 0; i < matList.length; i++) {
        inst.setMatrixAt(i, matList[i]);
        inst.setColorAt(i, colList[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      lanternGroup.add(inst);
      this.emissiveBasicMaterials.push({
        mat: instMat,
        base: new THREE.Color(0xffffff),
        dayScale: 0.9,
        nightScale: 1.55,
      });
    }

    this.scene.add(lanternGroup);
  }
}
