// ============================================================================
// customMaps.js — Kullanıcı Özel Harita & Köy Tasarımı Veri Motoru
// 96×96 bilineer yükseklik + yol haritası, kaynaklar, özel binalar, otomatik imparatorluk
// başlangıç noktaları, localStorage kalıcılığı ve JSON dışa/içe aktarma.
// ============================================================================

import { MAP_SIZE, HALF_MAP, BASE_COORD, WATER_LEVEL, MAP_SIZE_PRESETS, setMapSizePreset } from './config.js';
import { MAPS_50, evaluateMapTerrain, getMapRoadFactor, getMapById, registerCustomMap, unregisterCustomMap } from './maps.js';

export const CUSTOM_GRID_RES = 96;
const STORAGE_KEY = 'kronikler_rts_custom_maps_v1';

// 11 İklim / Biyom Hazır Paletleri (Editör için)
export const BIOME_PRESETS = {
    temperate: {
        id: 'temperate', name: 'Ilıman Ova', icon: '🌿', treeMix: ['oak', 'birch', 'pine'],
        palette: { grass: '#537b37', high: '#71914b', sand: '#c9b478', rock: '#7b7870', water: '#1e6e91', skyTop: '#1d4e89', skyHorizon: '#9dc7e8', fog: '#9bc4df' }
    },
    winter: {
        id: 'winter', name: 'Karlı Kış / Alpler', icon: '❄️', treeMix: ['pine', 'birch'],
        palette: { grass: '#dce8ef', high: '#f6fbff', sand: '#bacbd6', rock: '#637482', water: '#468bb8', skyTop: '#4e7da6', skyHorizon: '#d9eaf5', fog: '#dfedf5' }
    },
    desert: {
        id: 'desert', name: 'Çöl & Vaha', icon: '🏜️', treeMix: ['cypress'],
        palette: { grass: '#d9b468', high: '#e8ca82', sand: '#e5be73', rock: '#9c7448', water: '#1fa3a8', skyTop: '#2d82c4', skyHorizon: '#f2d8a7', fog: '#eed8ad' }
    },
    autumn: {
        id: 'autumn', name: 'Altın Sonbahar', icon: '🍂', treeMix: ['oak', 'birch'],
        palette: { grass: '#9e6a32', high: '#c48339', sand: '#c8a368', rock: '#6b5a4e', water: '#2f5f7a', skyTop: '#4f6d8c', skyHorizon: '#e5b57c', fog: '#ddb88a' }
    },
    taiga: {
        id: 'taiga', name: 'Kuzey Taygası', icon: '🌲', treeMix: ['pine', 'birch'],
        palette: { grass: '#2c5e43', high: '#3f7a58', sand: '#7d8578', rock: '#4a5459', water: '#1e5663', skyTop: '#4a6c82', skyHorizon: '#b7ccd4', fog: '#a8bfc7' }
    },
    mediterranean: {
        id: 'mediterranean', name: 'Akdeniz Kıyısı', icon: '🫒', treeMix: ['cypress', 'oak', 'pine'],
        palette: { grass: '#769148', high: '#99ab63', sand: '#e3d3a6', rock: '#a89f8d', water: '#1e7fb8', skyTop: '#2874c4', skyHorizon: '#bfe0f5', fog: '#cfe5f2' }
    },
    steppe: {
        id: 'steppe', name: 'Altın Bozkır', icon: '🌾', treeMix: ['oak', 'birch'],
        palette: { grass: '#a69149', high: '#c7ab5a', sand: '#d6bc82', rock: '#7d6c56', water: '#3b7c8a', skyTop: '#4a86b8', skyHorizon: '#edd49c', fog: '#e3cfa1' }
    },
    highland: {
        id: 'highland', name: 'Yüksek Yayla', icon: '⛰️', treeMix: ['pine', 'oak'],
        palette: { grass: '#4f7346', high: '#72825e', sand: '#a3997d', rock: '#5c6369', water: '#285a73', skyTop: '#335d8a', skyHorizon: '#b8cde0', fog: '#afc4d6' }
    },
    canyon: {
        id: 'canyon', name: 'Kızıl Kanyon', icon: '🪨', treeMix: ['cypress', 'oak'],
        palette: { grass: '#b8734d', high: '#d48f62', sand: '#c98b5b', rock: '#8a422b', water: '#4e7a78', skyTop: '#517fa4', skyHorizon: '#ebb892', fog: '#e2b290' }
    },
    moor: {
        id: 'moor', name: 'Sisli Fundalık', icon: '🌫️', treeMix: ['birch', 'pine'],
        palette: { grass: '#5d6152', high: '#7a6d7a', sand: '#6c695e', rock: '#4a4b52', water: '#2b3f45', skyTop: '#5c6873', skyHorizon: '#aeb8bf', fog: '#b2bcc2' }
    },
    volcanic: {
        id: 'volcanic', name: 'Volkanik Krater', icon: '🌋', treeMix: ['pine', 'cypress'],
        palette: { grass: '#474348', high: '#5e5552', sand: '#544a44', rock: '#252328', water: '#2d4c52', skyTop: '#2c2833', skyHorizon: '#99583d', fog: '#694c46' }
    }
};

function bytesToBase64(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
}

function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

export function encodeHeightGrid(floatArr) {
    const i16 = new Int16Array(floatArr.length);
    for (let i = 0; i < floatArr.length; i++) {
        i16[i] = Math.max(-32000, Math.min(32000, Math.round(floatArr[i] * 100)));
    }
    return bytesToBase64(new Uint8Array(i16.buffer));
}

export function decodeHeightGrid(b64, expectedLen = CUSTOM_GRID_RES * CUSTOM_GRID_RES) {
    if (!b64) return new Float32Array(expectedLen).fill(0.95);
    try {
        const bytes = base64ToBytes(b64);
        const i16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
        const out = new Float32Array(expectedLen);
        const n = Math.min(expectedLen, i16.length);
        for (let i = 0; i < n; i++) out[i] = i16[i] / 100;
        return out;
    } catch (_) {
        return new Float32Array(expectedLen).fill(0.95);
    }
}

export function encodeRoadGrid(u8Arr) {
    return bytesToBase64(u8Arr);
}

export function decodeRoadGrid(b64, expectedLen = CUSTOM_GRID_RES * CUSTOM_GRID_RES) {
    if (!b64) return new Uint8Array(expectedLen);
    try {
        const bytes = base64ToBytes(b64);
        if (bytes.length === expectedLen) return bytes;
        const out = new Uint8Array(expectedLen);
        out.set(bytes.subarray(0, expectedLen));
        return out;
    } catch (_) {
        return new Uint8Array(expectedLen);
    }
}

// Bilineer arazi yükseklik örneklemesi (özel haritalar için O(1) hızında pürüzsüz yükseklik!)
export function sampleCustomHeight(map, x, z) {
    const res = map.gridRes || CUSTOM_GRID_RES;
    if (!map._heightData) {
        map._heightData = decodeHeightGrid(map.heightGridB64, res * res);
    }
    const grid = map._heightData;
    const fx = ((x + HALF_MAP) / MAP_SIZE) * (res - 1);
    const fz = ((z + HALF_MAP) / MAP_SIZE) * (res - 1);
    const x0 = Math.max(0, Math.min(res - 1, Math.floor(fx)));
    const z0 = Math.max(0, Math.min(res - 1, Math.floor(fz)));
    const x1 = Math.min(res - 1, x0 + 1);
    const z1 = Math.min(res - 1, z0 + 1);
    const tx = Math.max(0, Math.min(1, fx - x0));
    const tz = Math.max(0, Math.min(1, fz - z0));

    const h00 = grid[z0 * res + x0];
    const h10 = grid[z0 * res + x1];
    const h01 = grid[z1 * res + x0];
    const h11 = grid[z1 * res + x1];
    const hx0 = h00 * (1 - tx) + h10 * tx;
    const hx1 = h01 * (1 - tx) + h11 * tx;
    return hx0 * (1 - tz) + hx1 * tz;
}

export function sampleCustomRoad(map, x, z) {
    const res = map.gridRes || CUSTOM_GRID_RES;
    if (!map._roadData) {
        map._roadData = decodeRoadGrid(map.roadGridB64, res * res);
    }
    const grid = map._roadData;
    const gx = Math.max(0, Math.min(res - 1, Math.round(((x + HALF_MAP) / MAP_SIZE) * (res - 1))));
    const gz = Math.max(0, Math.min(res - 1, Math.round(((z + HALF_MAP) / MAP_SIZE) * (res - 1))));
    return grid[gz * res + gx] / 255;
}

// Sıfırdan veya mevcut bir hazır haritadan özel harita taslağı üretir
export function createCustomMapDraft({
    name = 'Yeni Özel Haritam',
    biome = 'temperate',
    mapSize = 'medium',
    templateId = 'flat'
} = {}) {
    const preset = setMapSizePreset(mapSize);
    const bp = BIOME_PRESETS[biome] || BIOME_PRESETS.temperate;
    const res = CUSTOM_GRID_RES;
    const heightData = new Float32Array(res * res);
    const roadData = new Uint8Array(res * res);

    const templateMap = (templateId && templateId !== 'flat' && templateId !== 'island' && templateId !== 'valley' && templateId !== 'river')
        ? getMapById(templateId)
        : null;

    for (let gz = 0; gz < res; gz++) {
        const wz = (gz / (res - 1)) * preset.size - preset.size / 2;
        for (let gx = 0; gx < res; gx++) {
            const wx = (gx / (res - 1)) * preset.size - preset.size / 2;
            let h = 0.95;
            if (templateMap) {
                h = evaluateMapTerrain(templateMap, wx, wz);
                roadData[gz * res + gx] = Math.round(getMapRoadFactor(templateMap, wx, wz) * 255);
            } else if (templateId === 'valley') {
                const r = Math.hypot(wx, wz) / (preset.size * 0.5);
                h = 0.65 + Math.pow(Math.min(1, r), 1.7) * 2.4;
            } else if (templateId === 'river') {
                const v = Math.abs((wx - wz) * Math.SQRT1_2);
                const rw = 6.5 * (preset.size / 160);
                h = v < rw ? -2.35 : (v < rw + 3 ? -2.35 + ((v - rw) / 3) * 3.3 : 0.95);
            } else if (templateId === 'island') {
                const r = Math.hypot(wx, wz) / (preset.size * 0.45);
                h = r < 0.72 ? 1.05 : (r < 0.92 ? 1.05 - ((r - 0.72) / 0.20) * 3.6 : -2.6);
            } else {
                // Düz başlangıç ovası + kenar doğal dağ sınırı
                const edge = Math.max(Math.abs(wx), Math.abs(wz));
                const half = preset.size / 2;
                if (edge > half - 10) {
                    const e = (edge - (half - 10)) / 10;
                    h += e * e * 3.6;
                }
            }
            heightData[gz * res + gx] = h;
        }
    }

    const bc = preset.baseCoord;
    return {
        id: `custom_${Date.now().toString(36)}`,
        category: 'ozel',
        isCustom: true,
        name,
        icon: '🛠️',
        tagline: 'Kullanıcı tarafından tasarlanmış özgün harita.',
        biome: bp.id,
        mapSize: preset.id,
        waterMode: 'custom',
        bridgePattern: 'none',
        elevationStyle: 'custom',
        forestDensity: 'custom',
        treeMix: [...bp.treeMix],
        palette: { ...bp.palette },
        hillAmp: 1.0,
        riverWidth: 0,
        centralGold: false,
        goldMult: 1.0,
        stoneMult: 1.0,
        fishMult: 1.0,
        gridRes: res,
        _heightData: heightData,
        _roadData: roadData,
        heightGridB64: encodeHeightGrid(heightData),
        roadGridB64: encodeRoadGrid(roadData),
        spawns: {
            player: { x: -bc, z: bc, autoTown: 'auto', civId: 'lobby' },
            enemy: { x: bc, z: -bc, autoTown: 'auto', civId: 'lobby' }
        },
        customBuildings: [],
        customResources: []
    };
}

// Özel haritayı kalıcı saklama için hafif JSON'a dönüştür
export function serializeCustomMap(map) {
    const res = map.gridRes || CUSTOM_GRID_RES;
    const hB64 = map._heightData ? encodeHeightGrid(map._heightData) : map.heightGridB64;
    const rB64 = map._roadData ? encodeRoadGrid(map._roadData) : map.roadGridB64;
    return {
        id: map.id,
        category: 'ozel',
        isCustom: true,
        name: (map.name || 'Özel Haritam').trim(),
        icon: map.icon || '🛠️',
        tagline: (map.tagline || 'Özel tasarlanmış harita.').trim(),
        biome: map.biome || 'temperate',
        mapSize: map.mapSize || 'medium',
        waterMode: 'custom',
        bridgePattern: 'none',
        elevationStyle: 'custom',
        forestDensity: 'custom',
        treeMix: map.treeMix || BIOME_PRESETS[map.biome]?.treeMix || ['oak', 'pine'],
        palette: map.palette || BIOME_PRESETS[map.biome]?.palette || BIOME_PRESETS.temperate.palette,
        centralGold: !!map.centralGold,
        goldMult: map.goldMult || 1.0,
        stoneMult: map.stoneMult || 1.0,
        fishMult: map.fishMult || 1.0,
        gridRes: res,
        heightGridB64: hB64,
        roadGridB64: rB64,
        spawns: map.spawns || {
            player: { x: -BASE_COORD, z: BASE_COORD, autoTown: 'auto', civId: 'lobby' },
            enemy: { x: BASE_COORD, z: -BASE_COORD, autoTown: 'auto', civId: 'lobby' }
        },
        customBuildings: (map.customBuildings || []).map(b => ({
            faction: b.faction, type: b.type, x: Math.round(b.x * 10) / 10, z: Math.round(b.z * 10) / 10
        })),
        customResources: (map.customResources || []).map(r => ({
            type: r.type, x: Math.round(r.x * 10) / 10, z: Math.round(r.z * 10) / 10
        }))
    };
}

export function hydrateCustomMap(raw, index = 1) {
    const res = raw.gridRes || CUSTOM_GRID_RES;
    const bp = BIOME_PRESETS[raw.biome] || BIOME_PRESETS.temperate;
    return {
        ...raw,
        category: 'ozel',
        isCustom: true,
        index,
        treeMix: raw.treeMix || [...bp.treeMix],
        palette: raw.palette || { ...bp.palette },
        gridRes: res,
        _heightData: decodeHeightGrid(raw.heightGridB64, res * res),
        _roadData: decodeRoadGrid(raw.roadGridB64, res * res),
        spawns: raw.spawns || {
            player: { x: -BASE_COORD, z: BASE_COORD, autoTown: 'auto', civId: 'lobby' },
            enemy: { x: BASE_COORD, z: -BASE_COORD, autoTown: 'auto', civId: 'lobby' }
        },
        customBuildings: Array.isArray(raw.customBuildings) ? raw.customBuildings : [],
        customResources: Array.isArray(raw.customResources) ? raw.customResources : []
    };
}

export function loadSavedCustomMaps() {
    if (typeof localStorage === 'undefined') return [];
    try {
        const str = localStorage.getItem(STORAGE_KEY);
        if (!str) return [];
        const arr = JSON.parse(str);
        if (!Array.isArray(arr)) return [];
        return arr.map((raw, i) => registerCustomMap(hydrateCustomMap(raw, MAPS_50.length + i + 1)));
    } catch (_) {
        return [];
    }
}

export function saveCustomMap(mapObj) {
    const clean = serializeCustomMap(mapObj);
    const list = loadSavedCustomMaps().map(serializeCustomMap);
    const idx = list.findIndex(m => m.id === clean.id);
    if (idx >= 0) list[idx] = clean;
    else list.unshift(clean);
    if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    }
    return registerCustomMap(hydrateCustomMap(clean, MAPS_50.length + 1));
}

export function deleteCustomMap(mapId) {
    unregisterCustomMap(mapId);
    const list = loadSavedCustomMaps().map(serializeCustomMap).filter(m => m.id !== mapId);
    if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    }
    return list;
}

export function getCustomMapById(mapId) {
    return loadSavedCustomMaps().find(m => m.id === mapId) || null;
}

// Özel harita için hızlı otomatik kaynak serpiştirme (editördeki "Otomatik Kaynak" butonu için)
export function autoPopulateCustomResources(map, richness = 'balanced') {
    const preset = MAP_SIZE_PRESETS[map.mapSize] || MAP_SIZE_PRESETS.medium;
    const half = preset.size / 2;
    const s = preset.size / 160;
    const out = [];
    let seed = (map.name?.length || 7) * 997 + 1337;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

    const pSp = map.spawns?.player || { x: -preset.baseCoord, z: preset.baseCoord };
    const eSp = map.spawns?.enemy || { x: preset.baseCoord, z: -preset.baseCoord };
    const isNearSpawn = (x, z, r) => Math.hypot(x - pSp.x, z - pSp.z) < r || Math.hypot(x - eSp.x, z - eSp.z) < r;

    const addNode = (type, x, z, minSep) => {
        if (Math.abs(x) > half - 8 || Math.abs(z) > half - 8) return false;
        const h = sampleCustomHeight(map, x, z);
        if (type === 'fish') {
            if (h >= WATER_LEVEL - 0.15) return false;
        } else {
            if (h < WATER_LEVEL + 0.35) return false;
            if (isNearSpawn(x, z, type === 'wood' ? 18 : 13)) return false;
        }
        for (let i = 0; i < out.length; i++) {
            if (Math.hypot(out[i].x - x, out[i].z - z) < minSep) return false;
        }
        out.push({ type, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
        return true;
    };

    const mult = richness === 'extreme' ? 1.8 : richness === 'forest' ? 2.4 : 1.0;
    // Orman kümeleri
    const groveCount = Math.round((richness === 'forest' ? 26 : 12) * Math.sqrt(s));
    for (let g = 0; g < groveCount; g++) {
        const cx = (rand() - 0.5) * (preset.size - 28);
        const cz = (rand() - 0.5) * (preset.size - 28);
        const treesInGrove = Math.round((richness === 'forest' ? 18 : 11));
        for (let t = 0; t < treesInGrove; t++) {
            const ang = rand() * Math.PI * 2;
            const d = rand() * (richness === 'forest' ? 13 : 8.5);
            addNode('wood', cx + Math.cos(ang) * d, cz + Math.sin(ang) * d, 2.2);
        }
    }
    // Altın & Taş kümeleri
    const mineClusters = Math.round(9 * mult * Math.sqrt(s));
    for (let m = 0; m < mineClusters; m++) {
        const type = m % 2 === 0 ? 'gold' : 'stone';
        const cx = (rand() - 0.5) * (preset.size - 30);
        const cz = (rand() - 0.5) * (preset.size - 30);
        for (let k = 0; k < 4; k++) {
            addNode(type, cx + (rand() - 0.5) * 6, cz + (rand() - 0.5) * 6, 2.5);
        }
    }
    // Böğürtlen, Geyik, Kalıntı, Balık
    for (let b = 0; b < Math.round(14 * mult); b++) {
        addNode('food', (rand() - 0.5) * (preset.size - 28), (rand() - 0.5) * (preset.size - 28), 3.0);
    }
    for (let d = 0; d < Math.round(10 * mult); d++) {
        addNode('deer', (rand() - 0.5) * (preset.size - 28), (rand() - 0.5) * (preset.size - 28), 4.5);
    }
    for (let r = 0; r < 5; r++) {
        addNode('relic', (rand() - 0.5) * (preset.size * 0.65), (rand() - 0.5) * (preset.size * 0.65), 14);
    }
    for (let f = 0; f < Math.round(18 * mult * Math.sqrt(s)); f++) {
        addNode('fish', (rand() - 0.5) * (preset.size - 24), (rand() - 0.5) * (preset.size - 24), 10);
    }

    map.customResources = out;
    return out;
}
