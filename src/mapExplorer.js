// ============================================================================
// mapExplorer.js — Oyun Başlamadan Önce Etkileşimli 3B Harita Gezinti Modu
// Gerçek 3B arazi, hareketli su, taş köprüler, ormanlar, madenler, biyom gökyüzü ve
// tıklanabilir mini-harita ile 50 haritanın tamamında anında (~0.3 sn) özgürce gezinin!
// ============================================================================

import * as THREE from 'three';
import { MAP_SIZE, HALF_MAP, BASE_COORD, MAP_SCALE, ACTIVE_MAP_SIZE_PRESET, WATER_LEVEL } from './config.js';
import { getAllMaps, getMapById } from './maps.js';
import { WorldManager, setActiveMap, getTerrainHeight } from './world.js';
import { renderTopographicMapCanvas } from './mapPreview.js';

export class MapExplorer3D {
    constructor(containerEl, opts = {}) {
        this.container = containerEl;
        this.onMapChange = opts.onMapChange || null;
        this.onStartMatch = opts.onStartMatch || null;
        this.onClose = opts.onClose || null;

        this.currentMap = null;
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.world = null;
        this.markersGroup = null;

        // Kamera durumu (RTS tarzı özgür 360° gezinti)
        this.target = new THREE.Vector3(0, 0, 0);
        this.distance = 86;
        this.pitch = 0.78;
        this.yaw = Math.PI * 0.25;
        this.keys = new Set();

        this._dragging = false;
        this._dragMode = 'pan'; // 'pan' | 'orbit'
        this._lastX = 0;
        this._lastY = 0;
        this._pinchDist = 0;
        this._rafId = null;
        this._lastTime = performance.now();
        this._elapsed = 0;
        this._disposed = false;

        this._minimapCanvas = document.getElementById('explorer-minimap');
        this._minimapBase = document.createElement('canvas');
        this._minimapBase.width = 160;
        this._minimapBase.height = 160;
        this._minimapDrag = false;

        this._initRenderer();
        this._bindEvents();
    }

    _initRenderer() {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.camera = new THREE.PerspectiveCamera(45, w / Math.max(1, h), 1, Math.max(600, ACTIVE_MAP_SIZE_PRESET?.camFar || 700));
        this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        this.renderer.setSize(w, h);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.08;

        this.container.innerHTML = '';
        this.container.appendChild(this.renderer.domElement);
    }

    loadMap(mapId) {
        if (this._disposed) return;
        this._disposeScene();

        this.currentMap = setActiveMap(mapId);
        if (this.camera) {
            this.camera.far = Math.max(600, (ACTIVE_MAP_SIZE_PRESET?.camFar || 700) + 180);
            this.camera.updateProjectionMatrix();
        }
        this.scene = new THREE.Scene();

        // Gerçek 3B dünya (GLB beklemeden anlık açılır, Savaş Sisi kapalı!)
        this.world = new WorldManager(this.scene, null);
        if (this.world.fogMesh) this.world.fogMesh.visible = false;
        this.world.populateResources(null);

        // Başlangıç Kasabaları (Mavi SW & Kızıl NE) 3B Holografik İşaretçileri
        this._createBaseMarkers();

        // Kuşbakışı başlangıç açısı
        this.resetOverview();

        // Etkileşimli mini-harita tabanını çiz
        renderTopographicMapCanvas(this._minimapBase, this.currentMap, {
            showGroves: true,
            showRoads: true,
            showBases: true,
            showGold: true,
            showLabels: false,
            hillshade: true
        });
        this._drawMinimap();

        if (this.onMapChange) this.onMapChange(this.currentMap);
        if (this._rafId === null) {
            this._lastTime = performance.now();
            this._loop();
        }
    }

    _createBaseMarkers() {
        this.markersGroup = new THREE.Group();
        const addBeacon = (x, z, colorHex) => {
            const y = Math.max(WATER_LEVEL, getTerrainHeight(x, z)) + 0.18;
            const ring = new THREE.Mesh(
                new THREE.RingGeometry(11.5, 13.0, 40),
                new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.set(x, y, z);
            this.markersGroup.add(ring);

            const inner = new THREE.Mesh(
                new THREE.RingGeometry(2.6, 3.6, 28),
                new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
            );
            inner.rotation.x = -Math.PI / 2;
            inner.position.set(x, y + 0.04, z);
            this.markersGroup.add(inner);

            const pillar = new THREE.Mesh(
                new THREE.CylinderGeometry(0.35, 0.7, 9.5, 12),
                new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.45 })
            );
            pillar.position.set(x, y + 4.75, z);
            this.markersGroup.add(pillar);
        };
        const pSp = this.currentMap?.isCustom && this.currentMap.spawns?.player ? this.currentMap.spawns.player : { x: -BASE_COORD, z: BASE_COORD };
        const eSp = this.currentMap?.isCustom && this.currentMap.spawns?.enemy ? this.currentMap.spawns.enemy : { x: BASE_COORD, z: -BASE_COORD };
        addBeacon(pSp.x, pSp.z, 0x3b82f6);
        addBeacon(eSp.x, eSp.z, 0xef4444);

        // Özel haritaya yerleştirilmiş köy binalarının 3B önizleme bloklarını da göster!
        if (this.currentMap?.isCustom && Array.isArray(this.currentMap.customBuildings)) {
            for (const cb of this.currentMap.customBuildings) {
                const by = Math.max(WATER_LEVEL, getTerrainHeight(cb.x, cb.z));
                const bMesh = new THREE.Mesh(
                    new THREE.BoxGeometry(3.4, 3.2, 3.4),
                    new THREE.MeshStandardMaterial({ color: cb.faction === 'player' ? 0x3b82f6 : 0xef4444, roughness: 0.65 })
                );
                bMesh.position.set(cb.x, by + 1.6, cb.z);
                bMesh.castShadow = true;
                this.markersGroup.add(bMesh);
            }
        }
        this.scene.add(this.markersGroup);
    }

    resetOverview() {
        this.target.set(0, 0, 0);
        this.distance = Math.round(104 * Math.max(0.92, Math.min(2.35, MAP_SCALE)));
        this.pitch = 0.88;
        this.yaw = Math.PI * 0.25;
        this._updateCamera();
    }

    focusBase(isPlayer = true) {
        const sp = this.currentMap?.isCustom ? this.currentMap.spawns?.[isPlayer ? 'player' : 'enemy'] : null;
        const bx = sp ? sp.x : (isPlayer ? -BASE_COORD : BASE_COORD);
        const bz = sp ? sp.z : (isPlayer ? BASE_COORD : -BASE_COORD);
        this.focusAt(bx, bz, 46);
    }

    focusAt(wx, wz, dist = 48) {
        const maxD = Math.max(150, Math.round(MAP_SIZE * 0.92));
        this.target.set(wx, 0, wz);
        this.distance = Math.max(24, Math.min(maxD, dist));
        this.pitch = 0.74;
        this._updateCamera();
    }

    stepMap(delta) {
        if (!this.currentMap) return;
        const all = getAllMaps();
        const idx = all.findIndex(m => m.id === this.currentMap.id);
        const nextIdx = (idx + delta + all.length) % all.length;
        this.loadMap(all[nextIdx].id);
    }

    _updateCamera() {
        const lim = HALF_MAP - 6;
        this.target.x = Math.max(-lim, Math.min(lim, this.target.x));
        this.target.z = Math.max(-lim, Math.min(lim, this.target.z));
        this.target.y = Math.max(WATER_LEVEL, getTerrainHeight(this.target.x, this.target.z));

        const horiz = Math.cos(this.pitch) * this.distance;
        const vy = Math.sin(this.pitch) * this.distance;
        this.camera.position.set(
            this.target.x + Math.sin(this.yaw) * horiz,
            this.target.y + vy,
            this.target.z + Math.cos(this.yaw) * horiz
        );
        this.camera.lookAt(this.target);
    }

    _drawMinimap() {
        if (!this._minimapCanvas) return;
        const ctx = this._minimapCanvas.getContext('2d');
        const w = this._minimapCanvas.width;
        const h = this._minimapCanvas.height;
        ctx.drawImage(this._minimapBase, 0, 0, w, h);

        // Kamera görünüm çerçevesi
        const cx = ((this.target.x + HALF_MAP) / MAP_SIZE) * w;
        const cy = ((this.target.z + HALF_MAP) / MAP_SIZE) * h;
        const box = Math.max(14, Math.min(w * 0.72, (this.distance / MAP_SIZE) * w * 1.15));
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - box / 2, cy - box / 2, box, box);

        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fill();
    }

    _panByScreenDelta(dx, dy) {
        const h = Math.max(300, this.container.clientHeight || window.innerHeight || 720);
        const worldPerPx = (this.distance * 1.05) / h;
        const pitchComp = 1 / Math.max(0.55, Math.sin(this.pitch));
        const fwdX = -Math.sin(this.yaw);
        const fwdZ = -Math.cos(this.yaw);
        const rightX = Math.cos(this.yaw);
        const rightZ = -Math.sin(this.yaw);
        this.target.x += (-dx * rightX + dy * pitchComp * fwdX) * worldPerPx;
        this.target.z += (-dx * rightZ + dy * pitchComp * fwdZ) * worldPerPx;
        this._updateCamera();
    }

    _bindEvents() {
        const dom = this.renderer.domElement;

        this._onResize = () => {
            if (this._disposed) return;
            const w = this.container.clientWidth || window.innerWidth;
            const h = this.container.clientHeight || window.innerHeight;
            this.camera.aspect = w / Math.max(1, h);
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(w, h);
        };
        window.addEventListener('resize', this._onResize);

        this._onKeyDown = (e) => {
            if (this._disposed) return;
            const k = e.key.toLowerCase();
            this.keys.add(k);
            if (k === 'escape' && this.onClose) this.onClose();
            if (k === 'arrowleft' && e.altKey) this.stepMap(-1);
            if (k === 'arrowright' && e.altKey) this.stepMap(1);
        };
        this._onKeyUp = (e) => this.keys.delete(e.key.toLowerCase());
        window.addEventListener('keydown', this._onKeyDown);
        window.addEventListener('keyup', this._onKeyUp);

        dom.addEventListener('contextmenu', (e) => e.preventDefault());
        dom.addEventListener('mousedown', (e) => {
            this._dragging = true;
            this._dragMode = (e.button === 2 || e.button === 1 || e.shiftKey) ? 'orbit' : 'pan';
            this._lastX = e.clientX;
            this._lastY = e.clientY;
        });
        this._onMouseMove = (e) => {
            if (!this._dragging || this._disposed) return;
            const dx = e.clientX - this._lastX;
            const dy = e.clientY - this._lastY;
            this._lastX = e.clientX;
            this._lastY = e.clientY;
            if (this._dragMode === 'orbit') {
                this.yaw += dx * 0.0065;
                this.pitch = Math.max(0.32, Math.min(1.42, this.pitch + dy * 0.005));
                this._updateCamera();
            } else {
                this._panByScreenDelta(dx, dy);
            }
        };
        this._onMouseUp = () => { this._dragging = false; this._minimapDrag = false; };
        window.addEventListener('mousemove', this._onMouseMove);
        window.addEventListener('mouseup', this._onMouseUp);

        dom.addEventListener('wheel', (e) => {
            e.preventDefault();
            const maxD = Math.max(155, Math.round(MAP_SIZE * 0.95));
            this.distance = Math.max(22, Math.min(maxD, this.distance + e.deltaY * 0.08 * Math.sqrt(MAP_SCALE)));
            this._updateCamera();
        }, { passive: false });

        // Dokunmatik gezinti (1 parmak: 1:1 kaydır, 2 parmak: yakınlaş + doğal döndür + kaydır)
        this._pinchAngle = 0;
        this._pinchMidX = 0;
        this._pinchMidY = 0;
        dom.addEventListener('touchstart', (e) => {
            if (e.touches.length === 1) {
                this._dragging = true;
                this._dragMode = 'pan';
                this._lastX = e.touches[0].clientX;
                this._lastY = e.touches[0].clientY;
            } else if (e.touches.length === 2) {
                this._dragging = false;
                const [t1, t2] = e.touches;
                this._pinchDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
                this._pinchAngle = Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX);
                this._pinchMidX = (t1.clientX + t2.clientX) / 2;
                this._pinchMidY = (t1.clientY + t2.clientY) / 2;
            }
        }, { passive: true });
        dom.addEventListener('touchmove', (e) => {
            if (e.touches.length === 1 && this._dragging) {
                const dx = e.touches[0].clientX - this._lastX;
                const dy = e.touches[0].clientY - this._lastY;
                this._lastX = e.touches[0].clientX;
                this._lastY = e.touches[0].clientY;
                this._panByScreenDelta(dx, dy);
            } else if (e.touches.length === 2) {
                const [t1, t2] = e.touches;
                const d = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
                const ang = Math.atan2(t2.clientY - t1.clientY, t2.clientX - t1.clientX);
                const midX = (t1.clientX + t2.clientX) / 2;
                const midY = (t1.clientY + t2.clientY) / 2;
                const dDist = d - this._pinchDist;
                if (this._pinchDist > 0) {
                    const maxD = Math.max(155, Math.round(MAP_SIZE * 0.95));
                    this.distance = Math.max(22, Math.min(maxD, this.distance - dDist * 0.28 * Math.sqrt(MAP_SCALE)));
                }
                let dAng = ang - this._pinchAngle;
                if (dAng > Math.PI) dAng -= Math.PI * 2;
                if (dAng < -Math.PI) dAng += Math.PI * 2;
                if (Math.abs(dAng) > 0.012 && Math.abs(dAng) < 0.45 && Math.abs(dAng) * 70 > Math.abs(dDist) * 0.35) {
                    this.yaw += dAng * 0.95;
                }
                this._panByScreenDelta(midX - this._pinchMidX, midY - this._pinchMidY);
                this._pinchDist = d;
                this._pinchAngle = ang;
                this._pinchMidX = midX;
                this._pinchMidY = midY;
                this._updateCamera();
            }
        }, { passive: true });
        dom.addEventListener('touchend', (e) => {
            if (e.touches.length === 1) {
                this._dragging = true;
                this._lastX = e.touches[0].clientX;
                this._lastY = e.touches[0].clientY;
            } else {
                this._dragging = false;
            }
            this._pinchDist = 0;
        });

        // Etkileşimli mini-haritada tıkla & sürükle -> kamerayı anında o noktaya ışınla!
        if (this._minimapCanvas) {
            const jumpFromEvent = (e) => {
                const rect = this._minimapCanvas.getBoundingClientRect();
                const cx = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
                const cy = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
                const nx = Math.max(0, Math.min(1, cx / Math.max(1, rect.width)));
                const ny = Math.max(0, Math.min(1, cy / Math.max(1, rect.height)));
                this.target.x = nx * MAP_SIZE - HALF_MAP;
                this.target.z = ny * MAP_SIZE - HALF_MAP;
                this._updateCamera();
            };
            this._onMiniDown = (e) => { e.preventDefault(); this._minimapDrag = true; jumpFromEvent(e); };
            this._onMiniMove = (e) => { if (this._minimapDrag) jumpFromEvent(e); };
            this._minimapCanvas.addEventListener('mousedown', this._onMiniDown);
            window.addEventListener('mousemove', this._onMiniMove);
            this._minimapCanvas.addEventListener('touchstart', this._onMiniDown, { passive: false });
            this._minimapCanvas.addEventListener('touchmove', this._onMiniMove, { passive: true });
        }
    }

    _loop() {
        if (this._disposed) return;
        this._rafId = requestAnimationFrame(() => this._loop());
        const now = performance.now();
        const dt = Math.min(0.05, (now - this._lastTime) / 1000);
        this._lastTime = now;
        this._elapsed += dt;

        // WASD / Ok tuşları & Q/E döndürme
        const panSpeed = this.distance * 0.85 * dt;
        const fwdX = -Math.sin(this.yaw);
        const fwdZ = -Math.cos(this.yaw);
        const rightX = Math.cos(this.yaw);
        const rightZ = -Math.sin(this.yaw);
        let moved = false;
        if (this.keys.has('w') || this.keys.has('arrowup')) { this.target.x += fwdX * panSpeed; this.target.z += fwdZ * panSpeed; moved = true; }
        if (this.keys.has('s') || this.keys.has('arrowdown')) { this.target.x -= fwdX * panSpeed; this.target.z -= fwdZ * panSpeed; moved = true; }
        if (this.keys.has('d') || this.keys.has('arrowright')) { this.target.x += rightX * panSpeed; this.target.z += rightZ * panSpeed; moved = true; }
        if (this.keys.has('a') || this.keys.has('arrowleft')) { this.target.x -= rightX * panSpeed; this.target.z -= rightZ * panSpeed; moved = true; }
        if (this.keys.has('q')) { this.yaw -= 1.45 * dt; moved = true; }
        if (this.keys.has('e')) { this.yaw += 1.45 * dt; moved = true; }
        if (moved) this._updateCamera();

        if (this.world) {
            this.world.update(dt, this._elapsed, this.target.x, this.target.z);
        }
        if (this.renderer && this.scene && this.camera) {
            this.renderer.render(this.scene, this.camera);
        }
        this._drawMinimap();
    }

    _disposeScene() {
        if (!this.scene) return;
        this.scene.traverse((obj) => {
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) {
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                for (const m of mats) {
                    if (m && typeof m.dispose === 'function') m.dispose();
                }
            }
        });
        this.scene = null;
        this.world = null;
        this.markersGroup = null;
    }

    dispose() {
        this._disposed = true;
        if (this._rafId !== null) {
            cancelAnimationFrame(this._rafId);
            this._rafId = null;
        }
        window.removeEventListener('resize', this._onResize);
        window.removeEventListener('keydown', this._onKeyDown);
        window.removeEventListener('keyup', this._onKeyUp);
        window.removeEventListener('mousemove', this._onMouseMove);
        window.removeEventListener('mouseup', this._onMouseUp);
        if (this._minimapCanvas && this._onMiniDown) {
            this._minimapCanvas.removeEventListener('mousedown', this._onMiniDown);
            this._minimapCanvas.removeEventListener('touchstart', this._onMiniDown);
            this._minimapCanvas.removeEventListener('touchmove', this._onMiniMove);
        }
        if (this._onMiniMove) window.removeEventListener('mousemove', this._onMiniMove);
        this._disposeScene();
        if (this.renderer) {
            this.renderer.dispose();
            this.renderer = null;
        }
        if (this.container) this.container.innerHTML = '';
    }
}

export function getExplorerMapMeta(mapId) {
    return getMapById(mapId);
}
