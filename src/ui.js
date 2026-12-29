// ============================================================================
// ui.js — Tam AoE HUD: Kaynaklar, Skor, Boş Köylü, Hız (1x/2x), Demirci Teknolojileri,
// Pazar Ticareti, Şehir Çanı, Dokunmatik Araç Çubuğu ve Etkileşimli Mini Harita
// ============================================================================

import {
    AGES, BUILDING_DEFS, UNIT_DEFS, TECH_DEFS, MARKET_TRADES, FORMATIONS, FACTIONS, getFactionInfo,
    HALF_MAP, MAP_SIZE, GRID_SIZE, WATER_LEVEL, hasResources,
    getCivBuildingCost, getCivUnitCost, getCivTechCost
} from './config.js';
import { getTerrainHeight, BRIDGE_CROSSINGS, getActiveMap } from './world.js';
import { hexToRgb01 } from './maps.js';

const BUILDABLE_LIST = [
    'house', 'farm', 'lumbercamp', 'mill', 'miningcamp', 'dock',
    'barracks', 'blacksmith', 'market', 'archery', 'stable',
    'monastery', 'siege', 'tower', 'castle', 'wall', 'gate'
];

const VILLAGER_TABS = [
    { id: 'tasks',   label: '⚒️ Görev & Hızlı', buildings: ['house', 'farm', 'lumbercamp', 'miningcamp', 'barracks', 'tower', 'wall'] },
    { id: 'economy', label: '🏘️ Ekonomi',       buildings: ['house', 'farm', 'lumbercamp', 'mill', 'miningcamp', 'dock', 'market', 'blacksmith'] },
    { id: 'military',label: '⚔️ Askeri',        buildings: ['barracks', 'archery', 'stable', 'siege', 'monastery', 'castle'] },
    { id: 'defense', label: '🏰 Savunma',       buildings: ['tower', 'wall', 'gate', 'castle'] },
    { id: 'all',     label: '📋 Tümü (17)',     buildings: BUILDABLE_LIST }
];

export class RTSUI {
    constructor(game) {
        this.game = game;

        this.elWood = document.getElementById('wood-val');
        this.elFood = document.getElementById('food-val');
        this.elGold = document.getElementById('gold-val');
        this.elStone = document.getElementById('stone-val');
        this.elPop = document.getElementById('pop-val');
        this.elAge = document.getElementById('age-val');
        this.elTreatyBadge = document.getElementById('treaty-badge');
        this.elTreatyVal = document.getElementById('treaty-val');
        this.elScore = document.getElementById('score-val');
        this.elIdleBtn = document.getElementById('btn-idle-vil');
        this.elClock = document.getElementById('clock-val');
        this.elFps = document.getElementById('fps-val');

        this.elPortrait = document.getElementById('selection-portrait');
        this.elTitle = document.getElementById('selection-title');
        this.elSubtitle = document.getElementById('selection-subtitle');
        this.elStats = document.getElementById('selection-stats');
        this.elActionTabs = document.getElementById('action-tabs');
        this.elActions = document.getElementById('action-buttons');
        this.elQueue = document.getElementById('production-queue');
        this.elMobileIdleCnt = document.getElementById('m-idle-cnt');
        this.villagerTab = 'tasks';

        this.elToast = document.getElementById('toast-container');
        this.elEndModal = document.getElementById('end-modal');
        this.elEndTitle = document.getElementById('end-title');
        this.elEndDesc = document.getElementById('end-desc');

        this.minimapCanvas = document.getElementById('minimap-canvas');
        this.minimapCtx = this.minimapCanvas.getContext('2d');
        this.terrainBaseCanvas = document.createElement('canvas');
        this.terrainBaseCanvas.width = this.minimapCanvas.width;
        this.terrainBaseCanvas.height = this.minimapCanvas.height;
        this._minimapDragging = false;
        this._minimapTimer = 0;
        this._topBarTimer = 0;
        this._selPanelTimer = 0;
        this._topCache = {};
        this._hudSignature = '';
        this._lastPortrait = '';
        this._lastTitle = '';
        this._lastSubtitle = '';
        this._lastStatsHtml = '';
        this._queueLabelEl = null;
        this._queueFillEl = null;
        this._actionAffordChecks = [];

        this._bakeMinimapTerrain();
        this._bindUIButtons();
    }

    _bakeMinimapTerrain() {
        const w = this.terrainBaseCanvas.width;
        const h = this.terrainBaseCanvas.height;
        const ctx = this.terrainBaseCanvas.getContext('2d');
        const img = ctx.createImageData(w, h);
        const data = img.data;

        const pal = getActiveMap()?.palette || {};
        const cW = hexToRgb01(pal.water || '#1e6e91');
        const cS = hexToRgb01(pal.sand || '#c9b478');
        const cG = hexToRgb01(pal.grass || '#537b37');
        const cH = hexToRgb01(pal.high || '#71914b');
        const cR = hexToRgb01(pal.rock || '#7b7870');

        for (let py = 0; py < h; py++) {
            const wz = (py / h) * MAP_SIZE - HALF_MAP;
            for (let px = 0; px < w; px++) {
                const wx = (px / w) * MAP_SIZE - HALF_MAP;
                const y = getTerrainHeight(wx, wz);
                const idx = (py * w + px) * 4;
                if (y < WATER_LEVEL) {
                    data[idx] = Math.round(cW.r * 235); data[idx + 1] = Math.round(cW.g * 235); data[idx + 2] = Math.round(cW.b * 235);
                } else if (y < WATER_LEVEL + 0.42) {
                    data[idx] = Math.round(cS.r * 225); data[idx + 1] = Math.round(cS.g * 225); data[idx + 2] = Math.round(cS.b * 225);
                } else if (y < 1.65) {
                    data[idx] = Math.round(cG.r * 225); data[idx + 1] = Math.round(cG.g * 225); data[idx + 2] = Math.round(cG.b * 225);
                } else if (y < 2.65) {
                    data[idx] = Math.round(cH.r * 225); data[idx + 1] = Math.round(cH.g * 225); data[idx + 2] = Math.round(cH.b * 225);
                } else {
                    data[idx] = Math.round(cR.r * 220); data[idx + 1] = Math.round(cR.g * 220); data[idx + 2] = Math.round(cR.b * 220);
                }
                data[idx + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);
        // Stratejik taş köprüleri mini haritada kendi açısıyla belirgin çiz
        ctx.strokeStyle = '#f5ecd9';
        ctx.lineWidth = 3;
        for (const bc of BRIDGE_CROSSINGS) {
            const rotY = bc.rotY ?? (Math.PI / 4);
            const hs = Math.max(5.5, bc.halfSpan || 7.5);
            const dx = Math.cos(rotY) * hs;
            const dz = -Math.sin(rotY) * hs;
            const x1 = ((bc.x - dx + HALF_MAP) / MAP_SIZE) * w;
            const y1 = ((bc.z - dz + HALF_MAP) / MAP_SIZE) * h;
            const x2 = ((bc.x + dx + HALF_MAP) / MAP_SIZE) * w;
            const y2 = ((bc.z + dz + HALF_MAP) / MAP_SIZE) * h;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        }
    }

    _bindUIButtons() {
        const bind = (id, fn) => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('click', fn);
        };

        bind('btn-pause', () => this.game.togglePause());
        bind('btn-speed', () => {
            const speeds = [1, 1.5, 2];
            const idx = (speeds.indexOf(this.game.gameSpeed) + 1) % speeds.length;
            this.game.gameSpeed = speeds[idx];
            const el = document.getElementById('btn-speed');
            if (el) el.textContent = `⏩ ${this.game.gameSpeed}x`;
        });
        bind('btn-idle-vil', () => this.game.selectNextIdleVillager());
        bind('btn-sel-army', () => this.game.selectGroupByCategory('army'));
        bind('btn-sel-navy', () => this.game.selectGroupByCategory('navy'));
        bind('btn-home-tc', () => {
            const lf = this.game.localFaction;
            const tc = this.game.buildings.find(b => b.alive && b.faction === lf && b.type === 'towncenter');
            if (tc) { this.game.controls.focusOn(tc.x, tc.z); this.game.selectBuilding(tc); }
        });

        // Dikey / Mobil Hızlı Üst Çubuk & Genişletilebilir Görev Paneli
        bind('btn-m-idle', () => this.game.selectNextIdleVillager());
        bind('btn-m-army', () => this.game.selectGroupByCategory('army'));
        bind('btn-m-tc', () => {
            const lf = this.game.localFaction;
            const tc = this.game.buildings.find(b => b.alive && b.faction === lf && b.type === 'towncenter');
            if (tc) { this.game.controls.focusOn(tc.x, tc.z); this.game.selectBuilding(tc); }
        });
        bind('btn-m-map', () => {
            const mp = document.getElementById('minimap-panel');
            const btn = document.getElementById('btn-m-map');
            if (!mp) return;
            const open = mp.classList.toggle('mobile-open');
            if (btn) btn.classList.toggle('active-mode', open);
        });
        bind('btn-minimap-close', () => {
            document.getElementById('minimap-panel')?.classList.remove('mobile-open');
            document.getElementById('btn-m-map')?.classList.remove('active-mode');
        });
        bind('btn-m-menu', () => {
            const tc = document.getElementById('top-controls');
            const btn = document.getElementById('btn-m-menu');
            if (!tc) return;
            const open = tc.classList.toggle('mobile-open');
            if (btn) btn.classList.toggle('active-mode', open);
        });
        bind('btn-hud-expand', () => {
            const hud = document.getElementById('left-hud');
            const btn = document.getElementById('btn-hud-expand');
            if (!hud) return;
            const exp = hud.classList.toggle('hud-expanded');
            if (btn) btn.textContent = exp ? '▼ Küçült' : '▲ Genişlet';
        });
        bind('btn-hud-clear', () => {
            this.game.controls.cancelBuildPlacement();
            this.game.clearSelection();
        });

        this._setupDraggableTouchToolbar();
        bind('btn-mp-scores', () => {
            const panel = document.getElementById('mp-scoreboard');
            if (panel) panel.style.display = panel.style.display === 'flex' ? 'none' : 'flex';
        });
        bind('btn-mp-chat', () => {
            const panel = document.getElementById('mp-chat-panel');
            if (panel) {
                const show = panel.style.display !== 'flex';
                panel.style.display = show ? 'flex' : 'none';
                if (show) document.getElementById('mp-chat-input')?.focus();
            }
        });
        const sendInGameChat = () => {
            const inp = document.getElementById('mp-chat-input');
            if (!inp) return;
            const text = inp.value.trim();
            if (!text) return;
            inp.value = '';
            this.game.sendChatMessage(text);
        };
        bind('btn-mp-chat-send', sendInGameChat);
        document.getElementById('mp-chat-input')?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); sendInGameChat(); }
        });
        bind('btn-daycycle', () => {
            this.game.world.cycleEnabled = !this.game.world.cycleEnabled;
            const el = document.getElementById('btn-daycycle');
            if (el) el.textContent = this.game.world.cycleEnabled ? '🌗 Döngü' : '☀️ Sabit';
        });
        bind('btn-mute', () => {
            if (!this.game.audio) return;
            const muted = this.game.audio.toggleMute();
            const el = document.getElementById('btn-mute');
            if (el) el.textContent = muted ? '🔇 Sessiz' : '🔊 Ses';
        });
        bind('btn-restart', () => window.location.reload());
        const menuModal = document.getElementById('menu-modal');
        bind('btn-main-menu', () => {
            if (menuModal) {
                menuModal.style.display = 'flex';
                if (!this.game.paused) this.game.togglePause();
            } else {
                window.location.reload();
            }
        });
        bind('btn-menu-cancel', () => {
            if (menuModal) menuModal.style.display = 'none';
            if (this.game.paused) this.game.togglePause();
        });
        bind('btn-menu-confirm', () => window.location.reload());

        // Dokunmatik Araç Çubuğu Butonları (Tablet/Android)
        bind('btn-touch-box', () => {
            const next = this.game.controls.touchMode === 'box' ? 'smart' : 'box';
            this.game.controls.setTouchMode(next);
            this.showNotification(next === 'box' ? '🟦 Kutu Seçimi: Parmağını sürükleyip birden çok birim seç!' : '🎯 Akıllı Dokunma Modu', 'info');
        });
        bind('btn-touch-rot', () => this.game.controls.rotateBy(Math.PI / 4));
        bind('btn-touch-zin', () => this.game.controls.zoomBy(-8));
        bind('btn-touch-zout', () => this.game.controls.zoomBy(8));
        bind('btn-touch-cancel', () => {
            if (this.game.controls.placingType || this.game.controls.settingRallyFor || this.game.controls.attackMoveMode) {
                this.game.controls.cancelBuildPlacement();
            } else {
                this.game.clearSelection();
            }
            this.game.controls.setTouchMode('smart');
        });

        // Kuyruk çubuğuna tıklayınca son eklenen üretimi iptal et & %100 iade al (AoE2 klasiği!)
        if (this.elQueue) {
            this.elQueue.style.cursor = 'pointer';
            this.elQueue.title = 'Son sıradaki üretimi iptal etmek için tıklayın (%100 iade)';
            this.elQueue.addEventListener('click', () => {
                const b = this.game.selectedBuilding;
                if (b && b.alive && this.game.isLocalFaction(b.faction) && b.queue.length > 0) {
                    this.game.dispatchCommand({ type: 'cancelQueue', buildingId: b.netId || b.id });
                    this.updateSelectionPanel(true);
                }
            });
        }

        // Mini Harita (Fare + Dokunmatik destekli)
        const toWorldFromXY = (clientX, clientY) => {
            const rect = this.minimapCanvas.getBoundingClientRect();
            const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
            const nz = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
            return { x: nx * MAP_SIZE - HALF_MAP, z: nz * MAP_SIZE - HALF_MAP };
        };

        this.minimapCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
        this.minimapCanvas.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            const wp = toWorldFromXY(e.clientX, e.clientY);
            if (e.button === 0) { this._minimapDragging = true; this.game.controls.focusOn(wp.x, wp.z); }
            else if (e.button === 2) {
                const units = this.game.selectedUnits.filter(u => u.alive);
                if (units.length > 0) this.game.controls.issueMoveOrder(units, wp.x, wp.z);
            }
        });
        window.addEventListener('mousemove', (e) => {
            if (!this._minimapDragging) return;
            const wp = toWorldFromXY(e.clientX, e.clientY);
            this.game.controls.focusOn(wp.x, wp.z);
        });
        window.addEventListener('mouseup', () => { this._minimapDragging = false; });

        this.minimapCanvas.addEventListener('touchstart', (e) => {
            e.stopPropagation(); e.preventDefault();
            const t = e.touches[0];
            const wp = toWorldFromXY(t.clientX, t.clientY);
            this.game.controls.focusOn(wp.x, wp.z);
        }, { passive: false });
        this.minimapCanvas.addEventListener('touchmove', (e) => {
            e.stopPropagation(); e.preventDefault();
            const t = e.touches[0];
            const wp = toWorldFromXY(t.clientX, t.clientY);
            this.game.controls.focusOn(wp.x, wp.z);
        }, { passive: false });
    }

    showNotification(message, kind = 'info') {
        if (!this._recentToasts) this._recentToasts = new Map();
        const now = performance.now();
        const key = `${kind}|${message}`;
        const last = this._recentToasts.get(key) || 0;
        if (now - last < 1800) return;
        this._recentToasts.set(key, now);

        const div = document.createElement('div');
        div.className = `toast toast-${kind}`;
        div.textContent = message;
        this.elToast.appendChild(div);
        setTimeout(() => {
            div.style.opacity = '0';
            setTimeout(() => div.remove(), 350);
        }, 3000);
    }

    showEndScreen(victory, summaryText) {
        this.elEndTitle.textContent = victory ? '🏆 ZAFER! Krallığın Hüküm Sürüyor' : '💀 YENİLGİ! Üssün Düştü';
        this.elEndDesc.textContent = summaryText;
        this.elEndModal.style.display = 'flex';
    }

    _setTextIfChanged(key, el, val) {
        if (!el) return;
        const s = String(val);
        if (this._topCache[key] !== s) {
            this._topCache[key] = s;
            el.textContent = s;
        }
    }

    updateTopBar(fps, dt = 1, force = false) {
        this._topBarTimer += dt;
        if (!force && this._topBarTimer < 0.25) return;
        this._topBarTimer = 0;

        const lf = this.game.localFaction;
        const p = this.game.factions[lf];
        const pop = this.game.getPopulation(lf);
        this._setTextIfChanged('wood', this.elWood, Math.floor(p.resources.wood));
        this._setTextIfChanged('food', this.elFood, Math.floor(p.resources.food));
        this._setTextIfChanged('gold', this.elGold, Math.floor(p.resources.gold));
        this._setTextIfChanged('stone', this.elStone, Math.floor(p.resources.stone));
        this._setTextIfChanged('pop', this.elPop, `${pop.current}/${pop.max} (Sınır ${pop.limit || this.game.maxPopLimit || 200})`);
        const lfInfo = getFactionInfo(lf);
        this._setTextIfChanged('age', this.elAge, `${lfInfo.emoji || '🏰'} ${p.civ.flag} ${p.civ.shortName} • ${AGES[p.age].name}`);
        if (this.elTreatyBadge && this.elTreatyVal) {
            if (this.game.isTreatyActive()) {
                const rem = Math.ceil(this.game.getTreatyRemaining());
                const mm = String(Math.floor(rem / 60)).padStart(2, '0');
                const ss = String(rem % 60).padStart(2, '0');
                this._setTextIfChanged('treaty', this.elTreatyVal, `Barış ${mm}:${ss}`);
                if (this._topCache.treatyWar !== false) {
                    this._topCache.treatyWar = false;
                    this.elTreatyBadge.classList.remove('war-live');
                }
            } else {
                this._setTextIfChanged('treaty', this.elTreatyVal, 'Savaş Aktif');
                if (this._topCache.treatyWar !== true) {
                    this._topCache.treatyWar = true;
                    this.elTreatyBadge.classList.add('war-live');
                }
            }
        }
        this._setTextIfChanged('clock', this.elClock, this.game.world.getTimeLabel());
        this._setTextIfChanged('fps', this.elFps, `${fps} FPS`);
        if (this.elScore) {
            const ids = this.game.activeFactionIds || Object.keys(this.game.factions);
            if (ids.length <= 2) {
                const f0 = ids[0] || 'player';
                const f1 = ids[1] || 'enemy';
                const s0 = this.game.getFactionScore(f0);
                const s1 = this.game.getFactionScore(f1);
                this._setTextIfChanged('score', this.elScore, `${getFactionInfo(f0).emoji || '🔵'}${s0} vs ${getFactionInfo(f1).emoji || '🔴'}${s1}`);
            } else {
                const ranked = ids.map(fid => ({
                    fid,
                    score: this.game.getFactionScore(fid),
                    alive: this.game.isFactionAlive(fid),
                    st: this.game.factions[fid]
                })).sort((a, b) => b.score - a.score);
                const myRank = ranked.findIndex(r => r.fid === lf) + 1;
                const myScore = ranked.find(r => r.fid === lf)?.score || 0;
                const aliveCnt = ranked.filter(r => r.alive).length;
                this._setTextIfChanged('score', this.elScore, `#${myRank}/${ids.length} • ${myScore}p (${aliveCnt} aktif)`);
                this._updateScoreboardPanel(ranked);
            }
        }
        if (this.elIdleBtn) {
            const idleCount = this.game.getIdleVillagers(lf).length;
            this._setTextIfChanged('idle', this.elIdleBtn, `💤 Boş Köylü (${idleCount})`);
            const hasIdle = idleCount > 0;
            if (this._topCache.hasIdle !== hasIdle) {
                this._topCache.hasIdle = hasIdle;
                this.elIdleBtn.classList.toggle('alert-btn', hasIdle);
                document.getElementById('btn-m-idle')?.classList.toggle('alert-btn', hasIdle);
            }
            if (this.elMobileIdleCnt) this._setTextIfChanged('mIdle', this.elMobileIdleCnt, idleCount);
        }
    }

    _setupDraggableTouchToolbar() {
        const bar = document.getElementById('touch-toolbar');
        const handle = document.getElementById('touch-drag-handle');
        if (!bar || !handle) return;

        const clampPos = (x, y) => {
            const rect = bar.getBoundingClientRect();
            const maxX = Math.max(8, window.innerWidth - (rect.width || 44) - 8);
            const maxY = Math.max(8, window.innerHeight - (rect.height || 44) - 8);
            return {
                x: Math.max(8, Math.min(maxX, x)),
                y: Math.max(8, Math.min(maxY, y))
            };
        };

        const applyPos = (x, y, persist = false) => {
            const p = clampPos(x, y);
            bar.style.left = `${p.x}px`;
            bar.style.top = `${p.y}px`;
            bar.style.right = 'auto';
            bar.style.bottom = 'auto';
            bar.style.transform = 'none';
            if (persist) {
                try { localStorage.setItem('kronikler_toolbar_pos_v1', JSON.stringify(p)); } catch (_) {}
            }
        };

        // Kayıtlı konumu yükle
        try {
            const saved = JSON.parse(localStorage.getItem('kronikler_toolbar_pos_v1') || 'null');
            if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
                requestAnimationFrame(() => applyPos(saved.x, saved.y, false));
            }
        } catch (_) {}

        let dragging = false;
        let moved = false;
        let startX = 0, startY = 0, origLeft = 0, origTop = 0;

        const onStart = (cx, cy) => {
            const rect = bar.getBoundingClientRect();
            dragging = true;
            moved = false;
            startX = cx;
            startY = cy;
            origLeft = rect.left;
            origTop = rect.top;
        };
        const onMove = (cx, cy) => {
            if (!dragging) return;
            const dx = cx - startX;
            const dy = cy - startY;
            if (!moved && Math.hypot(dx, dy) > 8) moved = true;
            if (moved) applyPos(origLeft + dx, origTop + dy, false);
        };
        const onEnd = () => {
            if (!dragging) return;
            dragging = false;
            if (moved) {
                const rect = bar.getBoundingClientRect();
                applyPos(rect.left, rect.top, true);
            } else {
                const collapsed = bar.classList.toggle('collapsed');
                handle.textContent = collapsed ? '🛠️' : '✖';
                const rect = bar.getBoundingClientRect();
                requestAnimationFrame(() => applyPos(rect.left, rect.top, false));
            }
        };

        handle.addEventListener('touchstart', (e) => {
            e.stopPropagation();
            e.preventDefault();
            const t = e.touches[0];
            onStart(t.clientX, t.clientY);
        }, { passive: false });
        handle.addEventListener('touchmove', (e) => {
            e.stopPropagation();
            e.preventDefault();
            const t = e.touches[0];
            onMove(t.clientX, t.clientY);
        }, { passive: false });
        handle.addEventListener('touchend', (e) => {
            e.stopPropagation();
            e.preventDefault();
            onEnd();
        }, { passive: false });

        handle.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            onStart(e.clientX, e.clientY);
        });
        window.addEventListener('mousemove', (e) => { if (dragging) onMove(e.clientX, e.clientY); });
        window.addEventListener('mouseup', () => { if (dragging) onEnd(); });
        window.addEventListener('resize', () => {
            const rect = bar.getBoundingClientRect();
            applyPos(rect.left, rect.top, false);
        });
    }

    _dispatchQuickVillagerTask(villagers, taskKind) {
        if (!villagers || villagers.length === 0) return;
        const cx = villagers.reduce((a, u) => a + u.x, 0) / villagers.length;
        const cz = villagers.reduce((a, u) => a + u.z, 0) / villagers.length;
        const ids = villagers.map(u => u.netId || u.id);
        const lf = this.game.localFaction;

        if (taskKind === 'build_nearest') {
            let best = null, bestD = Infinity;
            for (const b of this.game.buildings) {
                if (!b.alive || b.faction !== lf) continue;
                if (b.completed && b.hp >= b.maxHp) continue;
                const d = Math.hypot(b.x - cx, b.z - cz);
                if (d < bestD) { bestD = d; best = b; }
            }
            if (!best) {
                this.showNotification('Yakında yarım kalmış veya hasarlı bina yok.', 'info');
                return;
            }
            this.game.dispatchCommand({ type: 'build', unitIds: ids, buildingId: best.netId || best.id });
            this.game.vfx.spawnWaypoint(best.x, best.z, 0x38bdf8);
            this.showNotification(`🔨 ${villagers.length} köylü → ${best.def.name} inşaatına/onarımına gönderildi!`, 'success');
            return;
        }

        if (taskKind === 'food') {
            const farm = this.game.buildings
                .filter(b => b.alive && b.completed && b.faction === lf && b.def.isFarm)
                .sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz))[0];
            const node = this.game.findNearestResource(cx, cz, 'food', 120);
            if (farm && (!node || Math.hypot(farm.x - cx, farm.z - cz) <= Math.hypot(node.x - cx, node.z - cz) + 8)) {
                this.game.dispatchCommand({ type: 'farm', unitIds: ids, buildingId: farm.netId || farm.id });
                this.game.vfx.spawnWaypoint(farm.x, farm.z, 0xfacc15);
                this.showNotification(`🌾 ${villagers.length} köylü tarlaya gönderildi!`, 'success');
                return;
            }
            if (node) {
                const rIdx = this.game.world.resources.indexOf(node);
                this.game.dispatchCommand({ type: 'gather', unitIds: ids, resourceIdx: rIdx });
                this.game.vfx.spawnWaypoint(node.x, node.z, 0xfacc15);
                this.showNotification(`🌾 ${villagers.length} köylü → ${node.name}`, 'success');
                return;
            }
            this.showNotification('Yakında yiyecek kaynağı veya tarla bulunamadı.', 'warn');
            return;
        }

        const node = this.game.findNearestResource(cx, cz, taskKind, 140);
        if (!node) {
            const label = taskKind === 'wood' ? 'orman' : taskKind === 'gold' ? 'altın madeni' : 'taş ocağı';
            this.showNotification(`Yakında ${label} bulunamadı.`, 'warn');
            return;
        }
        const rIdx = this.game.world.resources.indexOf(node);
        this.game.dispatchCommand({ type: 'gather', unitIds: ids, resourceIdx: rIdx });
        this.game.vfx.spawnWaypoint(node.x, node.z, 0xfacc15);
        this.showNotification(`⚒️ ${villagers.length} köylü → ${node.name}`, 'success');
    }

    _updateScoreboardPanel(ranked) {
        const list = document.getElementById('mp-scoreboard-list');
        if (!list) return;
        const html = ranked.map((r, i) => {
            const fi = getFactionInfo(r.fid);
            const name = r.st?.playerName || fi.name;
            const teamTag = r.st?.team > 0 ? `<span style="color:#93c5fd;font-size:10px;">[T${r.st.team}]</span>` : '';
            const youTag = r.fid === this.game.localFaction ? ' <b style="color:#fde68a;">(Sen)</b>' : '';
            const status = r.alive ? '' : ' 💀';
            return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:3px 6px;border-radius:4px;background:${r.fid === this.game.localFaction ? 'rgba(234,179,8,0.18)' : 'rgba(15,23,42,0.65)'};opacity:${r.alive ? 1 : 0.5};">
                <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${i + 1}. ${fi.emoji} ${r.st?.civ?.flag || ''} ${name}${youTag} ${teamTag}${status}</span>
                <span style="font-weight:700;color:#fde68a;font-variant-numeric:tabular-nums;">${r.score}</span>
            </div>`;
        }).join('');
        if (this._topCache.sbHtml !== html) {
            this._topCache.sbHtml = html;
            list.innerHTML = html;
        }
    }

    appendChatMessage(sender, text, colorHex = '#fde68a') {
        const log = document.getElementById('mp-chat-log');
        if (!log) return;
        const row = document.createElement('div');
        row.style.marginBottom = '3px';
        const strong = document.createElement('b');
        strong.style.color = colorHex;
        strong.textContent = `${sender}: `;
        const body = document.createElement('span');
        body.textContent = text;
        row.appendChild(strong);
        row.appendChild(body);
        log.appendChild(row);
        while (log.children.length > 40) log.removeChild(log.firstChild);
        log.scrollTop = log.scrollHeight;
    }

    _formatCost(cost) {
        const parts = [];
        if (cost.wood) parts.push(`🪵${cost.wood}`);
        if (cost.food) parts.push(`🌾${cost.food}`);
        if (cost.gold) parts.push(`🪙${cost.gold}`);
        if (cost.stone) parts.push(`🪨${cost.stone}`);
        return parts.join(' ');
    }

    updateSelectionPanel(force = false, dt = 0.25) {
        if (!force) {
            this._selPanelTimer += dt;
            if (this._selPanelTimer < 0.2) return;
        }
        this._selPanelTimer = 0;

        const units = this.game.selectedUnits.filter(u => u.alive && !u.garrisoned);
        const building = this.game.selectedBuilding && this.game.selectedBuilding.alive ? this.game.selectedBuilding : null;
        const p = this.game.factions[this.game.localFaction];

        // Yapısal imza: SADECE seçili birim/bina, çağ, teknoloji, formasyon veya duruş değişince butonları yeniden kur!
        // Kaynak artışı veya üretim ilerlemesi artık menüyü SİLİP YENİDEN ÇİZMEZ (sıfır titreme, sıfır kayıp tıklama)!
        const transport = units.find(u => u.isTransport);
        const curStance = units.length > 0 ? (units[0].stance || 'aggressive') : '';
        const sig = `${units.map(u => u.id).join(',')}|${building ? building.id + ':' + building.completed + ':' + building.townBellActive + ':' + building.garrisonedUnits.length + ':' + building.storedRelics + ':' + p.advancingAge : 'none'}|age:${p.age}|techs:${p.techs.size}|form:${this.game.currentFormation}|st:${curStance}|tr:${transport ? transport.cargoUnits.length : 0}|vtab:${this.villagerTab}`;

        let nextPortrait = '', nextTitle = '', nextSubtitle = '', nextStats = '';
        if (units.length === 1) {
            const u = units[0];
            nextPortrait = u.def.icon;
            nextTitle = u.def.name;
            nextSubtitle = `Can: ${Math.ceil(u.hp)}/${u.maxHp} • ${this._translateState(u.state)}`;
            nextStats =
                `<span>⚔️ ${Math.round(u.def.damage * AGES[p.age].damageBonus)}</span>` +
                `<span>🛡️ ${u.def.armor + (p.techs.has('scale_armor') && u.type !== 'villager' ? 2 : 0)}</span>` +
                `<span>📏 ${u.def.range}</span>` +
                (u.carryAmount > 0 ? `<span>🎒 ${Math.round(u.carryAmount)}</span>` : '') +
                (u.carryingRelic ? `<span>🏆 Kalıntı Taşıyor</span>` : '');
        } else if (units.length > 1) {
            nextPortrait = '⚔️';
            nextTitle = `${units.length} Birim Seçili`;
            const counts = {};
            for (const u of units) counts[u.def.name] = (counts[u.def.name] || 0) + 1;
            nextSubtitle = Object.entries(counts).map(([k, v]) => `${v}x ${k}`).join(' • ');
            nextStats = `<span>🧭 Formasyon: ${FORMATIONS[this.game.currentFormation].name}</span>`;
        } else if (building) {
            nextPortrait = building.def.icon;
            nextTitle = building.def.name;
            nextSubtitle = building.completed
                ? `Can: ${Math.ceil(building.hp)}/${building.maxHp} • ${AGES[building.ageIndex].name}`
                : `İnşa: %${Math.floor(building.buildProgress)} (Can: ${Math.ceil(building.hp)}/${building.maxHp})`;
            const extra = [];
            if (building.def.canGarrison) extra.push(`🔔 Sığınak: ${building.garrisonedUnits.length}/${building.def.maxGarrison}`);
            if (building.def.acceptsRelic) extra.push(`🏆 Kalıntı: ${building.storedRelics} (+${building.storedRelics * 3}🪙/sn)`);
            if (building.def.isFarm) extra.push(`🌾 Kalan Ekin: ${Math.ceil(building.farmFood)}`);
            if (building.def.trains && building.def.trains.length > 0 && building.rallyPoint) {
                const tgtLabel = building.rallyTarget?.name || (building.def.isDock ? `Deniz (${Math.round(building.rallyPoint.x)}, ${Math.round(building.rallyPoint.z)})` : `(${Math.round(building.rallyPoint.x)}, ${Math.round(building.rallyPoint.z)})`);
                extra.push(`🚩 Çıkış: ${tgtLabel}`);
            }
            nextStats = `<span>${extra.length ? extra.join(' • ') : building.def.desc}</span>`;
        } else {
            nextPortrait = p.civ.flag;
            nextTitle = p.civ.name;
            nextSubtitle = `${p.civ.archStyle}`;
            nextStats = `<span>⚔️ Özel Birim: ${p.civ.uniqueUnitName} • ${p.civ.bonuses[0]}</span>`;
        }

        if (nextPortrait !== this._lastPortrait) { this._lastPortrait = nextPortrait; this.elPortrait.textContent = nextPortrait; }
        if (nextTitle !== this._lastTitle) { this._lastTitle = nextTitle; this.elTitle.textContent = nextTitle; }
        if (nextSubtitle !== this._lastSubtitle) { this._lastSubtitle = nextSubtitle; this.elSubtitle.textContent = nextSubtitle; }
        if (nextStats !== this._lastStatsHtml) { this._lastStatsHtml = nextStats; this.elStats.innerHTML = nextStats; }

        // Üretim kuyruğunu innerHTML yıkmadan yerinde güncelle (tıklamayı ve animasyonu hiç bozmaz!)
        if (building && building.queue.length > 0) {
            const cur = building.queue[0];
            const pct = Math.min(100, Math.max(0, ((cur.duration - cur.remaining) / cur.duration) * 100));
            if (!this._queueLabelEl || !this._queueFillEl) {
                this.elQueue.innerHTML = '<div class="queue-label"></div><div class="queue-bar"><div class="queue-fill"></div></div>';
                this._queueLabelEl = this.elQueue.querySelector('.queue-label');
                this._queueFillEl = this.elQueue.querySelector('.queue-fill');
            }
            this.elQueue.style.display = 'block';
            const qTxt = `${cur.kind === 'tech' ? 'Araştırılıyor' : 'Üretiliyor'}: ${cur.name} (${building.queue.length}) — %${Math.floor(pct)} [İptal]`;
            if (this._queueLabelEl.textContent !== qTxt) this._queueLabelEl.textContent = qTxt;
            this._queueFillEl.style.width = `${pct.toFixed(1)}%`;
        } else if (this.elQueue.style.display !== 'none') {
            this.elQueue.style.display = 'none';
        }

        // Yapısal değişiklik yoksa mevcut butonların sadece kaynak yeterliliğini (soluk/parlak) yerinde güncelle!
        if (!force && sig === this._hudSignature) {
            for (let i = 0; i < this._actionAffordChecks.length; i++) {
                this._actionAffordChecks[i]();
            }
            return;
        }

        const prevScroll = this.elActions.scrollTop;
        this._hudSignature = sig;
        this._actionAffordChecks = [];
        this.elActions.innerHTML = '';

        // 1. Köylü seçiliyse -> Belirgin Görev Sekmeleri + Hızlı İşçi Eylemleri + 17 Bina İnşa Menüsü
        const hasVillager = units.some(u => u.type === 'villager');
        if (hasVillager) {
            const selectedVils = units.filter(u => u.type === 'villager');
            if (this.elActionTabs) {
                this.elActionTabs.style.display = 'flex';
                this.elActionTabs.innerHTML = '';
                for (const tab of VILLAGER_TABS) {
                    const tb = document.createElement('button');
                    tb.type = 'button';
                    tb.className = `act-tab-btn ${this.villagerTab === tab.id ? 'active' : ''}`;
                    tb.textContent = tab.label;
                    tb.addEventListener('click', () => {
                        this.villagerTab = tab.id;
                        this.updateSelectionPanel(true);
                    });
                    this.elActionTabs.appendChild(tb);
                }
            }

            if (this.villagerTab === 'tasks') {
                const quickTasks = [
                    { id: 'wood',          head: '🌲 Odun Kes',     sub: 'En yakın orman' },
                    { id: 'food',          head: '🌾 Yiyecek',      sub: 'Tarla / Geyik / Çalı' },
                    { id: 'gold',          head: '🪙 Altın Kaz',    sub: 'En yakın maden' },
                    { id: 'stone',         head: '🪨 Taş Kaz',      sub: 'En yakın taş' },
                    { id: 'build_nearest', head: '🔨 İnşa / Onar',  sub: 'Yarım / hasarlı bina' }
                ];
                for (const qt of quickTasks) {
                    const qBtn = document.createElement('button');
                    qBtn.className = 'cmd-btn worker-task-btn';
                    qBtn.innerHTML = `<div class="cmd-head">${qt.head}</div><div class="cmd-cost">${qt.sub}</div>`;
                    qBtn.addEventListener('click', () => this._dispatchQuickVillagerTask(selectedVils, qt.id));
                    this.elActions.appendChild(qBtn);
                }
            }

            const activeTabDef = VILLAGER_TABS.find(t => t.id === this.villagerTab) || VILLAGER_TABS[0];
            for (const bKey of activeTabDef.buildings) {
                const def = BUILDING_DEFS[bKey];
                const cost = getCivBuildingCost(p.civId, bKey);
                const locked = p.age < def.age;
                const affordable = hasResources(p.resources, cost);
                const btn = document.createElement('button');
                btn.className = `cmd-btn ${locked ? 'locked' : !affordable ? 'insufficient' : ''}`;
                btn.title = `${def.name}: ${def.desc}`;
                btn.innerHTML = `<div class="cmd-head">${def.icon} ${def.name}</div><div class="cmd-cost">${locked ? `🔒 ${AGES[def.age].name}` : this._formatCost(cost)}</div>`;
                btn.addEventListener('click', () => this.game.controls.startBuildPlacement(bKey));
                if (!locked) {
                    this._actionAffordChecks.push(() => btn.classList.toggle('insufficient', !hasResources(p.resources, cost)));
                }
                this.elActions.appendChild(btn);
            }
            this.elActions.scrollTop = prevScroll;
            return;
        }
        if (this.elActionTabs) {
            this.elActionTabs.style.display = 'none';
        }

        // 2. Askeri / Donanma birimleri seçiliyse -> Çıkarma, Formasyon, Savaş Duruşu ve Dur
        if (units.length > 0) {
            if (transport) {
                const unBtn = document.createElement('button');
                unBtn.className = 'cmd-btn age-btn';
                unBtn.innerHTML = `<div class="cmd-head">⛴️ Kıyıya Çıkarma Yap</div><div class="cmd-cost">Yüklü: ${transport.cargoUnits.length}/${transport.def.carryUnitsMax}</div>`;
                unBtn.addEventListener('click', () => {
                    this.game.dispatchCommand({ type: 'unloadTransport', unitId: transport.netId || transport.id });
                    this.updateSelectionPanel(true);
                });
                this.elActions.appendChild(unBtn);
            }

            for (const fKey of ['line', 'box', 'wedge']) {
                const f = FORMATIONS[fKey];
                const btn = document.createElement('button');
                btn.className = `cmd-btn ${this.game.currentFormation === fKey ? 'active' : ''}`;
                btn.innerHTML = `<div class="cmd-head">${f.icon} ${f.name}</div><div class="cmd-cost">Formasyon</div>`;
                btn.addEventListener('click', () => this.game.setFormation(fKey));
                this.elActions.appendChild(btn);
            }

            for (const [stId, stLabel] of [['aggressive', '⚔️ Saldırgan'], ['defensive', '🛡️ Savunma'], ['stand', '⚓ Sabit']]) {
                const sBtn = document.createElement('button');
                sBtn.className = `cmd-btn ${curStance === stId ? 'active' : ''}`;
                sBtn.innerHTML = `<div class="cmd-head">${stLabel}</div><div class="cmd-cost">Duruş</div>`;
                sBtn.addEventListener('click', () => {
                    this.game.dispatchCommand({ type: 'setStance', unitIds: units.map(u => u.netId || u.id), stance: stId });
                    for (const u of units) u.stance = stId;
                    this.updateSelectionPanel(true);
                });
                this.elActions.appendChild(sBtn);
            }

            const amBtn = document.createElement('button');
            amBtn.className = 'cmd-btn tech-btn';
            amBtn.innerHTML = `<div class="cmd-head">⚔️ Saldırarak İlerle</div><div class="cmd-cost">Kısayol: F</div>`;
            amBtn.addEventListener('click', () => this.game.controls.startAttackMoveMode());
            this.elActions.appendChild(amBtn);

            const stopBtn = document.createElement('button');
            stopBtn.className = 'cmd-btn';
            stopBtn.innerHTML = `<div class="cmd-head">✋ Dur</div><div class="cmd-cost">Komutu İptal</div>`;
            stopBtn.addEventListener('click', () => {
                this.game.dispatchCommand({ type: 'stopUnits', unitIds: units.map(u => u.netId || u.id) });
            });
            this.elActions.appendChild(stopBtn);
            this.elActions.scrollTop = prevScroll;
            return;
        }

        // 3. Bina seçiliyse -> Birim Yetiştirme + Çıkış/Toplanma Noktası + Teknoloji + Pazar + Şehir Çanı + Çağ Atlama + Yık
        if (building) {
            if (building.completed) {
                const trainList = building.getTrainList ? building.getTrainList() : building.def.trains;
                for (const uKey of trainList) {
                    const uDef = UNIT_DEFS[uKey];
                    const cost = getCivUnitCost(p.civId, uKey);
                    const locked = p.age < uDef.age;
                    const affordable = hasResources(p.resources, cost);
                    const btn = document.createElement('button');
                    btn.className = `cmd-btn ${locked ? 'locked' : !affordable ? 'insufficient' : ''}`;
                    btn.title = `${uDef.name}: ${uDef.desc}`;
                    btn.innerHTML = `<div class="cmd-head">${uDef.icon} ${uDef.name}</div><div class="cmd-cost">${locked ? `🔒 ${AGES[uDef.age].name}` : this._formatCost(cost)}</div>`;
                    btn.addEventListener('click', () => {
                        const res = this.game.dispatchCommand({ type: 'queueUnit', buildingId: building.netId || building.id, unitType: uKey });
                        if (res && res.ok === false) this.showNotification(res.reason, 'warn');
                    });
                    if (!locked) {
                        this._actionAffordChecks.push(() => btn.classList.toggle('insufficient', !hasResources(p.resources, cost)));
                    }
                    this.elActions.appendChild(btn);
                }

                // TÜM üretim binaları (Tersane, Şehir Merkezi, Kışla, Ahır, Kale vb.) için Çıkış / Toplanma Noktası Butonu!
                if (trainList && trainList.length > 0) {
                    const rallyBtn = document.createElement('button');
                    rallyBtn.className = 'cmd-btn tech-btn';
                    rallyBtn.title = building.def.isDock
                        ? 'Üretilen gemilerin denizde çıkacağı/toplanacağı noktayı seç (veya sağ tıkla)'
                        : 'Üretilen birliklerin toplanacağı noktayı veya kaynağı seç (veya sağ tıkla)';
                    rallyBtn.innerHTML = `<div class="cmd-head">${building.def.isDock ? '⚓ Gemi Çıkış Noktası' : '🚩 Toplanma Noktası'}</div><div class="cmd-cost">Sağ Tık / Dokun</div>`;
                    rallyBtn.addEventListener('click', () => this.game.controls.startRallyPointMode(building));
                    this.elActions.appendChild(rallyBtn);
                }

                // Teknolojiler (Demirci / Oduncu / Şehir Merkezi)
                if (building.def.techs) {
                    for (const tKey of building.def.techs) {
                        const tech = TECH_DEFS[tKey];
                        if (p.techs.has(tKey)) continue;
                        const cost = getCivTechCost(p.civId, tKey);
                        const locked = p.age < tech.age;
                        const affordable = hasResources(p.resources, cost);
                        const btn = document.createElement('button');
                        btn.className = `cmd-btn tech-btn ${locked ? 'locked' : !affordable ? 'insufficient' : ''}`;
                        btn.title = `${tech.name}: ${tech.desc}`;
                        btn.innerHTML = `<div class="cmd-head">${tech.icon} ${tech.name}</div><div class="cmd-cost">${locked ? `🔒 ${AGES[tech.age].name}` : this._formatCost(cost)}</div>`;
                        btn.addEventListener('click', () => {
                            const res = this.game.dispatchCommand({ type: 'queueTech', buildingId: building.netId || building.id, techId: tKey });
                            if (res && res.ok === false) this.showNotification(res.reason, 'warn');
                            else if (!this.game.isNetClient()) this.showNotification(`🔬 ${tech.name} araştırması başladı!`, 'info');
                            this.updateSelectionPanel(true);
                        });
                        if (!locked) {
                            this._actionAffordChecks.push(() => btn.classList.toggle('insufficient', !hasResources(p.resources, cost)));
                        }
                        this.elActions.appendChild(btn);
                    }
                }

                // Pazar Ticareti (Alım / Satım)
                if (building.def.isMarket) {
                    for (const tr of MARKET_TRADES) {
                        const ok = hasResources(p.resources, tr.give);
                        const btn = document.createElement('button');
                        btn.className = `cmd-btn ${!ok ? 'insufficient' : ''}`;
                        btn.innerHTML = `<div class="cmd-head">⚖️ Takas</div><div class="cmd-cost">${tr.label}</div>`;
                        btn.addEventListener('click', () => {
                            const res = this.game.dispatchCommand({ type: 'marketTrade', buildingId: building.netId || building.id, tradeId: tr.id });
                            if (res && res.ok === false) this.showNotification(res.reason, 'warn');
                            else if (!this.game.isNetClient()) this.showNotification(`⚖️ Ticaret tamamlandı: ${tr.label}`, 'success');
                        });
                        this._actionAffordChecks.push(() => btn.classList.toggle('insufficient', !hasResources(p.resources, tr.give)));
                        this.elActions.appendChild(btn);
                    }
                }

                // Şehir Çanı (Sığınma)
                if (building.def.canGarrison) {
                    const bellBtn = document.createElement('button');
                    bellBtn.className = `cmd-btn ${building.townBellActive ? 'active' : ''}`;
                    bellBtn.innerHTML = `<div class="cmd-head">🔔 ${building.townBellActive ? 'Köylüleri Çıkar' : 'Şehir Çanı'}</div><div class="cmd-cost">Sığınak (${building.garrisonedUnits.length})</div>`;
                    bellBtn.addEventListener('click', () => {
                        this.game.dispatchCommand({ type: 'townBell', buildingId: building.netId || building.id });
                        this.updateSelectionPanel(true);
                    });
                    this.elActions.appendChild(bellBtn);
                }

                // Çağ Atlama
                if (building.def.canAdvanceAge && p.age < AGES.length - 1) {
                    const nextAge = AGES[p.age + 1];
                    const affordable = hasResources(p.resources, nextAge.cost);
                    const btn = document.createElement('button');
                    btn.className = `cmd-btn age-btn ${!affordable || p.advancingAge ? 'insufficient' : ''}`;
                    btn.innerHTML = `<div class="cmd-head">⬆️ ${nextAge.name}</div><div class="cmd-cost">${p.advancingAge ? 'Araştırılıyor...' : this._formatCost(nextAge.cost)}</div>`;
                    btn.addEventListener('click', () => {
                        const res = this.game.dispatchCommand({ type: 'queueAge', buildingId: building.netId || building.id });
                        if (res && res.ok === false) this.showNotification(res.reason, 'warn');
                        else if (!this.game.isNetClient()) this.showNotification(`${nextAge.name} geçişi başladı!`, 'success');
                        this.updateSelectionPanel(true);
                    });
                    this._actionAffordChecks.push(() => btn.classList.toggle('insufficient', !hasResources(p.resources, nextAge.cost) || p.advancingAge));
                    this.elActions.appendChild(btn);
                }
            }

            // Binayı Yık (%50 kaynak iadesi — istenmeyen/yanlış binaları temizlemek için)
            if (building.type !== 'towncenter') {
                const delBtn = document.createElement('button');
                delBtn.className = 'cmd-btn';
                delBtn.innerHTML = `<div class="cmd-head">🗑️ Binayı Yık</div><div class="cmd-cost">%50 İade</div>`;
                delBtn.addEventListener('click', () => this.game.dispatchCommand({ type: 'demolish', buildingId: building.netId || building.id }));
                this.elActions.appendChild(delBtn);
            }
            this.elActions.scrollTop = prevScroll;
        }
    }

    _translateState(st) {
        return {
            idle: 'Bekliyor', move: 'Yürüyor', attackMove: 'Saldırarak İlerliyor', gather: 'Kaynak Topluyor',
            farm: 'Tarla Biçiyor', returnResource: 'Depoya Taşıyor',
            build: 'İnşa Ediyor', attack: 'Savaşıyor', heal: 'İyileştiriyor',
            convert: 'Dönüştürüyor (Wololo!)', fetchRelic: 'Kalıntı Alıyor', deliverRelic: 'Kalıntı Taşıyor',
            board: 'Gemiye Biniyor'
        }[st] || st;
    }

    updateMinimap(dt) {
        this._minimapTimer += dt;
        if (this._minimapTimer < 0.16) return;
        this._minimapTimer = 0;

        const ctx = this.minimapCtx;
        const w = this.minimapCanvas.width;
        const h = this.minimapCanvas.height;
        ctx.drawImage(this.terrainBaseCanvas, 0, 0);

        const toPx = (wx, wz) => ({
            x: ((wx + HALF_MAP) / MAP_SIZE) * w,
            y: ((wz + HALF_MAP) / MAP_SIZE) * h
        });

        for (const r of this.game.world.resources) {
            if (!r.alive || this.game.world.getFogState(r.x, r.z) === 0) continue;
            const p = toPx(r.x, r.z);
            ctx.fillStyle = r.resourceType === 'wood' ? '#14532d' : r.resourceType === 'gold' ? '#facc15' : r.resourceType === 'stone' ? '#cbd5e1' : '#f43f5e';
            ctx.fillRect(p.x - 1, p.y - 1, 2.5, 2.5);
        }

        // Kutsal Kalıntılar (altın elmas noktalar)
        for (const rl of this.game.world.relics) {
            if (!rl.alive || this.game.world.getFogState(rl.x, rl.z) === 0) continue;
            const p = toPx(rl.x, rl.z);
            ctx.fillStyle = '#fde047';
            ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
        }

        const lf = this.game.localFaction;
        for (const b of this.game.buildings) {
            if (!b.alive) continue;
            if (!this.game.isAlly(lf, b.faction) && this.game.world.getFogState(b.x, b.z) === 0) continue;
            const p = toPx(b.x, b.z);
            ctx.fillStyle = getFactionInfo(b.faction).hex || '#ef4444';
            ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
            ctx.strokeStyle = b.faction === lf ? '#ffffff' : 'rgba(255,255,255,0.6)';
            ctx.lineWidth = 0.7;
            ctx.strokeRect(p.x - 3, p.y - 3, 6, 6);
        }

        for (const u of this.game.units) {
            if (!u.alive || u.garrisoned) continue;
            if (!this.game.isAlly(lf, u.faction) && this.game.world.getFogState(u.x, u.z) < 2) continue;
            const p = toPx(u.x, u.z);
            const fi = getFactionInfo(u.faction);
            ctx.fillStyle = fi.hex || '#fca5a5';
            ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
        }

        ctx.drawImage(this.game.world.fogCanvas, 0, 0, GRID_SIZE, GRID_SIZE, 0, 0, w, h);

        // Saldırı Alarm Halkaları (Minimap Pings)
        for (const ping of this.game.attackPings) {
            const p = toPx(ping.x, ping.z);
            const pulse = 1 - ((ping.life * 2) % 1);
            ctx.strokeStyle = `rgba(239, 68, 68, ${Math.min(1, ping.life)})`;
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 4 + pulse * 14, 0, Math.PI * 2);
            ctx.stroke();
        }

        const camP = toPx(this.game.controls.target.x, this.game.controls.target.z);
        const boxW = Math.max(14, (this.game.controls.distance / MAP_SIZE) * w * 1.15);
        const boxH = boxW * 0.72;
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(camP.x - boxW / 2, camP.y - boxH / 2, boxW, boxH);
    }
}
