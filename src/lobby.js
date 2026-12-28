// ============================================================================
// lobby.js — Görsel 50-Harita Galerisi, Tam Harita Resmi Atlası, 3B Gezinti & Lobi
// ============================================================================

import { CIVILIZATIONS, MAP_SIZE, HALF_MAP, MAP_SIZE_PRESETS, DEFAULT_MAP_SIZE_ID, setMapSizePreset } from './config.js';
import { getAllMaps, MAP_CATEGORIES, DEFAULT_MAP_ID, getMapById, getMapBridges } from './maps.js';
import { renderTopographicMapCanvas, getMapThumbDataUrl } from './mapPreview.js';
import { initMultiplayerLobby } from './mpLobby.js';

const BIOME_TR = {
    temperate: 'Ilıman Ova',
    steppe: 'Bozkır',
    highland: 'Yayla / Dağ',
    autumn: 'Sonbahar',
    mediterranean: 'Akdeniz',
    winter: 'Kış / Kar',
    desert: 'Çöl',
    taiga: 'Tayga',
    moor: 'Sisli Fundalık',
    volcanic: 'Volkanik',
    canyon: 'Kızıl Kanyon'
};

function isFullscreenActive() {
    if (window.KroniklerAndroid && typeof window.KroniklerAndroid.isFullscreen === 'function') {
        try { return !!window.KroniklerAndroid.isFullscreen(); } catch (_) {}
    }
    return !!(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
    );
}

async function toggleFullscreen() {
    if (window.KroniklerAndroid && typeof window.KroniklerAndroid.toggleFullscreen === 'function') {
        try {
            window.KroniklerAndroid.toggleFullscreen();
        } catch (err) {
            console.warn('Android tam ekran geçişi hatası:', err);
        }
        syncFullscreenButtons();
        setTimeout(() => {
            syncFullscreenButtons();
            window.dispatchEvent(new Event('resize'));
        }, 120);
        return;
    }
    const docEl = document.documentElement;
    try {
        if (!isFullscreenActive()) {
            const req = docEl.requestFullscreen ||
                docEl.webkitRequestFullscreen ||
                docEl.mozRequestFullScreen ||
                docEl.msRequestFullscreen;
            if (req) {
                await req.call(docEl, { navigationUI: 'hide' }).catch(() => req.call(docEl));
            }
        } else {
            const exit = document.exitFullscreen ||
                document.webkitExitFullscreen ||
                document.mozCancelFullScreen ||
                document.msExitFullscreen;
            if (exit) await exit.call(document);
        }
    } catch (err) {
        console.warn('Tam ekran geçişi engellendi:', err);
    }
    syncFullscreenButtons();
    setTimeout(() => window.dispatchEvent(new Event('resize')), 80);
}

function syncFullscreenButtons() {
    const active = isFullscreenActive();
    const hudBtn = document.getElementById('btn-fullscreen');
    const lobbyBtn = document.getElementById('btn-lobby-fullscreen');
    const lobbyTopBtn = document.getElementById('btn-lobby-top-fullscreen');
    const menuBtn = document.getElementById('btn-menu-fullscreen');
    const touchBtn = document.getElementById('btn-touch-fs');

    if (hudBtn) {
        hudBtn.textContent = active ? '🗗 Çık' : '⛶ Tam Ekran';
        hudBtn.classList.toggle('active-mode', active);
    }
    if (lobbyBtn) {
        lobbyBtn.textContent = active ? '🗗 Tam Ekrandan Çık' : '⛶ Tam Ekran';
        lobbyBtn.classList.toggle('active-mode', active);
    }
    if (lobbyTopBtn) {
        lobbyTopBtn.textContent = active ? '🗗 Tam Ekrandan Çık' : '⛶ Tam Ekran';
        lobbyTopBtn.classList.toggle('active-mode', active);
    }
    if (menuBtn) {
        menuBtn.textContent = active ? '🗗 Tam Ekrandan Çık' : '⛶ Tam Ekran';
        menuBtn.classList.toggle('active-mode', active);
    }
    if (touchBtn) {
        touchBtn.textContent = active ? '🗗' : '⛶';
        touchBtn.classList.toggle('active-mode', active);
    }
}

function setupFullscreenControls() {
    ['btn-fullscreen', 'btn-lobby-fullscreen', 'btn-lobby-top-fullscreen', 'btn-menu-fullscreen', 'btn-touch-fs'].forEach((id) => {
        const el = document.getElementById(id);
        if (el && !el.dataset.fsBound) {
            el.dataset.fsBound = '1';
            el.addEventListener('click', (e) => {
                e.preventDefault();
                toggleFullscreen();
            });
        }
    });

    ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach((evt) => {
        document.addEventListener(evt, () => {
            syncFullscreenButtons();
            window.dispatchEvent(new Event('resize'));
            setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
        });
    });

    window.addEventListener('keydown', (e) => {
        if (e.altKey && e.key === 'Enter') {
            e.preventDefault();
            toggleFullscreen();
        }
    });

    // Android APK sistem geri tuşu (hardware/gesture back) entegrasyonu
    window.__kroniklerHandleBack = () => {
        const isVisible = (id) => {
            const el = document.getElementById(id);
            return !!(el && window.getComputedStyle(el).display !== 'none');
        };
        if (isVisible('mp-modal')) {
            document.getElementById('btn-mp-close')?.click();
            return true;
        }
        if (isVisible('map-editor-overlay')) {
            document.getElementById('ed-btn-close')?.click();
            return true;
        }
        if (isVisible('map-explorer-overlay')) {
            document.getElementById('btn-exp-close')?.click();
            return true;
        }
        if (isVisible('map-image-modal')) {
            document.getElementById('btn-atlas-close')?.click();
            return true;
        }
        if (isVisible('menu-modal')) {
            document.getElementById('btn-menu-cancel')?.click();
            return true;
        }
        if (isVisible('end-modal')) {
            document.getElementById('btn-restart')?.click();
            return true;
        }
        if (!isVisible('civ-lobby')) {
            document.getElementById('btn-main-menu')?.click();
            return true;
        }
        return false;
    };

    syncFullscreenButtons();
}

function renderLobbyMapPreview(map) {
    const canvas = document.getElementById('lobby-map-canvas');
    const titleEl = document.getElementById('lobby-map-title');
    const descEl = document.getElementById('lobby-map-desc');
    const badgesEl = document.getElementById('lobby-map-badges');
    if (!map) return;

    if (titleEl) titleEl.textContent = `#${map.index} ${map.icon} ${map.name}`;
    if (descEl) descEl.textContent = map.tagline;

    const bridges = getMapBridges(map);
    if (badgesEl) {
        const sizeObj = Object.values(MAP_SIZE_PRESETS).find(p => p.size === MAP_SIZE) || MAP_SIZE_PRESETS.medium;
        const tags = [
            `📐 ${sizeObj.name} (${sizeObj.size}×${sizeObj.size})`,
            `🌍 ${BIOME_TR[map.biome] || map.biome}`,
            bridges.length > 0 ? `🌉 ${bridges.length} Köprü` : (map.waterMode === 'none' ? '⚔️ Kara' : '⛵ Deniz / Göl'),
            map.centralGold ? '🪙 Merkez Altın' : `🪙 x${(map.goldMult || 1).toFixed(1)}`
        ];
        if ((map.fishMult || 0) >= 1.2) tags.push('🐟 Bol Balık');
        if ((map.stoneMult || 1) >= 1.4) tags.push('🪨 Bol Taş');
        badgesEl.innerHTML = tags.map(t => `<span class="map-mini-badge">${t}</span>`).join('');
    }

    if (canvas) {
        renderTopographicMapCanvas(canvas, map, {
            showGroves: true,
            showRoads: true,
            showBases: true,
            showGold: true,
            showLabels: false,
            hillshade: true
        });
    }
}

function initLobby() {
    setupFullscreenControls();

    const lobby = document.getElementById('civ-lobby');
    const playerGrid = document.getElementById('player-civ-grid');
    const playerCountSelect = document.getElementById('player-count-select');
    const enemySelect = document.getElementById('enemy-civ-select');
    const maxPopSelect = document.getElementById('max-pop-select');
    const townModeSelect = document.getElementById('town-mode-select');
    const resModeSelect = document.getElementById('res-mode-select');
    const diffSelect = document.getElementById('diff-select');
    const treatySelect = document.getElementById('treaty-select');
    const previewEl = document.getElementById('lobby-match-preview');
    const startBtn = document.getElementById('btn-start-match');
    const overlay = document.getElementById('loading-overlay');
    const bar = document.getElementById('loading-bar-fill');
    const status = document.getElementById('loading-status');

    const mapCatTabs = document.getElementById('map-cat-tabs');
    const mapGrid = document.getElementById('map-grid');
    const mapSearch = document.getElementById('map-search-input');
    const mapSizeSelect = document.getElementById('map-size-select');
    const atlasSizeSelect = document.getElementById('atlas-size-select');
    const expSizeSelect = document.getElementById('exp-size-select');
    const randomMapBtn = document.getElementById('btn-random-map');
    const lobbyMapCanvas = document.getElementById('lobby-map-canvas');
    const openAtlasBtn = document.getElementById('btn-open-atlas');
    const openExplorerBtn = document.getElementById('btn-open-explorer');

    // Tam Harita Resmi (2B Atlas) modal öğeleri
    const atlasModal = document.getElementById('map-image-modal');
    const atlasCanvas = document.getElementById('atlas-canvas');
    const atlasTitle = document.getElementById('atlas-title');
    const atlasSubtitle = document.getElementById('atlas-subtitle');

    // Canlı 3B Harita Gezinti öğeleri
    const explorerOverlay = document.getElementById('map-explorer-overlay');
    const explorerWrap = document.getElementById('explorer-canvas-wrap');
    const explorerTitle = document.getElementById('explorer-title');

    let chosenPlayer = 'ottomans';
    let chosenMapId = DEFAULT_MAP_ID;
    let chosenMapSize = DEFAULT_MAP_SIZE_ID;
    let activeMapCat = 'all';
    setMapSizePreset(chosenMapSize);
    let gameModulePromise = null;
    let explorerModulePromise = null;
    let editorInstance = null;
    let explorerInstance = null;
    let isLaunching = false;
    let thumbObserver = null;

    const customActionsEl = document.getElementById('custom-map-actions');

    // Özel Harita Editörünü yalnızca kullanıcı "🛠️ Harita Oluştur" veya "✏️ Düzenle" tıklayınca yükle (anlık lobi açılışı!)
    async function ensureEditor() {
        if (editorInstance) return editorInstance;
        const { CustomMapEditor } = await import('./mapEditor.js?v=hd6_turbo');
        editorInstance = new CustomMapEditor({
            onSaved: (savedMap) => {
                chosenMapId = savedMap.id;
                chosenMapSize = savedMap.mapSize || chosenMapSize;
                applyMapSize(chosenMapSize, false);
                renderMapGrid();
                selectMap(savedMap.id, true);
            },
            onExplore3D: (savedMap) => {
                editorInstance.close();
                chosenMapId = savedMap.id;
                chosenMapSize = savedMap.mapSize || chosenMapSize;
                applyMapSize(chosenMapSize, false);
                openExplorer(null);
            },
            onPlay: (savedMap) => {
                editorInstance.close();
                chosenMapId = savedMap.id;
                chosenMapSize = savedMap.mapSize || chosenMapSize;
                setMapSizePreset(chosenMapSize);
                launchCurrentSelection();
            }
        });
        return editorInstance;
    }

    // Kayıtlı özel harita varsa arka planda sessizce yükle (yoksa ekstra ağ isteği atmaz!)
    try {
        if (localStorage.getItem('kronikler_rts_custom_maps_v1')) {
            import('./customMaps.js?v=hd6_turbo').then(({ loadSavedCustomMaps }) => {
                loadSavedCustomMaps();
                renderMapGrid();
            }).catch(() => {});
        }
    } catch (_) {}

    function preloadGameEngine() {
        if (!gameModulePromise) {
            gameModulePromise = import('./game.js?v=hd9_smooth').catch((err) => {
                gameModulePromise = null;
                throw err;
            });
        }
        return gameModulePromise;
    }

    function preloadExplorerModule() {
        if (!explorerModulePromise) {
            explorerModulePromise = import('./mapExplorer.js?v=hd9_smooth').catch((err) => {
                explorerModulePromise = null;
                throw err;
            });
        }
        return explorerModulePromise;
    }

    function getLobbySettings() {
        return {
            mapId: chosenMapId,
            mapSize: chosenMapSize,
            playerCount: Math.max(2, Math.min(8, Number(playerCountSelect?.value || 2))),
            maxPop: Number(maxPopSelect?.value || 200),
            townMode: townModeSelect?.value || 'town',
            resourceMode: resModeSelect?.value || 'standard',
            difficulty: diffSelect?.value || 'normal',
            treatyMinutes: treatySelect ? Number(treatySelect.value) : 5
        };
    }

    function applyMapSize(sizeId, reloadExplorer = true) {
        const preset = setMapSizePreset(sizeId);
        chosenMapSize = preset.id;
        [mapSizeSelect, atlasSizeSelect, expSizeSelect].forEach((sel) => {
            if (sel && sel.value !== chosenMapSize) sel.value = chosenMapSize;
        });
        const full = getMapById(chosenMapId);
        renderMapGrid();
        renderLobbyMapPreview(full);
        refreshLobbyPreview();
        if (atlasModal && atlasModal.style.display === 'flex') {
            renderAtlasModal(full);
        }
        if (reloadExplorer && explorerInstance && explorerOverlay?.style.display === 'block') {
            explorerInstance.loadMap(chosenMapId);
        }
    }

    function selectMap(mapId, scrollIntoView = false) {
        const full = getMapById(mapId);
        chosenMapId = full.id;
        if (full.isCustom && full.mapSize && full.mapSize !== chosenMapSize) {
            setMapSizePreset(full.mapSize);
            chosenMapSize = full.mapSize;
            [mapSizeSelect, atlasSizeSelect, expSizeSelect].forEach((sel) => {
                if (sel) sel.value = chosenMapSize;
            });
        }
        if (customActionsEl) {
            customActionsEl.style.display = full.isCustom ? 'flex' : 'none';
        }
        if (mapGrid) {
            mapGrid.querySelectorAll('.map-chip').forEach(c => c.classList.toggle('selected', c.dataset.mapId === chosenMapId));
            if (scrollIntoView) {
                const el = mapGrid.querySelector(`.map-chip[data-map-id="${chosenMapId}"]`);
                if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        }
        renderLobbyMapPreview(full);
        refreshLobbyPreview();
        if (atlasModal && atlasModal.style.display === 'flex') {
            renderAtlasModal(full);
        }
    }

    function stepChosenMap(delta) {
        const all = getAllMaps();
        const idx = all.findIndex(m => m.id === chosenMapId);
        const next = all[(idx + delta + all.length) % all.length];
        selectMap(next.id, true);
    }

    function renderAtlasModal(map) {
        if (!atlasModal || !atlasCanvas || !map) return;
        const bridges = getMapBridges(map);
        const preset = MAP_SIZE_PRESETS[chosenMapSize] || MAP_SIZE_PRESETS.medium;
        const baseDist = Math.round(preset.baseCoord * 2 * Math.SQRT2);
        if (atlasTitle) atlasTitle.textContent = `#${map.index}/50 • ${map.icon} ${map.name} [${preset.label}]`;
        if (atlasSubtitle) {
            atlasSubtitle.textContent = `${map.tagline} (${BIOME_TR[map.biome] || map.biome} • ${bridges.length} Köprü • Üs Mesafesi: ${baseDist}m)`;
        }
        renderTopographicMapCanvas(atlasCanvas, map, {
            showGroves: true,
            showRoads: true,
            showBases: true,
            showGold: true,
            showLabels: true,
            hillshade: true
        });
    }

    function openAtlasModal() {
        if (!atlasModal) return;
        closeExplorer(false);
        atlasModal.style.display = 'flex';
        renderAtlasModal(getMapById(chosenMapId));
    }

    function closeAtlasModal() {
        if (atlasModal) atlasModal.style.display = 'none';
    }

    async function openExplorer(focusPoint = null) {
        if (!explorerOverlay || !explorerWrap) return;
        closeAtlasModal();
        if (lobby) lobby.style.display = 'none';
        explorerOverlay.style.display = 'block';
        if (explorerTitle) explorerTitle.textContent = '🧭 3B Harita yükleniyor...';

        try {
            const { MapExplorer3D } = await preloadExplorerModule();
            if (!explorerInstance) {
                explorerInstance = new MapExplorer3D(explorerWrap, {
                    onMapChange: (m) => {
                        chosenMapId = m.id;
                        const preset = MAP_SIZE_PRESETS[chosenMapSize] || MAP_SIZE_PRESETS.medium;
                        if (explorerTitle) explorerTitle.textContent = `#${m.index}/50 • ${m.icon} ${m.name} [${preset.name}]`;
                        selectMap(m.id, false);
                    },
                    onClose: () => closeExplorer(true)
                });
            }
            explorerInstance.loadMap(chosenMapId);
            if (focusPoint) {
                explorerInstance.focusAt(focusPoint.x, focusPoint.z, 46);
            }
        } catch (err) {
            console.error('3B Harita gezinti hatası:', err);
            closeExplorer(true);
        }
    }

    function closeExplorer(showLobby = true) {
        if (explorerInstance) {
            explorerInstance.dispose();
            explorerInstance = null;
        }
        if (explorerOverlay) explorerOverlay.style.display = 'none';
        if (showLobby && lobby) {
            lobby.style.display = 'flex';
            selectMap(chosenMapId, true);
        }
    }

    function refreshLobbyPreview() {
        if (!previewEl) return;
        const s = getLobbySettings();
        const civ = CIVILIZATIONS[chosenPlayer] || CIVILIZATIONS.ottomans;
        const map = getMapById(chosenMapId);
        const tcPop = s.maxPop >= 500 ? 20 : s.maxPop >= 200 ? 10 : 8;
        const housePop = s.maxPop >= 500 ? 15 : s.maxPop >= 200 ? 10 : 5;
        const ratio = s.townMode === 'city' ? 0.36 : s.townMode === 'town' ? 0.28 : 0.20;
        const minH = s.townMode === 'city' ? 5 : s.townMode === 'town' ? 4 : 2;
        const houses = civ.noHousesNeeded ? 0 : Math.max(minH, Math.min(12, Math.ceil(Math.max(0, Math.round(s.maxPop * ratio) - tcPop) / housePop)));
        const readyCap = civ.noHousesNeeded ? s.maxPop : Math.min(s.maxPop, tcPop + houses * housePop);
        const farms = s.townMode === 'city' ? 4 : s.townMode === 'town' ? 3 : 2;
        const units = (s.townMode === 'city' ? 19 : s.townMode === 'town' ? 13 : 8) + (civ.extraVillagers || 0) + 2;
        const treatyTxt = s.treatyMinutes > 0 ? `🕊️ ${s.treatyMinutes} Dk Barış` : '⚔️ Anında Savaş';
        const buildingsTxt = civ.noHousesNeeded
            ? `Şehir Merkezi, Ahır, Pazar, Değirmen, ${farms} Tarla` + (s.townMode !== 'village' ? ', Kışla, Kule' : '')
            : `Şehir Merkezi, ${houses} Ev (+${housePop}/ev), Değirmen, ${farms} Tarla, Oduncu Kampı` + (s.townMode === 'city' ? ', Kışla, Okçuluk, Demirci, 2 Kule' : s.townMode === 'town' ? ', Kışla, Maden Kampı, Kule' : '');
        const preset = MAP_SIZE_PRESETS[chosenMapSize] || MAP_SIZE_PRESETS.medium;
        const scoutNote = (chosenMapSize === 'huge' || chosenMapSize === 'ultra') ? ' • 🐎 +Keşif Süvarileri' : '';
        const pCountTag = `⚔️ <b>${s.playerCount} Oyuncu</b>`;
        previewEl.innerHTML = `${pCountTag} • 🗺️ <b>${map.icon} ${map.name}</b> [<b>${preset.label}</b>${scoutNote}] • 🏘️ <b>${civ.flag} ${civ.shortName}:</b> Kapasite <b>${readyCap}/${s.maxPop}</b> • <b>${treatyTxt}</b> • ${buildingsTxt} • <b>~${units}</b> Birim`;
    }

    function renderMapGrid() {
        if (!mapGrid) return;
        if (thumbObserver) { thumbObserver.disconnect(); thumbObserver = null; }
        const q = (mapSearch?.value || '').trim().toLowerCase();
        mapGrid.innerHTML = '';
        const all = getAllMaps();
        const list = all.filter((m) => {
            if (activeMapCat !== 'all' && m.category !== activeMapCat) return false;
            if (q && !(`${m.name} ${m.tagline} ${m.biome}`).toLowerCase().includes(q)) return false;
            return true;
        });

        if (list.length === 0) {
            mapGrid.innerHTML = activeMapCat === 'ozel'
                ? '<div style="grid-column:1/-1;color:#fde68a;font-size:12px;padding:16px;text-align:center;">Henüz kayıtlı özel haritan yok! Yukarıdaki <b>🛠️ Harita Oluştur</b> butonuna tıklayıp kendi haritanı ve köyünü tasarla!</div>'
                : '<div style="grid-column:1/-1;color:#94a3b8;font-size:12px;padding:10px;text-align:center;">Aramaya uygun harita bulunamadı.</div>';
            return;
        }

        const frag = document.createDocumentFragment();
        const imgMap = new WeakMap();

        for (const m of list) {
            const full = getMapById(m.id);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `map-chip ${m.id === chosenMapId ? 'selected' : ''}`;
            btn.dataset.mapId = m.id;
            btn.title = `#${full.index} ${m.name} — ${m.tagline} (Çift tıkla: Tam resim)`;

            const img = document.createElement('img');
            img.className = 'map-chip-thumb';
            img.alt = m.name;
            img.style.background = m.palette.grass;
            btn.appendChild(img);
            imgMap.set(img, full);

            const lbl = document.createElement('span');
            lbl.className = 'map-chip-label';
            lbl.textContent = `${full.index}. ${m.icon} ${m.name}`;
            btn.appendChild(lbl);

            btn.addEventListener('click', () => selectMap(m.id, false));
            btn.addEventListener('dblclick', () => {
                selectMap(m.id, false);
                openAtlasModal();
            });
            frag.appendChild(btn);
        }
        mapGrid.appendChild(frag);

        // Yalnızca ekranda görünen harita şekillerini anında çiz (IntersectionObserver -> <10ms!)
        const imgs = mapGrid.querySelectorAll('img.map-chip-thumb');
        if (typeof IntersectionObserver !== 'undefined') {
            thumbObserver = new IntersectionObserver((entries, obs) => {
                for (const entry of entries) {
                    if (!entry.isIntersecting) continue;
                    const img = entry.target;
                    const full = imgMap.get(img);
                    if (full && !img.src) img.src = getMapThumbDataUrl(full);
                    obs.unobserve(img);
                }
            }, { root: mapGrid, rootMargin: '140px' });
            imgs.forEach(img => thumbObserver.observe(img));
        } else {
            imgs.forEach((img) => {
                const full = imgMap.get(img);
                if (full) img.src = getMapThumbDataUrl(full);
            });
        }
    }

    function launchCurrentSelection() {
        closeAtlasModal();
        closeExplorer(false);
        const civList = Object.values(CIVILIZATIONS);
        let eCiv = enemySelect ? enemySelect.value : 'persians';
        if (eCiv === 'random') {
            const others = civList.filter(c => c.id !== chosenPlayer);
            eCiv = others[Math.floor(Math.random() * others.length)].id;
        }
        startSelectedMatch(chosenPlayer, eCiv, getLobbySettings());
    }

    function setupMapPicker() {
        if (mapCatTabs) {
            mapCatTabs.innerHTML = '';
            for (const cat of MAP_CATEGORIES) {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = `map-cat-btn ${cat.id === activeMapCat ? 'active' : ''}`;
                b.textContent = `${cat.icon} ${cat.label}`;
                b.addEventListener('click', () => {
                    activeMapCat = cat.id;
                    mapCatTabs.querySelectorAll('.map-cat-btn').forEach(x => x.classList.remove('active'));
                    b.classList.add('active');
                    renderMapGrid();
                });
                mapCatTabs.appendChild(b);
            }
        }
        if (mapSearch) mapSearch.addEventListener('input', renderMapGrid);
        [mapSizeSelect, atlasSizeSelect, expSizeSelect].forEach((sel) => {
            if (sel) sel.addEventListener('change', (e) => applyMapSize(e.target.value, true));
        });
        if (randomMapBtn) {
            randomMapBtn.addEventListener('click', () => {
                const all = getAllMaps();
                const pool = activeMapCat === 'all' ? all : all.filter(m => m.category === activeMapCat);
                const pick = pool[Math.floor(Math.random() * pool.length)] || all[0];
                selectMap(pick.id, true);
            });
        }
        document.getElementById('btn-open-editor')?.addEventListener('click', async () => {
            const ed = await ensureEditor();
            ed.open(null, chosenMapSize);
        });
        document.getElementById('btn-edit-custom-map')?.addEventListener('click', async () => {
            const cur = getMapById(chosenMapId);
            const ed = await ensureEditor();
            ed.open(cur?.isCustom ? cur : null, chosenMapSize);
        });
        document.getElementById('btn-delete-custom-map')?.addEventListener('click', async () => {
            const cur = getMapById(chosenMapId);
            if (!cur?.isCustom) return;
            const { deleteCustomMap } = await import('./customMaps.js?v=hd6_turbo');
            deleteCustomMap(cur.id);
            chosenMapId = DEFAULT_MAP_ID;
            renderMapGrid();
            selectMap(DEFAULT_MAP_ID, true);
        });

        if (lobbyMapCanvas) lobbyMapCanvas.addEventListener('click', openAtlasModal);
        if (openAtlasBtn) openAtlasBtn.addEventListener('click', openAtlasModal);
        if (openExplorerBtn) openExplorerBtn.addEventListener('click', () => openExplorer(null));

        // 2B Tam Harita Resmi Modalı butonları + resme tıklayıp o noktada 3B gezinme!
        const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
        bind('btn-atlas-prev', () => stepChosenMap(-1));
        bind('btn-atlas-next', () => stepChosenMap(1));
        bind('btn-atlas-close', closeAtlasModal);
        bind('btn-atlas-explore', () => openExplorer(null));
        bind('btn-atlas-play', launchCurrentSelection);
        if (atlasModal) {
            atlasModal.addEventListener('click', (e) => {
                if (e.target === atlasModal) closeAtlasModal();
            });
        }
        if (atlasCanvas) {
            atlasCanvas.addEventListener('click', (e) => {
                const rect = atlasCanvas.getBoundingClientRect();
                const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
                const wx = nx * MAP_SIZE - HALF_MAP;
                const wz = ny * MAP_SIZE - HALF_MAP;
                openExplorer({ x: wx, z: wz });
            });
        }

        // 3B Harita Gezintisi üst bar butonları
        bind('btn-exp-prev', () => explorerInstance?.stepMap(-1));
        bind('btn-exp-next', () => explorerInstance?.stepMap(1));
        bind('btn-exp-overview', () => explorerInstance?.resetOverview());
        bind('btn-exp-base', () => explorerInstance?.focusBase(true));
        bind('btn-exp-atlas', () => openAtlasModal());
        bind('btn-exp-play', launchCurrentSelection);
        bind('btn-exp-close', () => closeExplorer(true));

        renderMapGrid();
        renderLobbyMapPreview(getMapById(chosenMapId));
    }

    async function startSelectedMatch(pCiv, eCiv, settings) {
        if (isLaunching) return;
        isLaunching = true;
        if (startBtn) startBtn.disabled = true;

        closeAtlasModal();
        closeExplorer(false);

        if (lobby) lobby.style.display = 'none';
        if (overlay) {
            overlay.style.display = 'flex';
            overlay.style.opacity = '1';
        }
        if (bar) bar.style.width = '4%';
        const map = getMapById(settings.mapId);
        if (status) status.textContent = `${map.icon} ${map.name} haritası ve 3D Oyun Motoru hazırlanıyor...`;

        try {
            const mod = await preloadGameEngine();
            await mod.launchRTSMatch(pCiv, eCiv, settings);
        } catch (err) {
            console.error('Oyun başlatma hatası:', err);
            isLaunching = false;
            if (startBtn) startBtn.disabled = false;
            if (status) {
                status.innerHTML = `⚠️ Yükleme hatası: ${err?.message || err}<br><button id="btn-retry-load" class="mini-btn" style="margin-top:10px;padding:7px 14px;">🔄 Lobiye Dön ve Tekrar Dene</button>`;
                const retryBtn = document.getElementById('btn-retry-load');
                if (retryBtn) {
                    retryBtn.addEventListener('click', () => {
                        if (overlay) overlay.style.display = 'none';
                        if (lobby) lobby.style.display = 'flex';
                    });
                }
            }
        }
    }

    if (lobby && playerGrid && startBtn) {
        playerGrid.innerHTML = '';
        const civList = Object.values(CIVILIZATIONS);
        for (const civ of civList) {
            const card = document.createElement('div');
            card.className = `civ-card ${civ.id === chosenPlayer ? 'selected' : ''}`;
            card.dataset.civ = civ.id;
            card.innerHTML =
                `<div class="civ-head"><span class="civ-flag">${civ.flag}</span><span>${civ.name}</span></div>` +
                `<div class="civ-arch">🏛️ ${civ.archStyle}</div>` +
                `<div class="civ-unit">⚔️ Özel Birim: <b>${civ.uniqueUnitName}</b></div>` +
                `<ul class="civ-bonuses">${civ.bonuses.map(b => `<li>${b}</li>`).join('')}</ul>`;
            card.addEventListener('click', () => {
                chosenPlayer = civ.id;
                playerGrid.querySelectorAll('.civ-card').forEach(c => c.classList.toggle('selected', c.dataset.civ === civ.id));
                refreshLobbyPreview();
            });
            playerGrid.appendChild(card);

            if (enemySelect && !enemySelect.querySelector(`option[value="${civ.id}"]`)) {
                const opt = document.createElement('option');
                opt.value = civ.id;
                opt.textContent = `${civ.flag} ${civ.name} (${civ.uniqueUnitName})`;
                if (civ.id === 'persians') opt.selected = true;
                enemySelect.appendChild(opt);
            }
        }

        setupMapPicker();

        if (playerCountSelect) {
            playerCountSelect.addEventListener('change', () => {
                const cnt = Number(playerCountSelect.value) || 2;
                if (cnt >= 4 && chosenMapSize !== 'ultra') {
                    applyMapSize('ultra', true);
                } else {
                    refreshLobbyPreview();
                }
            });
        }

        [maxPopSelect, townModeSelect, resModeSelect, diffSelect, treatySelect].forEach(el => {
            if (el) el.addEventListener('change', refreshLobbyPreview);
        });
        refreshLobbyPreview();

        initMultiplayerLobby({
            getSelectedCiv: () => chosenPlayer,
            getSelectedMapId: () => chosenMapId,
            launchOnlineMatch: (pCiv, eCiv, settings) => startSelectedMatch(pCiv, eCiv, settings)
        });

        startBtn.addEventListener('click', launchCurrentSelection);
        // NOT: Ana menünün anında bitmesi için Three.js / game.js yalnızca Savaş Başlat veya 3B Gezin tıklandığında yüklenir!
    } else {
        startSelectedMatch('ottomans', 'persians', { mapId: DEFAULT_MAP_ID, mapSize: DEFAULT_MAP_SIZE_ID, maxPop: 200, townMode: 'town', resourceMode: 'standard', difficulty: 'normal', treatyMinutes: 5 });
    }
}

if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initLobby, { once: true });
} else {
    initLobby();
}
