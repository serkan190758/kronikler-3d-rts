// ============================================================================
// textures.js — Harici Dosya Gerektirmeyen Prosedürel PBR Doku Üreticisi
// Albedo (map), Bump/Normal ve Roughness haritalarını HTML5 Canvas ile üretir.
// ============================================================================

import * as THREE from 'three';

const textureCache = new Map();

function seededRandom(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
    };
}

function makeCanvas(size = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return canvas;
}

function toTexture(canvas, repeatX = 1, repeatY = 1, isColor = true) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    if (isColor) {
        tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
}

// 1. Zemin Çimen / Toprak PBR Seti
export function getTerrainPBR() {
    if (textureCache.has('terrain')) return textureCache.get('terrain');

    const size = 256;
    const rand = seededRandom(101);
    const albedoC = makeCanvas(size);
    const bumpC = makeCanvas(size);
    const aCtx = albedoC.getContext('2d');
    const bCtx = bumpC.getContext('2d');

    // Nötr gri mikro-doku: vertexColors biyom renklerini (yol, çayır, orman tabanı, kum) karartmaz!
    aCtx.fillStyle = '#d8d8d4';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 4200; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const r = 1 + rand() * 3.0;
        const shade = Math.floor(195 + rand() * 48);
        aCtx.fillStyle = `rgba(${shade}, ${shade}, ${shade - 4}, 0.24)`;
        aCtx.fillRect(x, y, r, r * (1 + rand()));

        const bVal = Math.floor(92 + rand() * 86);
        bCtx.fillStyle = `rgba(${bVal}, ${bVal}, ${bVal}, 0.28)`;
        bCtx.fillRect(x, y, r, r);
    }

    // İnce nötr zemin dokusu çizgileri
    aCtx.lineWidth = 1;
    for (let i = 0; i < 550; i++) {
        const x = rand() * size;
        const y = rand() * size;
        aCtx.strokeStyle = rand() > 0.5 ? 'rgba(175,180,170,0.22)' : 'rgba(235,235,228,0.20)';
        aCtx.beginPath();
        aCtx.moveTo(x, y);
        aCtx.lineTo(x + (rand() - 0.5) * 4, y - 4 - rand() * 4);
        aCtx.stroke();
    }

    const pack = {
        map: toTexture(albedoC, 30, 30, true),
        bumpMap: toTexture(bumpC, 30, 30, false)
    };
    textureCache.set('terrain', pack);
    return pack;
}

// 2. Ortaçağ Taş Duvar PBR Seti
export function getStonePBR() {
    if (textureCache.has('stone')) return textureCache.get('stone');

    const size = 256;
    const rand = seededRandom(202);
    const albedoC = makeCanvas(size);
    const bumpC = makeCanvas(size);
    const aCtx = albedoC.getContext('2d');
    const bCtx = bumpC.getContext('2d');

    aCtx.fillStyle = '#5a5753';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#2a2a2a';
    bCtx.fillRect(0, 0, size, size);

    const rows = 8;
    const rowH = size / rows;
    for (let r = 0; r < rows; r++) {
        const cols = 4;
        const offset = (r % 2) * (size / cols / 2);
        for (let c = -1; c <= cols; c++) {
            const x = c * (size / cols) + offset;
            const y = r * rowH;
            const w = size / cols - 3;
            const h = rowH - 3;
            const tone = Math.floor(135 + rand() * 45);
            const warm = Math.floor((rand() - 0.5) * 14);
            aCtx.fillStyle = `rgb(${tone + warm}, ${tone}, ${tone - 5})`;
            aCtx.fillRect(x + 2, y + 2, w, h);

            bCtx.fillStyle = `rgb(${175 + Math.floor(rand() * 50)}, ${175 + Math.floor(rand() * 50)}, ${175 + Math.floor(rand() * 50)})`;
            bCtx.fillRect(x + 2, y + 2, w, h);
        }
    }

    // Taş yüzeyi pürüzleri
    for (let i = 0; i < 1500; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const v = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
        aCtx.fillStyle = v;
        aCtx.fillRect(x, y, 2, 2);
        bCtx.fillStyle = v;
        bCtx.fillRect(x, y, 2, 2);
    }

    const pack = {
        map: toTexture(albedoC, 2, 2, true),
        bumpMap: toTexture(bumpC, 2, 2, false)
    };
    textureCache.set('stone', pack);
    return pack;
}

// 3. Yarı Ahşap / Sıvalı Ortaçağ Bina Cephesi PBR Seti
export function getTimberWallPBR() {
    if (textureCache.has('timber')) return textureCache.get('timber');

    const size = 256;
    const rand = seededRandom(303);
    const albedoC = makeCanvas(size);
    const bumpC = makeCanvas(size);
    const aCtx = albedoC.getContext('2d');
    const bCtx = bumpC.getContext('2d');

    // Kireç sıva tabanı
    aCtx.fillStyle = '#ddd2be';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#909090';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 1400; i++) {
        const x = rand() * size;
        const y = rand() * size;
        aCtx.fillStyle = rand() > 0.5 ? 'rgba(190,175,150,0.22)' : 'rgba(255,250,240,0.18)';
        aCtx.fillRect(x, y, 3, 3);
    }

    // Koyu meşe ahşap kirişler (Tudor stili)
    const drawBeam = (x, y, w, h) => {
        aCtx.fillStyle = '#5a3a22';
        aCtx.fillRect(x, y, w, h);
        bCtx.fillStyle = '#dcdcdc';
        bCtx.fillRect(x, y, w, h);
    };

    drawBeam(0, 0, size, 18);
    drawBeam(0, size - 18, size, 18);
    drawBeam(0, size / 2 - 8, size, 16);
    drawBeam(0, 0, 16, size);
    drawBeam(size - 16, 0, 16, size);
    drawBeam(size / 2 - 8, 0, 16, size);

    // Çapraz destek kirişleri
    aCtx.strokeStyle = '#5a3a22';
    aCtx.lineWidth = 12;
    bCtx.strokeStyle = '#d4d4d4';
    bCtx.lineWidth = 12;
    const diag = [
        [14, 14, size / 2 - 8, size / 2 - 8],
        [size - 14, 14, size / 2 + 8, size / 2 - 8]
    ];
    for (const [x1, y1, x2, y2] of diag) {
        aCtx.beginPath(); aCtx.moveTo(x1, y1); aCtx.lineTo(x2, y2); aCtx.stroke();
        bCtx.beginPath(); bCtx.moveTo(x1, y1); bCtx.lineTo(x2, y2); bCtx.stroke();
    }

    const pack = {
        map: toTexture(albedoC, 1, 1, true),
        bumpMap: toTexture(bumpC, 1, 1, false)
    };
    textureCache.set('timber', pack);
    return pack;
}

// 4. Kiremit / Çatı Kiremidi PBR Seti
export function getRoofPBR() {
    if (textureCache.has('roof')) return textureCache.get('roof');

    const size = 256;
    const rand = seededRandom(404);
    const albedoC = makeCanvas(size);
    const bumpC = makeCanvas(size);
    const aCtx = albedoC.getContext('2d');
    const bCtx = bumpC.getContext('2d');

    aCtx.fillStyle = '#b4b4b4';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#606060';
    bCtx.fillRect(0, 0, size, size);

    const rows = 12;
    const cols = 10;
    const rh = size / rows;
    const cw = size / cols;

    for (let r = 0; r < rows; r++) {
        const shift = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
            const x = c * cw + shift;
            const y = r * rh;
            const v = Math.floor(185 + rand() * 55);
            aCtx.fillStyle = `rgb(${v}, ${v - 4}, ${v - 8})`;
            aCtx.fillRect(x + 1, y + 1, cw - 2, rh - 2);

            bCtx.fillStyle = `rgb(${155 + Math.floor(rand() * 75)}, ${155 + Math.floor(rand() * 75)}, ${155 + Math.floor(rand() * 75)})`;
            bCtx.fillRect(x + 1, y + 1, cw - 2, rh - 2);
        }
    }

    const pack = {
        map: toTexture(albedoC, 2, 2, true),
        bumpMap: toTexture(bumpC, 2, 2, false)
    };
    textureCache.set('roof', pack);
    return pack;
}

// 5. Ağaç Kabuğu ve Ahşap PBR
export function getWoodPBR() {
    if (textureCache.has('wood')) return textureCache.get('wood');

    const size = 128;
    const rand = seededRandom(505);
    const albedoC = makeCanvas(size);
    const bumpC = makeCanvas(size);
    const aCtx = albedoC.getContext('2d');
    const bCtx = bumpC.getContext('2d');

    aCtx.fillStyle = '#6e4c30';
    aCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#707070';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 240; i++) {
        const x = rand() * size;
        const w = 1 + rand() * 3;
        aCtx.fillStyle = rand() > 0.5 ? 'rgba(55,34,18,0.45)' : 'rgba(135,98,64,0.35)';
        aCtx.fillRect(x, 0, w, size);
        bCtx.fillStyle = rand() > 0.5 ? 'rgba(40,40,40,0.45)' : 'rgba(210,210,210,0.4)';
        bCtx.fillRect(x, 0, w, size);
    }

    const pack = {
        map: toTexture(albedoC, 1, 2, true),
        bumpMap: toTexture(bumpC, 1, 2, false)
    };
    textureCache.set('wood', pack);
    return pack;
}

// 6. Dalgalı Su Bump Haritası
export function getWaterBump() {
    if (textureCache.has('water')) return textureCache.get('water');

    const size = 256;
    const rand = seededRandom(606);
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 180; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rx = 14 + rand() * 28;
        const ry = 4 + rand() * 8;
        const g = ctx.createRadialGradient(x, y, 1, x, y, rx);
        g.addColorStop(0, 'rgba(220,220,220,0.35)');
        g.addColorStop(1, 'rgba(128,128,128,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
    }

    const tex = toTexture(c, 8, 8, false);
    textureCache.set('water', tex);
    return tex;
}

// 7. Dövmeli Metal Zırh PBR
export function getArmorPBR() {
    if (textureCache.has('armor')) return textureCache.get('armor');

    const size = 128;
    const rand = seededRandom(707);
    const c = makeCanvas(size);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#9aa3ad';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 600; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const v = Math.floor(125 + rand() * 85);
        ctx.fillStyle = `rgba(${v},${v + 4},${v + 10},0.25)`;
        ctx.fillRect(x, y, 3, 2);
    }
    const tex = toTexture(c, 1, 1, false);
    textureCache.set('armor', tex);
    return tex;
}
