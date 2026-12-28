// ============================================================================
// game.js — 3D Ortaçağ RTS Ana Oyun Motoru ve Döngüsü
// ============================================================================

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
    AGES, BUILDING_DEFS, CIVILIZATIONS, FACTIONS, FACTION_SLOT_IDS, getFactionInfo,
    TECH_DEFS, UNIT_DEFS, HALF_MAP, CELL_SIZE, WATER_LEVEL,
    BASE_COORD, MAP_SCALE, DEFAULT_MAP_SIZE_ID, ACTIVE_MAP_SIZE_PRESET, setMapSizePreset,
    spendResources, hasResources, refundResources, snapToBuildingGrid, getBuildingHalfExtent,
    getCivBuildingCost
} from './config.js';
import { WorldManager, getTerrainHeight, getWalkableHeight, isWaterAt, isBridgeAt, isCoastalDockSpot, setActiveMap, getActiveMap } from './world.js';
import { DEFAULT_MAP_ID, getMapById } from './maps.js';
import { SpatialHashGrid, PathfinderGrid, computeFormationOffsets } from './physics.js';
import { VFXManager } from './vfx.js';
import { RTSBuilding } from './buildings.js';
import { RTSUnit } from './units.js';
import { RTSControls } from './controls.js';
import { EnemyAI } from './ai.js';
import { RTSUI } from './ui.js';
import { AssetManager } from './assets.js';
import { SoundEngine } from './audio.js';

export class RTSGame {
    constructor(assetManager = null, playerCiv = 'ottomans', enemyCiv = 'persians', matchSettings = {}) {
        this.assets = assetManager;
        this.playerCiv = CIVILIZATIONS[playerCiv] ? playerCiv : 'ottomans';
        this.enemyCiv = CIVILIZATIONS[enemyCiv] ? enemyCiv : 'persians';
        this.matchSettings = {
            mapId: matchSettings.mapId || DEFAULT_MAP_ID,
            mapSize: matchSettings.mapSize || DEFAULT_MAP_SIZE_ID,
            maxPop: [50, 100, 200, 500].includes(Number(matchSettings.maxPop)) ? Number(matchSettings.maxPop) : 200,
            townMode: ['village', 'town', 'city'].includes(matchSettings.townMode) ? matchSettings.townMode : 'town',
            resourceMode: ['standard', 'high', 'imperial'].includes(matchSettings.resourceMode) ? matchSettings.resourceMode : 'standard',
            difficulty: ['easy', 'normal', 'hard'].includes(matchSettings.difficulty) ? matchSettings.difficulty : 'normal',
            treatyMinutes: [0, 3, 5, 10].includes(Number(matchSettings.treatyMinutes)) ? Number(matchSettings.treatyMinutes) : 5,
            playerCount: Math.max(2, Math.min(8, Number(matchSettings.playerCount) || (Array.isArray(matchSettings.slots) ? matchSettings.slots.length : 2))),
            slots: Array.isArray(matchSettings.slots) && matchSettings.slots.length >= 2 ? matchSettings.slots : null,
            localFaction: matchSettings.localFaction || null,
            netSession: matchSettings.netSession || null
        };
        this.net = this.matchSettings.netSession || null;
        this.mapSizePreset = setMapSizePreset(this.matchSettings.mapSize);
        this.activeMap = setActiveMap(this.matchSettings.mapId);
        // Özel haritada imparatorluk sabitlendiyse (civId !== 'lobby') otomatik uygula!
        if (!this.matchSettings.slots && this.matchSettings.playerCount === 2 && this.activeMap?.isCustom && this.activeMap.spawns) {
            const pOv = this.activeMap.spawns.player?.civId;
            const eOv = this.activeMap.spawns.enemy?.civId;
            if (pOv && pOv !== 'lobby' && CIVILIZATIONS[pOv]) this.playerCiv = pOv;
            if (eOv && eOv !== 'lobby' && CIVILIZATIONS[eOv]) this.enemyCiv = eOv;
            if (this.activeMap.mapSize) {
                this.mapSizePreset = setMapSizePreset(this.activeMap.mapSize);
                this.activeMap = setActiveMap(this.matchSettings.mapId);
            }
        }

        // 2-8 Oyuncu Slotlarını Hazırla (Tek Oyunculu 2-8 veya Online Çok Oyunculu 2-8!)
        this.slots = this._buildMatchSlots();
        this.activeFactionIds = this.slots.map(s => s.faction);
        this.localFaction = this.matchSettings.localFaction && this.activeFactionIds.includes(this.matchSettings.localFaction)
            ? this.matchSettings.localFaction
            : this.activeFactionIds[0];
        this.factionStartPos = {};
        this.playerStartPos = { x: -BASE_COORD, z: BASE_COORD };
        this.enemyStartPos = { x: BASE_COORD, z: -BASE_COORD };
        this._nextNetId = 1;
        this._netUnitsById = new Map();
        this._netBuildingsById = new Map();
        this._netSyncTimer = 0;
        this._netEventsQueue = [];
        this._netFocusedInitial = false;
        this._eliminatedFactions = new Set();
        this.maxPopLimit = this.matchSettings.maxPop;
        this.treatyDuration = this.matchSettings.treatyMinutes * 60;
        this._treatyEndedNotified = this.treatyDuration <= 0;
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 1, this.mapSizePreset.camFar || 520);

        // Sabit keskin DPR (oyun içi WebGL framebuffer yeniden boyutlandırma donmasını sıfırlar!)
        this._pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
        this._shadowFrame = 0;
        this._smoothDt = 1 / 60;
        this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(this._pixelRatio);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.needsUpdate = true;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.08;

        // Gerçekçi metalik PBR yansımalar (zırh, kılıç, kurşun kubbe, altın alem parlaması!)
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();

        const container = document.getElementById('canvas-container');
        container.innerHTML = '';
        container.appendChild(this.renderer.domElement);

        const resMult = this.matchSettings.resourceMode === 'imperial' ? 4 : this.matchSettings.resourceMode === 'high' ? 2 : 1;
        const makeResources = (civId) => {
            const b = CIVILIZATIONS[civId]?.startBonus || {};
            return {
                wood: Math.round((360 + (b.wood || 0)) * resMult),
                food: Math.round((360 + (b.food || 0)) * resMult),
                gold: Math.round((180 + (b.gold || 0)) * resMult),
                stone: Math.round((140 + (b.stone || 0)) * resMult)
            };
        };

        // Faksiyon & Medeniyet Durumları (2-8 Oyuncu + Takım Desteği!)
        this.factions = {};
        for (const slot of this.slots) {
            const cId = CIVILIZATIONS[slot.civId] ? slot.civId : 'ottomans';
            this.factions[slot.faction] = {
                faction: slot.faction,
                playerName: slot.name || getFactionInfo(slot.faction).name,
                type: slot.type || 'ai', // 'human' | 'ai'
                team: Number(slot.team) || 0, // 0 = Herkes Tek (FFA), 1..4 = Takım
                civId: cId,
                civ: CIVILIZATIONS[cId],
                age: 0,
                advancingAge: false,
                techs: new Set(),
                resources: makeResources(cId)
            };
        }

        this.units = [];
        this.buildings = [];
        this.selectedUnits = [];
        this.selectedBuilding = null;
        this.currentFormation = 'box';
        this.gameSpeed = 1;
        this._idleCycleIdx = 0;

        this.paused = false;
        this.gameOver = false;
        this.elapsed = 0;
        this._lastTime = performance.now();
        this._rafId = null;
        this._fpsFrames = 0;
        this._fpsTime = 0;
        this._currentFps = 60;
        this._attackAlertCooldown = 0;
        this.attackPings = [];
        this._stats = { killed: 0, lost: 0, built: 0 };

        // Alt Sistemler
        this.audio = new SoundEngine();
        this.world = new WorldManager(this.scene, this.assets);
        this.spatialGrid = new SpatialHashGrid(6);
        this.pathfinder = new PathfinderGrid((x, z) => isWaterAt(x, z) && !isBridgeAt(x, z));
        this.waterPathfinder = new PathfinderGrid((x, z) => !isWaterAt(x, z));
        this.world.populateResources(this.pathfinder);
        this.vfx = new VFXManager(this.scene);

        if (!this.isNetClient()) {
            this._setupStartingBases();
        }
        if (this.factionStartPos[this.localFaction]) {
            this.playerStartPos = { ...this.factionStartPos[this.localFaction] };
        }

        this.controls = new RTSControls(this);
        this.ais = [];
        if (!this.isNetClient()) {
            for (const slot of this.slots) {
                if (slot.type === 'ai') {
                    this.ais.push(new EnemyAI(this, slot.faction));
                }
            }
        }
        this.ai = this.ais[0] || null;
        this.ui = new RTSUI(this);

        // Online HUD butonlarını (Skor Tablosu + Sohbet) görünür yap
        const sbBtn = document.getElementById('btn-mp-scores');
        const chatBtn = document.getElementById('btn-mp-chat');
        if (sbBtn) sbBtn.style.display = this.activeFactionIds.length > 2 ? 'inline-block' : 'none';
        if (chatBtn) chatBtn.style.display = this.isOnline() ? 'inline-block' : 'none';

        if (this.net) {
            this._bindMultiplayerSession();
        }

        // İlk Savaş Sisi taraması
        this.world.updateFogOfWar(this.units, this.buildings, 1.0, this.localFaction, (a, b) => this.isAlly(a, b));
        this.ui.updateTopBar(60, 1, true);
        this.ui.updateSelectionPanel(true);

        const glbBadge = document.getElementById('glb-badge');
        if (glbBadge && this.assets) {
            glbBadge.textContent = `🤖 AI 3D: ${this.assets.loadedCount}/${this.assets.totalCount}`;
        }

        const lfState = this.factions[this.localFaction];
        const mapLabel = this.activeMap ? `${this.activeMap.icon} ${this.activeMap.name}` : 'Klasik Harita';
        const sizeLabel = this.mapSizePreset ? `${this.mapSizePreset.name} (${this.mapSizePreset.size}×${this.mapSizePreset.size})` : 'Orta';
        const modeTag = this.isOnline()
            ? `🌐 Online (${this.activeFactionIds.length} Oyuncu • ${this.isNetHost() ? 'Kurucu' : 'İstemci'})`
            : `${this.activeFactionIds.length} İmparatorluk`;
        const msg = `${mapLabel} [${sizeLabel}] • ${modeTag} • ${lfState.civ.flag} ${lfState.playerName} — Savaş başladı!`;
        this.ui.showNotification(msg, 'success');

        this._bindLifecycle();
        this._startLoop();
    }

    _buildMatchSlots() {
        if (this.matchSettings.slots && this.matchSettings.slots.length >= 2) {
            return this.matchSettings.slots.slice(0, 8).map((s, idx) => ({
                faction: s.faction || FACTION_SLOT_IDS[idx],
                name: s.name || getFactionInfo(s.faction || FACTION_SLOT_IDS[idx]).name,
                civId: CIVILIZATIONS[s.civId] ? s.civId : 'ottomans',
                type: s.type === 'human' ? 'human' : 'ai',
                team: Number(s.team) || 0,
                peerId: s.peerId || null
            }));
        }
        const count = this.matchSettings.playerCount || 2;
        if (count <= 2 && !this.net) {
            return [
                { faction: 'player', name: 'Mavi Krallık', civId: this.playerCiv, type: 'human', team: 0 },
                { faction: 'enemy', name: 'Kızıl İmparatorluk', civId: this.enemyCiv, type: 'ai', team: 0 }
            ];
        }
        const civIds = Object.keys(CIVILIZATIONS);
        const slots = [{
            faction: 'p1',
            name: 'Sen (Mavi)',
            civId: this.playerCiv,
            type: 'human',
            team: 0
        }];
        const otherCivs = [this.enemyCiv, ...civIds.filter(c => c !== this.playerCiv && c !== this.enemyCiv), this.playerCiv];
        for (let i = 1; i < count; i++) {
            const fid = FACTION_SLOT_IDS[i];
            const fi = getFactionInfo(fid);
            const cId = otherCivs[(i - 1) % otherCivs.length];
            slots.push({
                faction: fid,
                name: `${fi.name} (AI)`,
                civId: cId,
                type: 'ai',
                team: 0
            });
        }
        return slots;
    }

    isOnline() { return !!this.net; }
    isNetHost() { return !!(this.net && this.net.role === 'host'); }
    isNetClient() { return !!(this.net && this.net.role === 'client'); }
    isLocalFaction(f) { return f === this.localFaction; }
    isAlly(f1, f2) {
        if (!f1 || !f2) return false;
        if (f1 === f2) return true;
        const t1 = this.factions[f1]?.team || 0;
        const t2 = this.factions[f2]?.team || 0;
        return t1 > 0 && t1 === t2;
    }
    isEnemy(f1, f2) {
        if (!f1 || !f2) return false;
        return !this.isAlly(f1, f2);
    }
    isFactionAlive(faction) {
        return this.buildings.some(b => b.alive && b.faction === faction)
            || this.units.some(u => u.alive && u.faction === faction);
    }

    _registerUnit(u, forcedNetId = null) {
        u.netId = forcedNetId || `u${this._nextNetId++}`;
        this._netUnitsById.set(u.netId, u);
        this.units.push(u);
        return u;
    }

    _registerBuilding(b, forcedNetId = null) {
        b.netId = forcedNetId || `b${this._nextNetId++}`;
        this._netBuildingsById.set(b.netId, b);
        this.buildings.push(b);
        return b;
    }

    _findUnitById(id) {
        if (!id) return null;
        return this._netUnitsById.get(id) || this.units.find(u => u.netId === id || u.id === id) || null;
    }

    _findBuildingById(id) {
        if (!id) return null;
        return this._netBuildingsById.get(id) || this.buildings.find(b => b.netId === id || b.id === id) || null;
    }

    // İmparatorluk veya özel bina oluşurken üzerine geldiği tüm engel nesneleri (ağaç, maden, çalı, geyik) temizler!
    _clearBlockingTreesNear(x, z, radius = 3.2) {
        for (const r of this.world.resources) {
            if (!r.alive || r.isFish) continue;
            if (Math.hypot(r.x - x, r.z - z) < radius) {
                this.world.depleteResource(r, r.amount + 9999, this.pathfinder);
            }
        }
    }

    _placeTownBuilding(type, faction, idealX, idealZ, clearTrees = true) {
        const offsets = [
            [0, 0], [2, 0], [-2, 0], [0, 2], [0, -2],
            [2, 2], [-2, 2], [2, -2], [-2, -2],
            [4, 0], [-4, 0], [0, 4], [0, -4],
            [4, 2], [-4, 2], [4, -2], [-4, -2],
            [6, 0], [-6, 0], [0, 6], [0, -6]
        ];
        const clearR = getBuildingHalfExtent(type) + 1.4;
        for (const [ox, oz] of offsets) {
            const sn = snapToBuildingGrid(type, idealX + ox, idealZ + oz);
            if (clearTrees) this._clearBlockingTreesNear(sn.x, sn.z, clearR);
            if (this.canPlaceBuildingAt(type, sn.x, sn.z)) {
                return this._spawnBuildingRaw(type, faction, sn.x, sn.z, true);
            }
        }
        return null;
    }

    _computeStartingTownPlan(civ) {
        const maxPop = this.maxPopLimit;
        const mode = this.matchSettings.townMode;
        const tcPop = this.getBuildingPopProvided('towncenter');
        const housePop = this.getBuildingPopProvided('house');
        const ratio = mode === 'city' ? 0.36 : mode === 'town' ? 0.28 : 0.20;
        const minHouses = mode === 'city' ? 5 : mode === 'town' ? 4 : 2;
        const rawHouses = Math.ceil(Math.max(0, Math.round(maxPop * ratio) - tcPop) / Math.max(1, housePop));
        const houseCount = civ?.noHousesNeeded ? 0 : Math.max(minHouses, Math.min(12, rawHouses));
        const farmCount = mode === 'city' ? 4 : mode === 'town' ? 3 : 2;
        const villagerCount = (mode === 'city' ? 9 : mode === 'town' ? 7 : 5) + (civ?.extraVillagers || 0);
        const guards = mode === 'city'
            ? ['swordsman', 'swordsman', 'swordsman', 'spearman', 'spearman', 'archer', 'archer', 'archer', 'knight', 'knight']
            : mode === 'town'
                ? ['swordsman', 'swordsman', 'spearman', 'spearman', 'archer', 'archer']
                : ['swordsman', 'swordsman', 'spearman'];
        return { houseCount, farmCount, villagerCount, guards, mode };
    }

    isTreatyActive() {
        return this.treatyDuration > 0 && this.elapsed < this.treatyDuration;
    }

    getTreatyRemaining() {
        return Math.max(0, this.treatyDuration - this.elapsed);
    }

    _findBestDrySpawnCenter(idealX, idealZ, existingCenters = [], minSep = 48) {
        const lim = HALF_MAP - 22;
        const clamp = (v) => Math.max(-lim, Math.min(lim, v));
        const isGood = (x, z) => {
            if (Math.abs(x) > lim || Math.abs(z) > lim) return false;
            if (isWaterAt(x, z) || isBridgeAt(x, z)) return false;
            // Çevresinde 10 birimlik kuru kara olsun
            for (let a = 0; a < 8; a++) {
                const ang = (a / 8) * Math.PI * 2;
                if (isWaterAt(x + Math.cos(ang) * 9, z + Math.sin(ang) * 9)) return false;
            }
            for (const c of existingCenters) {
                if (Math.hypot(c.x - x, c.z - z) < minSep) return false;
            }
            return true;
        };
        const ix = clamp(idealX), iz = clamp(idealZ);
        if (isGood(ix, iz)) return { x: ix, z: iz };
        for (let r = 8; r <= HALF_MAP * 1.1; r += 8) {
            for (let s = 0; s < 24; s++) {
                const ang = (s / 24) * Math.PI * 2;
                const cx = clamp(ix + Math.cos(ang) * r);
                const cz = clamp(iz + Math.sin(ang) * r);
                if (isGood(cx, cz)) return { x: cx, z: cz };
            }
        }
        return { x: ix, z: iz };
    }

    _setupStartingTown(faction, isPlayer, customOrigin = null, useRadialBasis = false) {
        const civ = this.factions[faction].civ;
        const civId = this.factions[faction].civId;
        const isCustom = !!this.activeMap?.isCustom && !useRadialBasis;
        const customSpawn = isCustom ? this.activeMap.spawns?.[faction] : null;
        const autoMode = customSpawn?.autoTown && customSpawn.autoTown !== 'auto'
            ? customSpawn.autoTown
            : this.matchSettings.townMode;

        // 1. Özel haritada kullanıcının manuel dizayn ettiği köy/şehir binalarını yerleştir (altındaki nesneleri temizleyerek!)
        let existingTC = null;
        if (isCustom && Array.isArray(this.activeMap.customBuildings)) {
            for (const cb of this.activeMap.customBuildings) {
                if (cb.faction !== faction) continue;
                const b = this._placeTownBuilding(cb.type, faction, cb.x, cb.z, true);
                if (b && cb.type === 'towncenter' && !existingTC) existingTC = b;
            }
        }

        // Başlangıç üssü merkezi (özel harita, 3-8 oyuncu dairesel halka veya klasik 2 oyuncu simetrik köşe)
        const originX = customOrigin ? customOrigin.x : (customSpawn ? customSpawn.x : (isPlayer ? -BASE_COORD : BASE_COORD));
        const originZ = customOrigin ? customOrigin.z : (customSpawn ? customSpawn.z : (isPlayer ? BASE_COORD : -BASE_COORD));
        const startPos = { x: existingTC ? existingTC.x : originX, z: existingTC ? existingTC.z : originZ };
        this.factionStartPos[faction] = startPos;
        if (isPlayer) this.playerStartPos = { ...startPos };
        else if (faction === 'enemy' || faction === 'p2') this.enemyStartPos = { ...startPos };

        // Sadece kullanıcının yerleştirdiği binalar istenmişse: 5 başlangıç köylüsü üret ve çık
        if (isCustom && autoMode === 'custom_only') {
            const cx = existingTC ? existingTC.x : originX;
            const cz = existingTC ? existingTC.z : originZ;
            this._clearBlockingTreesNear(cx, cz, 7.0);
            for (let i = 0; i < 5; i++) {
                const ang = (i / 5) * Math.PI * 2;
                const vx = cx + Math.cos(ang) * 5.0;
                const vz = cz + Math.sin(ang) * 5.0;
                if (!isWaterAt(vx, vz)) this._registerUnit(new RTSUnit(this.scene, 'villager', faction, vx, vz, 0, this.assets, civId));
            }
            return;
        }

        // Yalnızca Şehir Merkezi modu
        if (isCustom && autoMode === 'tc_only') {
            const tc = existingTC || this._placeTownBuilding('towncenter', faction, originX, originZ, true);
            const cx = tc ? tc.x : originX;
            const cz = tc ? tc.z : originZ;
            this.factionStartPos[faction] = { x: cx, z: cz };
            if (isPlayer) this.playerStartPos = { x: cx, z: cz };
            else if (faction === 'enemy' || faction === 'p2') this.enemyStartPos = { x: cx, z: cz };
            for (let i = 0; i < 6; i++) {
                const ang = (i / 6) * Math.PI * 2;
                const vx = cx + Math.cos(ang) * 5.2;
                const vz = cz + Math.sin(ang) * 5.2;
                if (!isWaterAt(vx, vz)) this._registerUnit(new RTSUnit(this.scene, 'villager', faction, vx, vz, 0, this.assets, civId));
            }
            return;
        }

        const prevMode = this.matchSettings.townMode;
        if (['village', 'town', 'city'].includes(autoMode)) this.matchSettings.townMode = autoMode;
        const plan = this._computeStartingTownPlan(civ);
        this.matchSettings.townMode = prevMode;

        // 3-8 oyunculu haritada kasaba yönünü merkeze (0,0) bakan akıllı dönel eksene oturt;
        // 2 oyunculu hazır haritada tam diyagonal ayna M(x,z)=(z,x) kullan!
        const distOrigin = Math.hypot(originX, originZ) || 1;
        const inX = -originX / distOrigin;
        const inZ = -originZ / distOrigin;
        // (1, -1)/sqrt2 klasik ileri yönü (dx>0, dz>0 iken merkeze gider)
        const cosA = (inX - inZ) * Math.SQRT1_2;
        const sinA = (inX + inZ) * Math.SQRT1_2;
        const toWorld = (dx, dz) => {
            if (useRadialBasis) {
                // dx = sağ/ileri eksen, dz = kuzey/ileri eksen -> (dx, -dz) vektörünü merkeze döndür
                const lx = dx;
                const lz = -dz;
                const rx = lx * cosA - lz * sinA;
                const rz = lx * sinA + lz * cosA;
                return { x: originX + rx, z: originZ + rz };
            }
            if (isCustom) {
                const sgn = isPlayer ? 1 : -1;
                return { x: originX + dx * sgn, z: originZ - dz * sgn };
            }
            const px = -BASE_COORD + dx;
            const pz = BASE_COORD - dz;
            return isPlayer ? { x: px, z: pz } : { x: pz, z: px };
        };

        // 1. Şehir Merkezi (Meydan) — Üzerine geldiği tüm ağaç/maden/çalıları temizleyerek kurulur!
        const tcBase = toWorld(0, 0);
        const tcPos = existingTC ? { x: existingTC.x, z: existingTC.z } : snapToBuildingGrid('towncenter', tcBase.x, tcBase.z);
        this._clearBlockingTreesNear(tcPos.x, tcPos.z, 9.0);
        const tc = existingTC || this._placeTownBuilding('towncenter', faction, tcPos.x, tcPos.z, true);
        if (tc) {
            const tcRally = toWorld(6, 6);
            tc.setRallyPoint(tcRally.x, tcRally.z);
            this.factionStartPos[faction] = { x: tc.x, z: tc.z };
            if (isPlayer) this.playerStartPos = { x: tc.x, z: tc.z };
            else if (faction === 'enemy' || faction === 'p2') this.enemyStartPos = { x: tc.x, z: tc.z };
        }

        // 2. Nizami Arka Mahalle: 2 düzenli sokak + 1 kare ara sokak (Kışla/Ön meydan ile sıfır çakışma!)
        const houseSlots = [
            [-9, 1], [-9, -3], [-9, -7], [-9, -11],     // 1. Sokak (Batı iç sıra)
            [-3, -9], [1, -9],                           // 2. Sokak (Güney iç sıra)
            [-15, 1], [-15, -3], [-15, -7], [-15, -11],  // 3. Sokak (Batı dış sıra)
            [-3, -15], [1, -15]                          // 4. Sokak (Güney dış sıra)
        ];
        if (!civ.noHousesNeeded) {
            for (let i = 0; i < plan.houseCount && i < houseSlots.length; i++) {
                const pt = toWorld(houseSlots[i][0], houseSlots[i][1]);
                this._placeTownBuilding('house', faction, pt.x, pt.z, true);
            }
        } else {
            const stPt = toWorld(-10, -2);
            const mkPt = toWorld(-2, -10);
            this._placeTownBuilding('stable', faction, stPt.x, stPt.z, true);
            this._placeTownBuilding('market', faction, mkPt.x, mkPt.z, true);
        }

        // 3. Tarım Bölgesi (SE): Değirmen [11,-5] + etrafında sıfır boşluklu Tarlalar!
        const millPt = toWorld(11, -5);
        const mill = this._placeTownBuilding('mill', faction, millPt.x, millPt.z, true);
        const farms = [];
        const farmLocalOffsets = [[-4, 0], [0, -4], [-4, -4], [0, 4], [4, 0], [4, -4]];
        for (let i = 0; i < farmLocalOffsets.length && farms.length < plan.farmCount; i++) {
            const fp = toWorld(11 + farmLocalOffsets[i][0], -5 + farmLocalOffsets[i][1]);
            const farm = this._placeTownBuilding('farm', faction, fp.x, fp.z, true);
            if (farm) farms.push(farm);
        }

        // 4. Ekonomi & Sanayi: Yakın orman kenarına Oduncu Kampı (+ Kasaba/Şehirde Maden Kampı)
        const nearTree = this.findNearestResource(tcPos.x, tcPos.z, 'wood', 46);
        let lumberCamp = null;
        if (nearTree) {
            const lx = nearTree.x + (tcPos.x - nearTree.x) * 0.24;
            const lz = nearTree.z + (tcPos.z - nearTree.z) * 0.24;
            lumberCamp = this._placeTownBuilding('lumbercamp', faction, lx, lz, false);
        }
        if (plan.mode !== 'village') {
            const nearMine = this.findNearestResource(tcPos.x, tcPos.z, 'gold', 46)
                || this.findNearestResource(tcPos.x, tcPos.z, 'stone', 46);
            if (nearMine) {
                const mx = nearMine.x + (tcPos.x - nearMine.x) * 0.24;
                const mz = nearMine.z + (tcPos.z - nearMine.z) * 0.24;
                this._placeTownBuilding('miningcamp', faction, mx, mz, false);
            }
        }

        // 5. Askeri & Savunma Bölgesi (Geniş ön geçit bulvarının iki kanadında sıfır çakışma!)
        if (plan.mode !== 'village') {
            const bkPt = toWorld(18, 6);
            const barracks = this._placeTownBuilding('barracks', faction, bkPt.x, bkPt.z, true);
            if (barracks) {
                const rPt = toWorld(24, 12);
                barracks.setRallyPoint(rPt.x, rPt.z);
            }
            const t1Pt = toWorld(18, 12);
            this._placeTownBuilding('tower', faction, t1Pt.x, t1Pt.z, true);
        }
        if (plan.mode === 'city') {
            const arPt = toWorld(0, 12);
            const archery = this._placeTownBuilding('archery', faction, arPt.x, arPt.z, true);
            if (archery) {
                const rPt = toWorld(6, 18);
                archery.setRallyPoint(rPt.x, rPt.z);
            }
            const bsPt = toWorld(-8, 10);
            this._placeTownBuilding('blacksmith', faction, bsPt.x, bsPt.z, true);
            const t2Pt = toWorld(12, 18);
            this._placeTownBuilding('tower', faction, t2Pt.x, t2Pt.z, true);
        }

        // 6. Canlı Başlangıç Nüfusu (Köylüler tarlalarda ve ormanda çalışıyor + ön bulvarda muhafızlar)
        const spawnedVillagers = [];
        for (let i = 0; i < plan.villagerCount; i++) {
            const ang = (i / Math.max(1, plan.villagerCount)) * Math.PI * 2;
            const vx = tcPos.x + Math.cos(ang) * 5.0;
            const vz = tcPos.z + Math.sin(ang) * 5.0;
            const v = this._registerUnit(new RTSUnit(this.scene, 'villager', faction, vx, vz, 0, this.assets, civId));
            spawnedVillagers.push(v);
        }
        let vIdx = 0;
        for (let f = 0; f < farms.length && vIdx < spawnedVillagers.length; f++) {
            spawnedVillagers[vIdx++].commandFarm(farms[f], this.pathfinder);
        }
        const chopTree = lumberCamp
            ? this.findNearestResource(lumberCamp.x, lumberCamp.z, 'wood', 26)
            : this.findNearestResource(tcPos.x, tcPos.z, 'wood', 38);
        for (let w = 0; w < 2 && vIdx < spawnedVillagers.length && chopTree; w++) {
            spawnedVillagers[vIdx++].commandGather(chopTree, this.pathfinder);
        }

        // Büyük / Çok Büyük / Ultra haritalarda uzak keşif için ekstra 1 hızlı Keşif Süvarisi ekle!
        const guardList = [...plan.guards];
        if (MAP_SCALE >= 1.35) guardList.push('knight');
        if (MAP_SCALE >= 1.85) guardList.push('knight');

        // Kasaba Muhafızları: Açık ön geçit bulvarında düzenli saf (bina çakışması yok!)
        for (let i = 0; i < guardList.length; i++) {
            const row = Math.floor(i / 4);
            const col = (i % 4) - 1.5;
            const gPt = toWorld(7.5 + row * 2.2 - col * 1.6, 7.5 + row * 2.2 + col * 1.6);
            if (!isWaterAt(gPt.x, gPt.z)) {
                this._registerUnit(new RTSUnit(this.scene, guardList[i], faction, gPt.x, gPt.z, 0, this.assets, civId));
            }
        }
    }

    _setupStartingBases() {
        const m = this.activeMap || getActiveMap();
        const ids = this.activeFactionIds;

        if (ids.length === 2) {
            // 2 Oyuncu: %100 klasik diyagonal ayna simetrisi!
            this._setupStartingTown(ids[0], true, null, false);
            this._setupStartingTown(ids[1], false, null, false);
            if (!m.isCustom && m.waterMode !== 'none') {
                const prefX = (m.waterMode === 'river_twin_bays' || m.waterMode === 'twin_bays') ? 26 * MAP_SCALE : -26 * MAP_SCALE;
                const prefZ = (m.waterMode === 'river_twin_bays' || m.waterMode === 'twin_bays') ? 46 * MAP_SCALE : 26 * MAP_SCALE;
                const pDock = this._spawnStartingNaval(ids[0], prefX, prefZ, 'player');
                if (pDock) this._spawnStartingNaval(ids[1], pDock.z, pDock.x, 'enemy');
                else this._spawnStartingNaval(ids[1], prefZ, prefX, 'enemy');
            }
            return;
        }

        // 3–8 Oyuncu (Özellikle Ultra 400×400 / Çok Büyük / Büyük Haritalar): Dairesel Eşit Mesafeli Kıta Yerleşimi!
        const count = ids.length;
        const ringR = Math.min(HALF_MAP - 26, Math.max(BASE_COORD * 1.08, HALF_MAP * 0.78));
        const minSep = Math.max(38, (2 * Math.PI * ringR) / Math.max(count + 1, 4) * 0.62);
        const placedCenters = [];

        for (let i = 0; i < count; i++) {
            const fid = ids[i];
            // İlk oyuncu Güneybatıdan (3π/4) başlar, diğerleri saat yönünün tersine eşit açıyla dağılır
            const ang = (Math.PI * 0.75) + (i / count) * Math.PI * 2;
            const idealX = Math.cos(ang) * ringR;
            const idealZ = Math.sin(ang) * ringR;
            const center = this._findBestDrySpawnCenter(idealX, idealZ, placedCenters, minSep);
            placedCenters.push(center);
            this._setupStartingTown(fid, fid === this.localFaction, center, true);

            if (!m.isCustom && m.waterMode !== 'none') {
                this._spawnStartingNaval(fid, center.x, center.z, 'any');
            }
        }
    }

    _spawnStartingNaval(faction, searchX, searchZ, sideFilter = 'any') {
        let dockPt = null;
        let bestD = Infinity;
        const lim = HALF_MAP - 14;
        const step = MAP_SCALE >= 1.8 ? 4 : 2;
        for (let z = -lim; z <= lim; z += step) {
            for (let x = -lim; x <= lim; x += step) {
                if (sideFilter === 'player' && x > z + 6) continue;
                if (sideFilter === 'enemy' && z > x + 6) continue;
                const sn = snapToBuildingGrid('dock', x, z);
                if (!isCoastalDockSpot(sn.x, sn.z)) continue;
                const d = Math.hypot(sn.x - searchX, sn.z - searchZ);
                if (d < bestD && this.canPlaceBuildingAt('dock', sn.x, sn.z, faction)) {
                    const ws = this._findBestDockWaterPoint(sn.x, sn.z, sn.x, sn.z);
                    if (ws) { bestD = d; dockPt = sn; }
                }
            }
        }
        if (!dockPt) return null;
        const civId = this.factions[faction].civId;
        const dock = this._spawnBuildingRaw('dock', faction, dockPt.x, dockPt.z, true);
        const waterSpot = this._findBestDockWaterPoint(dock.x, dock.z, dock.rallyPoint.x, dock.rallyPoint.z);
        if (waterSpot) {
            const boat = this._registerUnit(new RTSUnit(this.scene, 'fishing_boat', faction, waterSpot.x, waterSpot.z, 0, this.assets, civId));
            const secondSpot = this._findBestDockWaterPoint(dock.x, dock.z, waterSpot.x + 4, waterSpot.z + 4) || waterSpot;
            this._registerUnit(new RTSUnit(this.scene, 'galley', faction, secondSpot.x, secondSpot.z, 0, this.assets, civId));
            const m = this.activeMap || getActiveMap();
            if (m.waterMode === 'archipelago' || m.waterMode === 'coast_channel' || m.waterMode === 'inland_sea') {
                const tSpot = this._findBestDockWaterPoint(dock.x, dock.z, waterSpot.x - 4, waterSpot.z + 4) || secondSpot;
                this._registerUnit(new RTSUnit(this.scene, 'transport_ship', faction, tSpot.x, tSpot.z, 0, this.assets, civId));
            }
            const fish = this.findNearestFish(boat.x, boat.z, 70);
            if (fish) boat.commandGather(fish, this.waterPathfinder);
        }
        return dockPt;
    }

    // Tersane etrafında tercih edilen yöne (toplanma noktasına) en yakın kesin gezilebilir derin su noktasını bulur!
    _findBestDockWaterPoint(cx, cz, preferX = cx, preferZ = cz) {
        let best = null;
        let bestScore = Infinity;
        for (let r = 4.5; r <= 14; r += 1.5) {
            for (let a = 0; a < 24; a++) {
                const ang = (a / 24) * Math.PI * 2;
                const wx = cx + Math.cos(ang) * r;
                const wz = cz + Math.sin(ang) * r;
                if (Math.abs(wx) > HALF_MAP - 4 || Math.abs(wz) > HALF_MAP - 4) continue;
                if (!isWaterAt(wx, wz)) continue;
                const g = this.waterPathfinder.worldToGrid(wx, wz);
                if (this.waterPathfinder.isCellBlocked(g.gx, g.gz)) continue;
                const dPref = Math.hypot(wx - preferX, wz - preferZ);
                const score = r * 1.4 + dPref * 0.65;
                if (score < bestScore) {
                    bestScore = score;
                    best = { x: wx, z: wz };
                }
            }
            if (best) return best;
        }
        return this._findAdjacentWater(cx, cz, 12);
    }

    // Kara üretim binalarının çevresinde toplanma noktasına bakan, engellenmemiş güvenli çıkış noktası bulur!
    _findBestLandSpawnPoint(building) {
        const half = getBuildingHalfExtent(building.type);
        const rx = building.rallyPoint?.x ?? building.x;
        const rz = building.rallyPoint?.z ?? (building.z + half + 2);
        let best = null;
        let bestDist = Infinity;
        for (let r = half + 1.3; r <= half + 6.5; r += 1.2) {
            for (let a = 0; a < 24; a++) {
                const ang = (a / 24) * Math.PI * 2;
                const sx = building.x + Math.cos(ang) * r;
                const sz = building.z + Math.sin(ang) * r;
                if (Math.abs(sx) > HALF_MAP - 3 || Math.abs(sz) > HALF_MAP - 3) continue;
                if (isWaterAt(sx, sz)) continue;
                const g = this.pathfinder.worldToGrid(sx, sz);
                if (this.pathfinder.isCellBlocked(g.gx, g.gz)) continue;
                const d = Math.hypot(sx - rx, sz - rz);
                if (d < bestDist) {
                    bestDist = d;
                    best = { x: sx, z: sz };
                }
            }
            if (best) return best;
        }
        return { x: building.x, z: building.z + half + 1.6 };
    }

    _findAdjacentWater(cx, cz, radius = 8) {
        for (let r = 4; r <= radius + 6; r += 2) {
            for (let a = 0; a < 16; a++) {
                const ang = (a / 16) * Math.PI * 2;
                const wx = cx + Math.cos(ang) * r;
                const wz = cz + Math.sin(ang) * r;
                if (isWaterAt(wx, wz)) return { x: wx, z: wz };
            }
        }
        return null;
    }

    _spawnBuildingRaw(type, faction, x, z, completed = false, opts = {}) {
        const age = this.factions[faction].age;
        const civId = this.factions[faction].civId;
        const b = new RTSBuilding(this.scene, type, faction, x, z, completed, age, this.assets, civId);
        if (opts.gateAngle !== undefined && opts.gateAngle !== null) {
            b.customGateAngle = opts.gateAngle;
        }
        this._registerBuilding(b, opts.forcedNetId || null);
        if (!b.def.walkable) {
            const half = getBuildingHalfExtent(type);
            this.pathfinder.setBoxBlocked(x, z, half, half, true);
        }
        // Kıyıya kurulan surlarda su kenarına kadar yol bulmayı mühürle ki düşman kenardan sızamasın!
        if (type === 'wall') {
            for (let a = 0; a < 8; a++) {
                const ang = (a / 8) * Math.PI * 2;
                const wx = x + Math.sin(ang) * 2.8;
                const wz = z + Math.cos(ang) * 2.8;
                if (isWaterAt(wx, wz)) {
                    const sx = x + Math.sin(ang) * 1.45;
                    const sz = z + Math.cos(ang) * 1.45;
                    this.pathfinder.setCircleBlocked(sx, sz, 1.35, true);
                    b._coastalSealPts.push({ x: sx, z: sz });
                }
            }
        }
        if (type === 'wall' || type === 'gate' || type === 'tower') {
            this.refreshWallNetworkNear(x, z);
        }
        if (b.def.isDock) {
            // Tersaneyi otomatik açık denize döndür ve varsayılan gemi çıkış noktasını suya ayarla!
            const ws = this._findBestDockWaterPoint(x, z, x, z);
            if (ws) {
                const ang = Math.atan2(ws.x - x, ws.z - z);
                b.mesh.rotation.y = ang;
                const rDist = 7.5;
                const rx = x + Math.sin(ang) * rDist;
                const rz = z + Math.cos(ang) * rDist;
                b.setRallyPoint(isWaterAt(rx, rz) ? rx : ws.x, isWaterAt(rx, rz) ? rz : ws.z, null);
            }
        } else if (b.def.trains && b.def.trains.length > 0) {
            const sp = this._findBestLandSpawnPoint(b);
            b.setRallyPoint(sp.x, sp.z, null);
        }
        return b;
    }

    _bindLifecycle() {
        const handleResize = () => {
            const w = window.innerWidth || document.documentElement.clientWidth || 1280;
            const h = window.innerHeight || document.documentElement.clientHeight || 720;
            this.camera.aspect = w / Math.max(1, h);
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(w, h);
        };
        window.addEventListener('resize', handleResize);
        document.addEventListener('fullscreenchange', () => setTimeout(handleResize, 60));
        document.addEventListener('webkitfullscreenchange', () => setTimeout(handleResize, 60));

        // Sekme arka plandayken gereksiz requestAnimationFrame yükünü durdur
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                if (this._rafId !== null) {
                    cancelAnimationFrame(this._rafId);
                    this._rafId = null;
                }
            } else {
                this._lastTime = performance.now();
                this._startLoop();
            }
        });
    }

    _startLoop() {
        if (this._rafId !== null) return;
        const tick = (now) => {
            this._rafId = requestAnimationFrame(tick);
            const rawDt = (now - this._lastTime) / 1000;
            this._lastTime = now;
            const clampedDt = Math.min(0.04, Math.max(0.001, rawDt));
            // Hafif dt yumuşatma: anlık kare dalgalanmalarında birimlerin atlayarak ilerlemesini önler!
            this._smoothDt = this._smoothDt * 0.35 + clampedDt * 0.65;
            const dt = this._smoothDt;

            this._fpsFrames++;
            this._fpsTime += rawDt;
            if (this._fpsTime >= 0.5) {
                this._currentFps = Math.round(this._fpsFrames / this._fpsTime);
                this._fpsFrames = 0;
                this._fpsTime = 0;
            }

            this.update(dt);
            // Gölge haritasını 2 karede bir yenile (30Hz gölge + 60Hz ana sahne = GPU gölge yükü yarı yarıya iner!)
            if (((this._shadowFrame++) & 1) === 0) {
                this.renderer.shadowMap.needsUpdate = true;
            }
            this.renderer.render(this.scene, this.camera);
        };
        this._rafId = requestAnimationFrame(tick);
    }

    // --- EKONOMİ & NÜFUS ---
    getBuildingPopProvided(type) {
        if (type === 'towncenter') return this.maxPopLimit >= 500 ? 20 : this.maxPopLimit >= 200 ? 10 : 8;
        if (type === 'house') return this.maxPopLimit >= 500 ? 15 : this.maxPopLimit >= 200 ? 10 : 5;
        return BUILDING_DEFS[type]?.popProvided || 0;
    }

    getPopulation(faction) {
        let current = 0;
        for (const u of this.units) {
            if (u.alive && u.faction === faction) current++;
        }
        const limit = this.maxPopLimit || 200;
        let max = this.factions[faction]?.civ?.noHousesNeeded ? limit : 0;
        if (!this.factions[faction]?.civ?.noHousesNeeded) {
            for (const b of this.buildings) {
                if (b.alive && b.faction === faction && b.completed) {
                    max += this.getBuildingPopProvided(b.type);
                }
            }
        }
        return { current, max: Math.max(5, Math.min(limit, max)), limit };
    }

    addResource(faction, type, amount) {
        const bank = this.factions[faction]?.resources;
        if (!bank || !(type in bank)) return;
        bank[type] += amount;
    }

    findNearestResource(x, z, type, maxDist = 45) {
        let best = null;
        let bestD = maxDist;
        for (const r of this.world.resources) {
            if (!r.alive || r.isFish || r.resourceType !== type) continue;
            const d = Math.hypot(r.x - x, r.z - z);
            if (d < bestD) { bestD = d; best = r; }
        }
        return best;
    }

    findNearestFish(x, z, maxDist = 70) {
        let best = null;
        let bestD = maxDist;
        for (const r of this.world.resources) {
            if (!r.alive || !r.isFish) continue;
            const d = Math.hypot(r.x - x, r.z - z);
            if (d < bestD) { bestD = d; best = r; }
        }
        return best;
    }

    findNearestDock(faction, x, z) {
        let best = null;
        let bestD = Infinity;
        for (const b of this.buildings) {
            if (!b.alive || !b.completed || b.faction !== faction || !b.def.isDock) continue;
            const d = Math.hypot(b.x - x, b.z - z);
            if (d < bestD) { bestD = d; best = b; }
        }
        return best;
    }

    findNearestDropoff(faction, x, z, resourceType) {
        let best = null;
        let bestD = Infinity;
        for (const b of this.buildings) {
            if (!b.alive || !b.completed || b.faction !== faction || b.def.isDock) continue;
            if (!b.def.dropoff.includes(resourceType)) continue;
            const d = Math.hypot(b.x - x, b.z - z);
            if (d < bestD) { bestD = d; best = b; }
        }
        return best;
    }

    refreshWallNetworkNear(x, z) {
        for (const b of this.buildings) {
            if (!b.alive) continue;
            if ((b.type === 'wall' || b.type === 'gate') && Math.hypot(b.x - x, b.z - z) <= CELL_SIZE * 2.8) {
                b.refreshWallConnections(this);
            }
        }
    }

    // --- BİNA YERLEŞTİRME (AoE2 Tam AABB Izgara Hizası — Kıyı Sur Mührü + Sur Üstüne Kapı Dönüştürme!) ---
    canPlaceBuildingAt(type, x, z, faction = 'player') {
        const def = BUILDING_DEFS[type];
        if (!def) return false;
        const halfA = getBuildingHalfExtent(type);
        if (Math.abs(x) > HALF_MAP - 5 || Math.abs(z) > HALF_MAP - 5) return false;
        if (isBridgeAt(x, z)) return false;

        if (def.coastal) {
            if (!isCoastalDockSpot(x, z)) return false;
            if (!this._findAdjacentWater(x, z, 10)) return false;
        } else if (type === 'wall' || type === 'gate' || type === 'tower') {
            // Surlar ve kapılar kıyı şeridinin sığ suyuna kadar dayanabilir — düşman kıyıdan sızamaz!
            const hCenter = getTerrainHeight(x, z);
            if (hCenter < WATER_LEVEL - 0.58) return false;
        } else {
            const m = Math.max(0.6, halfA - 0.25);
            if (
                isWaterAt(x, z) ||
                isWaterAt(x + m, z + m) || isWaterAt(x - m, z + m) ||
                isWaterAt(x + m, z - m) || isWaterAt(x - m, z - m)
            ) {
                return false;
            }
        }

        // Kesin AABB (eksen hizalı dikdörtgen) çakışma kontrolü (Kale Kapısı dost Sur üzerine kurulup onu kapıya çevirebilir!)
        const eps = 0.08;
        for (const b of this.buildings) {
            if (!b.alive) continue;
            if (type === 'gate' && b.type === 'wall' && b.faction === faction && Math.hypot(b.x - x, b.z - z) < 0.5) {
                continue;
            }
            const halfB = getBuildingHalfExtent(b.type);
            if (
                Math.abs(b.x - x) < (halfA + halfB - eps) &&
                Math.abs(b.z - z) < (halfA + halfB - eps)
            ) {
                return false;
            }
        }

        // Kaynak düğümleriyle çakışma (Oduncu/Maden kampı orman ve madenin hemen dibine kurulabilsin!)
        for (const r of this.world.resources) {
            if (!r.alive || r.isAnimal) continue;
            const pad = r.radius * 0.62;
            if (
                Math.abs(r.x - x) < (halfA + pad) &&
                Math.abs(r.z - z) < (halfA + pad)
            ) {
                return false;
            }
        }
        return true;
    }

    demolishBuilding(building, factionOverride = null) {
        const f = factionOverride || this.localFaction;
        if (!building || !building.alive || building.faction !== f) return;
        if (building.type === 'towncenter') {
            const tcCount = this.buildings.filter(b => b.alive && b.faction === f && b.type === 'towncenter').length;
            if (tcCount <= 1) {
                if (this.isLocalFaction(f)) this.ui.showNotification('Son Şehir Merkezini yıkamazsın!', 'warn');
                return;
            }
        }
        refundResources(this.factions[f].resources, building.def.cost, 0.5);
        building.takeDamage(building.maxHp + 9999, this);
        if (this.isLocalFaction(f)) {
            this.ui.showNotification(`🗑️ ${building.def.name} yıkıldı (%50 kaynak iade edildi).`, 'info');
            this.ui.updateSelectionPanel(true);
        }
    }

    placeBuilding(faction, type, x, z, explicitBuilder = null, opts = {}) {
        const def = BUILDING_DEFS[type];
        const state = this.factions[faction];
        if (!def || !state || state.age < def.age) return null;
        const sn = snapToBuildingGrid(type, x, z);
        if (!this.canPlaceBuildingAt(type, sn.x, sn.z, faction)) return null;
        const cost = getCivBuildingCost(state.civId, type);

        // Kale Kapısı mevcut bir dost surun üzerine konuluyorsa, o suru otomatik kapıya dönüştür (%100 sur kaynağı iade)!
        if (type === 'gate') {
            const existingWall = this.buildings.find(
                b => b.alive && b.type === 'wall' && b.faction === faction && Math.hypot(b.x - sn.x, b.z - sn.z) < 0.5
            );
            if (existingWall) {
                const wallCost = getCivBuildingCost(state.civId, 'wall');
                refundResources(state.resources, wallCost, 1.0);
                existingWall.alive = false;
                existingWall.selected = false;
                this.scene.remove(existingWall.mesh);
                const wHalf = getBuildingHalfExtent('wall');
                this.pathfinder.setBoxBlocked(existingWall.x, existingWall.z, wHalf, wHalf, false);
                if (existingWall._coastalSealPts) {
                    for (const pt of existingWall._coastalSealPts) this.pathfinder.setCircleBlocked(pt.x, pt.z, 1.35, false);
                }
            }
        }

        if (!hasResources(state.resources, cost)) {
            if (this.isLocalFaction(faction)) this.ui.showNotification('Yetersiz kaynak!', 'warn');
            return null;
        }

        spendResources(state.resources, cost);
        const building = this._spawnBuildingRaw(type, faction, sn.x, sn.z, false, opts);

        // Seçili veya en yakın köylüyü inşaata gönder (Zaten başka bina yapıyorsa bitirince otomatik zincirleyecek, boşsa hemen gider!)
        if (!opts.skipBuilderDispatch) {
            if (explicitBuilder) {
                explicitBuilder.commandBuild(building, this.pathfinder);
            } else if (Array.isArray(opts.builderUnits) && opts.builderUnits.length > 0) {
                const idleSel = opts.builderUnits.filter(v => v.alive && v.faction === faction && v.type === 'villager' && v.state !== 'build');
                const pool = idleSel.length > 0 ? idleSel : opts.builderUnits.filter(v => v.alive && v.faction === faction && v.type === 'villager');
                for (const v of pool) v.commandBuild(building, this.pathfinder);
                if (this.isLocalFaction(faction)) this._stats.built++;
            } else if (this.isLocalFaction(faction)) {
                const builders = this.selectedUnits.filter(u => u.alive && u.type === 'villager');
                const idleSelected = builders.filter(v => v.state !== 'build');
                if (idleSelected.length > 0) {
                    for (const v of idleSelected) v.commandBuild(building, this.pathfinder);
                } else if (builders.length > 0) {
                    const anyIdle = this.getIdleVillagers(faction)
                        .sort((a, b) => Math.hypot(a.x - sn.x, a.z - sn.z) - Math.hypot(b.x - sn.x, b.z - sn.z))[0];
                    if (anyIdle) anyIdle.commandBuild(building, this.pathfinder);
                } else {
                    const nearest = this.findBestVillagerForPoint(sn.x, sn.z, faction);
                    if (nearest) nearest.commandBuild(building, this.pathfinder);
                }
                this._stats.built++;
            } else {
                const nearest = this.findBestVillagerForPoint(sn.x, sn.z, faction);
                if (nearest) nearest.commandBuild(building, this.pathfinder);
            }
        }
        return building;
    }

    // AoE2 Sürükleyerek Tek Seferde Kesintisiz Sur Hattı İnşası!
    placeWallLine(faction, points) {
        if (!points || points.length === 0) return [];
        const state = this.factions[faction];
        if (!state) return [];
        const cost = getCivBuildingCost(state.civId, 'wall');
        const created = [];
        const seen = new Set();

        for (const pt of points) {
            const sn = snapToBuildingGrid('wall', pt.x, pt.z);
            const key = `${sn.x},${sn.z}`;
            if (seen.has(key)) continue;
            seen.add(key);
            if (!this.canPlaceBuildingAt('wall', sn.x, sn.z, faction)) continue;
            if (!hasResources(state.resources, cost)) break;
            const b = this.placeBuilding(faction, 'wall', sn.x, sn.z, null, { skipBuilderDispatch: true });
            if (b) created.push(b);
        }

        if (created.length > 0) {
            for (const b of created) this.refreshWallNetworkNear(b.x, b.z);
            let builders = this.isLocalFaction(faction)
                ? this.selectedUnits.filter(u => u.alive && u.type === 'villager')
                : [];
            if (builders.length === 0) {
                const nearest = this.findBestVillagerForPoint(created[0].x, created[0].z, faction);
                if (nearest) builders = [nearest];
            }
            for (let i = 0; i < builders.length; i++) {
                const targetSeg = created[Math.min(i, created.length - 1)];
                builders[i].commandBuild(targetSeg, this.pathfinder);
            }
            if (this.isLocalFaction(faction)) {
                this._stats.built += created.length;
                this.ui.showNotification(`🧱 ${created.length} parçalık kesintisiz sur hattı kuruldu! Köylüler sırayla inşa ediyor.`, 'success');
            }
        }
        return created;
    }

    spawnUnitFromBuilding(building, unitType) {
        const uDef = UNIT_DEFS[unitType];
        const age = this.factions[building.faction].age;
        const civId = this.factions[building.faction].civId;
        if (uDef && uDef.isNaval) {
            const rp = building.rallyPoint || { x: building.x, z: building.z };
            const ws = this._findBestDockWaterPoint(building.x, building.z, rp.x, rp.z) || { x: building.x, z: building.z };
            const ship = this._registerUnit(new RTSUnit(this.scene, unitType, building.faction, ws.x, ws.z, age, this.assets, civId));

            if (unitType === 'fishing_boat') {
                if (building.rallyTarget && building.rallyTarget.alive && building.rallyTarget.isFish) {
                    ship.commandGather(building.rallyTarget, this.waterPathfinder);
                } else {
                    const nearRallyFish = isWaterAt(rp.x, rp.z) ? this.findNearestFish(rp.x, rp.z, 18) : null;
                    const anyFish = nearRallyFish || this.findNearestFish(ws.x, ws.z, 70);
                    if (anyFish) ship.commandGather(anyFish, this.waterPathfinder);
                    else if (isWaterAt(rp.x, rp.z)) ship.commandMove(rp.x, rp.z, this.waterPathfinder);
                }
            } else if (isWaterAt(rp.x, rp.z)) {
                ship.commandMove(rp.x, rp.z, this.waterPathfinder);
            }
            return ship;
        }

        const sp = this._findBestLandSpawnPoint(building);
        const unit = this._registerUnit(new RTSUnit(this.scene, unitType, building.faction, sp.x, sp.z, age, this.assets, civId));

        const rt = building.rallyTarget;
        if (unitType === 'villager' && rt && rt.alive) {
            if (rt.resourceType && !rt.isFish) {
                unit.commandGather(rt, this.pathfinder);
                return unit;
            }
            if (rt.entityKind === 'building' && rt.faction === building.faction) {
                if (!rt.completed) { unit.commandBuild(rt, this.pathfinder); return unit; }
                if (rt.def.isFarm) { unit.commandFarm(rt, this.pathfinder); return unit; }
            }
        } else if (unitType === 'monk' && rt && rt.alive && rt.entityKind === 'relic') {
            unit.commandFetchRelic(rt, this.pathfinder);
            return unit;
        }

        if (building.rallyPoint && !isWaterAt(building.rallyPoint.x, building.rallyPoint.z)) {
            unit.commandMove(building.rallyPoint.x, building.rallyPoint.z, this.pathfinder);
        }
        return unit;
    }

    completeAgeAdvance(faction, targetAge) {
        const state = this.factions[faction];
        state.age = targetAge;
        state.advancingAge = false;
        const masonryBonus = state.techs.has('masonry') ? 1.25 : 1.0;

        for (const b of this.buildings) {
            if (b.alive && b.faction === faction) {
                b.evolveToAge(targetAge, true, masonryBonus);
                this.vfx.spawnParticle(b.x, b.y + 3.0, b.z, 0xfacc15, 10, 2.5, 4.0, 0.9, 0.8);
            }
        }
        if (this.isLocalFaction(faction)) {
            if (this.audio) this.audio.playFanfare();
            this.ui.showNotification(`🎉 ${AGES[targetAge].name}! Tüm ${state.civ.shortName} binaların yeni çağa evrimleşti!`, 'success');
            this.ui.updateSelectionPanel(true);
        } else {
            const fi = getFactionInfo(faction);
            this.ui.showNotification(`⚠️ ${fi.emoji} ${state.playerName} ${AGES[targetAge].name} çağına geçti!`, 'warn');
        }
        if (this.isNetHost()) {
            this._netEventsQueue.push({ kind: 'ageUp', faction, age: targetAge, name: state.playerName });
        }
    }

    completeTechResearch(faction, techId) {
        const state = this.factions[faction];
        state.techs.add(techId);
        const tech = TECH_DEFS[techId];
        if (techId === 'masonry') {
            for (const b of this.buildings) {
                if (b.alive && b.faction === faction) b.evolveToAge(state.age, true, 1.25);
            }
        }
        if (this.isLocalFaction(faction)) {
            this.ui.showNotification(`✅ Teknoloji tamamlandı: ${tech.name} — ${tech.desc}`, 'success');
            this.ui.updateSelectionPanel(true);
        }
    }

    getIdleVillagers(faction = this.localFaction) {
        return this.units.filter(u => u.alive && !u.garrisoned && u.faction === faction && u.type === 'villager' && u.state === 'idle');
    }

    selectNextIdleVillager() {
        const idles = this.getIdleVillagers(this.localFaction);
        if (idles.length === 0) {
            this.ui.showNotification('Tüm köylüler çalışıyor! 👍', 'info');
            return;
        }
        this._idleCycleIdx = this._idleCycleIdx % idles.length;
        const v = idles[this._idleCycleIdx++];
        this.selectUnits([v], false);
        this.controls.focusOn(v.x, v.z);
    }

    findBestVillagerForPoint(x, z, faction = this.localFaction) {
        const idles = this.getIdleVillagers(faction);
        const pool = idles.length > 0 ? idles : this.units.filter(u => u.alive && !u.garrisoned && u.faction === faction && u.type === 'villager');
        if (pool.length === 0) return null;
        return pool.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    }

    getFactionScore(faction) {
        const f = this.factions[faction];
        const resScore = Math.floor((f.resources.wood + f.resources.food + f.resources.gold + f.resources.stone) * 0.15);
        const unitScore = this.units.filter(u => u.alive && u.faction === faction).length * 45;
        const bldScore = this.buildings.filter(b => b.alive && b.completed && b.faction === faction).length * 90;
        const techScore = f.techs.size * 120 + f.age * 350;
        return resScore + unitScore + bldScore + techScore;
    }

    // --- SEÇİM & FORMASYON ---
    clearSelection() {
        for (const u of this.selectedUnits) u.selected = false;
        this.selectedUnits = [];
        if (this.selectedBuilding) {
            this.selectedBuilding.selected = false;
            this.selectedBuilding = null;
        }
        this.ui.updateSelectionPanel(true);
    }

    selectUnits(units, additive = false) {
        if (!additive) {
            for (const u of this.selectedUnits) u.selected = false;
            this.selectedUnits = [];
        }
        if (this.selectedBuilding) {
            this.selectedBuilding.selected = false;
            this.selectedBuilding = null;
        }
        for (const u of units) {
            if (u.alive && !this.selectedUnits.includes(u)) {
                u.selected = true;
                this.selectedUnits.push(u);
            }
        }
        this.ui.updateSelectionPanel(true);
    }

    selectBuilding(building) {
        for (const u of this.selectedUnits) u.selected = false;
        this.selectedUnits = [];
        if (this.selectedBuilding && this.selectedBuilding !== building) {
            this.selectedBuilding.selected = false;
        }
        this.selectedBuilding = (building && building.alive) ? building : null;
        if (this.selectedBuilding) this.selectedBuilding.selected = true;
        this.ui.updateSelectionPanel(true);
    }

    setFormation(formationId) {
        this.currentFormation = formationId;
        this.ui.updateSelectionPanel(true);
    }

    togglePause() {
        this.paused = !this.paused;
        const btn = document.getElementById('btn-pause');
        if (btn) btn.textContent = this.paused ? '▶️ Devam' : '⏸️ Duraklat';
        this.ui.showNotification(this.paused ? 'Oyun duraklatıldı.' : 'Oyun devam ediyor.', 'info');
    }

    selectGroupByCategory(cat) {
        const lf = this.localFaction;
        let list = [];
        if (cat === 'villagers') list = this.units.filter(u => u.alive && !u.garrisoned && u.faction === lf && u.type === 'villager');
        else if (cat === 'army') list = this.units.filter(u => u.alive && !u.garrisoned && u.faction === lf && !u.isNaval && u.type !== 'villager');
        else if (cat === 'navy') list = this.units.filter(u => u.alive && u.faction === lf && u.isNaval);
        if (list.length === 0) {
            this.ui.showNotification('Bu kategoride henüz biriminiz yok.', 'info');
            return;
        }
        this.selectUnits(list, false);
        this.controls.focusOn(list[0].x, list[0].z);
    }

    notifyUnderAttack(x, z) {
        if (typeof x === 'number' && typeof z === 'number') {
            this.attackPings.push({ x, z, life: 4.5, maxLife: 4.5 });
            if (this.attackPings.length > 8) this.attackPings.shift();
        }
        if (this._attackAlertCooldown <= 0) {
            this._attackAlertCooldown = 9;
            this.ui.showNotification('⚔️ Saldırı altındayız! Mini haritadaki kırmızı alarma bak!', 'danger');
        }
    }

    onBuildingCompleted(building) {
        if (!building || building._completionNotified) return;
        building._completionNotified = true;
        if (this.isLocalFaction(building.faction)) {
            this.ui.showNotification(`✅ ${building.def.name} inşası tamamlandı!`, 'success');
            this.ui.updateSelectionPanel(true);
        }
    }

    onBuildingDestroyed(building) {
        if (this.selectedBuilding === building) {
            this.selectedBuilding = null;
            this.ui.updateSelectionPanel(true);
        }
        this._checkVictoryOrDefeat();
    }

    onUnitKilled(unit) {
        if (this.isEnemy(this.localFaction, unit.faction)) this._stats.killed++;
        else if (this.isLocalFaction(unit.faction)) this._stats.lost++;
        this._checkVictoryOrDefeat();
    }

    _checkVictoryOrDefeat() {
        if (this.gameOver || this.isNetClient()) return;

        // Elenen krallıkları bildir
        const aliveFactions = [];
        for (const fid of this.activeFactionIds) {
            if (this.isFactionAlive(fid)) {
                aliveFactions.push(fid);
            } else if (!this._eliminatedFactions.has(fid)) {
                this._eliminatedFactions.add(fid);
                const st = this.factions[fid];
                const fi = getFactionInfo(fid);
                const msg = `💀 ${fi.emoji} ${st?.playerName || fi.name} mağlup oldu!`;
                this.ui.showNotification(msg, 'warn');
                if (this.isNetHost()) this._netEventsQueue.push({ kind: 'notify', text: msg, style: 'warn' });
            }
        }

        // Yerel oyuncu elendiyse
        if (!aliveFactions.includes(this.localFaction) && this.activeFactionIds.length <= 2) {
            this.gameOver = true;
            this.paused = true;
            this.ui.showEndScreen(false, `Tüm binaların ve birliklerin yok edildi. Yok edilen düşman: ${this._stats.killed} • Kayıp: ${this._stats.lost}`);
            return;
        }

        // Kalan herkes tek bir faksiyon veya aynı takımsa zafer!
        let singleWinnerSide = aliveFactions.length <= 1;
        if (!singleWinnerSide && aliveFactions.length > 1) {
            const first = aliveFactions[0];
            singleWinnerSide = aliveFactions.every(f => this.isAlly(first, f));
        }
        if (singleWinnerSide) {
            const localWon = aliveFactions.some(f => this.isAlly(this.localFaction, f));
            const winNames = aliveFactions.map(f => `${getFactionInfo(f).emoji} ${this.factions[f]?.playerName || f}`).join(', ');
            this.gameOver = true;
            this.paused = true;
            const summary = localWon
                ? `Tüm rakipler yenildi! Kazanan: ${winNames} • Yok edilen düşman: ${this._stats.killed} • Kayıp: ${this._stats.lost}`
                : `Savaş sona erdi! Kazanan: ${winNames}`;
            this.ui.showEndScreen(localWon, summary);
            if (this.isNetHost()) {
                this._netEventsQueue.push({ kind: 'gameOver', winners: aliveFactions, winNames });
            }
        }
    }

    // --- ÇOK OYUNCULU KOMUT YÖNLENDİRME VE YETKİLİ SUNUCU SENKRONİZASYONU ---
    dispatchCommand(cmd) {
        if (!cmd) return null;
        if (this.isNetClient()) {
            this.net.sendCommand(cmd);
            return { ok: true, queuedNet: true };
        }
        return this.executeCommand(this.localFaction, cmd);
    }

    executeCommand(faction, cmd) {
        const state = this.factions[faction];
        if (!state || !cmd) return { ok: false, reason: 'Geçersiz komut.' };
        const getUnits = (ids) => (ids || []).map(id => this._findUnitById(id)).filter(u => u && u.alive && !u.garrisoned && u.faction === faction);

        switch (cmd.type) {
            case 'move':
            case 'attackMove': {
                const units = getUnits(cmd.unitIds);
                if (units.length === 0) return { ok: false };
                let cx = 0, cz = 0, maxR = 0.65;
                for (const u of units) { cx += u.x; cz += u.z; maxR = Math.max(maxR, u.def?.radius || 0.65); }
                cx /= units.length; cz /= units.length;
                const spacing = Math.max(2.5, maxR * 2.55);
                const offsets = computeFormationOffsets(units.length, cmd.formation || 'box', cmd.x - cx, cmd.z - cz, spacing);
                for (let i = 0; i < units.length; i++) {
                    const tx = Math.max(-HALF_MAP + 3, Math.min(HALF_MAP - 3, cmd.x + offsets[i].x));
                    const tz = Math.max(-HALF_MAP + 3, Math.min(HALF_MAP - 3, cmd.z + offsets[i].z));
                    const pf = units[i].isNaval ? this.waterPathfinder : this.pathfinder;
                    if (cmd.type === 'attackMove') units[i].commandAttackMove(tx, tz, pf);
                    else units[i].commandMove(tx, tz, pf);
                }
                return { ok: true };
            }
            case 'attack': {
                const units = getUnits(cmd.unitIds);
                const target = cmd.targetKind === 'building' ? this._findBuildingById(cmd.targetId) : this._findUnitById(cmd.targetId);
                if (!target || !target.alive || !this.isEnemy(faction, target.faction)) return { ok: false };
                for (const u of units) u.commandAttack(target, u.isNaval ? this.waterPathfinder : this.pathfinder);
                return { ok: true };
            }
            case 'gather': {
                const units = getUnits(cmd.unitIds);
                const res = this.world.resources[cmd.resourceIdx];
                if (!res || !res.alive) return { ok: false };
                for (const u of units) {
                    if (res.isFish && u.type === 'fishing_boat') u.commandGather(res, this.waterPathfinder);
                    else if (!res.isFish && u.type === 'villager') u.commandGather(res, this.pathfinder);
                    else u.commandMove(res.x, res.z, u.isNaval ? this.waterPathfinder : this.pathfinder);
                }
                return { ok: true };
            }
            case 'build': {
                const units = getUnits(cmd.unitIds);
                const b = this._findBuildingById(cmd.buildingId);
                if (!b || !b.alive || b.faction !== faction) return { ok: false };
                for (const u of units) if (u.type === 'villager') u.commandBuild(b, this.pathfinder);
                return { ok: true };
            }
            case 'farm': {
                const units = getUnits(cmd.unitIds);
                const b = this._findBuildingById(cmd.buildingId);
                if (!b || !b.alive || b.faction !== faction || !b.def.isFarm) return { ok: false };
                for (const u of units) if (u.type === 'villager') u.commandFarm(b, this.pathfinder);
                return { ok: true };
            }
            case 'board': {
                const units = getUnits(cmd.unitIds);
                const ship = this._findUnitById(cmd.targetId);
                if (!ship || !ship.alive || !ship.isTransport || ship.faction !== faction) return { ok: false };
                for (const u of units) if (!u.isNaval) u.commandBoard(ship, this.pathfinder);
                return { ok: true };
            }
            case 'heal': {
                const units = getUnits(cmd.unitIds);
                const target = this._findUnitById(cmd.targetId);
                if (!target || !target.alive || !this.isAlly(faction, target.faction)) return { ok: false };
                for (const u of units) if (u.type === 'monk') u.commandHeal(target, this.pathfinder);
                return { ok: true };
            }
            case 'fetchRelic': {
                const monk = this._findUnitById(cmd.unitId);
                const relic = this.world.relics[cmd.relicIdx];
                if (!monk || !monk.alive || monk.faction !== faction || !relic || !relic.alive) return { ok: false };
                monk.commandFetchRelic(relic, this.pathfinder);
                return { ok: true };
            }
            case 'deliverRelic': {
                const monk = this._findUnitById(cmd.unitId);
                const b = this._findBuildingById(cmd.buildingId);
                if (!monk || !monk.alive || monk.faction !== faction || !b || !b.alive || b.faction !== faction) return { ok: false };
                monk.dropoffTarget = b;
                monk.path = this.pathfinder.findPath(monk.x, monk.z, b.x, b.z);
                monk.state = 'deliverRelic';
                return { ok: true };
            }
            case 'unloadTransport': {
                const ship = this._findUnitById(cmd.unitId);
                if (!ship || !ship.alive || ship.faction !== faction) return { ok: false };
                ship.unloadCargo(this);
                return { ok: true };
            }
            case 'setStance': {
                const units = getUnits(cmd.unitIds);
                for (const u of units) u.stance = cmd.stance || 'aggressive';
                return { ok: true };
            }
            case 'stopUnits': {
                const units = getUnits(cmd.unitIds);
                for (const u of units) { u.state = 'idle'; u.path = []; u.attackTarget = null; u.attackMoveDest = null; }
                return { ok: true };
            }
            case 'placeBuilding': {
                const builderUnits = getUnits(cmd.builderIds);
                const b = this.placeBuilding(faction, cmd.buildingType, cmd.x, cmd.z, null, {
                    gateAngle: cmd.gateAngle,
                    builderUnits
                });
                return b ? { ok: true, building: b } : false;
            }
            case 'placeWallLine': {
                const list = this.placeWallLine(faction, cmd.points || []);
                return { ok: list.length > 0 };
            }
            case 'demolish': {
                const b = this._findBuildingById(cmd.buildingId);
                if (b) this.demolishBuilding(b, faction);
                return { ok: true };
            }
            case 'queueUnit': {
                const b = this._findBuildingById(cmd.buildingId);
                if (!b || !b.alive || b.faction !== faction) return { ok: false, reason: 'Bina bulunamadı.' };
                return b.queueUnit(cmd.unitType, state);
            }
            case 'cancelQueue': {
                const b = this._findBuildingById(cmd.buildingId);
                if (!b || !b.alive || b.faction !== faction) return { ok: false };
                const removed = b.cancelLastQueueItem(state);
                if (removed && this.isLocalFaction(faction)) {
                    this.ui.showNotification(`↩️ İptal edildi: ${removed.name} (Kaynaklar iade edildi)`, 'info');
                }
                return { ok: !!removed };
            }
            case 'queueTech': {
                const b = this._findBuildingById(cmd.buildingId);
                if (!b || !b.alive || b.faction !== faction) return { ok: false, reason: 'Bina bulunamadı.' };
                return b.queueTech(cmd.techId, state);
            }
            case 'queueAge': {
                const b = this._findBuildingById(cmd.buildingId);
                if (!b || !b.alive || b.faction !== faction) return { ok: false, reason: 'Bina bulunamadı.' };
                return b.queueAgeAdvance(state);
            }
            case 'marketTrade': {
                const b = this._findBuildingById(cmd.buildingId);
                if (!b || !b.alive || b.faction !== faction) return { ok: false, reason: 'Pazar bulunamadı.' };
                return b.executeMarketTrade(cmd.tradeId, state);
            }
            case 'townBell': {
                const b = this._findBuildingById(cmd.buildingId);
                if (!b || !b.alive || b.faction !== faction) return { ok: false };
                b.toggleTownBell(this);
                return { ok: true };
            }
            case 'setRally': {
                const b = this._findBuildingById(cmd.buildingId);
                if (!b || !b.alive || b.faction !== faction) return { ok: false };
                let targetObj = null;
                if (cmd.targetKind === 'resource') targetObj = this.world.resources[cmd.targetId] || null;
                else if (cmd.targetKind === 'building') targetObj = this._findBuildingById(cmd.targetId);
                else if (cmd.targetKind === 'relic') targetObj = this.world.relics[cmd.targetId] || null;
                b.setRallyPoint(cmd.x, cmd.z, targetObj);
                return { ok: true };
            }
            default:
                return { ok: false };
        }
    }

    sendChatMessage(text) {
        const clean = String(text || '').trim().slice(0, 180);
        if (!clean) return;
        const st = this.factions[this.localFaction];
        const fi = getFactionInfo(this.localFaction);
        const sender = `${fi.emoji} ${st?.playerName || fi.name}`;
        this.ui.appendChatMessage(sender, clean, fi.hex);
        if (this.net) {
            this.net.sendChat(sender, clean, fi.hex);
        }
    }

    _bindMultiplayerSession() {
        if (!this.net) return;
        this.net.onGameCommand = (faction, cmd) => {
            if (this.isNetHost()) {
                this.executeCommand(faction, cmd);
            }
        };
        this.net.onGameSnapshot = (snap) => {
            if (this.isNetClient()) {
                this._applyNetSnapshot(snap);
            }
        };
        this.net.onGameChat = (sender, text, colorHex) => {
            this.ui.appendChatMessage(sender, text, colorHex);
            this.ui.showNotification(`💬 ${sender}: ${text}`, 'info');
        };
        this.net.onPeerDisconnected = (slotInfo) => {
            const name = slotInfo?.name || slotInfo?.faction || 'Oyuncu';
            this.ui.showNotification(`⚠️ ${name} bağlantıyı kaybetti — Yapay Zeka devraldı!`, 'warn');
            if (this.isNetHost() && slotInfo?.faction && this.factions[slotInfo.faction]) {
                if (!this.ais.some(a => a.faction === slotInfo.faction)) {
                    this.ais.push(new EnemyAI(this, slotInfo.faction));
                }
            }
        };
        if (this.isNetHost()) {
            // İlk tam durumu hemen tüm istemcilere gönder
            setTimeout(() => this._broadcastNetSnapshot(true), 120);
        }
    }

    _broadcastNetSnapshot(full = false) {
        if (!this.isNetHost() || !this.net) return;
        const fSnap = {};
        for (const fid of this.activeFactionIds) {
            const st = this.factions[fid];
            fSnap[fid] = {
                r: [Math.round(st.resources.wood), Math.round(st.resources.food), Math.round(st.resources.gold), Math.round(st.resources.stone)],
                a: st.age,
                adv: st.advancingAge ? 1 : 0,
                t: Array.from(st.techs)
            };
        }
        const bSnap = [];
        for (const b of this.buildings) {
            if (!b.alive) continue;
            const q0 = b.queue[0];
            bSnap.push([
                b.netId, b.type, b.faction,
                Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10,
                Math.ceil(b.hp), b.maxHp,
                b.completed ? 1 : 0, Math.round(b.buildProgress),
                b.ageIndex,
                b.queue.length,
                q0 ? q0.name : '',
                q0 ? Math.round(((q0.duration - q0.remaining) / Math.max(0.1, q0.duration)) * 100) : 0,
                b.townBellActive ? 1 : 0,
                b.storedRelics || 0,
                b.garrisonedUnits ? b.garrisonedUnits.length : 0
            ]);
        }
        const uSnap = [];
        for (const u of this.units) {
            if (!u.alive) continue;
            uSnap.push([
                u.netId, u.type, u.faction,
                Math.round(u.x * 10) / 10, Math.round(u.z * 10) / 10,
                Math.round(u.facing * 100) / 100,
                Math.ceil(u.hp), u.maxHp,
                u.state,
                Math.round(u.carryAmount || 0),
                u.carryType || '',
                u.garrisoned ? 1 : 0,
                u.cargoUnits ? u.cargoUnits.length : 0
            ]);
        }
        const depleted = [];
        for (let i = 0; i < this.world.resources.length; i++) {
            if (!this.world.resources[i].alive) depleted.push(i);
        }
        const events = this._netEventsQueue.splice(0, this._netEventsQueue.length);
        this.net.broadcastSnapshot({
            e: Math.round(this.elapsed * 10) / 10,
            p: this.paused ? 1 : 0,
            sp: this.gameSpeed,
            f: fSnap,
            b: bSnap,
            u: uSnap,
            d: depleted,
            ev: events,
            full: full ? 1 : 0
        });
    }

    _applyNetSnapshot(snap) {
        if (!snap) return;
        this.elapsed = snap.e ?? this.elapsed;
        this.paused = !!snap.p;
        this.gameSpeed = snap.sp || 1;

        // 1. Faksiyon kaynak, çağ ve teknolojilerini senkronize et
        if (snap.f) {
            for (const [fid, fs] of Object.entries(snap.f)) {
                const st = this.factions[fid];
                if (!st) continue;
                st.resources.wood = fs.r[0];
                st.resources.food = fs.r[1];
                st.resources.gold = fs.r[2];
                st.resources.stone = fs.r[3];
                st.age = fs.a;
                st.advancingAge = !!fs.adv;
                st.techs = new Set(fs.t || []);
            }
        }

        // 2. Tükenen kaynakları senkronize et
        if (Array.isArray(snap.d)) {
            for (const idx of snap.d) {
                const r = this.world.resources[idx];
                if (r && r.alive) this.world.depleteResource(r, r.amount + 9999, this.pathfinder);
            }
        }

        // 3. Binaları senkronize et
        const seenB = new Set();
        for (const row of (snap.b || [])) {
            const [netId, type, faction, x, z, hp, maxHp, completed, buildProg, ageIdx, qLen, qName, qPct, bell, relics, garrCount] = row;
            seenB.add(netId);
            let b = this._netBuildingsById.get(netId);
            if (!b) {
                b = this._spawnBuildingRaw(type, faction, x, z, !!completed, { forcedNetId: netId });
            }
            b.hp = hp;
            b.maxHp = maxHp;
            const wasDone = b.completed;
            b.completed = !!completed;
            b.buildProgress = buildProg;
            if (!wasDone && b.completed) b._syncConstructionStage();
            if (b.ageIndex !== ageIdx) b.evolveToAge(ageIdx, true);
            b.townBellActive = !!bell;
            b.storedRelics = relics;
            b._netGarrisonCount = garrCount;
            if (qLen > 0) {
                b.queue = [{ kind: 'unit', name: qName || 'Üretim', duration: 100, remaining: Math.max(0, 100 - qPct) }];
                for (let k = 1; k < qLen; k++) b.queue.push({ kind: 'unit', name: 'Sırada', duration: 100, remaining: 100 });
            } else {
                b.queue = [];
            }
            if (!this._netFocusedInitial && faction === this.localFaction && type === 'towncenter') {
                this._netFocusedInitial = true;
                this.factionStartPos[faction] = { x: b.x, z: b.z };
                this.playerStartPos = { x: b.x, z: b.z };
                this.controls.focusOn(b.x, b.z);
            }
        }
        for (const [netId, b] of this._netBuildingsById.entries()) {
            if (!seenB.has(netId) && b.alive) {
                b.alive = false;
                b.selected = false;
                this.scene.remove(b.mesh);
                if (b.rallyMarker) this.scene.remove(b.rallyMarker);
                if (b.rallyLine) this.scene.remove(b.rallyLine);
                if (!b.def.walkable) {
                    const half = getBuildingHalfExtent(b.type);
                    this.pathfinder.setBoxBlocked(b.x, b.z, half, half, false);
                }
                if (this.selectedBuilding === b) this.selectedBuilding = null;
                this._netBuildingsById.delete(netId);
            }
        }

        // 4. Birimleri senkronize et (pürüzsüz interpolasyon!)
        const seenU = new Set();
        for (const row of (snap.u || [])) {
            const [netId, type, faction, x, z, rotY, hp, maxHp, state, carryAmt, carryType, garr] = row;
            seenU.add(netId);
            let u = this._netUnitsById.get(netId);
            if (!u) {
                const civId = this.factions[faction]?.civId || 'ottomans';
                const age = this.factions[faction]?.age || 0;
                u = this._registerUnit(new RTSUnit(this.scene, type, faction, x, z, age, this.assets, civId), netId);
            }
            if (u.faction !== faction) u.changeFaction(faction, this.localFaction);
            u._netX = x;
            u._netZ = z;
            u._netRot = rotY;
            u.hp = hp;
            u.maxHp = maxHp;
            u.state = state;
            u.carryAmount = carryAmt;
            u.carryType = carryType || null;
            u.garrisoned = !!garr;
            u._updateCarryVisual();
        }
        for (const [netId, u] of this._netUnitsById.entries()) {
            if (!seenU.has(netId) && u.alive) {
                u.alive = false;
                u.selected = false;
                this.scene.remove(u.mesh);
                this._netUnitsById.delete(netId);
            }
        }
        this.units = this.units.filter(u => u.alive);
        this.buildings = this.buildings.filter(b => b.alive);
        this.selectedUnits = this.selectedUnits.filter(u => u.alive && !u.garrisoned);

        // 5. Olayları işle
        for (const ev of (snap.ev || [])) {
            if (ev.kind === 'notify') {
                this.ui.showNotification(ev.text, ev.style || 'info');
            } else if (ev.kind === 'ageUp') {
                if (ev.faction === this.localFaction && this.audio) this.audio.playFanfare();
                this.ui.showNotification(`🎉 ${ev.name} ${AGES[ev.age]?.name || 'yeni çağ'} çağına geçti!`, ev.faction === this.localFaction ? 'success' : 'warn');
            } else if (ev.kind === 'gameOver' && !this.gameOver) {
                this.gameOver = true;
                this.paused = true;
                const won = (ev.winners || []).some(f => this.isAlly(this.localFaction, f));
                this.ui.showEndScreen(won, won ? `Tebrikler! Kazanan: ${ev.winNames}` : `Savaş sona erdi! Kazanan: ${ev.winNames}`);
            }
        }
    }

    // --- ANA GÜNCELLEME DÖNGÜSÜ ---
    update(dt) {
        this.controls.updateCamera(dt);

        if (this.isNetClient()) {
            this.world.update(dt, this.elapsed, this.controls.target.x, this.controls.target.z);
            this.world.updateFogOfWar(this.units, this.buildings, dt, this.localFaction, (a, b) => this.isAlly(a, b));
            for (let i = 0; i < this.buildings.length; i++) {
                const b = this.buildings[i];
                if (!b.alive) continue;
                b.mesh.visible = this.isAlly(this.localFaction, b.faction) || this.world.getFogState(b.x, b.z) >= 1;
                b.selectionRing.visible = b.selected && b.mesh.visible;
                if (b.rallyMarker && b.rallyLine) {
                    const sr = b.selected && b.alive && this.isLocalFaction(b.faction);
                    b.rallyMarker.visible = sr;
                    b.rallyLine.visible = sr;
                }
                b.updateHealthBar();
            }
            for (let i = 0; i < this.units.length; i++) {
                this.units[i].updateNetVisual(dt, this);
            }
            this.vfx.update(dt);
            this.ui.updateTopBar(this._currentFps, dt);
            this.ui.updateSelectionPanel(false, dt);
            this.ui.updateMinimap(dt);
            return;
        }

        if (this.paused) {
            this.ui.updateTopBar(this._currentFps, dt);
            return;
        }

        const simDt = dt * (this.gameSpeed || 1);
        this.elapsed += simDt;
        if (!this._treatyEndedNotified && this.treatyDuration > 0 && this.elapsed >= this.treatyDuration) {
            this._treatyEndedNotified = true;
            if (this.audio) this.audio.playFanfare();
            this.ui.showNotification('⚔️ Barış Süresi Sona Erdi! Savaş Başladı!', 'danger');
            if (this.isNetHost()) this._netEventsQueue.push({ kind: 'notify', text: '⚔️ Barış Süresi Sona Erdi! Savaş Başladı!', style: 'danger' });
        }
        this._attackAlertCooldown = Math.max(0, this._attackAlertCooldown - simDt);

        this.spatialGrid.clear();
        for (let i = 0; i < this.units.length; i++) {
            const u = this.units[i];
            if (u.alive && !u.garrisoned) this.spatialGrid.insert(u);
        }

        this.world.update(simDt, this.elapsed, this.controls.target.x, this.controls.target.z);
        this.world.updateFogOfWar(this.units, this.buildings, simDt, this.localFaction, (a, b) => this.isAlly(a, b));

        for (let i = this.attackPings.length - 1; i >= 0; i--) {
            this.attackPings[i].life -= dt;
            if (this.attackPings[i].life <= 0) this.attackPings.splice(i, 1);
        }

        for (let i = 0; i < this.buildings.length; i++) this.buildings[i].update(simDt, this);
        for (let i = 0; i < this.units.length; i++) this.units[i].update(simDt, this);

        const capUnits = Math.max(320, this.maxPopLimit * this.activeFactionIds.length + 80);
        if (this.units.length > capUnits) this.units = this.units.filter(u => u.alive || u.dying);
        if (this.buildings.length > Math.max(220, this.activeFactionIds.length * 70)) this.buildings = this.buildings.filter(b => b.alive);

        this.vfx.update(simDt);
        for (let i = 0; i < this.ais.length; i++) this.ais[i].update(simDt);

        if (this.isNetHost()) {
            this._netSyncTimer += dt;
            if (this._netSyncTimer >= 0.14) {
                this._netSyncTimer = 0;
                this._broadcastNetSnapshot(false);
            }
        }

        this.ui.updateTopBar(this._currentFps, dt);
        this.ui.updateSelectionPanel(false, dt);
        this.ui.updateMinimap(dt);
    }
}

export async function launchRTSMatch(pCiv = 'ottomans', eCiv = 'persians', settings = {}) {
    const lobby = document.getElementById('civ-lobby');
    const mpModal = document.getElementById('mp-modal');
    const overlay = document.getElementById('loading-overlay');
    const bar = document.getElementById('loading-bar-fill');
    const status = document.getElementById('loading-status');

    if (lobby) lobby.style.display = 'none';
    if (mpModal) mpModal.style.display = 'none';
    if (overlay) { overlay.style.display = 'flex'; overlay.style.opacity = '1'; }

    // 2-8 oyuncu için tüm seçilen medeniyetlerin 3B mimari modellerini önyükle!
    const mapMeta = getMapById(settings?.mapId || DEFAULT_MAP_ID);
    const effPlayerCiv = (!settings?.slots && (settings?.playerCount || 2) === 2 && mapMeta?.isCustom && mapMeta.spawns?.player?.civId && mapMeta.spawns.player.civId !== 'lobby')
        ? mapMeta.spawns.player.civId : pCiv;
    const effEnemyCiv = (!settings?.slots && (settings?.playerCount || 2) === 2 && mapMeta?.isCustom && mapMeta.spawns?.enemy?.civId && mapMeta.spawns.enemy.civId !== 'lobby')
        ? mapMeta.spawns.enemy.civId : eCiv;

    let preloadCivs;
    if (Array.isArray(settings?.slots) && settings.slots.length >= 2) {
        preloadCivs = Array.from(new Set(settings.slots.map(s => s.civId).filter(Boolean)));
    } else if ((Number(settings?.playerCount) || 2) > 2) {
        const allC = Object.keys(CIVILIZATIONS);
        const others = [effEnemyCiv, ...allC.filter(c => c !== effPlayerCiv && c !== effEnemyCiv)];
        preloadCivs = Array.from(new Set([effPlayerCiv, ...others.slice(0, Number(settings.playerCount) - 1)]));
    } else {
        preloadCivs = [effPlayerCiv, effEnemyCiv];
    }

    const assets = new AssetManager('../assets/models_ai', '../assets/models');
    await assets.preloadForMatch(preloadCivs, (done, total, label) => {
        if (bar) bar.style.width = `${Math.max(5, Math.round((done / Math.max(1, total)) * 100))}%`;
        if (status) status.textContent = `HD UV + AI Animasyonlu 3D Modeller Yükleniyor (${done}/${total}) — ${label}`;
    });

    if (status) status.textContent = '3D Harita ve İmparatorluk Kasabaları kuruluyor...';
    await new Promise((r) => requestAnimationFrame(r));

    window.__RTS_GAME__ = new RTSGame(assets, effPlayerCiv, effEnemyCiv, settings);

    if (overlay) {
        overlay.style.opacity = '0';
        setTimeout(() => { overlay.style.display = 'none'; }, 350);
    }
    return window.__RTS_GAME__;
}
