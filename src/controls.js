// ============================================================================
// controls.js — İzometrik RTS Kamera + Masaüstü & Tablet/Android Tam Dokunmatik Kontroller
// Dokunulduğunda ağaç kesme, taş/altın/yiyecek toplama, tarla, inşa, saldırı,
// çoklu kutu seçimi, harita kaydırma ve pinch-zoom desteği.
// ============================================================================

import * as THREE from 'three';
import { HALF_MAP, CELL_SIZE, BASE_COORD, ACTIVE_MAP_SIZE_PRESET, WATER_LEVEL, BUILDING_DEFS, hasResources, snapToBuildingGrid, getCivBuildingCost } from './config.js';
import { getTerrainHeight, isWaterAt, isBridgeAt } from './world.js';
import { computeFormationOffsets } from './physics.js';
import { createPlacementGhost } from './buildings.js';

export class RTSControls {
    constructor(game) {
        this.game = game;
        this.camera = game.camera;
        this.domElement = game.renderer.domElement;

        const startP = game.playerStartPos || { x: -BASE_COORD, z: BASE_COORD };
        this.target = new THREE.Vector3(startP.x, 0.65, startP.z);
        this.distance = 42;
        this.targetDistance = 42;
        this.yaw = Math.PI * 0.25;
        this.targetYaw = this.yaw;
        this.pitch = 0.88;

        this.keys = new Set();
        this.mouse = new THREE.Vector2();
        this.raycaster = new THREE.Raycaster();

        this.isDraggingBox = false;
        this.dragStart = { x: 0, y: 0 };
        this.isRotating = false;
        this.lastRotateX = 0;
        this.lastRotateY = 0;
        this.isRightDown = false;
        this.isPanningMouse = false;
        this.rightStart = { x: 0, y: 0 };
        this.lastPanX = 0;
        this.lastPanY = 0;
        this.targetPitch = this.pitch;
        this.lastClickTime = 0;
        this.lastClickUnitType = null;

        this.placingType = null;
        this.placementGhost = null;
        this.placementValid = false;
        this.placementPos = { x: 0, z: 0 };
        this.gatePlacementAngle = null;

        // AoE2 Sürükleyerek Sur Hattı Çekme Durumu
        this.isDraggingWall = false;
        this.wallDragStart = null;
        this.wallDragPoints = [];
        this.wallDragGhosts = [];

        // Toplanma noktası (Rally Point) ve Saldırarak İlerle (Attack-Move) modları
        this.settingRallyFor = null;
        this.attackMoveMode = false;
        this._waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER_LEVEL);

        // Dokunmatik mod: 'smart' (dokun=seç/topla/saldır, sürükle=kaydır) | 'box' (sürükle=çoklu seçim kutusu)
        this.touchMode = 'smart';
        this.touch = {
            mode: 'none',
            startX: 0, startY: 0,
            lastX: 0, lastY: 0,
            moved: false,
            lastDist: 0,
            lastAngle: 0,
            lastMidX: 0, lastMidY: 0
        };

        this.selectionBoxEl = document.getElementById('selection-box');
        this.selectionBoxLabelEl = document.getElementById('selection-box-label');
        this._longPressTimer = null;
        this.hoveredEntity = null;
        this._lastHoverTime = 0;
        this._rayTmpVec = new THREE.Vector3();

        this._bindEvents();
        this.updateCamera(0.016);
    }

    _bindEvents() {
        const el = this.domElement;

        window.addEventListener('keydown', (e) => {
            if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
            const k = e.key.toLowerCase();
            this.keys.add(k);

            if (k === 'escape') {
                if (this.placingType) this.cancelBuildPlacement();
                else if (this.settingRallyFor || this.attackMoveMode) {
                    this.settingRallyFor = null;
                    this.attackMoveMode = false;
                    this.domElement.style.cursor = 'default';
                } else this.game.clearSelection();
            } else if (k === 'r' && this.placingType === 'gate') {
                this.gatePlacementAngle = ((this.gatePlacementAngle ?? 0) + Math.PI / 4) % Math.PI;
                if (this.placementGhost) this.placementGhost.rotation.y = this.gatePlacementAngle;
                this.game.ui.showNotification(`⛩️ Kapı açısı: ${Math.round((this.gatePlacementAngle * 180) / Math.PI)}°`, 'info');
            } else if (k === 'f') {
                if (this.game.selectedUnits.some(u => u.alive && u.def.damage > 0)) {
                    this.startAttackMoveMode();
                }
            } else if (k === 'h') {
                const lf = this.game.localFaction;
                const tc = this.game.buildings.find(b => b.alive && b.faction === lf && b.type === 'towncenter');
                if (tc) this.focusOn(tc.x, tc.z);
            } else if (k === 'i' || k === '.') {
                this.game.selectNextIdleVillager();
            } else if (k === '1') {
                this.game.setFormation('line');
            } else if (k === '2') {
                this.game.setFormation('box');
            } else if (k === '3') {
                this.game.setFormation('wedge');
            } else if (k === ' ') {
                e.preventDefault();
                this.game.togglePause();
            }
        });

        window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
        window.addEventListener('blur', () => {
            this.keys.clear();
            this.isRotating = false;
            this.isRightDown = false;
            this.isPanningMouse = false;
            this.isDraggingBox = false;
            this.selectionBoxEl.style.display = 'none';
            this.touch.mode = 'none';
        });
        el.addEventListener('contextmenu', (e) => e.preventDefault());

        el.addEventListener('mousedown', (e) => this._onMouseDown(e));
        window.addEventListener('mousemove', (e) => this._onMouseMove(e));
        window.addEventListener('mouseup', (e) => this._onMouseUp(e));

        el.addEventListener('wheel', (e) => {
            e.preventDefault();
            this.zoomBy(e.deltaY * 0.038);
        }, { passive: false });

        // Tablet / Android Tam Dokunmatik Olaylar
        el.addEventListener('touchstart', (e) => this._onTouchStart(e), { passive: false });
        el.addEventListener('touchmove', (e) => this._onTouchMove(e), { passive: false });
        el.addEventListener('touchend', (e) => this._onTouchEnd(e), { passive: false });
        el.addEventListener('touchcancel', () => {
            this._cancelLongPress();
            this.touch.mode = 'none';
            this.selectionBoxEl.style.display = 'none';
            if (this.selectionBoxLabelEl) this.selectionBoxLabelEl.style.display = 'none';
        });
    }

    setTouchMode(mode) {
        this.touchMode = mode;
        const boxBtn = document.getElementById('btn-touch-box');
        if (boxBtn) boxBtn.classList.toggle('active-mode', mode === 'box');
    }

    zoomBy(delta) {
        const maxDist = Math.max(88, ACTIVE_MAP_SIZE_PRESET?.maxCamDist || 105);
        this.targetDistance = Math.max(15, Math.min(maxDist, this.targetDistance + delta));
    }

    rotateBy(rad) {
        this.targetYaw += rad;
    }

    focusOn(x, z) {
        this.target.x = Math.max(-HALF_MAP + 6, Math.min(HALF_MAP - 6, x));
        this.target.z = Math.max(-HALF_MAP + 6, Math.min(HALF_MAP - 6, z));
    }

    startBuildPlacement(type) {
        const def = BUILDING_DEFS[type];
        if (!def) return;
        const pState = this.game.factions.player;
        if (pState.age < def.age) {
            this.game.ui.showNotification('Bu bina için daha ileri bir çağ gerekiyor!', 'warn');
            return;
        }
        if (!hasResources(pState.resources, getCivBuildingCost(pState.civId, type))) {
            this.game.ui.showNotification('Bu bina için yeterli kaynak yok!', 'warn');
            return;
        }
        this.cancelBuildPlacement();
        this.settingRallyFor = null;
        this.attackMoveMode = false;
        this.placingType = type;
        this.gatePlacementAngle = null;
        this.placementGhost = createPlacementGhost(type);
        const sn = snapToBuildingGrid(type, this.target.x, this.target.z);
        this.placementPos.x = sn.x;
        this.placementPos.z = sn.z;
        this.placementGhost.position.set(sn.x, Math.max(WATER_LEVEL, getTerrainHeight(sn.x, sn.z)), sn.z);
        this.game.scene.add(this.placementGhost);
        const multiHint = type === 'wall'
            ? ' (Basılı tutup sürükleyerek tek seferde uzun sur hattı çekebilirsin! • Çıkış: Sağ Tık / ESC)'
            : type === 'gate'
                ? ' (Mevcut surun üstüne tıklayarak otomatik kapıya çevirebilir veya R ile döndürebilirsin!)'
                : def.multiPlace
                    ? ' (Seri inşa: birden fazla dizebilirsin • Çıkış: Sağ Tık/ESC/❌)'
                    : ' (İptal: Sağ Tık / ESC / ❌)';
        this.game.ui.showNotification(`${def.name} yerleştirme${multiHint}`, 'info');
    }

    startRallyPointMode(building) {
        if (!building || !building.alive) return;
        this.cancelBuildPlacement();
        this.attackMoveMode = false;
        this.settingRallyFor = building;
        this.domElement.style.cursor = 'crosshair';
        const hint = building.def.isDock
            ? '⚓ Tersane çıkış noktası için DENİZDEKİ bir noktaya veya BALIK SÜRÜSÜNE tıkla/dokun!'
            : `🚩 ${building.def.name} toplanma noktası için haritada bir yere veya kaynağa tıkla/dokun!`;
        this.game.ui.showNotification(hint, 'info');
    }

    startAttackMoveMode() {
        this.cancelBuildPlacement();
        this.settingRallyFor = null;
        this.attackMoveMode = true;
        this.domElement.style.cursor = 'crosshair';
        this.game.ui.showNotification('⚔️ Saldırarak İlerle: Hedef konuma sol tıkla / dokun (İptal: Sağ Tık / ESC)', 'info');
    }

    _clearWallDragPreview() {
        for (const g of this.wallDragGhosts) this.game.scene.remove(g);
        this.wallDragGhosts = [];
        this.wallDragPoints = [];
        this.isDraggingWall = false;
        this.wallDragStart = null;
    }

    _computeWallLine(x0, z0, x1, z1) {
        const s0 = snapToBuildingGrid('wall', x0, z0);
        const s1 = snapToBuildingGrid('wall', x1, z1);
        const dx = Math.round((s1.x - s0.x) / CELL_SIZE);
        const dz = Math.round((s1.z - s0.z) / CELL_SIZE);
        const steps = Math.max(Math.abs(dx), Math.abs(dz));
        if (steps === 0) return [{ x: s0.x, z: s0.z }];
        const pts = [];
        const maxSegs = 48;
        const limit = Math.min(steps, maxSegs);
        for (let i = 0; i <= limit; i++) {
            const t = i / steps;
            const gx = s0.x + Math.round(dx * t) * CELL_SIZE;
            const gz = s0.z + Math.round(dz * t) * CELL_SIZE;
            pts.push({ x: gx, z: gz });
        }
        return pts;
    }

    _updateWallDragPreview(endX, endZ) {
        for (const g of this.wallDragGhosts) this.game.scene.remove(g);
        this.wallDragGhosts = [];
        if (!this.wallDragStart) return;

        const pts = this._computeWallLine(this.wallDragStart.x, this.wallDragStart.z, endX, endZ);
        this.wallDragPoints = pts;
        const lf = this.game.localFaction;
        const fState = this.game.factions[lf];
        const cost = getCivBuildingCost(fState.civId, 'wall');
        const res = fState.resources;
        let usedWood = 0, usedStone = 0;

        const boxGeo = new THREE.BoxGeometry(CELL_SIZE - 0.14, 2.8, CELL_SIZE - 0.14);
        for (const p of pts) {
            const canPlace = this.game.canPlaceBuildingAt('wall', p.x, p.z, lf);
            const canAfford = (usedWood + (cost.wood || 0) <= res.wood) && (usedStone + (cost.stone || 0) <= res.stone);
            const ok = canPlace && canAfford;
            if (ok) {
                usedWood += cost.wood || 0;
                usedStone += cost.stone || 0;
            }
            const mat = new THREE.MeshBasicMaterial({
                color: ok ? 0x22c55e : canPlace ? 0xf59e0b : 0xef4444,
                transparent: true,
                opacity: 0.55
            });
            const m = new THREE.Mesh(boxGeo, mat);
            const gy = Math.max(WATER_LEVEL - 0.25, getTerrainHeight(p.x, p.z));
            m.position.set(p.x, gy + 1.4, p.z);
            this.game.scene.add(m);
            this.wallDragGhosts.push(m);
        }
    }

    cancelBuildPlacement() {
        this._clearWallDragPreview();
        if (this.placementGhost) {
            this.game.scene.remove(this.placementGhost);
            this.placementGhost = null;
        }
        this.placingType = null;
        this.gatePlacementAngle = null;
        this.settingRallyFor = null;
        this.attackMoveMode = false;
        this.domElement.style.cursor = 'default';
    }

    _updateMouseNDC(clientX, clientY) {
        const rect = this.domElement.getBoundingClientRect();
        this.mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    }

    _raycastTerrain(includeBridges = true) {
        this.raycaster.setFromCamera(this.mouse, this.camera);
        const targets = [this.game.world.terrain];
        if (includeBridges && this.game.world.bridgeDeckMeshes && this.game.world.bridgeDeckMeshes.length > 0) {
            targets.push(...this.game.world.bridgeDeckMeshes);
        }
        const hits = this.raycaster.intersectObjects(targets, false);
        return hits.length > 0 ? hits[0].point : null;
    }

    // Deniz yüzeyi (WATER_LEVEL) veya kara/köprü yüzeyi üzerinde kesin raycast (Gemiler köprü altına, kara birimleri köprü üstüne gider!)
    _raycastSurface(preferWater = false) {
        this.raycaster.setFromCamera(this.mouse, this.camera);
        const waterHit = new THREE.Vector3();
        const hasWaterPlane = this.raycaster.ray.intersectPlane(this._waterPlane, waterHit) !== null;
        if (preferWater && hasWaterPlane && Math.abs(waterHit.x) <= HALF_MAP && Math.abs(waterHit.z) <= HALF_MAP && isWaterAt(waterHit.x, waterHit.z)) {
            return waterHit;
        }
        const terrainHit = this._raycastTerrain(!preferWater);
        if (terrainHit) {
            if (!preferWater && isBridgeAt(terrainHit.x, terrainHit.z)) return terrainHit;
            if (isWaterAt(terrainHit.x, terrainHit.z) && hasWaterPlane) return waterHit;
            return terrainHit;
        }
        return hasWaterPlane ? waterHit : null;
    }

    _rayHitsSphere(cx, cy, cz, radius) {
        const ray = this.raycaster.ray;
        this._rayTmpVec.set(cx, cy, cz);
        // Kamera arkasındaki cisimleri ele
        const toCenterX = cx - ray.origin.x;
        const toCenterY = cy - ray.origin.y;
        const toCenterZ = cz - ray.origin.z;
        const proj = toCenterX * ray.direction.x + toCenterY * ray.direction.y + toCenterZ * ray.direction.z;
        if (proj < -radius) return -1;
        const dSq = ray.distanceSqToPoint(this._rayTmpVec);
        return dSq <= radius * radius ? proj : -1;
    }

    _fastHoverPick() {
        this.raycaster.setFromCamera(this.mouse, this.camera);
        let best = null;
        let bestProj = Infinity;
        for (let i = 0; i < this.game.units.length; i++) {
            const u = this.game.units[i];
            if (!u.alive || u.garrisoned || !u.mesh.visible) continue;
            const r = Math.max(1.25, (u.def.radius || 0.65) * 1.9);
            const proj = this._rayHitsSphere(u.x, u.y + (u.isNaval ? 1.4 : 1.0), u.z, r);
            if (proj >= 0 && proj < bestProj) { bestProj = proj; best = u; }
        }
        if (best) return best;
        for (let i = 0; i < this.game.buildings.length; i++) {
            const b = this.game.buildings[i];
            if (!b.alive || !b.mesh.visible) continue;
            const r = Math.max(2.4, (b.radius || 2.0) * 1.45);
            const proj = this._rayHitsSphere(b.x, b.y + 2.0, b.z, r);
            if (proj >= 0 && proj < bestProj) { bestProj = proj; best = b; }
        }
        return best;
    }

    _raycastEntities() {
        this.raycaster.setFromCamera(this.mouse, this.camera);
        const pickables = [];
        for (let i = 0; i < this.game.units.length; i++) {
            const u = this.game.units[i];
            if (!u.alive || u.garrisoned || !u.mesh.visible) continue;
            const r = Math.max(1.45, (u.def.radius || 0.65) * 2.2);
            if (this._rayHitsSphere(u.x, u.y + (u.isNaval ? 1.5 : 1.0), u.z, r) >= 0) pickables.push(u.mesh);
        }
        for (let i = 0; i < this.game.buildings.length; i++) {
            const b = this.game.buildings[i];
            if (!b.alive || !b.mesh.visible) continue;
            const r = Math.max(2.8, (b.radius || 2.0) * 1.65);
            if (this._rayHitsSphere(b.x, b.y + 2.2, b.z, r) >= 0) pickables.push(b.mesh);
        }
        for (let i = 0; i < this.game.world.resources.length; i++) {
            const res = this.game.world.resources[i];
            if (!res.alive || !res.mesh.visible) continue;
            const r = Math.max(1.8, (res.radius || 1.0) * 2.1);
            if (this._rayHitsSphere(res.x, res.y + 1.4, res.z, r) >= 0) pickables.push(res.mesh);
        }
        for (let i = 0; i < this.game.world.relics.length; i++) {
            const rl = this.game.world.relics[i];
            if (!rl.alive || !rl.mesh.visible) continue;
            if (this._rayHitsSphere(rl.x, rl.y + 1.0, rl.z, 1.8) >= 0) pickables.push(rl.mesh);
        }

        if (pickables.length === 0) return null;
        const hits = this.raycaster.intersectObjects(pickables, true);
        if (hits.length === 0) return null;

        for (const hit of hits) {
            const ud = hit.object.userData;
            if (ud.unit && ud.unit.alive) return { kind: 'unit', entity: ud.unit, point: hit.point };
            if (ud.relic && ud.relic.alive) return { kind: 'relic', entity: ud.relic, point: hit.point };
            if (ud.resourceNode && ud.resourceNode.alive) return { kind: 'resource', entity: ud.resourceNode, point: hit.point };
            if (ud.building && ud.building.alive) return { kind: 'building', entity: ud.building, point: hit.point };
        }
        return null;
    }

    _getUnitsInScreenBox(x1, y1, x2, y2) {
        const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
        const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
        const rect = this.domElement.getBoundingClientRect();
        const picked = [];
        const proj = new THREE.Vector3();
        const lf = this.game.localFaction;
        for (const u of this.game.units) {
            if (!u.alive || u.garrisoned || u.faction !== lf) continue;
            proj.set(u.x, u.y + 0.9, u.z).project(this.camera);
            if (proj.z > 1) continue;
            const sx = rect.left + (proj.x * 0.5 + 0.5) * rect.width;
            const sy = rect.top + (-proj.y * 0.5 + 0.5) * rect.height;
            if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) picked.push(u);
        }
        return picked;
    }

    _selectUnitsInScreenBox(x1, y1, x2, y2, additive = false, preferMilitary = false) {
        let picked = this._getUnitsInScreenBox(x1, y1, x2, y2);
        if (preferMilitary && picked.length > 0) {
            const soldiers = picked.filter(u => u.type !== 'villager');
            if (soldiers.length > 0) picked = soldiers;
        }
        this.game.selectUnits(picked, additive);
        return picked;
    }

    _cancelLongPress() {
        if (this._longPressTimer) {
            clearTimeout(this._longPressTimer);
            this._longPressTimer = null;
        }
    }

    // Ekran piksel kaydırmasını 1:1 doğal zemin kaydırmasına dönüştürür (eğim telafili, sıfır ters yön!)
    _panByScreenPixels(dxPx, dyPx) {
        const h = Math.max(300, this.domElement.clientHeight || window.innerHeight || 720);
        const worldPerPx = (this.distance * 1.05) / h;
        const pitchComp = 1 / Math.max(0.55, Math.sin(this.pitch));
        const dx = dxPx * worldPerPx;
        const dy = dyPx * worldPerPx * pitchComp;
        const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw);
        const rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
        this.target.x += -rightX * dx + fwdX * dy;
        this.target.z += -rightZ * dx + fwdZ * dy;
    }

    // --- FARE OLAYLARI ---
    _onMouseDown(e) {
        this._updateMouseNDC(e.clientX, e.clientY);

        // Orta tuş veya Alt + Sol tık -> Doğal 360° kamera döndürme & eğim
        if (e.button === 1 || (e.button === 0 && e.altKey)) {
            e.preventDefault();
            this.isRotating = true;
            this.lastRotateX = e.clientX;
            this.lastRotateY = e.clientY;
            return;
        }
        if (e.button === 2) {
            if (this.placingType || this.settingRallyFor || this.attackMoveMode) { this.cancelBuildPlacement(); return; }
            this.isRightDown = true;
            this.isPanningMouse = false;
            this.rightStart.x = e.clientX;
            this.rightStart.y = e.clientY;
            this.lastPanX = e.clientX;
            this.lastPanY = e.clientY;
            return;
        }
        if (e.button === 0) {
            if (this.placingType === 'wall') {
                this._updatePlacementGhost();
                this.isDraggingWall = true;
                this.wallDragStart = { x: this.placementPos.x, z: this.placementPos.z };
                this._updateWallDragPreview(this.placementPos.x, this.placementPos.z);
                return;
            }
            if (this.placingType) {
                const def = BUILDING_DEFS[this.placingType];
                const keepMulti = e.shiftKey || !!def?.multiPlace;
                this._tryPlaceAtCurrentRay(!keepMulti);
                return;
            }
            if (this.settingRallyFor) {
                this._applyRallyPointFor(this.settingRallyFor);
                this.settingRallyFor = null;
                this.domElement.style.cursor = 'default';
                return;
            }
            if (this.attackMoveMode) {
                const pt = this._raycastSurface(false);
                const units = this.game.selectedUnits.filter(u => u.alive && !u.garrisoned);
                if (pt && units.length > 0) this.issueAttackMoveOrder(units, pt.x, pt.z);
                this.attackMoveMode = false;
                this.domElement.style.cursor = 'default';
                return;
            }
            this.isDraggingBox = true;
            this.dragStart.x = e.clientX;
            this.dragStart.y = e.clientY;
        }
    }

    _onMouseMove(e) {
        this._updateMouseNDC(e.clientX, e.clientY);

        if (this.isRotating) {
            const dx = e.clientX - this.lastRotateX;
            const dy = e.clientY - this.lastRotateY;
            this.lastRotateX = e.clientX;
            this.lastRotateY = e.clientY;
            // Sağa sürükle -> harita sağa (saat yönünde) doğal döner!
            this.targetYaw += dx * 0.0068;
            this.targetPitch = Math.max(0.52, Math.min(1.32, this.targetPitch + dy * 0.0045));
            return;
        }

        if (this.isRightDown) {
            const moved = Math.hypot(e.clientX - this.rightStart.x, e.clientY - this.rightStart.y);
            if (!this.isPanningMouse && moved >= 7) {
                this.isPanningMouse = true;
                this.domElement.style.cursor = 'grabbing';
            }
            if (this.isPanningMouse) {
                this._panByScreenPixels(e.clientX - this.lastPanX, e.clientY - this.lastPanY);
                this.lastPanX = e.clientX;
                this.lastPanY = e.clientY;
                return;
            }
        }

        if (this.placingType && this.placementGhost) {
            this._updatePlacementGhost();
            if (this.isDraggingWall) {
                this._updateWallDragPreview(this.placementPos.x, this.placementPos.z);
            }
            return;
        }

        if (this.isDraggingBox) {
            const dx = Math.abs(e.clientX - this.dragStart.x);
            const dy = Math.abs(e.clientY - this.dragStart.y);
            if (dx > 6 || dy > 6) {
                this.selectionBoxEl.style.display = 'block';
                this.selectionBoxEl.style.left = `${Math.min(e.clientX, this.dragStart.x)}px`;
                this.selectionBoxEl.style.top = `${Math.min(e.clientY, this.dragStart.y)}px`;
                this.selectionBoxEl.style.width = `${dx}px`;
                this.selectionBoxEl.style.height = `${dy}px`;
            }
            return;
        }

        // Ultra-hızlı ray-sphere hover (65ms throttle — fare hareketinde 0 üçgen raycast, sıfır FPS düşüşü!)
        const now = performance.now();
        if (now - this._lastHoverTime < 65) return;
        this._lastHoverTime = now;
        const hovered = this._fastHoverPick();
        if (this.hoveredEntity && this.hoveredEntity !== hovered) this.hoveredEntity.hovered = false;
        if (hovered) {
            this.hoveredEntity = hovered;
            this.hoveredEntity.hovered = true;
        } else {
            this.hoveredEntity = null;
        }
    }

    _onMouseUp(e) {
        if (e.button === 1 || (e.button === 0 && this.isRotating)) {
            this.isRotating = false;
            return;
        }
        if (e.button === 2 && this.isRightDown) {
            const wasPanning = this.isPanningMouse;
            this.isRightDown = false;
            this.isPanningMouse = false;
            this.domElement.style.cursor = 'default';
            if (!wasPanning) {
                this._updateMouseNDC(e.clientX, e.clientY);
                this._handleContextAction(false);
            }
            return;
        }
        if (e.button === 0 && this.isDraggingWall) {
            const pts = [...this.wallDragPoints];
            this._clearWallDragPreview();
            const lf = this.game.localFaction;
            if (pts.length > 0) {
                this.game.dispatchCommand({ type: 'placeWallLine', points: pts });
            }
            const fState = this.game.factions[lf];
            const cost = getCivBuildingCost(fState.civId, 'wall');
            if (!hasResources(fState.resources, cost)) {
                this.cancelBuildPlacement();
            } else {
                this._updatePlacementGhost();
            }
            return;
        }
        if (e.button !== 0 || !this.isDraggingBox) return;

        this.isDraggingBox = false;
        this.selectionBoxEl.style.display = 'none';

        const dx = Math.abs(e.clientX - this.dragStart.x);
        const dy = Math.abs(e.clientY - this.dragStart.y);

        if (dx > 8 || dy > 8) {
            this._selectUnitsInScreenBox(this.dragStart.x, this.dragStart.y, e.clientX, e.clientY, e.shiftKey);
        } else {
            this._updateMouseNDC(e.clientX, e.clientY);
            const hit = this._raycastEntities();
            const lf = this.game.localFaction;
            if (hit && hit.kind === 'unit' && hit.entity.faction === lf) {
                this._handleUnitPick(hit.entity, e.shiftKey);
            } else if (hit && hit.kind === 'building' && hit.entity.faction === lf) {
                this.game.selectBuilding(hit.entity);
            } else if (!e.shiftKey) {
                this.game.clearSelection();
            }
        }
    }

    _handleUnitPick(unit, additive) {
        const now = performance.now();
        const lf = this.game.localFaction;
        if (now - this.lastClickTime < 360 && this.lastClickUnitType === unit.type) {
            const sameType = this.game.units.filter(u => u.alive && !u.garrisoned && u.faction === lf && u.type === unit.type);
            this.game.selectUnits(sameType, false);
        } else {
            this.game.selectUnits([unit], additive);
        }
        this.lastClickTime = now;
        this.lastClickUnitType = unit.type;
    }

    _updatePlacementGhost() {
        const isCoastal = !!BUILDING_DEFS[this.placingType]?.coastal;
        const allowShallow = this.placingType === 'wall' || this.placingType === 'gate' || this.placingType === 'tower';
        const pt = this._raycastSurface(isCoastal || allowShallow);
        if (!pt || !this.placementGhost) return;
        const sn = snapToBuildingGrid(this.placingType, pt.x, pt.z);
        this.placementPos.x = sn.x;
        this.placementPos.z = sn.z;
        const gy = (isCoastal || allowShallow) ? Math.max(WATER_LEVEL - 0.15, getTerrainHeight(sn.x, sn.z)) : getTerrainHeight(sn.x, sn.z);
        this.placementGhost.position.set(sn.x, gy, sn.z);
        this.placementValid = this.game.canPlaceBuildingAt(this.placingType, sn.x, sn.z, this.game.localFaction);
        const col = this.placementValid ? 0x22c55e : 0xef4444;
        this.placementGhost.userData.bodyMat.color.setHex(col);
        if (this.placementGhost.userData.borderMat) {
            this.placementGhost.userData.borderMat.color.setHex(this.placementValid ? 0x4ade80 : 0xf87171);
        }
    }

    _tryPlaceAtCurrentRay(cancelAfter = true) {
        this._updatePlacementGhost();
        if (this.placementValid) {
            const lf = this.game.localFaction;
            const opts = this.placingType === 'gate' && this.gatePlacementAngle !== null ? { gateAngle: this.gatePlacementAngle } : {};
            const builderIds = this.game.selectedUnits.filter(u => u.alive && u.type === 'villager').map(u => u.netId || u.id);
            const placed = this.game.dispatchCommand({
                type: 'placeBuilding',
                buildingType: this.placingType,
                x: this.placementPos.x,
                z: this.placementPos.z,
                gateAngle: opts.gateAngle ?? null,
                builderIds
            });
            if (placed !== false) {
                const def = BUILDING_DEFS[this.placingType];
                const fState = this.game.factions[lf];
                const cost = def ? getCivBuildingCost(fState.civId, this.placingType) : null;
                const canAffordAnother = def && hasResources(fState.resources, cost);
                if (cancelAfter || !canAffordAnother) {
                    this.cancelBuildPlacement();
                } else {
                    // Bir sonraki nizami kareyi anında yeniden değerlendir
                    this._updatePlacementGhost();
                }
            }
        } else {
            this.game.ui.showNotification('Buraya bina yerleştirilemez! Yeşil düz bir ızgara karesi seçin.', 'warn');
        }
    }

    // Tersane (deniz/balık) ve TÜM üretim binaları (kara/kaynak/tarla/inşaat) için tam Toplanma Noktası atama!
    _applyRallyPointFor(building) {
        if (!building || !building.alive || !building.def.trains || building.def.trains.length === 0) return;
        const hit = this._raycastEntities();
        const isDock = !!building.def.isDock;
        const lf = this.game.localFaction;
        const bId = building.netId || building.id;

        if (isDock) {
            if (hit && hit.kind === 'resource' && hit.entity.isFish) {
                const rIdx = this.game.world.resources.indexOf(hit.entity);
                this.game.dispatchCommand({ type: 'setRally', buildingId: bId, x: hit.entity.x, z: hit.entity.z, targetKind: 'resource', targetId: rIdx });
                this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0x38bdf8);
                this.game.ui.showNotification('⚓ Tersane çıkış noktası: Balık Sürüsü (Yeni balıkçılar otomatik avlanacak!)', 'success');
                this.game.ui.updateSelectionPanel(true);
                return;
            }
            const pt = this._raycastSurface(true);
            if (pt && isWaterAt(pt.x, pt.z)) {
                this.game.dispatchCommand({ type: 'setRally', buildingId: bId, x: pt.x, z: pt.z, targetKind: null, targetId: null });
                this.game.vfx.spawnWaypoint(pt.x, pt.z, 0x38bdf8);
                this.game.ui.showNotification('⚓ Tersane gemi çıkış/toplanma noktası denizde ayarlandı!', 'info');
                this.game.ui.updateSelectionPanel(true);
            } else {
                this.game.ui.showNotification('Tersane çıkış noktası deniz üzerine veya balık sürüsüne konulmalıdır!', 'warn');
            }
            return;
        }

        // Kara üretim binaları: kaynak / tarla / inşaat / kalıntı / kara zemini!
        if (hit && hit.kind === 'resource' && !hit.entity.isFish) {
            const rIdx = this.game.world.resources.indexOf(hit.entity);
            this.game.dispatchCommand({ type: 'setRally', buildingId: bId, x: hit.entity.x, z: hit.entity.z, targetKind: 'resource', targetId: rIdx });
            this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xfacc15);
            this.game.ui.showNotification(`🚩 ${building.def.name} çıkış noktası: ${hit.entity.name}`, 'info');
            this.game.ui.updateSelectionPanel(true);
            return;
        }
        if (hit && hit.kind === 'building' && hit.entity.faction === lf && (hit.entity.def.isFarm || !hit.entity.completed)) {
            this.game.dispatchCommand({ type: 'setRally', buildingId: bId, x: hit.entity.x, z: hit.entity.z, targetKind: 'building', targetId: hit.entity.netId || hit.entity.id });
            this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xfacc15);
            this.game.ui.showNotification(`🚩 ${building.def.name} çıkış noktası: ${hit.entity.def.name}`, 'info');
            this.game.ui.updateSelectionPanel(true);
            return;
        }
        if (hit && hit.kind === 'relic' && building.type === 'monastery') {
            const rlIdx = this.game.world.relics.indexOf(hit.entity);
            this.game.dispatchCommand({ type: 'setRally', buildingId: bId, x: hit.entity.x, z: hit.entity.z, targetKind: 'relic', targetId: rlIdx });
            this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xfacc15);
            this.game.ui.updateSelectionPanel(true);
            return;
        }
        const pt = this._raycastSurface(false);
        if (pt && !isWaterAt(pt.x, pt.z)) {
            this.game.dispatchCommand({ type: 'setRally', buildingId: bId, x: pt.x, z: pt.z, targetKind: null, targetId: null });
            this.game.vfx.spawnWaypoint(pt.x, pt.z, 0xfacc15);
            this.game.ui.showNotification(`🚩 ${building.def.name} toplanma noktası güncellendi!`, 'info');
            this.game.ui.updateSelectionPanel(true);
        } else {
            this.game.ui.showNotification('Kara binalarının toplanma noktası kara üzerinde olmalıdır!', 'warn');
        }
    }

    // --- AKILLI BAĞLAMSAL KOMUT (Hem Masaüstü Sağ Tık Hem Tablet Tek Dokunma!) ---
    _handleContextAction(isTouchTap = false) {
        const selectedUnits = this.game.selectedUnits.filter(u => u.alive && !u.garrisoned);
        const selectedBuilding = this.game.selectedBuilding && this.game.selectedBuilding.alive ? this.game.selectedBuilding : null;
        const hit = this._raycastEntities();
        const lf = this.game.localFaction;
        const toIds = (list) => list.map(u => u.netId || u.id);

        // A) TABLET/ANDROID TEK DOKUNMA AKILLI ÖNCELİKLER
        if (isTouchTap) {
            // 1. Dost birime dokunuldu: Taşıma gemisine bin, Rahip iyileştir veya seç!
            if (hit && hit.kind === 'unit' && hit.entity.faction === lf) {
                const landSelected = selectedUnits.filter(u => !u.isNaval);
                if (hit.entity.isTransport && landSelected.length > 0 && !selectedUnits.includes(hit.entity)) {
                    this.game.dispatchCommand({ type: 'board', unitIds: toIds(landSelected), targetId: hit.entity.netId || hit.entity.id });
                    this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0x38bdf8);
                    this.game.ui.showNotification(`⛴️ ${landSelected.length} birlik Taşıma Gemisine biniyor!`, 'info');
                    return;
                }
                const monks = selectedUnits.filter(u => u.type === 'monk');
                if (monks.length > 0 && hit.entity.hp < hit.entity.maxHp && !selectedUnits.includes(hit.entity)) {
                    this.game.dispatchCommand({ type: 'heal', unitIds: toIds(monks), targetId: hit.entity.netId || hit.entity.id });
                    this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0x4ade80);
                    return;
                }
                this._handleUnitPick(hit.entity, false);
                return;
            }

            // 2. Kaynağa (Ağaç / Taş / Altın / Böğürtlen / Geyik / Balık) dokunuldu!
            if (hit && hit.kind === 'resource') {
                const rIdx = this.game.world.resources.indexOf(hit.entity);
                if (hit.entity.isFish) {
                    let boats = selectedUnits.filter(u => u.type === 'fishing_boat');
                    if (boats.length === 0) {
                        const b = this.game.units.find(u => u.alive && u.faction === lf && u.type === 'fishing_boat');
                        if (b) { this.game.selectUnits([b], false); boats = [b]; }
                    }
                    if (boats.length > 0) {
                        this.game.dispatchCommand({ type: 'gather', unitIds: toIds(boats), resourceIdx: rIdx });
                        this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0x38bdf8);
                        this.game.ui.showNotification(`⛵ ${boats.length} Balıkçı Teknesi avlanmaya gitti!`, 'info');
                        return;
                    }
                }
                let villagers = selectedUnits.filter(u => u.type === 'villager');
                if (villagers.length === 0) {
                    const nearestV = this.game.findBestVillagerForPoint(hit.entity.x, hit.entity.z);
                    if (nearestV) {
                        this.game.selectUnits([nearestV], false);
                        villagers = [nearestV];
                    }
                }
                if (villagers.length > 0) {
                    this.game.dispatchCommand({ type: 'gather', unitIds: toIds(villagers), resourceIdx: rIdx });
                    this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xfacc15);
                    this.game.ui.showNotification(`⚒️ ${villagers.length} köylü → ${hit.entity.name}`, 'info');
                    return;
                }
            }

            // 3. Kutsal Kalıntıya dokunuldu
            if (hit && hit.kind === 'relic') {
                let monks = selectedUnits.filter(u => u.type === 'monk' && !u.carryingRelic);
                if (monks.length === 0) {
                    const freeMonk = this.game.units.find(u => u.alive && u.faction === lf && u.type === 'monk' && !u.carryingRelic);
                    if (freeMonk) { this.game.selectUnits([freeMonk], false); monks = [freeMonk]; }
                }
                if (monks.length > 0) {
                    const rlIdx = this.game.world.relics.indexOf(hit.entity);
                    this.game.dispatchCommand({ type: 'fetchRelic', unitId: monks[0].netId || monks[0].id, relicIdx: rlIdx });
                    this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xfacc15);
                    return;
                }
                this.game.ui.showNotification('Kutsal Kalıntıyı toplamak için Manastırdan Rahip yetiştirin!', 'info');
                return;
            }

            // 4. Dost binaya dokunuldu
            if (hit && hit.kind === 'building' && hit.entity.faction === lf) {
                const villagers = selectedUnits.filter(u => u.type === 'villager');
                const relicMonk = selectedUnits.find(u => u.type === 'monk' && u.carryingRelic);

                if (relicMonk && hit.entity.completed && hit.entity.def.acceptsRelic) {
                    this.game.dispatchCommand({ type: 'deliverRelic', unitId: relicMonk.netId || relicMonk.id, buildingId: hit.entity.netId || hit.entity.id });
                    this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xfacc15);
                    return;
                }
                if (villagers.length > 0 && (!hit.entity.completed || hit.entity.hp < hit.entity.maxHp)) {
                    this.game.dispatchCommand({ type: 'build', unitIds: toIds(villagers), buildingId: hit.entity.netId || hit.entity.id });
                    this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0x38bdf8);
                    return;
                }
                if (villagers.length > 0 && hit.entity.completed && hit.entity.def.isFarm) {
                    this.game.dispatchCommand({ type: 'farm', unitIds: toIds(villagers), buildingId: hit.entity.netId || hit.entity.id });
                    this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xfacc15);
                    return;
                }
                this.game.selectBuilding(hit.entity);
                return;
            }
        }

        // B) ORTAK KOMUTLAR (Sağ tık veya seçili birim varken düşman/zemin dokunuşu)
        if (selectedBuilding && selectedUnits.length === 0) {
            this._applyRallyPointFor(selectedBuilding);
            return;
        }

        if (selectedUnits.length === 0) return;

        // 1. Düşmana saldırı / Rahip dönüştürme (Wololo)
        if (hit && (hit.kind === 'unit' || hit.kind === 'building') && this.game.isEnemy(lf, hit.entity.faction)) {
            this.game.dispatchCommand({
                type: 'attack',
                unitIds: toIds(selectedUnits),
                targetKind: hit.kind,
                targetId: hit.entity.netId || hit.entity.id
            });
            this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xef4444);
            return;
        }

        // 2. Dost birime sağ tık (Taşıma Gemisine binme veya Rahip iyileştirme)
        if (hit && hit.kind === 'unit' && this.game.isAlly(lf, hit.entity.faction)) {
            if (hit.entity.isTransport && hit.entity.faction === lf) {
                const landUnits = selectedUnits.filter(u => !u.isNaval);
                if (landUnits.length > 0) {
                    this.game.dispatchCommand({ type: 'board', unitIds: toIds(landUnits), targetId: hit.entity.netId || hit.entity.id });
                    this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0x38bdf8);
                    return;
                }
            }
            const monks = selectedUnits.filter(u => u.type === 'monk');
            if (monks.length > 0) {
                this.game.dispatchCommand({ type: 'heal', unitIds: toIds(monks), targetId: hit.entity.netId || hit.entity.id });
                this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0x4ade80);
                return;
            }
        }

        // 3. Kutsal Kalıntıya sağ tık
        if (hit && hit.kind === 'relic') {
            const monk = selectedUnits.find(u => u.type === 'monk' && !u.carryingRelic);
            if (monk) {
                const rlIdx = this.game.world.relics.indexOf(hit.entity);
                this.game.dispatchCommand({ type: 'fetchRelic', unitId: monk.netId || monk.id, relicIdx: rlIdx });
                this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xfacc15);
                return;
            }
        }

        // 4. Kaynağa sağ tık (Ağaç kesme, Taş/Altın kazma, Böğürtlen/Geyik, Balık)
        if (hit && hit.kind === 'resource') {
            const rIdx = this.game.world.resources.indexOf(hit.entity);
            const assigned = selectedUnits.some(u => (hit.entity.isFish && u.type === 'fishing_boat') || (!hit.entity.isFish && u.type === 'villager'));
            this.game.dispatchCommand({ type: 'gather', unitIds: toIds(selectedUnits), resourceIdx: rIdx });
            this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, assigned ? 0xfacc15 : 0x4ade80);
            return;
        }

        // 5. Dost binaya sağ tık (İnşa, Onarım, Tarla Biçme veya Kalıntı Teslimi)
        if (hit && hit.kind === 'building' && hit.entity.faction === lf) {
            const relicMonk = selectedUnits.find(u => u.type === 'monk' && u.carryingRelic);
            if (relicMonk && hit.entity.completed && hit.entity.def.acceptsRelic) {
                this.game.dispatchCommand({ type: 'deliverRelic', unitId: relicMonk.netId || relicMonk.id, buildingId: hit.entity.netId || hit.entity.id });
                this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xfacc15);
                return;
            }
            if (!hit.entity.completed || hit.entity.hp < hit.entity.maxHp) {
                const vils = selectedUnits.filter(u => u.type === 'villager');
                if (vils.length > 0) this.game.dispatchCommand({ type: 'build', unitIds: toIds(vils), buildingId: hit.entity.netId || hit.entity.id });
                this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0x38bdf8);
                return;
            }
            if (hit.entity.completed && hit.entity.def.isFarm) {
                const vils = selectedUnits.filter(u => u.type === 'villager');
                if (vils.length > 0) this.game.dispatchCommand({ type: 'farm', unitIds: toIds(vils), buildingId: hit.entity.netId || hit.entity.id });
                this.game.vfx.spawnWaypoint(hit.entity.x, hit.entity.z, 0xfacc15);
                return;
            }
        }

        // 6. Zemine / Denize hareket (Formasyonlu — gemiler için su yüzeyi kesin raycast!)
        const allNaval = selectedUnits.every(u => u.isNaval);
        const pt = this._raycastSurface(allNaval);
        if (pt) this.issueMoveOrder(selectedUnits, pt.x, pt.z);
    }

    issueAttackMoveOrder(units, destX, destZ) {
        if (units.length === 0) return;
        this.game.dispatchCommand({
            type: 'attackMove',
            unitIds: units.map(u => u.netId || u.id),
            x: destX,
            z: destZ,
            formation: this.game.currentFormation
        });
        this.game.vfx.spawnWaypoint(destX, destZ, 0xef4444);
    }

    issueMoveOrder(units, destX, destZ) {
        if (units.length === 0) return;
        this.game.dispatchCommand({
            type: 'move',
            unitIds: units.map(u => u.netId || u.id),
            x: destX,
            z: destZ,
            formation: this.game.currentFormation
        });
        this.game.vfx.spawnWaypoint(destX, destZ, 0x4ade80);
    }

    // --- TABLET & ANDROID DOKUNMATİK KONTROLLERİ (Basılı Tut + Sürükle = Çoklu Asker Seçimi!) ---
    _onTouchStart(e) {
        e.preventDefault();
        this._cancelLongPress();
        if (e.touches.length === 1) {
            const t = e.touches[0];
            this.touch.mode = this.touchMode === 'box' ? 'box' : 'single';
            this.touch.startX = t.clientX;
            this.touch.startY = t.clientY;
            this.touch.lastX = t.clientX;
            this.touch.lastY = t.clientY;
            this.touch.moved = false;
            this.touch.longPressTriggered = false;
            this._updateMouseNDC(t.clientX, t.clientY);
            if (this.placingType) {
                this._updatePlacementGhost();
                if (this.placingType === 'wall') {
                    this.isDraggingWall = true;
                    this.wallDragStart = { x: this.placementPos.x, z: this.placementPos.z };
                    this._updateWallDragPreview(this.placementPos.x, this.placementPos.z);
                }
            } else if (this.touch.mode === 'single' && !this.settingRallyFor && !this.attackMoveMode) {
                // 260 ms basılı tutunca otomatik Çoklu Asker/Birim Kutu Seçimi açılır!
                this._longPressTimer = setTimeout(() => {
                    this._longPressTimer = null;
                    if (this.touch.mode === 'single' && !this.touch.moved) {
                        this.touch.mode = 'box';
                        this.touch.longPressTriggered = true;
                        if (navigator.vibrate) { try { navigator.vibrate(25); } catch (_) {} }
                        this.selectionBoxEl.style.display = 'block';
                        this.selectionBoxEl.style.left = `${this.touch.startX - 18}px`;
                        this.selectionBoxEl.style.top = `${this.touch.startY - 18}px`;
                        this.selectionBoxEl.style.width = '36px';
                        this.selectionBoxEl.style.height = '36px';
                        if (this.selectionBoxLabelEl) {
                            this.selectionBoxLabelEl.style.display = 'inline-block';
                            this.selectionBoxLabelEl.textContent = '🟦 Sürükle: Çoklu Seçim';
                        }
                    }
                }, 260);
            }
        } else if (e.touches.length === 2) {
            const [t1, t2] = e.touches;
            this.touch.mode = 'pinch';
            this.selectionBoxEl.style.display = 'none';
            if (this.selectionBoxLabelEl) this.selectionBoxLabelEl.style.display = 'none';
            this.touch.lastDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
            this.touch.lastAngle = Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX);
            this.touch.lastMidX = (t1.clientX + t2.clientX) / 2;
            this.touch.lastMidY = (t1.clientY + t2.clientY) / 2;
        }
    }

    _onTouchMove(e) {
        e.preventDefault();
        if (e.touches.length === 1 && (this.touch.mode === 'single' || this.touch.mode === 'box' || this.touch.mode === 'pan_continue')) {
            const t = e.touches[0];
            const totalMove = Math.hypot(t.clientX - this.touch.startX, t.clientY - this.touch.startY);
            if (totalMove > 10) {
                this.touch.moved = true;
                if (this.touch.mode === 'single') this._cancelLongPress();
            }

            if (this.placingType) {
                this._updateMouseNDC(t.clientX, t.clientY);
                this._updatePlacementGhost();
                if (this.isDraggingWall) {
                    this._updateWallDragPreview(this.placementPos.x, this.placementPos.z);
                }
                return;
            }

            if (this.touch.mode === 'box' && (this.touch.moved || this.touch.longPressTriggered)) {
                this.selectionBoxEl.style.display = 'block';
                const minX = Math.min(t.clientX, this.touch.startX);
                const minY = Math.min(t.clientY, this.touch.startY);
                const w = Math.max(12, Math.abs(t.clientX - this.touch.startX));
                const h = Math.max(12, Math.abs(t.clientY - this.touch.startY));
                this.selectionBoxEl.style.left = `${minX}px`;
                this.selectionBoxEl.style.top = `${minY}px`;
                this.selectionBoxEl.style.width = `${w}px`;
                this.selectionBoxEl.style.height = `${h}px`;
                if (this.selectionBoxLabelEl) {
                    const inBox = this._getUnitsInScreenBox(this.touch.startX, this.touch.startY, t.clientX, t.clientY);
                    const soldiers = inBox.filter(u => u.type !== 'villager');
                    const cnt = soldiers.length > 0 ? soldiers.length : inBox.length;
                    this.selectionBoxLabelEl.style.display = 'inline-block';
                    this.selectionBoxLabelEl.textContent = cnt > 0
                        ? (soldiers.length > 0 ? `⚔️ ${cnt} Asker` : `⚒️ ${cnt} Köylü`)
                        : '🟦 Sürükle: Çoklu Seçim';
                }
            } else if ((this.touch.mode === 'single' && this.touch.moved) || this.touch.mode === 'pan_continue') {
                // Tek parmakla 1:1 doğal harita kaydırma (eğim telafili!)
                this._panByScreenPixels(t.clientX - this.touch.lastX, t.clientY - this.touch.lastY);
            }

            this.touch.lastX = t.clientX;
            this.touch.lastY = t.clientY;

        } else if (e.touches.length === 2 && this.touch.mode === 'pinch') {
            this._cancelLongPress();
            const [t1, t2] = e.touches;
            const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
            const angle = Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX);
            const midX = (t1.clientX + t2.clientX) / 2;
            const midY = (t1.clientY + t2.clientY) / 2;

            // Pinch zoom
            const dDist = dist - this.touch.lastDist;
            this.zoomBy(-dDist * 0.14);

            // İki parmakla DOĞAL harita döndürme (parmak yönüyle 1:1 uyumlu + yanlışlıkla dönmeyi önleyen ölü bölge!)
            let dAng = angle - this.touch.lastAngle;
            if (dAng > Math.PI) dAng -= Math.PI * 2;
            if (dAng < -Math.PI) dAng += Math.PI * 2;
            if (Math.abs(dAng) > 0.012 && Math.abs(dAng) < 0.45 && Math.abs(dAng) * 70 > Math.abs(dDist) * 0.35) {
                this.targetYaw += dAng * 0.95;
            }

            // İki parmakla 1:1 doğal kaydırma
            this._panByScreenPixels(midX - this.touch.lastMidX, midY - this.touch.lastMidY);

            this.touch.lastDist = dist;
            this.touch.lastAngle = angle;
            this.touch.lastMidX = midX;
            this.touch.lastMidY = midY;
        }
    }

    _onTouchEnd(e) {
        e.preventDefault();
        this._cancelLongPress();
        if (this.isDraggingWall) {
            const pts = [...this.wallDragPoints];
            this._clearWallDragPreview();
            const lf = this.game.localFaction;
            if (pts.length > 0) this.game.dispatchCommand({ type: 'placeWallLine', points: pts });
            const fState = this.game.factions[lf];
            const cost = getCivBuildingCost(fState.civId, 'wall');
            if (!hasResources(fState.resources, cost)) this.cancelBuildPlacement();
            if (e.touches.length === 0) this.touch.mode = 'none';
            return;
        }
        if (this.touch.mode === 'pinch' && e.touches.length === 1) {
            // İki parmaktan birini kaldırınca zıplamadan/yanlış tıklamadan tek parmak kaydırmaya geç!
            const rem = e.touches[0];
            this.touch.mode = 'pan_continue';
            this.touch.moved = true;
            this.touch.lastX = rem.clientX;
            this.touch.lastY = rem.clientY;
            return;
        }
        if (this.touch.mode === 'box') {
            this.selectionBoxEl.style.display = 'none';
            if (this.selectionBoxLabelEl) this.selectionBoxLabelEl.style.display = 'none';
            if (this.touch.moved) {
                const picked = this._selectUnitsInScreenBox(this.touch.startX, this.touch.startY, this.touch.lastX, this.touch.lastY, false, true);
                if (picked.length > 0) {
                    const isMil = picked.some(u => u.type !== 'villager');
                    this.game.ui.showNotification(isMil ? `⚔️ ${picked.length} asker seçildi!` : `⚒️ ${picked.length} köylü seçildi!`, 'info');
                }
                this.setTouchMode('smart');
            }
        } else if (this.touch.mode === 'single' && !this.touch.moved) {
            this._updateMouseNDC(this.touch.startX, this.touch.startY);
            if (this.placingType) {
                const def = BUILDING_DEFS[this.placingType];
                this._tryPlaceAtCurrentRay(!def?.multiPlace);
            } else if (this.settingRallyFor) {
                this._applyRallyPointFor(this.settingRallyFor);
                this.settingRallyFor = null;
                this.domElement.style.cursor = 'default';
            } else if (this.attackMoveMode) {
                const pt = this._raycastSurface(false);
                const units = this.game.selectedUnits.filter(u => u.alive && !u.garrisoned);
                if (pt && units.length > 0) this.issueAttackMoveOrder(units, pt.x, pt.z);
                this.attackMoveMode = false;
                this.domElement.style.cursor = 'default';
            } else {
                // Akıllı tek dokunma: ağaç kes, taş/altın topla, seç, inşa et, saldır veya yürü!
                this._handleContextAction(true);
            }
        }
        if (e.touches.length === 0) this.touch.mode = 'none';
    }

    updateCamera(dt) {
        if (this.keys.has('q')) this.targetYaw -= dt * 1.45;
        if (this.keys.has('e')) this.targetYaw += dt * 1.45;

        this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 10);
        this.pitch += (this.targetPitch - this.pitch) * Math.min(1, dt * 10);
        this.distance += (this.targetDistance - this.distance) * Math.min(1, dt * 10);

        let forward = 0, right = 0;
        if (this.keys.has('w') || this.keys.has('arrowup')) forward += 1;
        if (this.keys.has('s') || this.keys.has('arrowdown')) forward -= 1;
        if (this.keys.has('d') || this.keys.has('arrowright')) right += 1;
        if (this.keys.has('a') || this.keys.has('arrowleft')) right -= 1;

        const panSpeed = (24 + this.distance * 0.45) * dt;
        if (forward !== 0 || right !== 0) {
            const len = Math.hypot(forward, right);
            forward /= len; right /= len;
            const fwdX = -Math.sin(this.yaw), fwdZ = -Math.cos(this.yaw);
            const rightX = Math.cos(this.yaw), rightZ = -Math.sin(this.yaw);
            this.target.x += (fwdX * forward + rightX * right) * panSpeed;
            this.target.z += (fwdZ * forward + rightZ * right) * panSpeed;
        }

        this.target.x = Math.max(-HALF_MAP + 5, Math.min(HALF_MAP - 5, this.target.x));
        this.target.z = Math.max(-HALF_MAP + 5, Math.min(HALF_MAP - 5, this.target.z));
        this.target.y = getTerrainHeight(this.target.x, this.target.z);

        const horiz = Math.cos(this.pitch) * this.distance;
        const vert = Math.sin(this.pitch) * this.distance;
        this.camera.position.set(
            this.target.x + Math.sin(this.yaw) * horiz,
            this.target.y + vert,
            this.target.z + Math.cos(this.yaw) * horiz
        );
        this.camera.lookAt(this.target);
    }
}
