// ============================================================================
// config.js — Merkezi AoE RTS Oyun Dengesi, 4 Çağ, 8 Birim, 17 Bina, Teknolojiler & Pazar
// ============================================================================

// 5 AoE2 Harita Boyutu (Küçük -> Orta -> Büyük -> Çok Büyük -> Ultra)
export const MAP_SIZE_PRESETS = {
    small: {
        id: 'small', name: 'Küçük', label: 'Küçük (140×140)', tag: 'Hızlı Çatışma',
        size: 140, gridSize: 70, baseCoord: 41,
        terrainSegs: 156, waterSegs: 96, fogSegs: 64,
        skyRadius: 320, camFar: 480, maxCamDist: 92, fogDensMult: 1.0
    },
    medium: {
        id: 'medium', name: 'Orta', label: 'Orta (160×160)', tag: 'Klasik AoE • Önerilen',
        size: 160, gridSize: 80, baseCoord: 49,
        terrainSegs: 176, waterSegs: 110, fogSegs: 64,
        skyRadius: 340, camFar: 520, maxCamDist: 105, fogDensMult: 1.0
    },
    large: {
        id: 'large', name: 'Büyük', label: 'Büyük (220×220)', tag: 'Geniş İmparatorluk',
        size: 220, gridSize: 110, baseCoord: 75,
        terrainSegs: 200, waterSegs: 120, fogSegs: 84,
        skyRadius: 430, camFar: 680, maxCamDist: 132, fogDensMult: 0.78
    },
    huge: {
        id: 'huge', name: 'Çok Büyük', label: 'Çok Büyük (300×300)', tag: 'Uzak Keşif & Savaş Sisi',
        size: 300, gridSize: 150, baseCoord: 109,
        terrainSegs: 224, waterSegs: 128, fogSegs: 104,
        skyRadius: 560, camFar: 880, maxCamDist: 168, fogDensMult: 0.56
    },
    ultra: {
        id: 'ultra', name: 'Ultra', label: 'Ultra (400×400)', tag: 'Devasa Kıta • 6.25× Alan',
        size: 400, gridSize: 200, baseCoord: 153,
        terrainSegs: 240, waterSegs: 136, fogSegs: 120,
        skyRadius: 720, camFar: 1120, maxCamDist: 215, fogDensMult: 0.40
    }
};

export const DEFAULT_MAP_SIZE_ID = 'medium';

// Canlı ES Modül Bağlamları — setMapSizePreset() tüm oyun sistemlerini anında günceller!
export let ACTIVE_MAP_SIZE_PRESET = MAP_SIZE_PRESETS[DEFAULT_MAP_SIZE_ID];
export let MAP_SIZE = ACTIVE_MAP_SIZE_PRESET.size;
export let HALF_MAP = MAP_SIZE / 2;
export let GRID_SIZE = ACTIVE_MAP_SIZE_PRESET.gridSize; // Sabit 2.0 birimlik AoE2 ızgara hücreleri
export const CELL_SIZE = 2.0;
export let BASE_COORD = ACTIVE_MAP_SIZE_PRESET.baseCoord;
export let MAP_SCALE = MAP_SIZE / 160;
export const WATER_LEVEL = -0.85;

export function setMapSizePreset(sizeId = DEFAULT_MAP_SIZE_ID) {
    const preset = MAP_SIZE_PRESETS[sizeId] || MAP_SIZE_PRESETS[DEFAULT_MAP_SIZE_ID];
    ACTIVE_MAP_SIZE_PRESET = preset;
    MAP_SIZE = preset.size;
    HALF_MAP = preset.size / 2;
    GRID_SIZE = preset.gridSize;
    BASE_COORD = preset.baseCoord;
    MAP_SCALE = preset.size / 160;
    return preset;
}

export const FACTION_SLOT_IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];

const _SLOT_DEFS = {
    p1: { id: 'p1', name: 'Mavi Krallık',     color: 0x2563eb, accent: 0x60a5fa, hex: '#3b82f6', emoji: '🔵' },
    p2: { id: 'p2', name: 'Kızıl İmparatorluk', color: 0xdc2626, accent: 0xf87171, hex: '#ef4444', emoji: '🔴' },
    p3: { id: 'p3', name: 'Zümrüt Hanlık',    color: 0x16a34a, accent: 0x4ade80, hex: '#22c55e', emoji: '🟢' },
    p4: { id: 'p4', name: 'Altın Sultanlık',  color: 0xca8a04, accent: 0xfacc15, hex: '#eab308', emoji: '🟡' },
    p5: { id: 'p5', name: 'Mor İmparatorluk', color: 0x9333ea, accent: 0xc084fc, hex: '#a855f7', emoji: '🟣' },
    p6: { id: 'p6', name: 'Turkuaz Donanma',  color: 0x0891b2, accent: 0x22d3ee, hex: '#06b6d4', emoji: '🩵' },
    p7: { id: 'p7', name: 'Turuncu Beylik',   color: 0xea580c, accent: 0xfb923c, hex: '#f97316', emoji: '🟠' },
    p8: { id: 'p8', name: 'Gül Krallığı',     color: 0xdb2777, accent: 0xf472b6, hex: '#ec4899', emoji: '🩷' }
};

export const FACTIONS = {
    ..._SLOT_DEFS,
    // Tek oyunculu & özel harita geriye dönük uyumluluk takma adları
    player: { ..._SLOT_DEFS.p1, id: 'player' },
    enemy:  { ..._SLOT_DEFS.p2, id: 'enemy' }
};

export function getFactionInfo(factionId) {
    return FACTIONS[factionId] || FACTIONS.p1;
}

// 6 Tarihi Medeniyet / İmparatorluk (Age of Empires 2 Tarzı — Her Birine Özel 4 Çağlık AI 3D Mimari & Özel Birim!)
export const CIVILIZATIONS = {
    ottomans: {
        id: 'ottomans',
        name: 'Osmanlı İmparatorluğu',
        shortName: 'Osmanlı',
        flag: '🇹🇷',
        archStyle: 'Cumbalı Konak, Kurşun Kubbe & Minareler',
        uniqueUnit: 'janissary',
        uniqueUnitName: 'Osmanlı Yeniçerisi',
        bonuses: ['Barutlu & Kuşatma +%20 Hasar', 'Köylü eğitimi +%15 hızlı', 'Başlangıç +50 Altın'],
        trainSpeedMult: { villager: 1.15 },
        damageMult: { gunpowder: 1.2, siege: 1.2 },
        startBonus: { gold: 50 }
    },
    persians: {
        id: 'persians',
        name: 'Pers Krallığı',
        shortName: 'Pers',
        flag: '🦁',
        archStyle: 'Turkuaz İvan, Rüzgar Kulesi & Persepolis Sarayı',
        uniqueUnit: 'war_elephant',
        uniqueUnitName: 'Pers Savaş Fili',
        bonuses: ['Başlangıç +60 Odun & +60 Yiyecek', 'Şehir Merkezi +%15 hızlı üretim', 'Süvari +%15 Can'],
        trainSpeedMult: { villager: 1.15 },
        hpMult: { cavalry: 1.15 },
        startBonus: { wood: 60, food: 60 }
    },
    chinese: {
        id: 'chinese',
        name: 'Çin İmparatorluğu',
        shortName: 'Çin',
        flag: '🐉',
        archStyle: 'Kıvrık Çatılı Pagoda & Yasak Şehir Mimarisi',
        uniqueUnit: 'chukonu',
        uniqueUnitName: 'Çu-Ko-Nu (Seri Arbalet)',
        bonuses: ['+1 Başlangıç Köylüsü', 'Teknolojiler -%20 ucuz', 'Okçular +%12 Hasar'],
        techCostMult: 0.8,
        extraVillagers: 1,
        damageMult: { archer: 1.12 },
        startBonus: { food: 40 }
    },
    germans: {
        id: 'germans',
        name: 'Alman İmparatorluğu',
        shortName: 'Alman',
        flag: '🦅',
        archStyle: 'Fachwerk Evler & Gotik Taş Katedral/Şato',
        uniqueUnit: 'teutonic_knight',
        uniqueUnitName: 'Töton Şövalyesi',
        bonuses: ['Piyade & Süvarilere +2 Zırh', 'Tarlalar -%30 ucuz', 'Başlangıç +40 Taş'],
        armorBonus: { infantry: 2, spearman: 2, cavalry: 2 },
        buildingCostMult: { farm: 0.7 },
        startBonus: { stone: 40 }
    },
    huns: {
        id: 'huns',
        name: 'Hun İmparatorluğu',
        shortName: 'Hun',
        flag: '🐎',
        archStyle: 'Bozkır Otağ Çadırları & Kağanlık Kalesi',
        uniqueUnit: 'tarkan',
        uniqueUnitName: 'Hun Tarkanı',
        bonuses: ['Ev gerektirmez (+60 Nüfus kapasitesi!)', 'Süvariler +%15 hızlı', 'Ahır -%20 ucuz'],
        noHousesNeeded: true,
        speedMult: { cavalry: 1.15 },
        buildingCostMult: { stable: 0.8 },
        startBonus: { wood: 30, food: 30 }
    },
    byzantines: {
        id: 'byzantines',
        name: 'Bizans İmparatorluğu',
        shortName: 'Bizans',
        flag: '🏛️',
        archStyle: 'Kızıl Tuğlalı Kemer & Ayasofya Kubbeli Mimari',
        uniqueUnit: 'cataphract',
        uniqueUnitName: 'Bizans Katafraktı',
        bonuses: ['Tüm binalara +%25 Can', 'Mızraklı & Rahip -%20 ucuz', 'Başlangıç +50 Taş'],
        buildingHpMult: 1.25,
        unitCostMult: { spearman: 0.8, monk: 0.8 },
        startBonus: { stone: 50 }
    }
};

export const CIV_SIGNATURE_BUILDINGS = ['towncenter', 'house', 'castle', 'barracks', 'monastery'];

export function scaleCost(cost, mult = 1.0) {
    if (!cost || mult === 1.0) return cost;
    return {
        wood: Math.round((cost.wood || 0) * mult),
        food: Math.round((cost.food || 0) * mult),
        gold: Math.round((cost.gold || 0) * mult),
        stone: Math.round((cost.stone || 0) * mult)
    };
}

export function getCivBuildingCost(civId, buildingType) {
    const def = BUILDING_DEFS[buildingType];
    const civ = CIVILIZATIONS[civId];
    const mult = civ?.buildingCostMult?.[buildingType] ?? 1.0;
    return scaleCost(def.cost, mult);
}

export function getCivUnitCost(civId, unitType) {
    const def = UNIT_DEFS[unitType];
    const civ = CIVILIZATIONS[civId];
    const mult = civ?.unitCostMult?.[unitType] ?? 1.0;
    return scaleCost(def.cost, mult);
}

export function getCivTechCost(civId, techId) {
    const def = TECH_DEFS[techId];
    const civ = CIVILIZATIONS[civId];
    const mult = civ?.techCostMult ?? 1.0;
    return scaleCost(def.cost, mult);
}

export function getBuildingTrainsForCiv(buildingType, civId) {
    const def = BUILDING_DEFS[buildingType];
    if (!def) return [];
    if (buildingType === 'castle') {
        const uUnit = CIVILIZATIONS[civId]?.uniqueUnit || 'janissary';
        return [uUnit, 'knight', 'trebuchet'];
    }
    return def.trains || [];
}

export const AGES = [
    {
        id: 0,
        name: 'Karanlık Çağ',
        enName: 'Dark Age',
        cost: { wood: 0, food: 0, gold: 0, stone: 0 },
        researchTime: 0,
        roofColor: 0x9b7e46,
        wallTint: 0xd8c3a5,
        damageBonus: 1.0,
        hpBonus: 1.0
    },
    {
        id: 1,
        name: 'Feodal Çağ',
        enName: 'Feudal Age',
        cost: { wood: 100, food: 320, gold: 50, stone: 0 },
        researchTime: 9,
        roofColor: 0xa63c24,
        wallTint: 0xf2ede4,
        damageBonus: 1.15,
        hpBonus: 1.18
    },
    {
        id: 2,
        name: 'Kale Çağı',
        enName: 'Castle Age',
        cost: { wood: 180, food: 500, gold: 220, stone: 80 },
        researchTime: 12,
        roofColor: 0x8f2d1f,
        wallTint: 0xe6e2d8,
        damageBonus: 1.35,
        hpBonus: 1.4
    },
    {
        id: 3,
        name: 'İmparatorluk Çağı',
        enName: 'Imperial Age',
        cost: { wood: 300, food: 720, gold: 440, stone: 200 },
        researchTime: 15,
        roofColor: 0x3b4d63,
        wallTint: 0xf8f6f0,
        damageBonus: 1.6,
        hpBonus: 1.7
    }
];

export const UNIT_DEFS = {
    villager: {
        id: 'villager',
        name: 'Köylü',
        role: 'worker',
        age: 0,
        cost: { wood: 0, food: 50, gold: 0, stone: 0 },
        trainTime: 5,
        hp: 55,
        damage: 4,
        armor: 0,
        range: 1.8,
        attackCooldown: 1.5,
        speed: 4.9,
        radius: 0.55,
        vision: 15,
        carryCapacity: 15,
        gatherRate: 5.5,
        buildRate: 16,
        icon: '⚒️',
        desc: 'Odun keser, taş/altın kazar, tarla biçer ve bina inşa eder.'
    },
    swordsman: {
        id: 'swordsman',
        name: 'Kılıçlı Piyade',
        role: 'infantry',
        age: 0,
        cost: { wood: 0, food: 60, gold: 20, stone: 0 },
        trainTime: 6,
        hp: 95,
        damage: 11,
        armor: 2,
        range: 1.9,
        attackCooldown: 1.15,
        speed: 4.6,
        radius: 0.6,
        vision: 15,
        icon: '⚔️',
        desc: 'Dengeli yakın dövüş piyadesi. Mızraklılara karşı güçlü.'
    },
    spearman: {
        id: 'spearman',
        name: 'Mızraklı',
        role: 'spearman',
        age: 0,
        cost: { wood: 25, food: 40, gold: 0, stone: 0 },
        trainTime: 5,
        hp: 80,
        damage: 8,
        armor: 1,
        range: 2.3,
        attackCooldown: 1.2,
        speed: 4.9,
        radius: 0.58,
        vision: 15,
        icon: '🔱',
        desc: 'Süvarilere karşı 2.2x bonus hasar verir.'
    },
    archer: {
        id: 'archer',
        name: 'Okçu',
        role: 'archer',
        age: 1,
        cost: { wood: 35, food: 25, gold: 25, stone: 0 },
        trainTime: 6,
        hp: 65,
        damage: 9,
        armor: 0,
        range: 13.5,
        attackCooldown: 1.35,
        speed: 4.7,
        radius: 0.55,
        vision: 18,
        projectile: 'arrow',
        icon: '🏹',
        desc: 'Menzilli birim. Piyade ve mızraklılara karşı güçlü.'
    },
    knight: {
        id: 'knight',
        name: 'Şövalye',
        role: 'cavalry',
        age: 1,
        cost: { wood: 0, food: 75, gold: 70, stone: 0 },
        trainTime: 8,
        hp: 165,
        damage: 16,
        armor: 3,
        range: 2.2,
        attackCooldown: 1.25,
        speed: 7.4,
        radius: 0.85,
        vision: 18,
        icon: '🐎',
        desc: 'Hızlı zırhlı süvari. Okçulara ve kuşatmaya karşı yıkıcı.'
    },
    monk: {
        id: 'monk',
        name: 'Rahip / Derviş',
        role: 'monk',
        age: 2,
        cost: { wood: 0, food: 0, gold: 100, stone: 0 },
        trainTime: 9,
        hp: 60,
        damage: 0,
        armor: 0,
        range: 10.5,
        healRate: 14,
        convertTime: 4.2,
        attackCooldown: 1.0,
        speed: 4.1,
        radius: 0.55,
        vision: 17,
        icon: '🕌',
        desc: 'Dostları iyileştirir, düşmanı döndürür (Wololo!) ve Kutsal Kalıntı taşır.'
    },
    ram: {
        id: 'ram',
        name: 'Koçbaşı',
        role: 'siege',
        age: 2,
        cost: { wood: 140, food: 0, gold: 65, stone: 0 },
        trainTime: 10,
        hp: 260,
        damage: 34,
        armor: 6,
        range: 2.4,
        attackCooldown: 2.0,
        speed: 3.1,
        radius: 1.15,
        vision: 14,
        icon: '🐏',
        desc: 'Oklara dayanıklı ağır kuşatma aracı. Binalara 3.6x yakın hasar.'
    },
    trebuchet: {
        id: 'trebuchet',
        name: 'Mancınık',
        role: 'siege',
        age: 2,
        cost: { wood: 160, food: 0, gold: 130, stone: 40 },
        trainTime: 12,
        hp: 210,
        damage: 42,
        armor: 2,
        range: 24.0,
        minRange: 6.0,
        splashRadius: 3.4,
        attackCooldown: 3.4,
        speed: 2.5,
        radius: 1.35,
        vision: 22,
        projectile: 'boulder',
        icon: '🪨',
        desc: 'Uzun menzilli kuşatma silahı. Binalara 3.2x alan hasarı.'
    },
    fishing_boat: {
        id: 'fishing_boat',
        name: 'Balıkçı Teknesi',
        role: 'worker',
        isNaval: true,
        age: 0,
        cost: { wood: 70, food: 0, gold: 0, stone: 0 },
        trainTime: 6,
        hp: 85,
        damage: 0,
        armor: 0,
        range: 2.0,
        attackCooldown: 1.5,
        speed: 5.8,
        radius: 1.15,
        vision: 18,
        carryCapacity: 20,
        gatherRate: 6.5,
        icon: '⛵',
        desc: 'Denizdeki balık sürülerinden yiyecek avlayıp Tersaneye bırakır.'
    },
    galley: {
        id: 'galley',
        name: 'Osmanlı Kadırgası',
        role: 'ship',
        isNaval: true,
        age: 0,
        cost: { wood: 90, food: 0, gold: 35, stone: 0 },
        trainTime: 8,
        hp: 190,
        damage: 14,
        armor: 3,
        range: 16.5,
        attackCooldown: 1.45,
        speed: 6.8,
        radius: 1.55,
        vision: 22,
        projectile: 'arrow',
        icon: '🚣',
        desc: 'Hızlı kürekli Osmanlı savaş gemisi. Kıyıya ve düşman gemilerine ok yağdırır.'
    },
    galleon: {
        id: 'galleon',
        name: 'Osmanlı Kalyonu',
        role: 'ship',
        isNaval: true,
        age: 2,
        cost: { wood: 180, food: 0, gold: 120, stone: 0 },
        trainTime: 12,
        hp: 380,
        damage: 38,
        armor: 6,
        range: 21.0,
        splashRadius: 2.8,
        attackCooldown: 2.6,
        speed: 5.2,
        radius: 2.05,
        vision: 25,
        projectile: 'cannonball',
        icon: '🚢',
        desc: '3 direkli ağır top gemisi. Gemilere ve kıyı kalelerine patlayıcı gülle atar (Kale Çağı+).'
    },
    janissary: {
        id: 'janissary',
        name: 'Osmanlı Yeniçerisi',
        role: 'gunpowder',
        age: 2,
        cost: { wood: 0, food: 65, gold: 55, stone: 0 },
        trainTime: 7,
        hp: 95,
        damage: 24,
        armor: 2,
        range: 14.5,
        attackCooldown: 1.75,
        speed: 4.8,
        radius: 0.58,
        vision: 19,
        projectile: 'bullet',
        icon: '💂',
        desc: 'Osmanlı özel birimi! Fitilli tüfeğiyle piyade ve süvarilere zırh delen ateş açar (Kale Çağı+).'
    },
    war_elephant: {
        id: 'war_elephant',
        name: 'Pers Savaş Fili',
        role: 'cavalry',
        age: 2,
        cost: { wood: 0, food: 160, gold: 85, stone: 0 },
        trainTime: 11,
        hp: 420,
        damage: 28,
        armor: 4,
        range: 2.5,
        splashRadius: 2.3,
        attackCooldown: 1.75,
        speed: 4.3,
        radius: 1.25,
        vision: 17,
        icon: '🐘',
        desc: 'Pers özel birimi! Devasa canı ve ezici alan hasarıyla düşman saflarını ve binaları yarar (Kale Çağı+).'
    },
    chukonu: {
        id: 'chukonu',
        name: 'Çin Çu-Ko-Nu',
        role: 'archer',
        age: 2,
        cost: { wood: 45, food: 25, gold: 40, stone: 0 },
        trainTime: 6.5,
        hp: 78,
        damage: 11,
        armor: 1,
        range: 13.5,
        attackCooldown: 0.78,
        speed: 4.8,
        radius: 0.56,
        vision: 18,
        projectile: 'arrow',
        icon: '🎯',
        desc: 'Çin özel birimi! Çoklu arbaletiyle inanılmaz seri ok yağmuru yağdırır (Kale Çağı+).'
    },
    teutonic_knight: {
        id: 'teutonic_knight',
        name: 'Töton Şövalyesi',
        role: 'infantry',
        age: 2,
        cost: { wood: 0, food: 85, gold: 50, stone: 0 },
        trainTime: 8,
        hp: 205,
        damage: 22,
        armor: 6,
        range: 2.0,
        attackCooldown: 1.3,
        speed: 4.1,
        radius: 0.68,
        vision: 15,
        icon: '⚜️',
        desc: 'Alman özel birimi! Ağır plaka zırhıyla yakın dövüşte durdurulamaz şövalye piyadesi (Kale Çağı+).'
    },
    tarkan: {
        id: 'tarkan',
        name: 'Hun Tarkanı',
        role: 'cavalry',
        age: 2,
        cost: { wood: 0, food: 70, gold: 60, stone: 0 },
        trainTime: 7,
        hp: 185,
        damage: 18,
        armor: 3,
        range: 2.2,
        buildingBonus: 2.3,
        attackCooldown: 1.2,
        speed: 8.1,
        radius: 0.85,
        vision: 19,
        icon: '🔥',
        desc: 'Hun özel birimi! Yıldırım hızında akıncı süvari; meşalesiyle binalara 2.3x yıkıcı hasar verir (Kale Çağı+).'
    },
    cataphract: {
        id: 'cataphract',
        name: 'Bizans Katafraktı',
        role: 'cavalry',
        age: 2,
        cost: { wood: 0, food: 80, gold: 75, stone: 0 },
        trainTime: 8.5,
        hp: 215,
        damage: 19,
        armor: 4,
        range: 2.2,
        antiSpear: true,
        attackCooldown: 1.2,
        speed: 7.2,
        radius: 0.88,
        vision: 18,
        icon: '🛡️',
        desc: 'Bizans özel birimi! Tam zırhlı imparatorluk süvarisi; mızraklıların süvari bonusuna dirençlidir (Kale Çağı+).'
    },
    transport_ship: {
        id: 'transport_ship',
        name: 'Taşıma Gemisi',
        role: 'ship',
        isNaval: true,
        isTransport: true,
        carryUnitsMax: 8,
        age: 0,
        cost: { wood: 110, food: 0, gold: 0, stone: 0 },
        trainTime: 8,
        hp: 210,
        damage: 0,
        armor: 3,
        range: 2.0,
        attackCooldown: 1.5,
        speed: 6.4,
        radius: 1.7,
        vision: 20,
        icon: '⛴️',
        desc: '8 kara birimini denizden taşıyıp düşman kıyısına çıkarma yapmanızı sağlar.'
    }
};

// Taş-Kağıt-Makas (RPS) Çarpım Matrisi
export const COMBAT_COUNTERS = {
    spearman: { cavalry: 2.2, infantry: 0.85, archer: 0.9, building: 0.8 },
    cavalry: { archer: 1.85, gunpowder: 1.45, siege: 1.7, worker: 1.3, monk: 1.8, spearman: 0.65 },
    archer: { infantry: 1.55, spearman: 1.65, worker: 1.2, monk: 1.3, cavalry: 0.75, siege: 0.4, building: 0.45 },
    gunpowder: { infantry: 1.75, spearman: 1.7, cavalry: 1.35, worker: 1.3, building: 0.7 },
    infantry: { spearman: 1.45, worker: 1.25, siege: 1.5, building: 1.15 },
    siege: { building: 3.3, ship: 1.6, infantry: 1.1, archer: 1.2, cavalry: 0.7 },
    ship: { building: 1.5, ship: 1.2, infantry: 1.2, archer: 1.2 },
    worker: { building: 0.6 },
    monk: {}
};

export function getCounterMultiplier(attackerRole, targetRole) {
    const table = COMBAT_COUNTERS[attackerRole];
    if (!table) return 1.0;
    return table[targetRole] ?? 1.0;
}

// Demirci & Ekonomi Teknolojileri (AoE Tech Tree)
export const TECH_DEFS = {
    forging: {
        id: 'forging',
        name: 'Dövme Çelik',
        building: 'blacksmith',
        age: 1,
        cost: { wood: 0, food: 120, gold: 60, stone: 0 },
        researchTime: 9,
        icon: '🔥',
        desc: 'Tüm yakın dövüş birimlerine +3 saldırı hasarı.'
    },
    scale_armor: {
        id: 'scale_armor',
        name: 'Örme Zırh',
        building: 'blacksmith',
        age: 1,
        cost: { wood: 0, food: 110, gold: 70, stone: 0 },
        researchTime: 9,
        icon: '🛡️',
        desc: 'Tüm askeri birimlere +2 zırh.'
    },
    fletching: {
        id: 'fletching',
        name: 'Çelik Ok Ucu',
        building: 'blacksmith',
        age: 1,
        cost: { wood: 60, food: 90, gold: 50, stone: 0 },
        researchTime: 8,
        icon: '🏹',
        desc: 'Okçulara +2 hasar ve +2.5 menzil.'
    },
    double_axe: {
        id: 'double_axe',
        name: 'Çift Ağızlı Balta',
        building: 'lumbercamp',
        age: 1,
        cost: { wood: 60, food: 90, gold: 0, stone: 0 },
        researchTime: 7,
        icon: '🪓',
        desc: 'Köylülerin kaynak toplama hızı +%35 artar.'
    },
    wheelbarrow: {
        id: 'wheelbarrow',
        name: 'El Arabası',
        building: 'towncenter',
        age: 1,
        cost: { wood: 50, food: 140, gold: 0, stone: 0 },
        researchTime: 8,
        icon: '🛒',
        desc: 'Köylü taşıma kapasitesi +8 ve yürüme hızı +%20 artar.'
    },
    masonry: {
        id: 'masonry',
        name: 'Osmanlı Taş Ustalığı',
        building: 'blacksmith',
        age: 2,
        cost: { wood: 100, food: 120, gold: 80, stone: 80 },
        researchTime: 10,
        icon: '🏛️',
        desc: 'Tüm binaların canı +%25 artar.'
    }
};

// Pazar (Market) Alım-Satım Oranları (100 birim başına)
export const MARKET_TRADES = [
    { id: 'sell_wood', label: '100 🪵 → +75 🪙', give: { wood: 100 }, receive: { gold: 75 } },
    { id: 'sell_food', label: '100 🌾 → +75 🪙', give: { food: 100 }, receive: { gold: 75 } },
    { id: 'sell_stone', label: '100 🪨 → +110 🪙', give: { stone: 100 }, receive: { gold: 110 } },
    { id: 'buy_wood', label: '110 🪙 → +100 🪵', give: { gold: 110 }, receive: { wood: 100 } },
    { id: 'buy_food', label: '110 🪙 → +100 🌾', give: { gold: 110 }, receive: { food: 100 } },
    { id: 'buy_stone', label: '140 🪙 → +100 🪨', give: { gold: 140 }, receive: { stone: 100 } }
];

export const BUILDING_DEFS = {
    towncenter: {
        id: 'towncenter',
        name: 'Şehir Merkezi',
        age: 0,
        cost: { wood: 250, food: 0, gold: 0, stone: 100 },
        hp: 1500,
        tiles: 3,
        footprint: 6.0,
        gridRadius: 2,
        vision: 24,
        popProvided: 8,
        dropoff: ['wood', 'food', 'gold', 'stone'],
        trains: ['villager'],
        techs: ['wheelbarrow'],
        canAdvanceAge: true,
        canGarrison: true,
        maxGarrison: 12,
        defenseRange: 15,
        defenseDamage: 10,
        defenseCooldown: 1.5,
        icon: '🏛️',
        desc: 'Ana merkez. Tüm kaynakları alır, köylü yetiştirir, sığınak olur ve çağ atlar.'
    },
    house: {
        id: 'house',
        name: 'Osmanlı Evi',
        age: 0,
        cost: { wood: 30, food: 0, gold: 0, stone: 0 },
        hp: 380,
        tiles: 2,
        footprint: 4.0,
        gridRadius: 1,
        vision: 11,
        popProvided: 5,
        dropoff: [],
        trains: [],
        multiPlace: true,
        icon: '🏘️',
        desc: 'Nüfus kapasitesini +5 artırır. Yan yana nizami Osmanlı mahallesi kurar.'
    },
    farm: {
        id: 'farm',
        name: 'Tarla',
        age: 0,
        cost: { wood: 55, food: 0, gold: 0, stone: 0 },
        hp: 250,
        tiles: 2,
        footprint: 4.0,
        gridRadius: 1,
        vision: 8,
        popProvided: 0,
        dropoff: [],
        trains: [],
        isFarm: true,
        farmFoodAmount: 450,
        walkable: true,
        multiPlace: true,
        icon: '🌾',
        desc: 'Değirmen veya Şehir Merkezinin hemen dibine sıfır boşlukla kurulan buğday tarlası.'
    },
    lumbercamp: {
        id: 'lumbercamp',
        name: 'Oduncu Kampı',
        age: 0,
        cost: { wood: 75, food: 0, gold: 0, stone: 0 },
        hp: 400,
        tiles: 2,
        footprint: 4.0,
        gridRadius: 1,
        vision: 12,
        popProvided: 0,
        dropoff: ['wood'],
        trains: [],
        techs: ['double_axe'],
        icon: '🪵',
        desc: 'Odun teslim noktası ve Çift Ağızlı Balta geliştirmesi.'
    },
    mill: {
        id: 'mill',
        name: 'Değirmen',
        age: 0,
        cost: { wood: 75, food: 0, gold: 0, stone: 0 },
        hp: 420,
        tiles: 2,
        footprint: 4.0,
        gridRadius: 1,
        vision: 12,
        popProvided: 0,
        dropoff: ['food'],
        trains: [],
        icon: '🌻',
        desc: 'Tarla ve av yiyecekleri için teslim noktası. Etrafına 8 tarla bitişik kurulabilir.'
    },
    miningcamp: {
        id: 'miningcamp',
        name: 'Maden Kampı',
        age: 0,
        cost: { wood: 75, food: 0, gold: 0, stone: 0 },
        hp: 420,
        tiles: 2,
        footprint: 4.0,
        gridRadius: 1,
        vision: 12,
        popProvided: 0,
        dropoff: ['gold', 'stone'],
        trains: [],
        icon: '⛏️',
        desc: 'Altın ve taş madenleri için teslim noktası.'
    },
    barracks: {
        id: 'barracks',
        name: 'Kışla',
        age: 0,
        cost: { wood: 140, food: 0, gold: 0, stone: 0 },
        hp: 750,
        tiles: 3,
        footprint: 5.6,
        gridRadius: 2,
        vision: 14,
        popProvided: 0,
        dropoff: [],
        trains: ['swordsman', 'spearman'],
        icon: '🛡️',
        desc: 'Kılıçlı Piyade ve Mızraklı yetiştirir.'
    },
    blacksmith: {
        id: 'blacksmith',
        name: 'Demirci',
        age: 1,
        cost: { wood: 130, food: 0, gold: 0, stone: 0 },
        hp: 680,
        tiles: 3,
        footprint: 5.4,
        gridRadius: 2,
        vision: 12,
        popProvided: 0,
        dropoff: [],
        trains: [],
        techs: ['forging', 'scale_armor', 'fletching', 'masonry'],
        icon: '⚒️',
        desc: 'Silah, zırh, okçuluk ve taş ustalığı teknolojilerini araştırır (Feodal Çağ+).'
    },
    market: {
        id: 'market',
        name: 'Pazar / Çarşı',
        age: 1,
        cost: { wood: 150, food: 0, gold: 0, stone: 0 },
        hp: 650,
        tiles: 3,
        footprint: 5.6,
        gridRadius: 2,
        vision: 13,
        popProvided: 0,
        dropoff: [],
        trains: [],
        isMarket: true,
        icon: '⚖️',
        desc: 'Odun, Yiyecek, Taş ve Altın arasında anında ticaret yapmanızı sağlar (Feodal Çağ+).'
    },
    archery: {
        id: 'archery',
        name: 'Okçuluk Alanı',
        age: 1,
        cost: { wood: 150, food: 0, gold: 30, stone: 0 },
        hp: 650,
        tiles: 3,
        footprint: 5.6,
        gridRadius: 2,
        vision: 15,
        popProvided: 0,
        dropoff: [],
        trains: ['archer'],
        icon: '🎯',
        desc: 'Okçu birimleri yetiştirir (Feodal Çağ+).'
    },
    stable: {
        id: 'stable',
        name: 'Ahır',
        age: 1,
        cost: { wood: 160, food: 40, gold: 30, stone: 0 },
        hp: 750,
        tiles: 3,
        footprint: 5.6,
        gridRadius: 2,
        vision: 15,
        popProvided: 0,
        dropoff: [],
        trains: ['knight'],
        icon: '🐴',
        desc: 'Zırhlı Şövalyeler yetiştirir (Feodal Çağ+).'
    },
    monastery: {
        id: 'monastery',
        name: 'Manastır / Medrese',
        age: 2,
        cost: { wood: 160, food: 0, gold: 60, stone: 40 },
        hp: 750,
        tiles: 3,
        footprint: 5.6,
        gridRadius: 2,
        vision: 16,
        popProvided: 0,
        dropoff: [],
        trains: ['monk'],
        acceptsRelic: true,
        icon: '🕌',
        desc: 'Rahip/Derviş yetiştirir. Getirilen her Kutsal Kalıntı pasif altın üretir (Kale Çağı+).'
    },
    siege: {
        id: 'siege',
        name: 'Kuşatma Atölyesi',
        age: 2,
        cost: { wood: 200, food: 0, gold: 80, stone: 50 },
        hp: 850,
        tiles: 3,
        footprint: 5.6,
        gridRadius: 2,
        vision: 14,
        popProvided: 0,
        dropoff: [],
        trains: ['ram', 'trebuchet'],
        icon: '⚙️',
        desc: 'Koçbaşı ve Mancınık üretir (Kale Çağı+).'
    },
    castle: {
        id: 'castle',
        name: 'Kale',
        age: 2,
        cost: { wood: 100, food: 0, gold: 100, stone: 280 },
        hp: 2500,
        tiles: 3,
        footprint: 6.0,
        gridRadius: 2,
        vision: 26,
        popProvided: 12,
        dropoff: [],
        trains: ['janissary', 'knight', 'trebuchet'],
        defenseRange: 20,
        defenseDamage: 18,
        defenseCooldown: 1.0,
        icon: '🏰',
        desc: 'Güçlü savunma kalesi. Yeniçeri, Şövalye, Mancınık üretir ve ok yağdırır (Kale Çağı+).'
    },
    tower: {
        id: 'tower',
        name: 'Gözetleme Kulesi',
        age: 1,
        cost: { wood: 40, food: 0, gold: 0, stone: 95 },
        hp: 820,
        tiles: 1,
        footprint: 2.0,
        gridRadius: 1,
        vision: 21,
        popProvided: 0,
        dropoff: [],
        trains: [],
        defenseRange: 17,
        defenseDamage: 11,
        defenseCooldown: 1.25,
        icon: '🗼',
        desc: 'Surlara tam bitişen, düşmanlara otomatik ok atan savunma kulesi (Feodal Çağ+).'
    },
    wall: {
        id: 'wall',
        name: 'Sur',
        age: 0,
        cost: { wood: 15, food: 0, gold: 0, stone: 15 },
        hp: 650,
        tiles: 1,
        footprint: 2.0,
        gridRadius: 1,
        vision: 10,
        popProvided: 0,
        dropoff: [],
        trains: [],
        multiPlace: true,
        icon: '🧱',
        desc: 'Yan yana boşluksuz dizilen savunma duvarı.'
    },
    gate: {
        id: 'gate',
        name: 'Kale Kapısı',
        age: 0,
        cost: { wood: 25, food: 0, gold: 0, stone: 35 },
        hp: 1050,
        tiles: 1,
        footprint: 2.0,
        gridRadius: 1,
        vision: 12,
        popProvided: 0,
        dropoff: [],
        trains: [],
        walkable: true,
        isGate: true,
        icon: '⛩️',
        desc: 'Mevcut surun üzerine veya araya tam oturup otomatik hizalanır; dostlar geçer, düşmanlar geçemez (R ile döndür).'
    },
    dock: {
        id: 'dock',
        name: 'Tersane',
        age: 0,
        cost: { wood: 140, food: 0, gold: 0, stone: 0 },
        hp: 950,
        tiles: 3,
        footprint: 5.8,
        gridRadius: 2,
        vision: 20,
        popProvided: 4,
        dropoff: ['food'],
        trains: ['fishing_boat', 'transport_ship', 'galley', 'galleon'],
        isDock: true,
        coastal: true,
        icon: '⚓',
        desc: 'Kıyıya kurulur. Denizde çıkış/toplanma noktası ayarlanabilir; Balıkçı, Taşıma, Kadırga ve Kalyon üretir.'
    }
};

// AoE2 Nizami Izgara Hizalama: Tüm binaların kenarları tam 2.0 birimlik ızgara çizgilerine oturur!
export function snapToBuildingGrid(type, x, z) {
    const def = BUILDING_DEFS[type];
    const tiles = def?.tiles || 2;
    if (tiles % 2 === 1) {
        // Tek sayılı (1x1, 3x3) -> hücre merkezine (tek tam sayılar: ..., -3, -1, 1, 3, ...)
        return {
            x: Math.floor(x / CELL_SIZE) * CELL_SIZE + CELL_SIZE * 0.5,
            z: Math.floor(z / CELL_SIZE) * CELL_SIZE + CELL_SIZE * 0.5
        };
    }
    // Çift sayılı (2x2) -> ızgara kesişimine (çift tam sayılar: ..., -4, -2, 0, 2, 4, ...)
    return {
        x: Math.round(x / CELL_SIZE) * CELL_SIZE,
        z: Math.round(z / CELL_SIZE) * CELL_SIZE
    };
}

export function getBuildingHalfExtent(type) {
    const def = BUILDING_DEFS[type];
    return ((def?.tiles || 2) * CELL_SIZE) * 0.5;
}

export const FORMATIONS = {
    line: { id: 'line', name: 'Çizgi', icon: '═══' },
    box: { id: 'box', name: 'Kare', icon: '⊞' },
    wedge: { id: 'wedge', name: 'Ok Ucu', icon: '▲' }
};

export function hasResources(bank, cost) {
    return (
        (bank.wood || 0) >= (cost.wood || 0) &&
        (bank.food || 0) >= (cost.food || 0) &&
        (bank.gold || 0) >= (cost.gold || 0) &&
        (bank.stone || 0) >= (cost.stone || 0)
    );
}

export function spendResources(bank, cost) {
    if (!hasResources(bank, cost)) return false;
    bank.wood -= cost.wood || 0;
    bank.food -= cost.food || 0;
    bank.gold -= cost.gold || 0;
    bank.stone -= cost.stone || 0;
    return true;
}

export function refundResources(bank, cost, ratio = 0.5) {
    bank.wood += Math.round((cost.wood || 0) * ratio);
    bank.food += Math.round((cost.food || 0) * ratio);
    bank.gold += Math.round((cost.gold || 0) * ratio);
    bank.stone += Math.round((cost.stone || 0) * ratio);
}
