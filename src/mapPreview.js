// ============================================================================
// mapPreview.js — 50 Harita için Yüksek Kaliteli 2B Topografik Şekil & Atlas Çizici
// Sıfır Three.js bağımlılığı: Hem 50 kartın şekil önizlemesini hem 512x512 tam harita
// resmini kabartmalı gölgelendirme (hillshading), ormanlar, köprüler ve madenlerle çizer!
// ============================================================================

import { MAP_SIZE, HALF_MAP, BASE_COORD, MAP_SCALE, WATER_LEVEL } from './config.js';
import { evaluateMapTerrain, getMapBridges, getMapGroveSpecs, getMapRoadFactor, hexToRgb01 } from './maps.js';

const _thumbCache = new Map(); // mapId -> dataURL

// Kabartmalı gölgelendirmeli topografik harita çizimi (hem küçük kart hem 512x512 tam resim için)
export function renderTopographicMapCanvas(canvas, map, opts = {}) {
    if (!canvas || !map) return;
    const {
        showGroves = true,
        showRoads = true,
        showBases = true,
        showGold = true,
        showLabels = false,
        hillshade = true
    } = opts;

    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(w, h);
    const data = img.data;

    const pal = map.palette || {};
    const cW = hexToRgb01(pal.water || '#1e6e91');
    const cS = hexToRgb01(pal.sand || '#c9b478');
    const cG = hexToRgb01(pal.grass || '#537b37');
    const cH = hexToRgb01(pal.high || '#71914b');
    const cR = hexToRgb01(pal.rock || '#7b7870');

    const cForest = map.biome === 'winter'
        ? { r: 0.50, g: 0.65, b: 0.72 }
        : map.biome === 'autumn'
            ? { r: 0.62, g: 0.30, b: 0.14 }
            : map.biome === 'volcanic'
                ? { r: 0.18, g: 0.17, b: 0.20 }
                : { r: cG.r * 0.45, g: cG.g * 0.56, b: cG.b * 0.42 };

    const rawGroves = showGroves ? getMapGroveSpecs(map) : [];
    const groves = [];
    for (const [gx, gz, rx, rz, ang] of rawGroves) {
        groves.push([gx, gz, rx + 0.8, rz + 0.8, ang || 0]);
        groves.push([gz, gx, rz + 0.8, rx + 0.8, -(ang || 0)]);
    }

    // Yükseklik haritasını tek geçişte hesapla (kabartmalı gölgelendirme için)
    const heights = new Float32Array(w * h);
    for (let py = 0; py < h; py++) {
        const wz = (py / h) * MAP_SIZE - HALF_MAP;
        for (let px = 0; px < w; px++) {
            const wx = (px / w) * MAP_SIZE - HALF_MAP;
            heights[py * w + px] = evaluateMapTerrain(map, wx, wz);
        }
    }

    for (let py = 0; py < h; py++) {
        const wz = (py / h) * MAP_SIZE - HALF_MAP;
        for (let px = 0; px < w; px++) {
            const wx = (px / w) * MAP_SIZE - HALF_MAP;
            const i = py * w + px;
            const y = heights[i];
            const idx = i * 4;

            let r, g, b;
            if (y < WATER_LEVEL) {
                const depth = Math.max(0, Math.min(1, (WATER_LEVEL - y) * 0.55));
                const foam = depth < 0.16 ? (1 - depth / 0.16) * 0.32 : 0;
                const shade = 1.05 - depth * 0.52;
                r = Math.min(1, cW.r * shade + foam);
                g = Math.min(1, cW.g * shade + foam * 1.05);
                b = Math.min(1, cW.b * shade + foam * 1.1);
            } else {
                if (y < WATER_LEVEL + 0.40) {
                    r = cS.r; g = cS.g; b = cS.b;
                } else if (y < 1.60) {
                    const t = Math.max(0, Math.min(1, (y - (WATER_LEVEL + 0.40)) / 1.9));
                    r = cG.r * (1 - t * 0.35) + cH.r * (t * 0.35);
                    g = cG.g * (1 - t * 0.35) + cH.g * (t * 0.35);
                    b = cG.b * (1 - t * 0.35) + cH.b * (t * 0.35);
                } else if (y < 2.55) {
                    const t = Math.max(0, Math.min(1, (y - 1.60) / 0.95));
                    r = cH.r * (1 - t) + cR.r * t;
                    g = cH.g * (1 - t) + cR.g * t;
                    b = cH.b * (1 - t) + cR.b * t;
                } else {
                    r = cR.r; g = cR.g; b = cR.b;
                }

                // Kervan yolları (yalnızca büyük önizleme / tam atlasta)
                if (showRoads && y >= WATER_LEVEL + 0.18) {
                    const rf = getMapRoadFactor(map, wx, wz);
                    if (rf > 0.15) {
                        const mix = Math.min(0.62, rf * 0.65);
                        r = r * (1 - mix) + 0.72 * mix;
                        g = g * (1 - mix) + 0.62 * mix;
                        b = b * (1 - mix) + 0.44 * mix;
                    }
                }

                // Kuzeybatı güneşli 3B kabartmalı gölgelendirme (Hillshading)
                if (hillshade && px > 0 && py > 0 && px < w - 1 && py < h - 1) {
                    const dzx = heights[i + 1] - heights[i - 1];
                    const dzy = heights[i + w] - heights[i - w];
                    const light = Math.max(0.72, Math.min(1.24, 1.0 - (dzx * 0.22 + dzy * 0.22)));
                    r = Math.min(1, r * light);
                    g = Math.min(1, g * light);
                    b = Math.min(1, b * light);
                }
            }

            data[idx] = Math.round(r * 255);
            data[idx + 1] = Math.round(g * 255);
            data[idx + 2] = Math.round(b * 255);
            data[idx + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);

    const toX = (wx) => ((wx + HALF_MAP) / MAP_SIZE) * w;
    const toY = (wz) => ((wz + HALF_MAP) / MAP_SIZE) * h;

    // Orman korularını piksel döngüsü yerine ultra-hızlı vektör elips olarak çiz (15x daha hızlı!)
    if (groves.length > 0) {
        ctx.fillStyle = `rgba(${Math.round(cForest.r * 255)}, ${Math.round(cForest.g * 255)}, ${Math.round(cForest.b * 255)}, 0.74)`;
        for (let k = 0; k < groves.length; k++) {
            const [gx, gz, rx, rz, ang] = groves[k];
            if (evaluateMapTerrain(map, gx, gz) < WATER_LEVEL + 0.35) continue;
            ctx.beginPath();
            ctx.ellipse(
                toX(gx), toY(gz),
                Math.max(1.5, (rx / MAP_SIZE) * w),
                Math.max(1.5, (rz / MAP_SIZE) * h),
                (ang * Math.PI) / 180,
                0, Math.PI * 2
            );
            ctx.fill();
        }
    }

    // Taş Köprüler
    const bridges = getMapBridges(map);
    if (bridges.length > 0) {
        const lw = Math.max(2.2, w * 0.026);
        for (const bc of bridges) {
            const rotY = bc.rotY ?? (Math.PI / 4);
            const hs = Math.max(5.5, bc.halfSpan || 7.5);
            const dx = Math.cos(rotY) * hs;
            const dz = -Math.sin(rotY) * hs;
            ctx.strokeStyle = 'rgba(42, 30, 18, 0.85)';
            ctx.lineWidth = lw + 1.8;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(toX(bc.x - dx), toY(bc.z - dz));
            ctx.lineTo(toX(bc.x + dx), toY(bc.z + dz));
            ctx.stroke();

            ctx.strokeStyle = '#f8efd8';
            ctx.lineWidth = lw;
            ctx.beginPath();
            ctx.moveTo(toX(bc.x - dx), toY(bc.z - dz));
            ctx.lineTo(toX(bc.x + dx), toY(bc.z + dz));
            ctx.stroke();
        }
    }

    // Özel haritaya boyanan kaynaklar ve köy binaları (varsa)
    if (map.isCustom) {
        const resCol = { wood: '#14532d', gold: '#facc15', stone: '#d1d5db', food: '#f43f5e', deer: '#d97706', fish: '#7dd3fc', relic: '#fef08a' };
        for (const r of (map.customResources || [])) {
            ctx.fillStyle = resCol[r.type] || '#22c55e';
            ctx.beginPath();
            ctx.arc(toX(r.x), toY(r.z), Math.max(1.2, w * (r.type === 'wood' ? 0.009 : 0.012)), 0, Math.PI * 2);
            ctx.fill();
        }
        for (const b of (map.customBuildings || [])) {
            ctx.fillStyle = b.faction === 'player' ? '#2563eb' : '#dc2626';
            const bw = Math.max(2.4, w * 0.022);
            ctx.fillRect(toX(b.x) - bw / 2, toY(b.z) - bw / 2, bw, bw);
        }
    }

    // Altın Madeni İşaretleri (hazır haritalar)
    if (showGold && !map.isCustom) {
        const dotR = Math.max(2.0, w * 0.015);
        const drawGold = (gx, gz, big = false) => {
            if (evaluateMapTerrain(map, gx, gz) < WATER_LEVEL + 0.15) return;
            ctx.fillStyle = '#facc15';
            ctx.strokeStyle = 'rgba(113, 63, 18, 0.9)';
            ctx.lineWidth = Math.max(0.8, w * 0.004);
            ctx.beginPath();
            ctx.arc(toX(gx), toY(gz), big ? dotR * 1.45 : dotR, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        };
        if (map.centralGold) {
            drawGold(0, 0, true);
            drawGold(-6 * MAP_SCALE, 6 * MAP_SCALE, false);
            drawGold(6 * MAP_SCALE, -6 * MAP_SCALE, false);
        }
        if (showLabels) {
            drawGold(-BASE_COORD - 3, BASE_COORD - 26);
            drawGold(BASE_COORD - 26, -BASE_COORD - 3);
            drawGold(-34 * MAP_SCALE, 18 * MAP_SCALE);
            drawGold(18 * MAP_SCALE, -34 * MAP_SCALE);
        }
    }

    // Oyuncu (Mavi SW) ve Rakip (Kızıl NE) Başlangıç Kasabaları
    if (showBases) {
        const br = Math.max(3.4, w * 0.032);
        const drawBase = (bx, bz, fill, label) => {
            const sx = toX(bx);
            const sy = toY(bz);
            ctx.fillStyle = fill;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = Math.max(1.2, w * 0.01);
            ctx.beginPath();
            ctx.arc(sx, sy, br, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            if (showLabels && label) {
                ctx.font = `bold ${Math.max(11, Math.round(w * 0.028))}px "Segoe UI", system-ui, sans-serif`;
                ctx.textAlign = 'center';
                ctx.fillStyle = 'rgba(10, 15, 24, 0.82)';
                const tw = ctx.measureText(label).width + 12;
                ctx.fillRect(sx - tw / 2, sy - br - 22, tw, 18);
                ctx.fillStyle = '#fef9c3';
                ctx.fillText(label, sx, sy - br - 9);
            }
        };
        const pSp = map.isCustom && map.spawns?.player ? map.spawns.player : { x: -BASE_COORD, z: BASE_COORD };
        const eSp = map.isCustom && map.spawns?.enemy ? map.spawns.enemy : { x: BASE_COORD, z: -BASE_COORD };
        drawBase(pSp.x, pSp.z, '#3b82f6', '🔵 Başlangıç Kasaban');
        drawBase(eSp.x, eSp.z, '#ef4444', '🔴 Rakip İmparatorluk');
    }

    // Tam Harita Resmi için Pusula İşareti
    if (showLabels && w >= 280) {
        ctx.font = 'bold 12px "Segoe UI", sans-serif';
        ctx.fillStyle = 'rgba(255, 250, 230, 0.85)';
        ctx.textAlign = 'center';
        ctx.fillText('K', w - 22, 22);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(w - 22, 27);
        ctx.lineTo(w - 22, 43);
        ctx.moveTo(w - 30, 35);
        ctx.lineTo(w - 14, 35);
        ctx.stroke();
    }
}

// 58 harita + özel harita kartları için önbellekli 36×36 ultra-hızlı şekil küçük resmi üretir
let _thumbCanvas = null;
export function getMapThumbDataUrl(map) {
    if (!map) return '';
    const ver = map.isCustom ? `${(map.customResources || []).length}:${(map.customBuildings || []).length}:${map.biome}:${map.heightGridB64?.slice(0, 12) || ''}` : 'std';
    const cacheKey = `${map.id}:${MAP_SIZE}:${ver}`;
    if (_thumbCache.has(cacheKey)) return _thumbCache.get(cacheKey);
    if (!_thumbCanvas) {
        _thumbCanvas = document.createElement('canvas');
        _thumbCanvas.width = 36;
        _thumbCanvas.height = 36;
    }
    renderTopographicMapCanvas(_thumbCanvas, map, {
        showGroves: true,
        showRoads: false,
        showBases: true,
        showGold: true,
        showLabels: false,
        hillshade: true
    });
    const url = _thumbCanvas.toDataURL('image/png');
    _thumbCache.set(cacheKey, url);
    return url;
}
