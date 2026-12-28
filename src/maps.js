// ============================================================================
// maps.js — 5 Yapay Zeka Modeli Ortak Tasarımı: 50 Benzersiz Simetrik RTS Haritası
// Sıfır Three.js bağımlılığı -> Hem lobi anlık mini-harita önizlemesinde hem 3B dünyada çalışır!
// Tüm haritalar kesin diyagonal simetri M(x,z) = (z,x) ve güvenli şehir platoları garantilidir.
// ============================================================================

import { HALF_MAP, BASE_COORD, MAP_SCALE, WATER_LEVEL } from './config.js';

export const MAP_CATEGORIES = [
    { id: 'all', label: 'Tümü (58)', icon: '🗺️' },
    { id: 'zengin', label: 'Zengin & Full Orman (8)', icon: '💎' },
    { id: 'nehirler', label: 'Nehir & Köprü (10)', icon: '🌉' },
    { id: 'ovalar', label: 'Ova & Yayla (10)', icon: '🌾' },
    { id: 'denizler', label: 'Deniz & Ada (10)', icon: '⛵' },
    { id: 'biyomlar', label: 'Biyom & İklim (10)', icon: '🌋' },
    { id: 'turnuva', label: 'Turnuva (10)', icon: '🏆' },
    { id: 'ozel', label: 'Özel Haritalarım', icon: '🛠️' }
];

export const DEFAULT_MAP_ID = 'ikiz_koylar';

// 5 Farklı Yapay Zeka Modelinin (Neon, Pro, Helium, Hydrogen, Flash) Ortak 50 Harita Koleksiyonu
export const MAPS_50 = [
    // ==================== KATEGORİ 1: NEHİRLER & KÖPRÜLER (Model 2 — Pro) ====================
    {
        id: 'ikiz_koylar', category: 'nehirler', name: 'İkiz Koylar & Üç Köprü', icon: '🌉',
        tagline: 'Klasik üç köprüde ve ikiz koylarda dengeli hâkimiyet.',
        biome: 'temperate', waterMode: 'river_twin_bays', bridgePattern: 'three_classic',
        elevationStyle: 'rolling_hills', forestDensity: 'medium', treeMix: ['oak', 'birch', 'pine'],
        hillAmp: 0.65, riverWidth: 5.5, centralGold: false, goldMult: 1.0, stoneMult: 1.0, fishMult: 1.2,
        palette: { grass: '#537b37', high: '#71914b', sand: '#c9b478', rock: '#7b7870', water: '#1e6e91', skyTop: '#1d4e89', skyHorizon: '#9dc7e8', fog: '#9bc4df' }
    },
    {
        id: 'buyuk_kanal', category: 'nehirler', name: 'İmparatorluk Kanalı', icon: '🛶',
        tagline: 'Geniş düz kanal boyunca taş köprüler ve ticaret yarışı.',
        biome: 'steppe', waterMode: 'strait', bridgePattern: 'three_classic',
        elevationStyle: 'flat_plains', forestDensity: 'corridor', treeMix: ['birch', 'cypress'],
        hillAmp: 0.25, riverWidth: 7.4, centralGold: true, goldMult: 1.25, stoneMult: 1.1, fishMult: 1.35,
        palette: { grass: '#8c8e4d', high: '#a8a463', sand: '#d4c08d', rock: '#8d8472', water: '#276f82', skyTop: '#5a8cb5', skyHorizon: '#e4dec8', fog: '#d9d4bf' }
    },
    {
        id: 'cifte_nehir', category: 'nehirler', name: 'Çifte Nehir Geçidi', icon: '🌊',
        tagline: 'İki paralel nehir arası dar ada; kademeli kuşatma hattı.',
        biome: 'autumn', waterMode: 'river_dual', bridgePattern: 'two_flank',
        elevationStyle: 'terraced', forestDensity: 'dense', treeMix: ['oak', 'birch'],
        hillAmp: 0.85, riverWidth: 4.8, centralGold: true, goldMult: 1.3, stoneMult: 1.0, fishMult: 1.15,
        palette: { grass: '#7c7a3b', high: '#9f8442', sand: '#c4a678', rock: '#6d665c', water: '#2f627d', skyTop: '#557494', skyHorizon: '#e2ccb0', fog: '#d6c3ab' }
    },
    {
        id: 'altin_delta', category: 'nehirler', name: 'Altın Delta Adaları', icon: '🏝️',
        tagline: 'Dört köprülü delta adacıklarında balıkçılık ve baskın.',
        biome: 'mediterranean', waterMode: 'river_delta', bridgePattern: 'island_4',
        elevationStyle: 'flat_plains', forestDensity: 'sparse', treeMix: ['cypress', 'oak'],
        hillAmp: 0.3, riverWidth: 6.4, centralGold: true, goldMult: 1.2, stoneMult: 0.9, fishMult: 1.6,
        palette: { grass: '#7d9048', high: '#9aa55c', sand: '#d8c796', rock: '#9b937e', water: '#29899c', skyTop: '#3d88c4', skyHorizon: '#d8e8ec', fog: '#cfe1e5' }
    },
    {
        id: 'dar_kanyon_koprusu', category: 'nehirler', name: 'Uçurum Köprüsü', icon: '⛰️',
        tagline: 'Sarp kanyonu kesen tek taş köprüde kanlı boğaz savaşı.',
        biome: 'highland', waterMode: 'river_diag', bridgePattern: 'center_1',
        elevationStyle: 'canyon', forestDensity: 'sparse', treeMix: ['pine', 'birch'],
        hillAmp: 1.45, riverWidth: 4.2, centralGold: false, goldMult: 1.1, stoneMult: 1.5, fishMult: 0.8,
        palette: { grass: '#586e48', high: '#787a6a', sand: '#9b9282', rock: '#5e6163', water: '#204d69', skyTop: '#42698c', skyHorizon: '#c4cfd9', fog: '#b9c5cf' }
    },
    {
        id: 'sig_gecitler', category: 'nehirler', name: 'Sığ Geçitler', icon: '🐴',
        tagline: 'Geniş sığ sularda hızlı süvari akınları ve açık cephe.',
        biome: 'temperate', waterMode: 'river_diag', bridgePattern: 'causeway_wide',
        elevationStyle: 'rolling_hills', forestDensity: 'medium', treeMix: ['oak', 'pine', 'birch'],
        hillAmp: 0.55, riverWidth: 8.2, centralGold: false, goldMult: 1.15, stoneMult: 0.95, fishMult: 1.3,
        palette: { grass: '#668c49', high: '#84a159', sand: '#cfc198', rock: '#848278', water: '#478ca1', skyTop: '#5190c2', skyHorizon: '#dbe8ed', fog: '#d0dee3' }
    },
    {
        id: 'dort_nehir_kavsagi', category: 'nehirler', name: 'Dört Nehir Kavşağı', icon: '🧭',
        tagline: 'Artı biçimli kavşakta dört köprü ve merkez altın savaşı.',
        biome: 'autumn', waterMode: 'river_cross', bridgePattern: 'four_cross',
        elevationStyle: 'terraced', forestDensity: 'corridor', treeMix: ['oak', 'birch'],
        hillAmp: 0.7, riverWidth: 5.0, centralGold: true, goldMult: 1.45, stoneMult: 1.1, fishMult: 1.25,
        palette: { grass: '#6f7b3e', high: '#967f3d', sand: '#c7b083', rock: '#726b62', water: '#2b647a', skyTop: '#4f6d8c', skyHorizon: '#e0d2bc', fog: '#d4c7b4' }
    },
    {
        id: 'ikiz_liman_bukumu', category: 'nehirler', name: 'İkiz Liman Bükümü', icon: '⚓',
        tagline: 'Derin koylarda balıkçı ekonomisi ve çift kanat baskını.',
        biome: 'mediterranean', waterMode: 'river_twin_bays', bridgePattern: 'two_flank',
        elevationStyle: 'valley_bowl', forestDensity: 'medium', treeMix: ['cypress', 'oak'],
        hillAmp: 0.95, riverWidth: 7.4, centralGold: false, goldMult: 1.05, stoneMult: 1.2, fishMult: 1.55,
        palette: { grass: '#6e8544', high: '#969458', sand: '#d6c394', rock: '#938976', water: '#1f648a', skyTop: '#367ab8', skyHorizon: '#d8e2e8', fog: '#cdd8df' }
    },
    {
        id: 'tas_set_yollari', category: 'nehirler', name: 'Taş Set Yolları', icon: '🏰',
        tagline: 'Tahkimli geniş taş setlerde kuşatma ve kule düelloları.',
        biome: 'highland', waterMode: 'river_dual', bridgePattern: 'causeway_wide',
        elevationStyle: 'mountain_pass', forestDensity: 'ring', treeMix: ['pine', 'oak'],
        hillAmp: 1.2, riverWidth: 4.5, centralGold: true, goldMult: 1.15, stoneMult: 1.45, fishMult: 0.9,
        palette: { grass: '#536b47', high: '#727c5e', sand: '#a39b86', rock: '#64676b', water: '#26516b', skyTop: '#486785', skyHorizon: '#c6d0d8', fog: '#bac4cc' }
    },
    {
        id: 'vadi_kusatmasi', category: 'nehirler', name: 'Vadi Kuşatması', icon: '🛡️',
        tagline: 'Halka hendekli iç vadide dört yönden kuşatma ve savunma.',
        biome: 'moor', waterMode: 'ring_moat', bridgePattern: 'island_4',
        elevationStyle: 'valley_bowl', forestDensity: 'ring', treeMix: ['pine', 'birch'],
        hillAmp: 1.05, riverWidth: 5.8, centralGold: true, goldMult: 1.4, stoneMult: 1.25, fishMult: 1.1,
        palette: { grass: '#536946', high: '#6e6f56', sand: '#9a947a', rock: '#5b5e5b', water: '#244a5c', skyTop: '#4c6275', skyHorizon: '#bfc9cf', fog: '#b3bec4' }
    },

    // ==================== KATEGORİ 2: OVALAR & YAYLALAR (Model 1 — Neon) ====================
    {
        id: 'altin_ova', category: 'ovalar', name: 'Altın Ova', icon: '🌾',
        tagline: 'Açık ovalar, hızlı süvari akınları ve merkez altın savaşı.',
        biome: 'temperate', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'flat_plains', forestDensity: 'sparse', treeMix: ['oak', 'birch'],
        hillAmp: 0.25, riverWidth: 0, centralGold: true, goldMult: 1.2, stoneMult: 1.0, fishMult: 0,
        palette: { grass: '#6d8c3e', high: '#8fa34b', sand: '#c8b37b', rock: '#7a766d', water: '#3b7ea1', skyTop: '#3b78b8', skyHorizon: '#c9e2f2', fog: '#bed7e6' }
    },
    {
        id: 'bozkir_ruzgari', category: 'ovalar', name: 'Bozkır Rüzgarı', icon: '🐎',
        tagline: 'Sonsuz bozkırda süvari üstünlüğü ve kıt odun mücadelesi.',
        biome: 'steppe', waterMode: 'small_ponds', bridgePattern: 'none',
        elevationStyle: 'rolling_hills', forestDensity: 'sparse', treeMix: ['birch', 'pine'],
        hillAmp: 0.45, riverWidth: 0, centralGold: false, goldMult: 1.15, stoneMult: 0.95, fishMult: 0.45,
        palette: { grass: '#9c8f4a', high: '#b8a05c', sand: '#d4bc84', rock: '#8a7b66', water: '#467d8c', skyTop: '#4b7fa8', skyHorizon: '#e3d6b8', fog: '#d9ccb0' }
    },
    {
        id: 'kartal_yaylasi', category: 'ovalar', name: 'Kartal Yaylası', icon: '🦅',
        tagline: 'Merkez platoyu ele geçir, yüksekten altın madenlerini koru.',
        biome: 'highland', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'central_mesa', forestDensity: 'ring', treeMix: ['pine', 'oak'],
        hillAmp: 1.45, riverWidth: 0, centralGold: true, goldMult: 1.55, stoneMult: 1.35, fishMult: 0,
        palette: { grass: '#4d7344', high: '#6c8056', sand: '#a69c80', rock: '#636b70', water: '#2f6482', skyTop: '#2d5f94', skyHorizon: '#b9d2e6', fog: '#aec6d9' }
    },
    {
        id: 'dort_gol_ovasi', category: 'ovalar', name: 'Dört Göl Ovası', icon: '🏞️',
        tagline: 'Dört gölde balıkçılık yarışı, merkezde kara hâkimiyeti.',
        biome: 'temperate', waterMode: 'four_lakes', bridgePattern: 'none',
        elevationStyle: 'rolling_hills', forestDensity: 'medium', treeMix: ['oak', 'birch', 'pine'],
        hillAmp: 0.55, riverWidth: 0, centralGold: false, goldMult: 1.05, stoneMult: 1.0, fishMult: 1.15,
        palette: { grass: '#548241', high: '#739954', sand: '#ccb989', rock: '#757873', water: '#2a7ca6', skyTop: '#357ec2', skyHorizon: '#cde6f5', fog: '#c0dceb' }
    },
    {
        id: 'sonbahar_vadisi', category: 'ovalar', name: 'Sonbahar Vadisi', icon: '🍂',
        tagline: 'Kızıl ormanlarla çevrili bereketli çanak vadi muharebesi.',
        biome: 'autumn', waterMode: 'small_ponds', bridgePattern: 'none',
        elevationStyle: 'valley_bowl', forestDensity: 'ring', treeMix: ['oak', 'birch'],
        hillAmp: 1.2, riverWidth: 0, centralGold: true, goldMult: 1.3, stoneMult: 1.1, fishMult: 0.35,
        palette: { grass: '#857438', high: '#a86d3b', sand: '#c9a56e', rock: '#6e6259', water: '#3c6c7d', skyTop: '#4a6c94', skyHorizon: '#ebcaa4', fog: '#dec09e' }
    },
    {
        id: 'demir_gecit', category: 'ovalar', name: 'Demir Geçit', icon: '⛰️',
        tagline: 'Dar dağ geçidini tut, surlarla düşman ilerleyişini kır.',
        biome: 'highland', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'mountain_pass', forestDensity: 'corridor', treeMix: ['pine'],
        hillAmp: 1.75, riverWidth: 0, centralGold: true, goldMult: 1.35, stoneMult: 1.6, fishMult: 0,
        palette: { grass: '#486349', high: '#626e62', sand: '#969186', rock: '#555c63', water: '#315b73', skyTop: '#375575', skyHorizon: '#b5c6d4', fog: '#a7b8c7' }
    },
    {
        id: 'zeytin_teraslari', category: 'ovalar', name: 'Zeytin Terasları', icon: '🫒',
        tagline: 'Basamaklı tepelerde menzil üstünlüğü ve iki kanat koyu.',
        biome: 'mediterranean', waterMode: 'twin_bays', bridgePattern: 'two_flank',
        elevationStyle: 'terraced', forestDensity: 'medium', treeMix: ['cypress', 'oak'],
        hillAmp: 1.1, riverWidth: 3.5, centralGold: false, goldMult: 1.1, stoneMult: 1.3, fishMult: 0.95,
        palette: { grass: '#7b8c42', high: '#a3a15b', sand: '#dec997', rock: '#a39a8c', water: '#2285a8', skyTop: '#2c7ec9', skyHorizon: '#d9ecf7', fog: '#cce2f0' }
    },
    {
        id: 'kizil_kanyon', category: 'ovalar', name: 'Kızıl Kanyon', icon: '🏜️',
        tagline: 'Derin kanyon duvarları arasında vaha ve geçit mücadelesi.',
        biome: 'steppe', waterMode: 'oasis', bridgePattern: 'causeway_wide',
        elevationStyle: 'canyon', forestDensity: 'corridor', treeMix: ['cypress', 'pine'],
        hillAmp: 1.6, riverWidth: 2.5, centralGold: true, goldMult: 1.45, stoneMult: 1.4, fishMult: 0.5,
        palette: { grass: '#9e8549', high: '#b8764b', sand: '#d9b47c', rock: '#8f5d47', water: '#2c8a8c', skyTop: '#4b729c', skyHorizon: '#edc9a1', fog: '#e0be99' }
    },
    {
        id: 'sirt_koridoru', category: 'ovalar', name: 'Sırt Koridoru', icon: '🛡️',
        tagline: 'Orta sırt haritayı böler; iki koldan eşzamanlı taarruz.',
        biome: 'autumn', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'ridge_split', forestDensity: 'dense', treeMix: ['oak', 'birch', 'pine'],
        hillAmp: 1.35, riverWidth: 0, centralGold: false, goldMult: 1.15, stoneMult: 1.25, fishMult: 0,
        palette: { grass: '#7c783b', high: '#9c7542', sand: '#bda373', rock: '#756a5e', water: '#3b6b7a', skyTop: '#42668c', skyHorizon: '#e0c59f', fog: '#d4ba96' }
    },
    {
        id: 'mermer_duzluk', category: 'ovalar', name: 'Mermer Düzlük', icon: '🏛️',
        tagline: 'Merkez vaha çevresinde bol taş ve hızlı kale savaşları.',
        biome: 'mediterranean', waterMode: 'oasis', bridgePattern: 'center_1',
        elevationStyle: 'flat_plains', forestDensity: 'medium', treeMix: ['cypress', 'oak', 'pine'],
        hillAmp: 0.35, riverWidth: 2.0, centralGold: true, goldMult: 1.25, stoneMult: 1.5, fishMult: 0.65,
        palette: { grass: '#769148', high: '#99ab63', sand: '#e3d3a6', rock: '#bdb7ab', water: '#208cb3', skyTop: '#2480d1', skyHorizon: '#dcf0fa', fog: '#cfe5f2' }
    },

    // ==================== KATEGORİ 3: DENİZLER & ADALAR (Model 3 — Helium) ====================
    {
        id: 'aegean_archipelago', category: 'denizler', name: 'Ege Takımadaları', icon: '🏝️',
        tagline: 'Dört ada ve sığ geçitler arasında donanma savaşı.',
        biome: 'mediterranean', waterMode: 'archipelago', bridgePattern: 'island_4',
        elevationStyle: 'rolling_hills', forestDensity: 'sparse', treeMix: ['cypress', 'pine'],
        hillAmp: 0.7, riverWidth: 10.5, centralGold: true, goldMult: 1.35, stoneMult: 1.2, fishMult: 1.8,
        palette: { grass: '#7b9a54', high: '#a9b06e', sand: '#e6d2a2', rock: '#9c9484', water: '#1e7fa8', skyTop: '#3b82c4', skyHorizon: '#cde7f5', fog: '#d4e8f2' }
    },
    {
        id: 'glacial_strait', category: 'denizler', name: 'Buzul Fiyort Boğazı', icon: '🧊',
        tagline: 'Dar boğazda tek köprü ve kuzey donanma baskını.',
        biome: 'winter', waterMode: 'strait', bridgePattern: 'center_1',
        elevationStyle: 'mountain_pass', forestDensity: 'sparse', treeMix: ['pine', 'birch'],
        hillAmp: 1.25, riverWidth: 8.6, centralGold: false, goldMult: 1.15, stoneMult: 1.45, fishMult: 1.55,
        palette: { grass: '#8aa09a', high: '#dce6ea', sand: '#aeb8be', rock: '#5d6873', water: '#224d6b', skyTop: '#5c7a96', skyHorizon: '#cfdbe3', fog: '#cdd8e0' }
    },
    {
        id: 'golden_peninsulas', category: 'denizler', name: 'Altın Yarımadalar', icon: '🍂',
        tagline: 'İki yan köprüyle bağlanan kızıl yarımadalar.',
        biome: 'autumn', waterMode: 'peninsulas', bridgePattern: 'two_flank',
        elevationStyle: 'terraced', forestDensity: 'medium', treeMix: ['oak', 'birch'],
        hillAmp: 0.85, riverWidth: 8.2, centralGold: true, goldMult: 1.4, stoneMult: 1.1, fishMult: 1.45,
        palette: { grass: '#8f8443', high: '#b88c48', sand: '#d4b783', rock: '#786958', water: '#2b636e', skyTop: '#4e7396', skyHorizon: '#ecd1aa', fog: '#e2ccb0' }
    },
    {
        id: 'misty_four_lakes', category: 'denizler', name: 'Sisli Dört Göl', icon: '🌫️',
        tagline: 'Dört göl arasında haç köprüler ve puslu kıyı.',
        biome: 'moor', waterMode: 'four_lakes', bridgePattern: 'four_cross',
        elevationStyle: 'flat_plains', forestDensity: 'ring', treeMix: ['pine', 'oak'],
        hillAmp: 0.35, riverWidth: 7.0, centralGold: true, goldMult: 1.1, stoneMult: 1.0, fishMult: 1.6,
        palette: { grass: '#5f7054', high: '#7c7d63', sand: '#9e9884', rock: '#595e5c', water: '#335459', skyTop: '#6c7f85', skyHorizon: '#bcc7c4', fog: '#b7c2be' }
    },
    {
        id: 'crescent_harbor', category: 'denizler', name: 'Hilal Koyu', icon: '🌙',
        tagline: 'Hilal şekilli körfezde üç köprü ve balıkçı limanı.',
        biome: 'mediterranean', waterMode: 'crescent_bay', bridgePattern: 'three_classic',
        elevationStyle: 'valley_bowl', forestDensity: 'medium', treeMix: ['cypress', 'oak'],
        hillAmp: 0.65, riverWidth: 7.8, centralGold: false, goldMult: 1.25, stoneMult: 1.15, fishMult: 1.7,
        palette: { grass: '#6d964b', high: '#b8b06d', sand: '#ead8ae', rock: '#948476', water: '#1b6fa3', skyTop: '#2e74bf', skyHorizon: '#c7e4f7', fog: '#cfe5f2' }
    },
    {
        id: 'emerald_inland_sea', category: 'denizler', name: 'Zümrüt İç Deniz', icon: '🌊',
        tagline: 'Geniş iç deniz kıyısında sağlam geçit ve tersane.',
        biome: 'temperate', waterMode: 'inland_sea', bridgePattern: 'causeway_wide',
        elevationStyle: 'valley_bowl', forestDensity: 'dense', treeMix: ['oak', 'pine', 'birch'],
        hillAmp: 0.55, riverWidth: 10.5, centralGold: true, goldMult: 1.3, stoneMult: 1.05, fishMult: 1.75,
        palette: { grass: '#4d8a4b', high: '#7aa859', sand: '#d9c998', rock: '#757c7a', water: '#1c7a7e', skyTop: '#3e82b8', skyHorizon: '#c2e2e8', fog: '#c7e0e3' }
    },
    {
        id: 'twin_bays_crossing', category: 'denizler', name: 'Çift Koy Geçidi', icon: '⚓',
        tagline: 'Kayalık çift koyda iki kanat köprüsü ve çıkarma.',
        biome: 'highland', waterMode: 'twin_bays', bridgePattern: 'two_flank',
        elevationStyle: 'rolling_hills', forestDensity: 'sparse', treeMix: ['pine'],
        hillAmp: 1.15, riverWidth: 7.6, centralGold: true, goldMult: 1.45, stoneMult: 1.5, fishMult: 1.35,
        palette: { grass: '#647d4e', high: '#8d8a68', sand: '#b5aa8e', rock: '#61666b', water: '#26586e', skyTop: '#4e6d8c', skyHorizon: '#bfcfd9', fog: '#bccbd4' }
    },
    {
        id: 'ring_moat_citadel', category: 'denizler', name: 'Halka Hendek Hisarı', icon: '🏰',
        tagline: 'Merkez tepeyi saran hendek ve dört taş köprü.',
        biome: 'temperate', waterMode: 'ring_moat', bridgePattern: 'four_cross',
        elevationStyle: 'central_mesa', forestDensity: 'ring', treeMix: ['oak', 'birch'],
        hillAmp: 0.95, riverWidth: 6.2, centralGold: true, goldMult: 1.55, stoneMult: 1.3, fishMult: 1.25,
        palette: { grass: '#5a9148', high: '#88ab5c', sand: '#dcd0a9', rock: '#85888a', water: '#245d8c', skyTop: '#4584c2', skyHorizon: '#cde2f2', fog: '#d0e1ee' }
    },
    {
        id: 'marmara_central_lake', category: 'denizler', name: 'Marmara Merkez Gölü', icon: '⛵',
        tagline: 'Geniş orta göl çevresinde kara ve deniz yarışı.',
        biome: 'mediterranean', waterMode: 'central_lake', bridgePattern: 'causeway_wide',
        elevationStyle: 'flat_plains', forestDensity: 'medium', treeMix: ['cypress', 'pine', 'oak'],
        hillAmp: 0.4, riverWidth: 9.5, centralGold: false, goldMult: 1.2, stoneMult: 1.1, fishMult: 1.65,
        palette: { grass: '#749450', high: '#a8aa65', sand: '#e3d3a8', rock: '#99978f', water: '#2174a6', skyTop: '#387dc2', skyHorizon: '#d4e7f5', fog: '#d7e7f2' }
    },
    {
        id: 'northern_coast_channel', category: 'denizler', name: 'Kuzey Kıyı Kanalı', icon: '🧭',
        tagline: 'Geniş buzlu deniz kanalı; donanma kurup çıkarma yap.',
        biome: 'winter', waterMode: 'coast_channel', bridgePattern: 'two_flank',
        elevationStyle: 'terraced', forestDensity: 'dense', treeMix: ['pine', 'birch'],
        hillAmp: 0.9, riverWidth: 10.5, centralGold: true, goldMult: 1.6, stoneMult: 1.35, fishMult: 1.8,
        palette: { grass: '#6d857c', high: '#e2eaee', sand: '#9aa3a8', rock: '#4d565e', water: '#1b435e', skyTop: '#4a6580', skyHorizon: '#c2d0db', fog: '#c0cdd6' }
    },

    // ==================== KATEGORİ 4: BİYOMLAR & İKLİMLER (Model 4 — Hydrogen) ====================
    {
        id: 'karpat_alpleri', category: 'biyomlar', name: 'Karpat Zirveleri', icon: '🏔️',
        tagline: 'Karlı dağ geçitlerinde dar cephe ve kaya savunması.',
        biome: 'winter', waterMode: 'river_diag', bridgePattern: 'two_flank',
        elevationStyle: 'mountain_pass', forestDensity: 'medium', treeMix: ['pine', 'birch'],
        hillAmp: 1.65, riverWidth: 4.0, centralGold: true, goldMult: 1.2, stoneMult: 1.6, fishMult: 0.6,
        palette: { grass: '#dce6ea', high: '#f4f8fb', sand: '#b8c4cc', rock: '#5c6873', water: '#3b7fa8', skyTop: '#4b79a1', skyHorizon: '#c9dce8', fog: '#d8e6ef' }
    },
    {
        id: 'col_vahasi', category: 'biyomlar', name: 'Çöl Vahası', icon: '🏜️',
        tagline: 'Merkezdeki vaha gölü ve altın yatakları için yarışın.',
        biome: 'desert', waterMode: 'oasis', bridgePattern: 'none',
        elevationStyle: 'valley_bowl', forestDensity: 'sparse', treeMix: ['cypress'],
        hillAmp: 0.75, riverWidth: 0, centralGold: true, goldMult: 1.5, stoneMult: 1.1, fishMult: 0.8,
        palette: { grass: '#d9b468', high: '#e8ca82', sand: '#e5be73', rock: '#9c7448', water: '#1fa3a8', skyTop: '#2d82c4', skyHorizon: '#f2d8a7', fog: '#eed8ad' }
    },
    {
        id: 'kapadokya_kanyonu', category: 'biyomlar', name: 'Kapadokya Kanyonu', icon: '🪨',
        tagline: 'Kızıl kanyon duvarları arasında gizli pusu yolları.',
        biome: 'canyon', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'canyon', forestDensity: 'corridor', treeMix: ['cypress', 'oak'],
        hillAmp: 1.55, riverWidth: 0, centralGold: true, goldMult: 1.35, stoneMult: 1.65, fishMult: 0,
        palette: { grass: '#b8734d', high: '#d48f62', sand: '#c98b5b', rock: '#8a422b', water: '#4e7a78', skyTop: '#517fa4', skyHorizon: '#ebb892', fog: '#e2b290' }
    },
    {
        id: 'altin_sonbahar', category: 'biyomlar', name: 'Altın Sonbahar', icon: '🍂',
        tagline: 'Kızıl meşe korularında kanat akınları ve ikiz koylar.',
        biome: 'autumn', waterMode: 'twin_bays', bridgePattern: 'center_1',
        elevationStyle: 'rolling_hills', forestDensity: 'dense', treeMix: ['oak', 'birch'],
        hillAmp: 0.85, riverWidth: 4.5, centralGold: false, goldMult: 1.15, stoneMult: 1.05, fishMult: 1.2,
        palette: { grass: '#b56a2d', high: '#cf8636', sand: '#c49a5c', rock: '#6b5a4e', water: '#2f5f7a', skyTop: '#4f6d8c', skyHorizon: '#e5b57c', fog: '#ddb88a' }
    },
    {
        id: 'kuzey_taygasi', category: 'biyomlar', name: 'Kuzey Taygası', icon: '🌲',
        tagline: 'Sık çam ormanları ve dört göl arası dar koridorlar.',
        biome: 'taiga', waterMode: 'four_lakes', bridgePattern: 'none',
        elevationStyle: 'rolling_hills', forestDensity: 'dense', treeMix: ['pine', 'birch'],
        hillAmp: 0.95, riverWidth: 0, centralGold: true, goldMult: 1.25, stoneMult: 1.2, fishMult: 1.3,
        palette: { grass: '#2c5e43', high: '#3f7a58', sand: '#7d8578', rock: '#4a5459', water: '#1e5663', skyTop: '#4a6c82', skyHorizon: '#b7ccd4', fog: '#a8bfc7' }
    },
    {
        id: 'sisli_fundalik', category: 'biyomlar', name: 'Sisli Fundalık', icon: '🌫️',
        tagline: 'Sisli bataklık tepelerinde geniş geçitli hendek hattı.',
        biome: 'moor', waterMode: 'ring_moat', bridgePattern: 'causeway_wide',
        elevationStyle: 'central_mesa', forestDensity: 'sparse', treeMix: ['birch', 'oak'],
        hillAmp: 0.65, riverWidth: 5.2, centralGold: true, goldMult: 1.3, stoneMult: 1.15, fishMult: 0.9,
        palette: { grass: '#5d6152', high: '#7a6d7a', sand: '#6c695e', rock: '#4a4b52', water: '#2b3f45', skyTop: '#5c6873', skyHorizon: '#aeb8bf', fog: '#b2bcc2' }
    },
    {
        id: 'obsidyen_krater', category: 'biyomlar', name: 'Obsidyen Krater', icon: '🌋',
        tagline: 'Volkanik krater sırtında zengin taş ve obsidyen kayalık.',
        biome: 'volcanic', waterMode: 'central_lake', bridgePattern: 'none',
        elevationStyle: 'caldera_rim', forestDensity: 'ring', treeMix: ['pine', 'cypress'],
        hillAmp: 1.75, riverWidth: 0, centralGold: false, goldMult: 1.55, stoneMult: 1.7, fishMult: 0.2,
        palette: { grass: '#474348', high: '#5e5552', sand: '#544a44', rock: '#252328', water: '#2d4c52', skyTop: '#2c2833', skyHorizon: '#99583d', fog: '#694c46' }
    },
    {
        id: 'akdeniz_zeytinligi', category: 'biyomlar', name: 'Akdeniz Zeytinliği', icon: '🫒',
        tagline: 'Teraslı zeytin tepeleri ve bereketli balıkçı boğazı.',
        biome: 'mediterranean', waterMode: 'strait', bridgePattern: 'two_flank',
        elevationStyle: 'terraced', forestDensity: 'medium', treeMix: ['cypress', 'oak'],
        hillAmp: 1.1, riverWidth: 6.5, centralGold: false, goldMult: 1.1, stoneMult: 1.25, fishMult: 1.4,
        palette: { grass: '#7c9152', high: '#99ab6a', sand: '#dfd1ab', rock: '#b3aa96', water: '#1e7fb8', skyTop: '#2874c4', skyHorizon: '#bfe0f5', fog: '#cfe5f2' }
    },
    {
        id: 'donmus_nehir', category: 'biyomlar', name: 'Donmuş Nehir', icon: '❄️',
        tagline: 'Buz tutmuş nehir köprülerinde üç hatlı kış savaşı.',
        biome: 'winter', waterMode: 'river_diag', bridgePattern: 'three_classic',
        elevationStyle: 'rolling_hills', forestDensity: 'medium', treeMix: ['pine'],
        hillAmp: 0.9, riverWidth: 5.8, centralGold: true, goldMult: 1.25, stoneMult: 1.3, fishMult: 0.7,
        palette: { grass: '#e0ecf2', high: '#f8fcff', sand: '#c4d7e3', rock: '#6f8291', water: '#6cb8de', skyTop: '#6192ba', skyHorizon: '#dfeef7', fog: '#e4f0f7' }
    },
    {
        id: 'kehribar_bozkir', category: 'biyomlar', name: 'Kehribar Bozkır', icon: '🌾',
        tagline: 'Açık bozkır düzlüklerinde hızlı süvari manevraları.',
        biome: 'steppe', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'flat_plains', forestDensity: 'sparse', treeMix: ['oak', 'birch'],
        hillAmp: 0.4, riverWidth: 0, centralGold: true, goldMult: 1.4, stoneMult: 0.95, fishMult: 0,
        palette: { grass: '#c79b46', high: '#d9b15b', sand: '#d4b375', rock: '#7d684f', water: '#3b7c8a', skyTop: '#4a86b8', skyHorizon: '#f0d499', fog: '#ebd5a4' }
    },

    // ==================== KATEGORİ 5: TURNUVA & TAKTİK KLASİKLERİ (Model 5 — Flash) ====================
    {
        id: 'altin_hucumu', category: 'turnuva', name: 'Altın Hücumu', icon: '🪙',
        tagline: 'Merkezdeki dev altın madenini ele geçir ve koru.',
        biome: 'steppe', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'valley_bowl', forestDensity: 'sparse', treeMix: ['oak', 'birch'],
        hillAmp: 0.55, riverWidth: 0, centralGold: true, goldMult: 1.85, stoneMult: 1.1, fishMult: 0,
        palette: { grass: '#8b9452', high: '#a8a05d', sand: '#cfb478', rock: '#786e5c', water: '#3e6e7d', skyTop: '#3d6e9e', skyHorizon: '#c9d4b8', fog: '#c7cfb5' }
    },
    {
        id: 'kara_orman_suru', category: 'turnuva', name: 'Kara Orman Suru', icon: '🌲',
        tagline: 'Dar orman geçitlerini surlarla kapatıp ekonomini büyüt.',
        biome: 'taiga', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'rolling_hills', forestDensity: 'corridor', treeMix: ['pine', 'oak'],
        hillAmp: 0.45, riverWidth: 0, centralGold: false, goldMult: 1.35, stoneMult: 1.45, fishMult: 0,
        palette: { grass: '#3f5e3b', high: '#546e48', sand: '#7d7258', rock: '#52585c', water: '#2b4f5c', skyTop: '#2c485e', skyHorizon: '#8ca39c', fog: '#7f968f' }
    },
    {
        id: 'tepenin_krali', category: 'turnuva', name: 'Tepenin Kralı', icon: '👑',
        tagline: 'Yüksek merkez yaylasına hükmet, rakibi aşağıda ez.',
        biome: 'highland', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'central_mesa', forestDensity: 'medium', treeMix: ['pine', 'birch'],
        hillAmp: 1.5, riverWidth: 0, centralGold: true, goldMult: 1.65, stoneMult: 1.4, fishMult: 0,
        palette: { grass: '#5a7a47', high: '#808c5c', sand: '#a89872', rock: '#696b6e', water: '#365f73', skyTop: '#2f5d8a', skyHorizon: '#a7bfd1', fog: '#9eb5c7' }
    },
    {
        id: 'kale_gecidi', category: 'turnuva', name: 'Kale Geçidi', icon: '🏰',
        tagline: 'Dağ geçidindeki tek hattı tahkim edip kuşatmaya dayan.',
        biome: 'winter', waterMode: 'river_diag', bridgePattern: 'causeway_wide',
        elevationStyle: 'mountain_pass', forestDensity: 'corridor', treeMix: ['pine'],
        hillAmp: 1.65, riverWidth: 4.5, centralGold: false, goldMult: 1.3, stoneMult: 1.8, fishMult: 0.5,
        palette: { grass: '#9ba8ab', high: '#dce4e8', sand: '#8a9294', rock: '#5a636b', water: '#2b4e63', skyTop: '#3b5978', skyHorizon: '#c2d1de', fog: '#bccbd9' }
    },
    {
        id: 'dort_gol_arenasi', category: 'turnuva', name: 'Dört Göl Arenası', icon: '💧',
        tagline: 'Dört gölde balıkçılık yarışı, merkezde açık meydan.',
        biome: 'temperate', waterMode: 'four_lakes', bridgePattern: 'none',
        elevationStyle: 'flat_plains', forestDensity: 'medium', treeMix: ['oak', 'birch', 'pine'],
        hillAmp: 0.3, riverWidth: 5.5, centralGold: true, goldMult: 1.4, stoneMult: 1.15, fishMult: 1.5,
        palette: { grass: '#588743', high: '#739c57', sand: '#cbb986', rock: '#6f7370', water: '#276985', skyTop: '#2c68a3', skyHorizon: '#b6d5e8', fog: '#b0cde0' }
    },
    {
        id: 'ikiz_kopru_baskini', category: 'turnuva', name: 'İkiz Köprü Baskını', icon: '🌉',
        tagline: 'İki kanat köprüsünden eşzamanlı baskın ve nehir savunması.',
        biome: 'autumn', waterMode: 'river_diag', bridgePattern: 'two_flank',
        elevationStyle: 'terraced', forestDensity: 'sparse', treeMix: ['oak', 'birch'],
        hillAmp: 0.75, riverWidth: 7.0, centralGold: false, goldMult: 1.45, stoneMult: 1.2, fishMult: 1.1,
        palette: { grass: '#7c7b3b', high: '#a17d42', sand: '#bfa06b', rock: '#6b6057', water: '#315b6e', skyTop: '#4a6585', skyHorizon: '#d9b998', fog: '#cfb295' }
    },
    {
        id: 'tuccar_kavsagi', category: 'turnuva', name: 'Tüccar Kavşağı', icon: '⚖️',
        tagline: 'Dört yönlü nehir kavşağında ticaret ve geçiş üstünlüğü.',
        biome: 'mediterranean', waterMode: 'river_cross', bridgePattern: 'four_cross',
        elevationStyle: 'rolling_hills', forestDensity: 'sparse', treeMix: ['cypress', 'oak'],
        hillAmp: 0.4, riverWidth: 5.0, centralGold: true, goldMult: 1.6, stoneMult: 1.1, fishMult: 0.95,
        palette: { grass: '#768a48', high: '#99a35b', sand: '#d6c18b', rock: '#8a7f6d', water: '#24738f', skyTop: '#1f68a6', skyHorizon: '#bfdcf0', fog: '#b8d4e8' }
    },
    {
        id: 'tas_cemberi', category: 'turnuva', name: 'Taş Çemberi', icon: '🪨',
        tagline: 'Taş yataklı çember ormanda kule ve kale yarışı.',
        biome: 'highland', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'canyon', forestDensity: 'ring', treeMix: ['pine', 'oak', 'cypress'],
        hillAmp: 1.25, riverWidth: 0, centralGold: false, goldMult: 1.25, stoneMult: 1.75, fishMult: 0,
        palette: { grass: '#62734b', high: '#7f8762', sand: '#a39476', rock: '#5c6066', water: '#335869', skyTop: '#3b5b7a', skyHorizon: '#aebbc4', fog: '#a4b1ba' }
    },
    {
        id: 'imparatorluk_kalesi', category: 'turnuva', name: 'İmparatorluk Kalesi', icon: '⚔️',
        tagline: 'Merkez hendek adasına dört köprüden büyük taarruz.',
        biome: 'temperate', waterMode: 'ring_moat', bridgePattern: 'island_4',
        elevationStyle: 'terraced', forestDensity: 'medium', treeMix: ['oak', 'cypress', 'pine'],
        hillAmp: 0.9, riverWidth: 6.2, centralGold: true, goldMult: 1.7, stoneMult: 1.6, fishMult: 1.2,
        palette: { grass: '#4d7a3f', high: '#689151', sand: '#c4b07e', rock: '#696d70', water: '#225c78', skyTop: '#285d94', skyHorizon: '#b0cee0', fog: '#a9c7d9' }
    },
    {
        id: 'gocebe_siniri', category: 'turnuva', name: 'Göçebe Sınırı', icon: '🐎',
        tagline: 'Açık sınır vahası çevresinde yüksek tempolu süvari savaşı.',
        biome: 'desert', waterMode: 'oasis', bridgePattern: 'none',
        elevationStyle: 'rolling_hills', forestDensity: 'sparse', treeMix: ['cypress', 'oak'],
        hillAmp: 0.65, riverWidth: 3.5, centralGold: true, goldMult: 1.55, stoneMult: 0.95, fishMult: 0.6,
        palette: { grass: '#b59b59', high: '#cca966', sand: '#dec283', rock: '#8c7458', water: '#287d8a', skyTop: '#3272ad', skyHorizon: '#e8d6b3', fog: '#e0ceac' }
    },

    // ==================== KATEGORİ 6: ZENGİN KAYNAK & FULL ORMAN SAVAŞI (8 Harita) ====================
    {
        id: 'sonsuz_orman_savasi', category: 'zengin', name: 'Sonsuz Orman Savaşı', icon: '🌲',
        tagline: 'Full orman savaşı! Her yer sık ağaç, gizli pusu patikaları.',
        biome: 'taiga', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'rolling_hills', forestDensity: 'full_woods', treeMix: ['pine', 'oak', 'birch'],
        hillAmp: 0.45, riverWidth: 0, centralGold: true, goldMult: 1.4, stoneMult: 1.25, fishMult: 0, resourceBoost: 'wood',
        palette: { grass: '#2c5938', high: '#3f7349', sand: '#7a7558', rock: '#4b5457', water: '#1d4f5c', skyTop: '#2a546e', skyHorizon: '#9ec2b8', fog: '#90b3aa' }
    },
    {
        id: 'orman_duvari_michi', category: 'zengin', name: 'Orman Duvarı (Michi)', icon: '🪓',
        tagline: 'Haritayı bölen devasa orman duvarını kesip karşıya geç!',
        biome: 'temperate', waterMode: 'none', bridgePattern: 'none',
        elevationStyle: 'flat_plains', forestDensity: 'michi_wall', treeMix: ['pine', 'oak', 'cypress'],
        hillAmp: 0.30, riverWidth: 0, centralGold: true, goldMult: 1.85, stoneMult: 1.65, fishMult: 0, resourceBoost: 'wood',
        palette: { grass: '#436e36', high: '#5d8a48', sand: '#baa875', rock: '#696e6b', water: '#24667d', skyTop: '#2f6aa3', skyHorizon: '#bfd9e8', fog: '#b5cfde' }
    },
    {
        id: 'altin_vadisi_eldorado', category: 'zengin', name: 'El Dorado Altın Vadisi', icon: '👑',
        tagline: 'Had safhada altın yatakları! Dev ordular ve kesintisiz altın.',
        biome: 'steppe', waterMode: 'oasis', bridgePattern: 'none',
        elevationStyle: 'valley_bowl', forestDensity: 'medium', treeMix: ['oak', 'cypress'],
        hillAmp: 0.60, riverWidth: 0, centralGold: true, goldMult: 2.6, stoneMult: 1.2, fishMult: 0.6, resourceBoost: 'gold',
        palette: { grass: '#a69648', high: '#c7aa54', sand: '#dec47c', rock: '#85704a', water: '#258796', skyTop: '#3176b5', skyHorizon: '#f0da9e', fog: '#e6d19a' }
    },
    {
        id: 'mermer_kale_daglari', category: 'zengin', name: 'Mermer & Kale Dağları', icon: '🏰',
        tagline: 'Had safhada taş ocakları! Sınırsız kale, sur ve kule savaşı.',
        biome: 'highland', waterMode: 'river_diag', bridgePattern: 'three_classic',
        elevationStyle: 'terraced', forestDensity: 'medium', treeMix: ['pine', 'cypress', 'birch'],
        hillAmp: 1.35, riverWidth: 4.8, centralGold: false, goldMult: 1.25, stoneMult: 2.6, fishMult: 0.8, resourceBoost: 'stone',
        palette: { grass: '#617a52', high: '#89967a', sand: '#cfc6b2', rock: '#b5b2aa', water: '#296c8c', skyTop: '#386ea6', skyHorizon: '#d2e2ed', fog: '#c7d8e3' }
    },
    {
        id: 'bereketli_balikci_denizi', category: 'zengin', name: 'Bereketli Balıkçı Denizi', icon: '🐟',
        tagline: 'Had safhada deniz mahsulleri, dev donanma ve zengin balık!',
        biome: 'mediterranean', waterMode: 'river_delta', bridgePattern: 'island_4',
        elevationStyle: 'flat_plains', forestDensity: 'medium', treeMix: ['cypress', 'pine', 'oak'],
        hillAmp: 0.35, riverWidth: 7.4, centralGold: true, goldMult: 1.35, stoneMult: 1.2, fishMult: 2.6, resourceBoost: 'fish',
        palette: { grass: '#65944a', high: '#8fb062', sand: '#ebd8a7', rock: '#8f8a7c', water: '#1484ab', skyTop: '#1f74c2', skyHorizon: '#c5e8f7', fog: '#cce8f5' }
    },
    {
        id: 'mercan_balik_korfezi', category: 'zengin', name: 'Mercan Balık Körfezi', icon: '⛵',
        tagline: 'Sığ geçitli iç denizde balıkçı filoları ve donanma savaşı.',
        biome: 'mediterranean', waterMode: 'inland_sea', bridgePattern: 'causeway_wide',
        elevationStyle: 'rolling_hills', forestDensity: 'medium', treeMix: ['cypress', 'oak'],
        hillAmp: 0.55, riverWidth: 10.5, centralGold: true, goldMult: 1.4, stoneMult: 1.3, fishMult: 2.8, resourceBoost: 'fish',
        palette: { grass: '#5d9150', high: '#84ab65', sand: '#ede0b9', rock: '#918c82', water: '#1696a8', skyTop: '#2482c9', skyHorizon: '#d1eef7', fog: '#cbe6f0' }
    },
    {
        id: 'bolluk_imparatorluk_cenneti', category: 'zengin', name: 'Bolluk Cenneti (Maksimum)', icon: '💎',
        tagline: 'Orman, altın, taş, balık ve av — HER ŞEY HAD SAFHADA!',
        biome: 'temperate', waterMode: 'four_lakes', bridgePattern: 'none',
        elevationStyle: 'rolling_hills', forestDensity: 'dense', treeMix: ['oak', 'birch', 'pine', 'cypress'],
        hillAmp: 0.55, riverWidth: 5.5, centralGold: true, goldMult: 2.5, stoneMult: 2.5, fishMult: 2.5, resourceBoost: 'all',
        palette: { grass: '#478a42', high: '#6ca854', sand: '#dec98c', rock: '#7d807b', water: '#1c7ea6', skyTop: '#2372bd', skyHorizon: '#c4e6f5', fog: '#bee0f0' }
    },
    {
        id: 'zumrut_orman_labirenti', category: 'zengin', name: 'Zümrüt Orman Labirenti', icon: '🌳',
        tagline: 'Yoğun sonbahar ormanları, dar geçitler ve bol altın madenleri.',
        biome: 'autumn', waterMode: 'small_ponds', bridgePattern: 'none',
        elevationStyle: 'rolling_hills', forestDensity: 'full_woods', treeMix: ['oak', 'birch', 'pine'],
        hillAmp: 0.65, riverWidth: 0, centralGold: true, goldMult: 2.1, stoneMult: 1.7, fishMult: 0.9, resourceBoost: 'all',
        palette: { grass: '#94652f', high: '#bd8038', sand: '#c7a46b', rock: '#695b4e', water: '#2a6678', skyTop: '#456b8f', skyHorizon: '#e8c18b', fog: '#deb98a' }
    }
];

export const MAP_BY_ID = Object.fromEntries(MAPS_50.map((m, idx) => [m.id, { ...m, index: idx + 1 }]));
export const CUSTOM_MAP_REGISTRY = new Map();

export function registerCustomMap(map) {
    if (!map || !map.id) return map;
    CUSTOM_MAP_REGISTRY.set(map.id, map);
    return map;
}

export function unregisterCustomMap(mapId) {
    CUSTOM_MAP_REGISTRY.delete(mapId);
}

export function getAllMaps() {
    const customList = Array.from(CUSTOM_MAP_REGISTRY.values()).map((m, i) => ({
        ...m,
        index: MAPS_50.length + i + 1
    }));
    return [...MAPS_50.map((m, idx) => ({ ...m, index: idx + 1 })), ...customList];
}

export function getMapById(id) {
    if (CUSTOM_MAP_REGISTRY.has(id)) return CUSTOM_MAP_REGISTRY.get(id);
    return MAP_BY_ID[id] || MAP_BY_ID[DEFAULT_MAP_ID];
}

export function getMapSeed(map) {
    let h = 2166136261;
    const str = map?.id || DEFAULT_MAP_ID;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return Math.abs(h % 2147483640) + 137;
}

export function hexToRgb01(hex) {
    const clean = (hex || '#6d8c3e').replace('#', '');
    const n = parseInt(clean, 16);
    return {
        r: ((n >> 16) & 255) / 255,
        g: ((n >> 8) & 255) / 255,
        b: (n & 255) / 255
    };
}

function smoothstep(e0, e1, val) {
    const t = Math.max(0, Math.min(1, (val - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
}

// Harita su & köprü desenine göre kesin simetrik köprü listesi (5 harita boyutuna otomatik ölçeklenir!)
export function getMapBridges(map) {
    const m = map || getMapById(DEFAULT_MAP_ID);
    if (m.isCustom) return [];
    const wm = m.waterMode;
    const bp = m.bridgePattern;
    if (wm === 'none' || wm === 'small_ponds' || wm === 'oasis' || wm === 'four_lakes') {
        return [];
    }

    const s = MAP_SCALE || 1.0;
    const wScale = Math.min(1.55, Math.max(0.92, Math.sqrt(s)));

    const diagPt = (along, halfSpan = 7.6, halfWidth = 4.5) => {
        const scaledAlong = along * s;
        const c = scaledAlong * Math.SQRT1_2;
        return {
            x: c, z: c, along: scaledAlong, rotY: Math.PI / 4,
            halfSpan: halfSpan * s + 1.4,
            halfWidth: halfWidth * wScale,
            axis: 'diag'
        };
    };

    // Takımadalar -> merkez adaya 4 simetrik köprü (tüm boyutlarda ana adaları kesintisiz bağlar!)
    if (wm === 'archipelago') {
        const rMain = 25.5 * s;
        const rSide = 28.5 * s;
        const hw = 4.8 * wScale;
        return [
            { x: -rMain * Math.SQRT1_2, z: rMain * Math.SQRT1_2, along: 0, rotY: Math.PI / 4, halfSpan: 15.2 * s + 1.5, halfWidth: hw, axis: 'radial' },
            { x: rMain * Math.SQRT1_2, z: -rMain * Math.SQRT1_2, along: 0, rotY: Math.PI / 4, halfSpan: 15.2 * s + 1.5, halfWidth: hw, axis: 'radial' },
            { x: -rSide * Math.SQRT1_2, z: -rSide * Math.SQRT1_2, along: -rSide, rotY: -Math.PI / 4, halfSpan: 16.5 * s + 1.5, halfWidth: 4.6 * wScale, axis: 'radial' },
            { x: rSide * Math.SQRT1_2, z: rSide * Math.SQRT1_2, along: rSide, rotY: -Math.PI / 4, halfSpan: 16.5 * s + 1.5, halfWidth: 4.6 * wScale, axis: 'radial' }
        ];
    }
    if (wm === 'ring_moat' || wm === 'river_delta') {
        const r = (wm === 'river_delta' ? 17.5 : 19.0) * s;
        const halfSpan = 8.4 * s + 1.4;
        const halfWidth = (bp === 'causeway_wide' ? 6.2 : 4.6) * wScale;
        if (bp === 'causeway_wide') {
            return [
                { x: -r * Math.SQRT1_2, z: r * Math.SQRT1_2, along: 0, rotY: Math.PI / 4, halfSpan, halfWidth, axis: 'radial' },
                { x: r * Math.SQRT1_2, z: -r * Math.SQRT1_2, along: 0, rotY: Math.PI / 4, halfSpan, halfWidth, axis: 'radial' }
            ];
        }
        return [
            { x: -r * Math.SQRT1_2, z: r * Math.SQRT1_2, along: 0, rotY: Math.PI / 4, halfSpan, halfWidth, axis: 'radial' },
            { x: r * Math.SQRT1_2, z: -r * Math.SQRT1_2, along: 0, rotY: Math.PI / 4, halfSpan, halfWidth, axis: 'radial' },
            { x: -r * Math.SQRT1_2, z: -r * Math.SQRT1_2, along: -r, rotY: -Math.PI / 4, halfSpan, halfWidth, axis: 'radial' },
            { x: r * Math.SQRT1_2, z: r * Math.SQRT1_2, along: r, rotY: -Math.PI / 4, halfSpan, halfWidth, axis: 'radial' }
        ];
    }

    // Artı biçimli nehir kavşağı -> 4 simetrik kol köprüsü
    if (wm === 'river_cross') {
        const d = 22 * s;
        const hs = 7.8 * s + 1.4;
        const hw = 4.5 * wScale;
        return [
            diagPt(-22, 7.8, 4.5),
            diagPt(22, 7.8, 4.5),
            { x: -d * Math.SQRT1_2, z: d * Math.SQRT1_2, along: 0, rotY: -Math.PI / 4, halfSpan: hs, halfWidth: hw, axis: 'cross' },
            { x: d * Math.SQRT1_2, z: -d * Math.SQRT1_2, along: 0, rotY: -Math.PI / 4, halfSpan: hs, halfWidth: hw, axis: 'cross' }
        ];
    }

    // Çifte paralel nehir (v = ±11.5 * s) -> her iki nehri de aşan simetrik köprü çiftleri
    if (wm === 'river_dual') {
        const alongs = bp === 'causeway_wide' ? [0] : [-20, 20];
        const hw = (bp === 'causeway_wide' ? 6.5 : 4.5) * wScale;
        const hs = 7.4 * s + 1.4;
        const out = [];
        for (const a of alongs) {
            const cx = a * s * Math.SQRT1_2;
            const cz = a * s * Math.SQRT1_2;
            const off = 11.5 * s * Math.SQRT1_2;
            out.push({ x: cx - off, z: cz + off, along: a * s, rotY: Math.PI / 4, halfSpan: hs, halfWidth: hw, axis: 'dual' });
            out.push({ x: cx + off, z: cz - off, along: a * s, rotY: Math.PI / 4, halfSpan: hs, halfWidth: hw, axis: 'dual' });
        }
        return out;
    }

    // Merkez göl veya iç deniz -> kuzeybatı ve güneydoğu kıyı geçitleri / orta geçit
    if (wm === 'central_lake' || wm === 'inland_sea') {
        if (bp === 'causeway_wide') {
            return [diagPt(0, wm === 'inland_sea' ? 24 : 18, 6.2)];
        }
        return [];
    }

    if (wm === 'twin_bays') {
        return [];
    }

    // Klasik diyagonal nehir, boğaz, hilal koy, yarımadalar, kıyı kanalı
    const span = Math.max(7.6, (m.riverWidth || 6) + 3.2);
    if (bp === 'center_1') return [diagPt(0, span, 5.2)];
    if (bp === 'causeway_wide') return [diagPt(0, span + 1.5, 7.2)];
    if (bp === 'two_flank') return [diagPt(-24, span, 4.8), diagPt(24, span, 4.8)];
    if (bp === 'four_cross') return [diagPt(-28, span, 4.5), diagPt(-9, span, 4.5), diagPt(9, span, 4.5), diagPt(28, span, 4.5)];
    if (bp === 'none') return [];
    return [diagPt(0, span, 5.0), diagPt(-28, span, 4.6), diagPt(28, span, 4.6)];
}

// Kervan yolları ve köprü yaklaşımları (0..1 — 5 harita boyutuna otomatik ölçeklenir)
export function getMapRoadFactor(map, x, z) {
    const m = map || getMapById(DEFAULT_MAP_ID);
    if (m.isCustom && m._roadData) {
        const res = m.gridRes || 96;
        const size = HALF_MAP * 2;
        const gx = Math.max(0, Math.min(res - 1, Math.round(((x + HALF_MAP) / size) * (res - 1))));
        const gz = Math.max(0, Math.min(res - 1, Math.round(((z + HALF_MAP) / size) * (res - 1))));
        return m._roadData[gz * res + gx] / 255;
    }
    const s = MAP_SCALE || 1.0;
    const limit = HALF_MAP - 16;
    if (Math.abs(x) >= limit || Math.abs(z) >= limit) return 0;

    const u = (x + z) * Math.SQRT1_2;
    const v = Math.abs((x - z) * Math.SQRT1_2);
    const roadW = 3.3 * Math.min(1.4, Math.max(0.95, Math.sqrt(s)));
    const mainReach = BASE_COORD * Math.SQRT2 + 2;

    let f = 0;
    if (v < mainReach && m.waterMode !== 'central_lake' && m.waterMode !== 'inland_sea') {
        f = Math.max(f, Math.max(0, 1 - Math.abs(u) / roadW));
    }

    const bridges = getMapBridges(m);
    for (const bc of bridges) {
        const dx = x - bc.x;
        const dz = z - bc.z;
        const cosR = Math.cos(bc.rotY);
        const sinR = Math.sin(bc.rotY);
        const alongBridge = Math.abs(dx * cosR - dz * sinR);
        const acrossBridge = Math.abs(dx * sinR + dz * cosR);
        const approach = 10 * Math.sqrt(s);
        if (alongBridge < bc.halfSpan + approach) {
            const fade = Math.max(0, 1 - Math.max(0, alongBridge - bc.halfSpan) / approach);
            f = Math.max(f, Math.max(0, 1 - acrossBridge / (bc.halfWidth * 0.72)) * fade);
        }
    }

    if (m.waterMode === 'river_twin_bays' || m.waterMode === 'twin_bays') {
        const segDist = (px, pz, ax, az, bx, bz) => {
            const abx = bx - ax, abz = bz - az;
            const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / (abx * abx + abz * abz)));
            return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
        };
        const dDock = Math.min(
            segDist(x, z, -BASE_COORD + 13, BASE_COORD - 1, 22 * s, 46 * s),
            segDist(x, z, BASE_COORD - 1, -BASE_COORD + 13, 46 * s, 22 * s)
        );
        f = Math.max(f, Math.max(0, 1 - dDock / (2.6 * Math.sqrt(s))) * 0.68);
    }

    return f;
}

// Yüksek kemerli gemi geçebilir taş köprü profili:
// Merkez kanal üzerinde su yüzeyinden +6.85..+7.20 birim yükseklikte (Kalyon direği dahil tüm gemiler altından geçer!),
// iki kıyıya yumuşak kosinüs rampayla iner!
export function computeBridgeArchDeckY(alongB, rampHalfSpan, bankY = 0.92) {
    const u = Math.max(0, Math.min(1, alongB / Math.max(1, rampHalfSpan)));
    const channelEdge = 0.36;
    const peakY = WATER_LEVEL + 6.85;
    if (u <= channelEdge) {
        return peakY + 0.35 * Math.cos((u / channelEdge) * Math.PI * 0.5);
    }
    const t = (u - channelEdge) / (1 - channelEdge);
    const ramp = 0.5 * (1 + Math.cos(Math.PI * t));
    return bankY + (peakY - bankY) * ramp;
}

// Verilen (x, z) noktası yüksek kemerli bir köprünün üzerindeyse köprü tabliye yüksekliğini, değilse null döner
export function getBridgeDeckHeightAt(map, x, z) {
    const m = map || getMapById(DEFAULT_MAP_ID);
    const bridges = getMapBridges(m);
    if (!bridges || bridges.length === 0) return null;
    let bestY = null;
    for (let i = 0; i < bridges.length; i++) {
        const bc = bridges[i];
        const dx = x - bc.x;
        const dz = z - bc.z;
        const cosR = Math.cos(bc.rotY);
        const sinR = Math.sin(bc.rotY);
        const alongB = Math.abs(dx * cosR - dz * sinR);
        const acrossB = Math.abs(dx * sinR + dz * cosR);
        const rampHalfSpan = bc.halfSpan + 5.5;
        if (alongB <= rampHalfSpan && acrossB <= bc.halfWidth + 0.5) {
            const y = computeBridgeArchDeckY(alongB, rampHalfSpan, 0.92);
            if (bestY === null || y > bestY) bestY = y;
        }
    }
    return bestY;
}

export function isBridgeAtMap(map, x, z) {
    return getBridgeDeckHeightAt(map, x, z) !== null;
}

// ============================================================================
// Deterministik 50-Harita × 5-Boyut Arazi Yükseklik Motoru — Tam Simetri M(x,z)=(z,x)
// ============================================================================
export function evaluateMapTerrain(map, x, z) {
    const m = map || getMapById(DEFAULT_MAP_ID);
    if (m.isCustom && m._heightData) {
        const res = m.gridRes || 96;
        const size = HALF_MAP * 2;
        const fx = ((x + HALF_MAP) / size) * (res - 1);
        const fz = ((z + HALF_MAP) / size) * (res - 1);
        const x0 = Math.max(0, Math.min(res - 1, Math.floor(fx)));
        const z0 = Math.max(0, Math.min(res - 1, Math.floor(fz)));
        const x1 = Math.min(res - 1, x0 + 1);
        const z1 = Math.min(res - 1, z0 + 1);
        const tx = Math.max(0, Math.min(1, fx - x0));
        const tz = Math.max(0, Math.min(1, fz - z0));
        const g = m._heightData;
        const hx0 = g[z0 * res + x0] * (1 - tx) + g[z0 * res + x1] * tx;
        const hx1 = g[z1 * res + x0] * (1 - tx) + g[z1 * res + x1] * tx;
        return hx0 * (1 - tz) + hx1 * tz;
    }
    const s = MAP_SCALE || 1.0;
    const nx = x / s;
    const nz = z / s;
    const u = (nx + nz) * Math.SQRT1_2;
    const v = Math.abs((nx - nz) * Math.SQRT1_2);
    const rCenter = Math.hypot(nx, nz);
    const amp = m.hillAmp ?? 0.65;
    const phase = (getMapSeed(m) % 97) * 0.065;

    // 1. Temel simetrik arazi yüksekliği (elevasyon stiline göre, normalize uzayda)
    let h = 0.95 +
        Math.cos(v * 0.055 + phase * 0.2) * Math.cos(u * 0.045) * 0.28 * amp +
        Math.cos(v * 0.11) * Math.cos(u * 0.08 + phase * 0.1) * 0.10 * amp;

    switch (m.elevationStyle) {
        case 'flat_plains':
            h = 0.95 + Math.cos(v * 0.04) * Math.cos(u * 0.04) * 0.12 * amp;
            break;
        case 'central_mesa': {
            const mesa = 1 - smoothstep(13, 25, rCenter);
            h += mesa * (1.85 * Math.max(0.7, amp));
            break;
        }
        case 'valley_bowl': {
            const bowl = smoothstep(16, 52, rCenter);
            h += (bowl - 0.35) * (1.35 * amp);
            break;
        }
        case 'mountain_pass': {
            const ridge = (1 - smoothstep(3, 14, v)) * smoothstep(9, 21, Math.abs(u));
            h += ridge * (3.1 * Math.max(0.8, amp));
            break;
        }
        case 'canyon': {
            const wall = smoothstep(10, 20, Math.abs(u)) * (1 - smoothstep(26, 42, Math.abs(u))) * (1 - smoothstep(34, 48, v));
            h += wall * (2.6 * Math.max(0.8, amp));
            break;
        }
        case 'terraced': {
            const rawT = h + Math.cos(rCenter * 0.06) * 0.8 * amp;
            h = Math.floor(rawT * 1.65) / 1.65 * 0.55 + rawT * 0.45 + 0.15;
            break;
        }
        case 'caldera_rim': {
            const rimDist = Math.abs(rCenter - 26);
            const rim = 1 - smoothstep(3.5, 11.5, rimDist);
            const passCut = 1 - 0.55 * (1 - smoothstep(5, 13, Math.abs(u)));
            h += rim * (2.8 * Math.max(0.8, amp)) * passCut;
            break;
        }
        case 'ridge_split': {
            const sp = (1 - smoothstep(5, 14, Math.abs(u))) * (1 - smoothstep(16, 28, v));
            h += sp * (2.5 * Math.max(0.8, amp));
            break;
        }
        default:
            break;
    }

    // 2. İki başlangıç kasabası için KESİN DÜZ, KURU, GENİŞ ŞEHİR OVASI (gerçek dünya r=22..33)
    const dPlayer = Math.hypot(x + BASE_COORD, z - BASE_COORD);
    const dEnemy = Math.hypot(x - BASE_COORD, z + BASE_COORD);
    const dBase = Math.min(dPlayer, dEnemy);
    if (dBase < 33) {
        const smooth = 1 - smoothstep(22, 33, dBase);
        h = h * (1 - smooth) + 0.94 * smooth;
    }

    // 3. Su Topolojisi (normalize uzayda -> tüm 50 harita 5 boyutta şeklini %100 korur!)
    const rw = m.riverWidth || 5.5;
    let waterH = h;
    const carveCircle = (cx, cz, rIn, rOut, depth = -2.65) => {
        const d = Math.hypot(nx - cx, nz - cz);
        const b = smoothstep(rIn, rOut, d);
        waterH = Math.min(waterH, depth * (1 - b) + h * b);
    };

    switch (m.waterMode) {
        case 'none':
            break;
        case 'river_twin_bays': {
            const hw = rw + 0.4 * Math.cos(u * 0.09);
            const rb = smoothstep(hw - 1.2, hw + 2.4, v);
            waterH = Math.min(waterH, -2.45 * (1 - rb) + h * rb);
            carveCircle(46, 46, 16.0, 25.0, -2.85);
            carveCircle(-46, -46, 16.0, 25.0, -2.85);
            break;
        }
        case 'river_diag': {
            const hw = rw + 0.55 * Math.cos(u * 0.08);
            const rb = smoothstep(hw - 1.2, hw + 2.4, v);
            waterH = Math.min(waterH, -2.45 * (1 - rb) + h * rb);
            break;
        }
        case 'river_dual': {
            const hw = Math.max(3.6, rw * 0.78);
            const dChannel = Math.abs(v - 11.5);
            const rb = smoothstep(hw - 1.0, hw + 2.2, dChannel);
            waterH = Math.min(waterH, -2.40 * (1 - rb) + h * rb);
            break;
        }
        case 'river_cross': {
            const hw = Math.max(3.8, rw * 0.85);
            const rb1 = smoothstep(hw - 1.0, hw + 2.2, v);
            const rb2 = smoothstep(hw - 1.0, hw + 2.2, Math.abs(u));
            const rb = Math.min(rb1, rb2);
            waterH = Math.min(waterH, -2.45 * (1 - rb) + h * rb);
            const centerIsl = 1 - smoothstep(7.5, 11.5, rCenter);
            waterH = Math.max(waterH, waterH * (1 - centerIsl) + 1.05 * centerIsl);
            break;
        }
        case 'river_delta': {
            const hw = Math.max(6.5, rw + 2.2);
            const rb = smoothstep(hw - 1.5, hw + 2.8, v);
            waterH = Math.min(waterH, -2.55 * (1 - rb) + h * rb);
            // Merkez delta adasını çepeçevre saran derin gemi kanalı (4 köprünün altından da gemiler geçer!)
            const ringB = smoothstep(3.8, 6.2, Math.abs(rCenter - 17.5));
            waterH = Math.min(waterH, -2.55 * (1 - ringB) + h * ringB);
            carveCircle(46, 46, 14, 24, -2.75);
            carveCircle(-46, -46, 14, 24, -2.75);
            const isl = 1 - smoothstep(10.5, 13.5, rCenter);
            waterH = Math.max(waterH, waterH * (1 - isl) + 1.02 * isl);
            break;
        }
        case 'strait': {
            const flare = smoothstep(14, 52, Math.abs(u)) * 10.5;
            const hw = Math.max(5.5, rw) + flare;
            const rb = smoothstep(hw - 1.4, hw + 2.8, v);
            waterH = Math.min(waterH, -2.75 * (1 - rb) + h * rb);
            break;
        }
        case 'coast_channel': {
            const hw = Math.max(8.5, rw);
            const rb = smoothstep(hw - 1.5, hw + 3.0, v);
            waterH = Math.min(waterH, -2.85 * (1 - rb) + h * rb);
            break;
        }
        case 'twin_bays': {
            carveCircle(44, 44, 17.5, 27.0, -2.85);
            carveCircle(-44, -44, 17.5, 27.0, -2.85);
            break;
        }
        case 'central_lake': {
            carveCircle(0, 0, 14.5, 21.5, -2.75);
            break;
        }
        case 'inland_sea': {
            carveCircle(0, 0, 21.0, 29.0, -2.90);
            break;
        }
        case 'oasis': {
            carveCircle(0, 0, 7.2, 11.8, -2.15);
            carveCircle(34, 34, 5.0, 8.8, -1.95);
            carveCircle(-34, -34, 5.0, 8.8, -1.95);
            break;
        }
        case 'small_ponds': {
            carveCircle(36, 36, 6.2, 10.5, -2.05);
            carveCircle(-36, -36, 6.2, 10.5, -2.05);
            carveCircle(18, 18, 4.5, 8.2, -1.95);
            carveCircle(-18, -18, 4.5, 8.2, -1.95);
            break;
        }
        case 'four_lakes': {
            carveCircle(38, 38, 9.5, 15.5, -2.55);
            carveCircle(-38, -38, 9.5, 15.5, -2.55);
            carveCircle(-20, -4, 6.8, 11.2, -2.35);
            carveCircle(-4, -20, 6.8, 11.2, -2.35);
            carveCircle(20, 4, 6.8, 11.2, -2.35);
            carveCircle(4, 20, 6.8, 11.2, -2.35);
            break;
        }
        case 'ring_moat': {
            const ringD = Math.abs(rCenter - 19.0);
            const hw = Math.max(3.8, rw * 0.72);
            const rb = smoothstep(hw - 1.0, hw + 2.2, ringD);
            waterH = Math.min(waterH, -2.55 * (1 - rb) + h * rb);
            break;
        }
        case 'archipelago': {
            let landMask = 0;
            const dHomeP = Math.hypot(nx + 49, nz - 49);
            const dHomeE = Math.hypot(nx - 49, nz + 49);
            const dBaseNorm = Math.min(
                Math.hypot(nx + BASE_COORD / s, nz - BASE_COORD / s),
                Math.hypot(nx - BASE_COORD / s, nz + BASE_COORD / s)
            );
            landMask = Math.max(landMask, 1 - smoothstep(28.0, 35.5, dHomeP));
            landMask = Math.max(landMask, 1 - smoothstep(28.0, 35.5, dHomeE));
            landMask = Math.max(landMask, 1 - smoothstep(22.0, 30.0, dBaseNorm));
            landMask = Math.max(landMask, 1 - smoothstep(10.5, 15.0, rCenter));
            landMask = Math.max(landMask, 1 - smoothstep(10.0, 14.5, Math.hypot(nx - 40, nz - 40)));
            landMask = Math.max(landMask, 1 - smoothstep(10.0, 14.5, Math.hypot(nx + 40, nz + 40)));
            waterH = -2.85 * (1 - landMask) + h * landMask;
            break;
        }
        case 'crescent_bay': {
            const curve = 10.5 * Math.cos(u * 0.048);
            const hw = Math.max(6.2, rw);
            const rb = smoothstep(hw - 1.3, hw + 2.6, Math.abs(v - Math.max(0, curve * 0.35)));
            waterH = Math.min(waterH, -2.65 * (1 - rb) + h * rb);
            carveCircle(44, 44, 15.5, 24.5, -2.85);
            carveCircle(-44, -44, 15.5, 24.5, -2.85);
            break;
        }
        case 'peninsulas': {
            const hw = Math.max(6.5, rw);
            const rb = smoothstep(hw - 1.3, hw + 2.6, v);
            waterH = Math.min(waterH, -2.65 * (1 - rb) + h * rb);
            carveCircle(34, 48, 12.5, 20.5, -2.80);
            carveCircle(48, 34, 12.5, 20.5, -2.80);
            carveCircle(-34, -48, 12.5, 20.5, -2.80);
            carveCircle(-48, -34, 12.5, 20.5, -2.80);
            break;
        }
    }

    // Başlangıç kasabalarının çekirdeğini (gerçek dünya r < 22) suya karşı %100 koru
    if (dBase < 24) {
        const safe = 1 - smoothstep(19.5, 24.0, dBase);
        h = Math.max(waterH, waterH * (1 - safe) + 0.94 * safe);
    } else {
        h = waterH;
    }

    // 4. Nehir yatağı köprülerin altında AÇIK ve DERİN bırakılır -> gemiler yüksek kemerin altından serbestçe geçer!
    // (Kara birimleri köprü üzerinden getBridgeDeckHeightAt / getWalkableHeight ile geçer.)

    // 5. Harita Kenar Sınırı Doğal Dağ Silsilesi (gerçek dünya |x|,|z| > HALF_MAP - 12)
    const edgeDist = Math.max(Math.abs(x), Math.abs(z));
    if (edgeDist > HALF_MAP - 12) {
        const e = (edgeDist - (HALF_MAP - 12)) / 12;
        h += e * e * 4.5;
    }

    return h;
}

export function isMapWaterAt(map, x, z) {
    return evaluateMapTerrain(map, x, z) < WATER_LEVEL + 0.05;
}

// Orman Koruları (5 harita boyutuna uyarlanmış — Büyük/Çok Büyük/Ultra'da keşif koruları eklenir!)
export function getMapGroveSpecs(map) {
    const m = map || getMapById(DEFAULT_MAP_ID);
    if (m.isCustom) return [];
    const s = MAP_SCALE || 1.0;
    const rScale = Math.min(1.55, Math.max(0.90, Math.pow(s, 0.52)));

    // 1. Her boyutta başlangıç kasabasının hemen arkasında/yanında garantili yakın orman koruları!
    const homeGroves = [
        [-BASE_COORD + 1, BASE_COORD + 18, 9.0, 3.8, 0],
        [-BASE_COORD - 16, BASE_COORD - 22, 4.6, 8.6, 0]
    ];

    // 2. Harita geneline yayılmış ölçekli stratejik korular
    const refBase = [
        [-16, 56, 7.6, 4.5, -28],
        [-52, -4, 7.4, 4.8, 15],
        [-62, -16, 4.5, 6.8, 0],
        [14, 62, 6.8, 4.2, 10]
    ];
    const scaled = (list) => list.map(([gx, gz, rx, rz, a]) => [gx * s, gz * s, rx * rScale, rz * rScale, a]);

    let mid = [];
    if (m.forestDensity === 'full_woods') {
        // FULL ORMAN SAVAŞI: Haritanın neredeyse tamamını kaplayan ama ince pusu patikaları bırakan dev orman!
        mid = scaled([
            ...refBase,
            [-24, 24, 10.5, 8.2, 25],
            [-36, 12, 9.8, 7.5, -20],
            [-12, 38, 9.5, 7.2, 15],
            [-46, 20, 9.5, 7.5, 0],
            [-18, 8, 8.8, 6.5, 40],
            [-6, 20, 8.8, 6.5, 40],
            [-44, -26, 10.0, 8.0, 12],
            [2, 46, 9.2, 6.8, -15],
            [-28, -10, 9.0, 7.0, 30]
        ]);
    } else if (m.forestDensity === 'michi_wall') {
        // ORMAN DUVARI (Michi): Diyagonal v=0 boyunca kesintisiz kalın orman duvarı + kenar koruları!
        mid = scaled([
            ...refBase,
            [0, 0, 11.5, 8.5, 45],
            [-16, -16, 11.5, 8.5, 45],
            [16, 16, 11.5, 8.5, 45],
            [-32, -32, 11.5, 8.5, 45],
            [32, 32, 11.5, 8.5, 45],
            [-48, -48, 11.0, 8.0, 45],
            [48, 48, 11.0, 8.0, 45]
        ]);
    } else if (m.forestDensity === 'sparse') {
        mid = scaled(refBase.slice(0, 2)).map(([gx, gz, rx, rz, a]) => [gx, gz, rx * 0.8, rz * 0.8, a]);
    } else if (m.forestDensity === 'corridor') {
        mid = scaled([
            ...refBase,
            [-22, 10, 8.5, 5.8, 35],
            [-6, 28, 8.5, 5.8, 35],
            [-36, 12, 7.2, 5.2, 20],
            [-14, 38, 7.5, 4.8, -15]
        ]);
    } else if (m.forestDensity === 'ring') {
        mid = scaled([
            ...refBase,
            [-30, 2, 7.2, 4.8, 30],
            [-4, 34, 7.2, 4.8, 30],
            [-58, 4, 5.5, 8.0, 0]
        ]);
    } else if (m.forestDensity === 'dense') {
        mid = scaled([
            ...refBase,
            [-22, 6, 7.4, 5.0, 35],
            [-2, 28, 7.4, 5.0, 35],
            [-38, 10, 6.4, 4.5, 25],
            [-12, 44, 6.4, 4.2, -20]
        ]);
    } else {
        mid = scaled([
            ...refBase,
            [-22, 6, 6.8, 4.6, 35],
            [-2, 28, 6.8, 4.6, 35]
        ]);
    }

    // 3. Büyük / Çok Büyük / Ultra haritalarda keşif sınır koruları (dev kıtayı zenginleştirir!)
    const frontier = [];
    if (s >= 1.35) {
        frontier.push(
            [-32 * s, 32 * s, 7.5, 5.5, 22],
            [-46 * s, 14 * s, 6.8, 5.2, -18],
            [-14 * s, 46 * s, 6.8, 5.2, 18]
        );
    }
    if (s >= 1.8) {
        frontier.push(
            [-58 * s, 34 * s, 7.8, 5.4, 12],
            [-26 * s, 52 * s, 7.4, 5.0, -25],
            [-42 * s, -22 * s, 7.0, 5.5, 30]
        );
    }

    return [...homeGroves, ...mid, ...frontier];
}
