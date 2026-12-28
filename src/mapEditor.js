// ============================================================================
// mapEditor.js — Etkileşimli 2B/3B Özel Harita, İklim, Arazi & Köy Tasarımcısı
// Dağ/tepe, kazım/çukur/vadi, nehir/deniz, köprü, yol, orman, madenler, balık,
// imparatorluk otomatik üs noktaları ve bina-bina köy dizaynı!
// ============================================================================

import {
    BUILDING_DEFS, CIVILIZATIONS, MAP_SIZE_PRESETS, WATER_LEVEL,
    setMapSizePreset, snapToBuildingGrid
} from './config.js';
import { MAPS_50, registerCustomMap, hexToRgb01 } from './maps.js';
import {
    BIOME_PRESETS, CUSTOM_GRID_RES, createCustomMapDraft, saveCustomMap,
    serializeCustomMap, hydrateCustomMap, autoPopulateCustomResources
} from './customMaps.js';

const EDITOR_BUILDINGS = [
    'towncenter', 'house', 'farm', 'mill', 'lumbercamp', 'miningcamp',
    'barracks', 'archery', 'stable', 'blacksmith', 'market', 'monastery',
    'siege', 'tower', 'castle', 'wall', 'gate', 'dock'
];

export class CustomMapEditor {
    constructor(opts = {}) {
        this.onSaved = opts.onSaved || null;
        this.onPlay = opts.onPlay || null;
        this.onExplore3D = opts.onExplore3D || null;
        this.onClose = opts.onClose || null;

        this.overlay = document.getElementById('map-editor-overlay');
        this.canvas = document.getElementById('editor-canvas');
        this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

        this.draft = null;
        this.activeTool = 'raise';
        this.brushRadius = 8; // ızgara hücresi veya dünya yarıçapı
        this.brushStrength = 0.75;
        this.symmetry = false;
        this.buildingFaction = 'player';
        this.buildingType = 'house';

        this.isPainting = false;
        this._lastPaintPt = null;
        this._undoStack = [];
        this._hoverPt = null;
        this._bound = false;

        this._initUI();
    }

    _initUI() {
        if (this._bound || !this.overlay) return;
        this._bound = true;

        // İklim / Biyom seçenekleri
        const biomeSel = document.getElementById('ed-biome-select');
        if (biomeSel) {
            biomeSel.innerHTML = Object.values(BIOME_PRESETS)
                .map(b => `<option value="${b.id}">${b.icon} ${b.name}</option>`)
                .join('');
            biomeSel.addEventListener('change', () => {
                if (!this.draft) return;
                const bp = BIOME_PRESETS[biomeSel.value] || BIOME_PRESETS.temperate;
                this.draft.biome = bp.id;
                this.draft.treeMix = [...bp.treeMix];
                this.draft.palette = { ...bp.palette };
                this.render();
            });
        }

        // Hazır şablon seçenekleri
        const tplSel = document.getElementById('ed-template-select');
        if (tplSel) {
            const baseOpts = [
                '<option value="flat">🌿 Boş Düz Ova</option>',
                '<option value="valley">🏔️ Çanak Vadi</option>',
                '<option value="river">🌊 Ortadan Nehir</option>',
                '<option value="island">🏝️ Büyük Ada</option>'
            ];
            const mapOpts = MAPS_50.map((m, i) => `<option value="${m.id}">#${i + 1} ${m.icon} ${m.name}</option>`);
            tplSel.innerHTML = `<optgroup label="Temel Şablonlar">${baseOpts.join('')}</optgroup><optgroup label="Hazır Haritadan Kopyala">${mapOpts.join('')}</optgroup>`;
        }

        // Bina seçenekleri (Köy tasarımı)
        const bldSel = document.getElementById('ed-building-select');
        if (bldSel) {
            bldSel.innerHTML = EDITOR_BUILDINGS.map(id => {
                const d = BUILDING_DEFS[id];
                return `<option value="${id}">${d?.icon || '🏠'} ${d?.name || id}</option>`;
            }).join('');
            bldSel.value = this.buildingType;
            bldSel.addEventListener('change', () => {
                this.buildingType = bldSel.value;
                this.setTool('building');
            });
        }

        // Sabit imparatorluk seçicileri (Oyuncu & Rakip üs özellikleri)
        const civOpts = ['<option value="lobby">Lobi Seçimini Kullan</option>']
            .concat(Object.values(CIVILIZATIONS).map(c => `<option value="${c.id}">${c.flag} ${c.shortName}</option>`))
            .join('');
        ['ed-player-civ', 'ed-enemy-civ'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = civOpts;
        });

        const syncSpawnSettings = () => {
            if (!this.draft) return;
            this.draft.spawns.player.autoTown = document.getElementById('ed-player-town')?.value || 'auto';
            this.draft.spawns.player.civId = document.getElementById('ed-player-civ')?.value || 'lobby';
            this.draft.spawns.enemy.autoTown = document.getElementById('ed-enemy-town')?.value || 'auto';
            this.draft.spawns.enemy.civId = document.getElementById('ed-enemy-civ')?.value || 'lobby';
            this._updateStats();
        };
        ['ed-player-town', 'ed-player-civ', 'ed-enemy-town', 'ed-enemy-civ'].forEach((id) => {
            document.getElementById(id)?.addEventListener('change', syncSpawnSettings);
        });

        // Harita adı, boyutu, simetri, fırça kontrolleri
        document.getElementById('ed-map-name')?.addEventListener('input', (e) => {
            if (this.draft) this.draft.name = e.target.value;
        });
        document.getElementById('ed-size-select')?.addEventListener('change', (e) => {
            if (!this.draft) return;
            const prevSize = (MAP_SIZE_PRESETS[this.draft.mapSize] || MAP_SIZE_PRESETS.medium).size;
            const nextPreset = setMapSizePreset(e.target.value);
            const ratio = nextPreset.size / prevSize;
            this.draft.mapSize = nextPreset.id;
            // Mevcut nesne ve üs koordinatlarını yeni boyuta orantılı ölçekle
            this.draft.spawns.player.x = Math.round(this.draft.spawns.player.x * ratio);
            this.draft.spawns.player.z = Math.round(this.draft.spawns.player.z * ratio);
            this.draft.spawns.enemy.x = Math.round(this.draft.spawns.enemy.x * ratio);
            this.draft.spawns.enemy.z = Math.round(this.draft.spawns.enemy.z * ratio);
            this.draft.customResources.forEach(r => { r.x *= ratio; r.z *= ratio; });
            this.draft.customBuildings.forEach(b => { b.x *= ratio; b.z *= ratio; });
            this.render();
        });

        const radEl = document.getElementById('ed-brush-radius');
        const radVal = document.getElementById('ed-radius-val');
        radEl?.addEventListener('input', () => {
            this.brushRadius = Number(radEl.value);
            if (radVal) radVal.textContent = String(this.brushRadius);
        });
        const strEl = document.getElementById('ed-brush-strength');
        const strVal = document.getElementById('ed-strength-val');
        strEl?.addEventListener('input', () => {
            this.brushStrength = Number(strEl.value);
            if (strVal) strVal.textContent = this.brushStrength.toFixed(2);
        });

        const symBtn = document.getElementById('ed-btn-symmetry');
        symBtn?.addEventListener('click', () => {
            this.symmetry = !this.symmetry;
            symBtn.classList.toggle('active-mode', this.symmetry);
            symBtn.textContent = this.symmetry ? '🪞 Simetri: AÇIK' : '🪞 Simetri: Kapalı';
        });

        const facBtn = document.getElementById('ed-btn-faction');
        facBtn?.addEventListener('click', () => {
            this.buildingFaction = this.buildingFaction === 'player' ? 'enemy' : 'player';
            facBtn.textContent = this.buildingFaction === 'player' ? '🔵 Oyuncu Binası' : '🔴 Rakip Binası';
            this.setTool('building');
        });

        // Araç butonları
        this.overlay.querySelectorAll('[data-ed-tool]').forEach((btn) => {
            btn.addEventListener('click', () => this.setTool(btn.dataset.edTool));
        });

        // Hızlı işlemler
        const bind = (id, fn) => document.getElementById(id)?.addEventListener('click', fn);
        bind('ed-btn-apply-template', () => {
            const tpl = document.getElementById('ed-template-select')?.value || 'flat';
            const size = document.getElementById('ed-size-select')?.value || 'medium';
            const biome = document.getElementById('ed-biome-select')?.value || 'temperate';
            const keepName = this.draft?.name || 'Yeni Özel Haritam';
            const keepId = this.draft?.id;
            this._pushUndo();
            this.draft = createCustomMapDraft({ name: keepName, biome, mapSize: size, templateId: tpl });
            if (keepId) this.draft.id = keepId;
            this._syncInputsFromDraft();
            this.render();
        });
        bind('ed-btn-fill-balanced', () => {
            if (!this.draft) return;
            this._pushUndo();
            autoPopulateCustomResources(this.draft, 'balanced');
            this.render();
        });
        bind('ed-btn-fill-extreme', () => {
            if (!this.draft) return;
            this._pushUndo();
            autoPopulateCustomResources(this.draft, 'extreme');
            this.render();
        });
        bind('ed-btn-fill-forest', () => {
            if (!this.draft) return;
            this._pushUndo();
            autoPopulateCustomResources(this.draft, 'forest');
            this.render();
        });
        bind('ed-btn-clear-objs', () => {
            if (!this.draft) return;
            this._pushUndo();
            this.draft.customResources = [];
            this.draft.customBuildings = [];
            this.render();
        });
        bind('ed-btn-undo', () => this._undo());

        bind('ed-btn-save', () => {
            if (!this.draft) return;
            const saved = saveCustomMap(this.draft);
            this.draft = hydrateCustomMap(serializeCustomMap(saved), saved.index);
            registerCustomMap(this.draft);
            this._flashStatus('✅ Harita kaydedildi! Lobide "Özel Haritalarım" sekmesinde hazır.');
            if (this.onSaved) this.onSaved(this.draft);
        });
        bind('ed-btn-export', () => {
            if (!this.draft) return;
            const json = JSON.stringify(serializeCustomMap(this.draft), null, 2);
            const filename = `${(this.draft.name || 'ozel_harita').replace(/[^a-z0-9_-]/gi, '_')}.json`;
            if (window.KroniklerAndroid && typeof window.KroniklerAndroid.saveJsonFile === 'function') {
                const ok = window.KroniklerAndroid.saveJsonFile(filename, json);
                this._flashStatus(ok ? `📤 "${filename}" İndirilenler klasörüne kaydedildi.` : '⚠️ Harita dışa aktarılamadı.');
                return;
            }
            const blob = new Blob([json], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.click();
            URL.revokeObjectURL(url);
            this._flashStatus('📤 Harita JSON dosyası olarak indirildi.');
        });
        const importInput = document.getElementById('ed-import-file');
        bind('ed-btn-import', () => importInput?.click());
        importInput?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                const raw = JSON.parse(await file.text());
                raw.id = raw.id || `custom_${Date.now().toString(36)}`;
                this.draft = hydrateCustomMap(raw);
                setMapSizePreset(this.draft.mapSize || 'medium');
                registerCustomMap(this.draft);
                this._syncInputsFromDraft();
                this.render();
                this._flashStatus(`📥 "${this.draft.name}" içe aktarıldı!`);
            } catch (err) {
                this._flashStatus(`⚠️ Geçersiz JSON harita dosyası: ${err.message}`);
            }
            importInput.value = '';
        });

        bind('ed-btn-preview3d', () => {
            if (!this.draft) return;
            const saved = saveCustomMap(this.draft);
            this.draft = hydrateCustomMap(serializeCustomMap(saved), saved.index);
            registerCustomMap(this.draft);
            if (this.onSaved) this.onSaved(this.draft);
            if (this.onExplore3D) this.onExplore3D(this.draft);
        });
        bind('ed-btn-play', () => {
            if (!this.draft) return;
            const saved = saveCustomMap(this.draft);
            this.draft = hydrateCustomMap(serializeCustomMap(saved), saved.index);
            registerCustomMap(this.draft);
            if (this.onSaved) this.onSaved(this.draft);
            if (this.onPlay) this.onPlay(this.draft);
        });
        bind('ed-btn-close', () => this.close());

        // Tuval fare & dokunmatik çizim olayları
        if (this.canvas) {
            const getPt = (e) => {
                const rect = this.canvas.getBoundingClientRect();
                const cx = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
                const cy = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
                const nx = Math.max(0, Math.min(1, cx / Math.max(1, rect.width)));
                const ny = Math.max(0, Math.min(1, cy / Math.max(1, rect.height)));
                const size = (MAP_SIZE_PRESETS[this.draft?.mapSize] || MAP_SIZE_PRESETS.medium).size;
                return {
                    nx, ny,
                    wx: nx * size - size / 2,
                    wz: ny * size - size / 2
                };
            };

            const onStart = (e) => {
                if (!this.draft) return;
                e.preventDefault();
                this._pushUndo();
                this.isPainting = true;
                const pt = getPt(e);
                this._hoverPt = pt;
                this._lastPaintPt = pt;
                this._applyToolAt(pt.wx, pt.wz, true);
                this.render();
            };
            const onMove = (e) => {
                if (!this.draft) return;
                const pt = getPt(e);
                this._hoverPt = pt;
                if (this.isPainting) {
                    e.preventDefault();
                    // Tek tık araçları sürüklemede spam yapmasın
                    const singleClick = this.activeTool === 'spawn_player' || this.activeTool === 'spawn_enemy';
                    if (!singleClick) {
                        const minStep = this.activeTool === 'building' ? 3.2 : 1.5;
                        if (!this._lastPaintPt || Math.hypot(pt.wx - this._lastPaintPt.wx, pt.wz - this._lastPaintPt.wz) >= minStep) {
                            this._applyToolAt(pt.wx, pt.wz, false);
                            this._lastPaintPt = pt;
                        }
                    }
                }
                this.render();
            };
            const onEnd = () => { this.isPainting = false; this._lastPaintPt = null; };

            this.canvas.addEventListener('mousedown', onStart);
            this.canvas.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onEnd);
            this.canvas.addEventListener('mouseleave', () => { this._hoverPt = null; if (!this.isPainting) this.render(); });
            this.canvas.addEventListener('touchstart', onStart, { passive: false });
            this.canvas.addEventListener('touchmove', onMove, { passive: false });
            window.addEventListener('touchend', onEnd);
        }
    }

    open(existingMap = null, defaultSize = 'medium') {
        if (existingMap && existingMap.isCustom) {
            this.draft = hydrateCustomMap(serializeCustomMap(existingMap), existingMap.index);
        } else {
            this.draft = createCustomMapDraft({
                name: 'Yeni Özel Haritam',
                biome: 'temperate',
                mapSize: defaultSize || 'medium',
                templateId: 'flat'
            });
        }
        setMapSizePreset(this.draft.mapSize || 'medium');
        this._undoStack = [];
        this._syncInputsFromDraft();
        this.setTool(this.activeTool);
        if (this.overlay) this.overlay.style.display = 'flex';
        this.render();
    }

    close() {
        if (this.overlay) this.overlay.style.display = 'none';
        if (this.onClose) this.onClose();
    }

    setTool(tool) {
        this.activeTool = tool;
        if (this.overlay) {
            this.overlay.querySelectorAll('[data-ed-tool]').forEach((b) => {
                b.classList.toggle('active-mode', b.dataset.edTool === tool);
            });
        }
    }

    _syncInputsFromDraft() {
        if (!this.draft) return;
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        setVal('ed-map-name', this.draft.name || 'Yeni Özel Haritam');
        setVal('ed-biome-select', this.draft.biome || 'temperate');
        setVal('ed-size-select', this.draft.mapSize || 'medium');
        setVal('ed-player-town', this.draft.spawns?.player?.autoTown || 'auto');
        setVal('ed-player-civ', this.draft.spawns?.player?.civId || 'lobby');
        setVal('ed-enemy-town', this.draft.spawns?.enemy?.autoTown || 'auto');
        setVal('ed-enemy-civ', this.draft.spawns?.enemy?.civId || 'lobby');
        this._updateStats();
    }

    _flashStatus(msg) {
        const el = document.getElementById('ed-status-msg');
        if (el) el.textContent = msg;
    }

    _pushUndo() {
        if (!this.draft) return;
        this._undoStack.push({
            h: new Float32Array(this.draft._heightData),
            r: new Uint8Array(this.draft._roadData),
            res: this.draft.customResources.map(x => ({ ...x })),
            bld: this.draft.customBuildings.map(x => ({ ...x })),
            sp: JSON.parse(JSON.stringify(this.draft.spawns))
        });
        if (this._undoStack.length > 18) this._undoStack.shift();
    }

    _undo() {
        const snap = this._undoStack.pop();
        if (!snap || !this.draft) return;
        this.draft._heightData = snap.h;
        this.draft._roadData = snap.r;
        this.draft.customResources = snap.res;
        this.draft.customBuildings = snap.bld;
        this.draft.spawns = snap.sp;
        this.render();
        this._flashStatus('↩️ Son işlem geri alındı.');
    }

    _sampleHeightLocal(wx, wz) {
        const res = this.draft.gridRes || CUSTOM_GRID_RES;
        const size = (MAP_SIZE_PRESETS[this.draft.mapSize] || MAP_SIZE_PRESETS.medium).size;
        const half = size / 2;
        const gx = Math.max(0, Math.min(res - 1, Math.round(((wx + half) / size) * (res - 1))));
        const gz = Math.max(0, Math.min(res - 1, Math.round(((wz + half) / size) * (res - 1))));
        return this.draft._heightData[gz * res + gx];
    }

    _clearResourcesAround(wx, wz, radius) {
        this.draft.customResources = this.draft.customResources.filter(
            r => Math.hypot(r.x - wx, r.z - wz) > radius
        );
    }

    _applyToolAt(wx, wz, isClick) {
        const pts = [{ x: wx, z: wz, mirror: false }];
        if (this.symmetry && this.activeTool !== 'spawn_player' && this.activeTool !== 'spawn_enemy') {
            pts.push({ x: wz, z: wx, mirror: true });
        }
        const preset = MAP_SIZE_PRESETS[this.draft.mapSize] || MAP_SIZE_PRESETS.medium;
        const size = preset.size;
        const half = size / 2;
        const res = this.draft.gridRes || CUSTOM_GRID_RES;
        const worldBrushR = (this.brushRadius / res) * size;

        for (const p of pts) {
            const tool = this.activeTool;

            // 1. Arazi Şekillendirme Fırçaları (Dağ, Kazım/Çukur/Vadi, Nehir/Deniz, Plato, Köprü, Yol, Yumuşat)
            if (['raise', 'dig', 'water', 'flatten', 'bridge', 'road', 'smooth'].includes(tool)) {
                const cx = ((p.x + half) / size) * (res - 1);
                const cz = ((p.z + half) / size) * (res - 1);
                const radCells = Math.max(1.5, this.brushRadius);
                const minX = Math.max(0, Math.floor(cx - radCells));
                const maxX = Math.min(res - 1, Math.ceil(cx + radCells));
                const minZ = Math.max(0, Math.floor(cz - radCells));
                const maxZ = Math.min(res - 1, Math.ceil(cz + radCells));
                const hGrid = this.draft._heightData;
                const rGrid = this.draft._roadData;
                const copyH = tool === 'smooth' ? new Float32Array(hGrid) : null;

                for (let gz = minZ; gz <= maxZ; gz++) {
                    for (let gx = minX; gx <= maxX; gx++) {
                        const d = Math.hypot(gx - cx, gz - cz);
                        if (d > radCells) continue;
                        const falloff = Math.cos((d / radCells) * Math.PI * 0.5);
                        const w = falloff * falloff;
                        const idx = gz * res + gx;

                        if (tool === 'raise') {
                            hGrid[idx] = Math.min(7.5, hGrid[idx] + w * 0.55 * this.brushStrength);
                        } else if (tool === 'dig') {
                            hGrid[idx] = Math.max(-3.6, hGrid[idx] - w * 0.55 * this.brushStrength);
                        } else if (tool === 'water') {
                            const target = -2.45;
                            hGrid[idx] = hGrid[idx] * (1 - w * 0.72 * this.brushStrength) + target * (w * 0.72 * this.brushStrength);
                            rGrid[idx] = Math.round(rGrid[idx] * (1 - w));
                        } else if (tool === 'flatten') {
                            const target = 0.95;
                            hGrid[idx] = hGrid[idx] * (1 - w * 0.75 * this.brushStrength) + target * (w * 0.75 * this.brushStrength);
                        } else if (tool === 'bridge') {
                            const target = Math.max(hGrid[idx], WATER_LEVEL + 0.85);
                            hGrid[idx] = hGrid[idx] * (1 - w * 0.85) + target * (w * 0.85);
                            rGrid[idx] = Math.min(255, Math.max(rGrid[idx], Math.round(w * 245)));
                        } else if (tool === 'road') {
                            rGrid[idx] = Math.min(255, Math.round(rGrid[idx] + w * 180 * this.brushStrength));
                        } else if (tool === 'smooth' && copyH) {
                            let sum = 0, cnt = 0;
                            for (let oz = -1; oz <= 1; oz++) {
                                for (let ox = -1; ox <= 1; ox++) {
                                    const nx = gx + ox, nz = gz + oz;
                                    if (nx >= 0 && nx < res && nz >= 0 && nz < res) {
                                        sum += copyH[nz * res + nx];
                                        cnt++;
                                    }
                                }
                            }
                            hGrid[idx] = copyH[idx] * (1 - w * 0.65) + (sum / cnt) * (w * 0.65);
                        }
                    }
                }
                continue;
            }

            // 2. Kaynak & Doğa Boyama Fırçaları
            if (['wood', 'gold', 'stone', 'food', 'deer', 'fish', 'relic'].includes(tool)) {
                const count = tool === 'wood' ? Math.max(3, Math.round(this.brushRadius * 0.75)) : (tool === 'relic' ? 1 : Math.max(1, Math.round(this.brushRadius * 0.3)));
                const minSep = tool === 'wood' ? 2.1 : tool === 'fish' ? 7.0 : tool === 'relic' ? 9.0 : 2.6;
                for (let i = 0; i < count; i++) {
                    const ang = Math.random() * Math.PI * 2;
                    const rad = count === 1 ? 0 : Math.sqrt(Math.random()) * Math.max(2.5, worldBrushR * 0.75);
                    const rx = Math.max(-half + 6, Math.min(half - 6, p.x + Math.cos(ang) * rad));
                    const rz = Math.max(-half + 6, Math.min(half - 6, p.z + Math.sin(ang) * rad));
                    const h = this._sampleHeightLocal(rx, rz);
                    if (tool === 'fish' && h >= WATER_LEVEL - 0.1) continue;
                    if (tool !== 'fish' && h < WATER_LEVEL + 0.25) continue;
                    if (this.draft.customResources.some(r => Math.hypot(r.x - rx, r.z - rz) < minSep)) continue;
                    this.draft.customResources.push({ type: tool, x: Math.round(rx * 10) / 10, z: Math.round(rz * 10) / 10 });
                }
                continue;
            }

            // 3. Nesne / Bina Silici
            if (tool === 'erase') {
                const er = Math.max(4.5, worldBrushR * 0.85);
                this._clearResourcesAround(p.x, p.z, er);
                this.draft.customBuildings = this.draft.customBuildings.filter(
                    b => Math.hypot(b.x - p.x, b.z - p.z) > er
                );
                continue;
            }

            // 4. İmparatorluk Otomatik Doğuş Noktası (Üstündeki engelleri otomatik temizler + zemini kurutur!)
            if (tool === 'spawn_player' || tool === 'spawn_enemy') {
                const side = tool === 'spawn_player' ? 'player' : 'enemy';
                const sn = snapToBuildingGrid('towncenter', p.x, p.z);
                this.draft.spawns[side].x = sn.x;
                this.draft.spawns[side].z = sn.z;
                // İmparatorluk merkezindeki zemin su altındaysa güvenli kuru platoya yükselt & çakışan kaynakları temizle
                this._flattenDryPad(sn.x, sn.z, 15);
                this._clearResourcesAround(sn.x, sn.z, 12);
                this._flashStatus(`${side === 'player' ? '🔵 Oyuncu' : '🔴 Rakip'} İmparatorluk merkezi (${sn.x}, ${sn.z}) konumuna yerleştirildi.`);
                continue;
            }

            // 5. Köy / Bina Yerleştirme (Üzerine geldiği ağaç/maden/çalıyı otomatik temizler!)
            if (tool === 'building') {
                const fac = p.mirror ? (this.buildingFaction === 'player' ? 'enemy' : 'player') : this.buildingFaction;
                const sn = snapToBuildingGrid(this.buildingType, p.x, p.z);
                const def = BUILDING_DEFS[this.buildingType];
                const minSep = ((def?.tiles || 2) * 2.0) * 0.85;
                // Aynı noktadaki eski binayı değiştir
                this.draft.customBuildings = this.draft.customBuildings.filter(
                    b => Math.hypot(b.x - sn.x, b.z - sn.z) >= minSep * 0.72
                );
                // Binanın üzerine oluştuğu nesneleri (ağaç, maden, çalı) anında temizle!
                this._clearResourcesAround(sn.x, sn.z, Math.max(2.6, minSep));
                if (!def?.isCoastal && this._sampleHeightLocal(sn.x, sn.z) < WATER_LEVEL + 0.35) {
                    this._flattenDryPad(sn.x, sn.z, 5.5);
                }
                this.draft.customBuildings.push({ faction: fac, type: this.buildingType, x: sn.x, z: sn.z });
                if (isClick) {
                    this._flashStatus(`${fac === 'player' ? '🔵' : '🔴'} ${def?.name || this.buildingType} yerleştirildi (çakışan nesneler temizlendi).`);
                }
            }
        }
        this._updateStats();
    }

    _flattenDryPad(wx, wz, worldRadius) {
        const res = this.draft.gridRes || CUSTOM_GRID_RES;
        const size = (MAP_SIZE_PRESETS[this.draft.mapSize] || MAP_SIZE_PRESETS.medium).size;
        const half = size / 2;
        const cx = ((wx + half) / size) * (res - 1);
        const cz = ((wz + half) / size) * (res - 1);
        const rad = (worldRadius / size) * (res - 1);
        const hGrid = this.draft._heightData;
        for (let gz = Math.max(0, Math.floor(cz - rad)); gz <= Math.min(res - 1, Math.ceil(cz + rad)); gz++) {
            for (let gx = Math.max(0, Math.floor(cx - rad)); gx <= Math.min(res - 1, Math.ceil(cx + rad)); gx++) {
                const d = Math.hypot(gx - cx, gz - cz);
                if (d > rad) continue;
                const t = 1 - d / rad;
                const w = t * t * (3 - 2 * t);
                const idx = gz * res + gx;
                hGrid[idx] = Math.max(hGrid[idx], hGrid[idx] * (1 - w) + 0.95 * w);
            }
        }
    }

    _updateStats() {
        const el = document.getElementById('ed-stats');
        if (!el || !this.draft) return;
        const trees = this.draft.customResources.filter(r => r.type === 'wood').length;
        const mines = this.draft.customResources.filter(r => r.type === 'gold' || r.type === 'stone').length;
        const blds = this.draft.customBuildings.length;
        el.textContent = `🌲 ${trees} Ağaç • ⛏️ ${mines} Maden • 🏘️ ${blds} Özel Bina`;
    }

    render() {
        if (!this.ctx || !this.canvas || !this.draft) return;
        const w = this.canvas.width;
        const h = this.canvas.height;
        const res = this.draft.gridRes || CUSTOM_GRID_RES;
        const hGrid = this.draft._heightData;
        const rGrid = this.draft._roadData;
        const pal = this.draft.palette || BIOME_PRESETS.temperate.palette;

        const cW = hexToRgb01(pal.water);
        const cS = hexToRgb01(pal.sand);
        const cG = hexToRgb01(pal.grass);
        const cH = hexToRgb01(pal.high);
        const cR = hexToRgb01(pal.rock);

        // 96×96 kabartmalı araziyi hızlıca ara tuvale çizip 512×512'ye büyüt
        if (!this._offCanvas) {
            this._offCanvas = document.createElement('canvas');
            this._offCanvas.width = res;
            this._offCanvas.height = res;
            this._offCtx = this._offCanvas.getContext('2d');
        }
        const img = this._offCtx.createImageData(res, res);
        const d = img.data;

        for (let gz = 0; gz < res; gz++) {
            for (let gx = 0; gx < res; gx++) {
                const i = gz * res + gx;
                const y = hGrid[i];
                const idx = i * 4;
                let r, g, b;
                if (y < WATER_LEVEL) {
                    const depth = Math.max(0, Math.min(1, (WATER_LEVEL - y) * 0.55));
                    const foam = depth < 0.16 ? (1 - depth / 0.16) * 0.34 : 0;
                    const shade = 1.05 - depth * 0.52;
                    r = Math.min(1, cW.r * shade + foam);
                    g = Math.min(1, cW.g * shade + foam * 1.05);
                    b = Math.min(1, cW.b * shade + foam * 1.1);
                } else {
                    if (y < WATER_LEVEL + 0.40) {
                        r = cS.r; g = cS.g; b = cS.b;
                    } else if (y < 1.65) {
                        const t = Math.max(0, Math.min(1, (y - (WATER_LEVEL + 0.40)) / 2.0));
                        r = cG.r * (1 - t * 0.35) + cH.r * (t * 0.35);
                        g = cG.g * (1 - t * 0.35) + cH.g * (t * 0.35);
                        b = cG.b * (1 - t * 0.35) + cH.b * (t * 0.35);
                    } else if (y < 2.65) {
                        const t = Math.max(0, Math.min(1, (y - 1.65) / 1.0));
                        r = cH.r * (1 - t) + cR.r * t;
                        g = cH.g * (1 - t) + cR.g * t;
                        b = cH.b * (1 - t) + cR.b * t;
                    } else {
                        r = cR.r; g = cR.g; b = cR.b;
                    }

                    const road = rGrid[i] / 255;
                    if (road > 0.08) {
                        const mix = Math.min(0.76, road * 0.78);
                        r = r * (1 - mix) + 0.74 * mix;
                        g = g * (1 - mix) + 0.63 * mix;
                        b = b * (1 - mix) + 0.44 * mix;
                    }

                    if (gx > 0 && gz > 0 && gx < res - 1 && gz < res - 1) {
                        const dx = hGrid[i + 1] - hGrid[i - 1];
                        const dz = hGrid[i + res] - hGrid[i - res];
                        const light = Math.max(0.68, Math.min(1.28, 1.0 - (dx * 0.20 + dz * 0.20)));
                        r = Math.min(1, r * light);
                        g = Math.min(1, g * light);
                        b = Math.min(1, b * light);
                    }
                }
                d[idx] = Math.round(r * 255);
                d[idx + 1] = Math.round(g * 255);
                d[idx + 2] = Math.round(b * 255);
                d[idx + 3] = 255;
            }
        }
        this._offCtx.putImageData(img, 0, 0);
        this.ctx.imageSmoothingEnabled = true;
        this.ctx.drawImage(this._offCanvas, 0, 0, w, h);

        const size = (MAP_SIZE_PRESETS[this.draft.mapSize] || MAP_SIZE_PRESETS.medium).size;
        const half = size / 2;
        const toX = (wx) => ((wx + half) / size) * w;
        const toY = (wz) => ((wz + half) / size) * h;

        // Boyanan kaynakları çiz
        const resColor = {
            wood: '#14532d',
            gold: '#facc15',
            stone: '#d1d5db',
            food: '#f43f5e',
            deer: '#d97706',
            fish: '#7dd3fc',
            relic: '#fef08a'
        };
        for (const r of this.draft.customResources) {
            const sx = toX(r.x), sy = toY(r.z);
            this.ctx.fillStyle = resColor[r.type] || '#22c55e';
            this.ctx.beginPath();
            const rad = r.type === 'wood' ? 3.2 : r.type === 'relic' ? 5.2 : 4.2;
            this.ctx.arc(sx, sy, rad, 0, Math.PI * 2);
            this.ctx.fill();
            if (r.type !== 'wood') {
                this.ctx.strokeStyle = 'rgba(0,0,0,0.65)';
                this.ctx.lineWidth = 1;
                this.ctx.stroke();
            }
        }

        // Özel yerleştirilen köy/şehir binalarını çiz
        for (const b of this.draft.customBuildings) {
            const def = BUILDING_DEFS[b.type];
            const sx = toX(b.x), sy = toY(b.z);
            const bw = Math.max(6, ((def?.tiles || 2) * 2.0 / size) * w);
            this.ctx.fillStyle = b.faction === 'player' ? '#2563eb' : '#dc2626';
            this.ctx.strokeStyle = '#fef9c3';
            this.ctx.lineWidth = 1.3;
            this.ctx.fillRect(sx - bw / 2, sy - bw / 2, bw, bw);
            this.ctx.strokeRect(sx - bw / 2, sy - bw / 2, bw, bw);
        }

        // İmparatorluk otomatik üs halkalarını çiz
        const drawSpawn = (sp, color, label) => {
            if (!sp) return;
            const sx = toX(sp.x), sy = toY(sp.z);
            const zoneR = (16 / size) * w;
            this.ctx.strokeStyle = color;
            this.ctx.lineWidth = 2.2;
            this.ctx.setLineDash([5, 4]);
            this.ctx.beginPath();
            this.ctx.arc(sx, sy, Math.max(12, zoneR), 0, Math.PI * 2);
            this.ctx.stroke();
            this.ctx.setLineDash([]);

            this.ctx.fillStyle = color;
            this.ctx.strokeStyle = '#ffffff';
            this.ctx.lineWidth = 2;
            this.ctx.beginPath();
            this.ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.stroke();

            this.ctx.font = 'bold 11px "Segoe UI", sans-serif';
            this.ctx.textAlign = 'center';
            const civTag = sp.civId && sp.civId !== 'lobby' ? ` (${CIVILIZATIONS[sp.civId]?.shortName || sp.civId})` : '';
            const fullLbl = `${label}${civTag}`;
            const tw = this.ctx.measureText(fullLbl).width + 10;
            this.ctx.fillStyle = 'rgba(10,15,24,0.82)';
            this.ctx.fillRect(sx - tw / 2, sy - 24, tw, 16);
            this.ctx.fillStyle = '#fef9c3';
            this.ctx.fillText(fullLbl, sx, sy - 12);
        };
        drawSpawn(this.draft.spawns?.player, '#3b82f6', '🔵 Oyuncu Üssü');
        drawSpawn(this.draft.spawns?.enemy, '#ef4444', '🔴 Rakip Üssü');

        // Fırça önizleme çemberi
        if (this._hoverPt) {
            const drawBrush = (nx, ny) => {
                this.ctx.strokeStyle = this.activeTool === 'erase' ? '#f87171' : '#fef08a';
                this.ctx.lineWidth = 1.6;
                this.ctx.beginPath();
                this.ctx.arc(nx * w, ny * h, Math.max(6, (this.brushRadius / res) * w), 0, Math.PI * 2);
                this.ctx.stroke();
            };
            drawBrush(this._hoverPt.nx, this._hoverPt.ny);
            if (this.symmetry && this.activeTool !== 'spawn_player' && this.activeTool !== 'spawn_enemy') {
                drawBrush(this._hoverPt.ny, this._hoverPt.nx);
            }
        }
    }
}
