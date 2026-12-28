// ============================================================================
// buildings.js — 4 Çağ Mimari Evrimi (Age0..Age3), Tarla, Sığınak/Çan,
// Demirci Teknolojisi, Pazar Ticareti ve Manastır Kalıntı Geliri
// ============================================================================

import * as THREE from 'three';
import {
    AGES, BUILDING_DEFS, CIVILIZATIONS, FACTIONS, MARKET_TRADES, TECH_DEFS, UNIT_DEFS,
    CELL_SIZE, WATER_LEVEL, spendResources, hasResources, getBuildingHalfExtent,
    getCivUnitCost, getCivTechCost, getBuildingTrainsForCiv
} from './config.js';
import { getStonePBR, getTimberWallPBR, getRoofPBR, getWoodPBR } from './textures.js';
import { getTerrainHeight, isWaterAt } from './world.js';

let nextBuildingId = 1;

function createHealthBarSprite() {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 14;
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(3.8, 0.55, 1);
    sprite.renderOrder = 30;
    return { sprite, canvas, tex };
}

export class RTSBuilding {
    constructor(scene, type, faction, x, z, startCompleted = false, ageIndex = 0, assetManager = null, civId = 'ottomans') {
        this.id = nextBuildingId++;
        this.entityKind = 'building';
        this.role = 'building';
        this.scene = scene;
        this.assets = assetManager;
        this.type = type;
        this.def = BUILDING_DEFS[type];
        this.faction = faction;
        this.factionInfo = FACTIONS[faction] || FACTIONS.p1;
        this.civId = civId || 'ottomans';
        this.civDef = CIVILIZATIONS[this.civId] || CIVILIZATIONS.ottomans;
        this.ageIndex = ageIndex;

        this.x = x;
        this.z = z;
        this.y = getTerrainHeight(x, z);
        this.radius = this.def.footprint * 0.55;

        const civHpMult = this.civDef.buildingHpMult || 1.0;
        this.maxHp = Math.round(this.def.hp * AGES[ageIndex].hpBonus * civHpMult);
        this.completed = startCompleted;
        this.buildProgress = startCompleted ? 100 : 5;
        this.hp = startCompleted ? this.maxHp : Math.max(25, Math.round(this.maxHp * 0.12));
        this.alive = true;
        this.selected = false;
        this.hovered = false;

        // AoE Özel Alanları
        this.queue = [];
        this.rallyPoint = { x: x, z: z + getBuildingHalfExtent(type) + 2.2 };
        this.rallyTarget = null; // Kaynak / Balık / Tarla / İnşaat üzerine konulan akıllı toplanma hedefi!
        this.rallyMarker = null;
        this.rallyLine = null;
        this.defenseCooldown = 0;
        this.garrisonedUnits = [];
        this.townBellActive = false;
        this.storedRelics = 0;
        this.relicTimer = 0;

        // Tarla (Farm) için dahili yiyecek kaynağı
        this.farmFood = this.def.isFarm ? (this.def.farmFoodAmount || 450) : 0;

        this.mesh = new THREE.Group();
        this.mesh.position.set(x, this.y, z);
        this.stage0Group = null;
        this.stage1Group = null;
        this.stage2Group = null;
        this.ageGroups = null; // Blender GLB'den gelen [Age0, Age1, Age2, Age3] 3D mimari katmanları!
        this.roofMats = [];
        this.wallMats = [];
        this.windmillBlades = null;

        this._buildVisuals();
        this._buildSelectionAndBar();
        if (this.def.trains && this.def.trains.length > 0) {
            this._buildRallyVisual();
        }
        this._syncConstructionStage();
        this.evolveToAge(ageIndex, false);

        this.mesh.traverse(obj => {
            if (obj.isMesh) obj.userData.building = this;
        });

        this.scene.add(this.mesh);
    }

    _buildVisuals() {
        const fp = this.def.footprint;
        const stonePBR = getStonePBR();
        const timberPBR = getTimberWallPBR();
        const roofPBR = getRoofPBR();
        const woodPBR = getWoodPBR();

        const stoneMat = new THREE.MeshStandardMaterial({
            color: 0xcbd5e1,
            map: stonePBR.map,
            bumpMap: stonePBR.bumpMap,
            bumpScale: 0.2,
            roughness: 0.86
        });
        const timberMat = new THREE.MeshStandardMaterial({
            color: AGES[this.ageIndex].wallTint,
            map: timberPBR.map,
            bumpMap: timberPBR.bumpMap,
            bumpScale: 0.16,
            roughness: 0.82
        });
        const roofMat = new THREE.MeshStandardMaterial({
            color: AGES[this.ageIndex].roofColor,
            map: roofPBR.map,
            bumpMap: roofPBR.bumpMap,
            bumpScale: 0.18,
            roughness: 0.72
        });
        const woodMat = new THREE.MeshStandardMaterial({
            map: woodPBR.map,
            bumpMap: woodPBR.bumpMap,
            bumpScale: 0.14,
            roughness: 0.88
        });

        this.roofMats.push(roofMat);
        this.wallMats.push(timberMat);

        // --- AŞAMA 0: Temel (0% - 35%) ---
        this.stage0Group = new THREE.Group();
        const pad = new THREE.Mesh(new THREE.BoxGeometry(fp, 0.30, fp), stoneMat);
        pad.position.y = 0.15;
        pad.receiveShadow = true;
        this.stage0Group.add(pad);

        for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
                const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.15, 6), woodMat);
                stake.position.set(sx * (fp * 0.44), 0.58, sz * (fp * 0.44));
                stake.castShadow = true;
                this.stage0Group.add(stake);
            }
        }
        this.mesh.add(this.stage0Group);

        // --- AŞAMA 1: İskele (35% - 99%) ---
        this.stage1Group = new THREE.Group();
        const base1 = new THREE.Mesh(new THREE.BoxGeometry(fp, 0.36, fp), stoneMat);
        base1.position.y = 0.18;
        base1.receiveShadow = true;
        this.stage1Group.add(base1);

        const halfWall = new THREE.Mesh(new THREE.BoxGeometry(fp * 0.82, this.def.isFarm ? 0.35 : 1.7, fp * 0.82), timberMat);
        halfWall.position.y = this.def.isFarm ? 0.35 : 1.15;
        halfWall.castShadow = true;
        this.stage1Group.add(halfWall);

        if (!this.def.isFarm) {
            for (const sx of [-1, 1]) {
                for (const sz of [-1, 1]) {
                    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.0, 6), woodMat);
                    post.position.set(sx * (fp * 0.46), 1.5, sz * (fp * 0.46));
                    this.stage1Group.add(post);
                }
            }
        }
        this.mesh.add(this.stage1Group);

        // --- AŞAMA 2: Tamamlanmış Medeniyete & Çağa Özel AI 3D (.glb) Modeli ---
        this.stage2Group = new THREE.Group();
        this.mesh.add(this.stage2Group);
        this._mountStage2Model(this.ageIndex);
    }

    _mountStage2Model(ageIndex) {
        if (!this.stage2Group) return;
        while (this.stage2Group.children.length > 0) {
            this.stage2Group.remove(this.stage2Group.children[0]);
        }
        this.ageGroups = null;
        this.windmillBlades = null;
        this.flagMesh = null;
        this.portcullisMesh = null;
        this.customGateAngle = null;
        this._coastalSealPts = [];

        if (this.type === 'wall' || this.type === 'gate') {
            this._buildDynamicFortification(null);
            return;
        }

        if (this.assets) {
            const inst = this.assets.instantiateBuildingForAge(this.civId, this.type, ageIndex, this.factionInfo.color);
            if (inst) {
                this.stage2Group.add(inst.root);
                if (inst.roofMats?.length) this.roofMats.push(...inst.roofMats);
                if (inst.wallMats?.length) this.wallMats.push(...inst.wallMats);
                this.ageGroups = inst.ageGroups;
                if (inst.windmillBlades) this.windmillBlades = inst.windmillBlades;
                if (inst.flagMesh) this.flagMesh = inst.flagMesh;
                if (this.ageGroups) {
                    for (let i = 0; i < 4; i++) {
                        if (this.ageGroups[i]) this.ageGroups[i].visible = (i === ageIndex);
                    }
                }
                this.stage2Group.traverse(obj => {
                    if (obj.isMesh) obj.userData.building = this;
                });
                return;
            }
        }

        // Prosedürel yedek (GLB henüz yüklenmediyse)
        const fp = this.def.footprint;
        const timberMat = this.wallMats[0] || new THREE.MeshStandardMaterial({ color: AGES[ageIndex].wallTint });
        const roofMat = this.roofMats[0] || new THREE.MeshStandardMaterial({ color: AGES[ageIndex].roofColor });
        const body = new THREE.Mesh(new THREE.BoxGeometry(fp * 0.8, this.def.isFarm ? 0.25 : 2.2, fp * 0.8), timberMat);
        body.position.y = this.def.isFarm ? 0.15 : 1.2;
        body.castShadow = true;
        body.receiveShadow = true;
        this.stage2Group.add(body);
        if (!this.def.isFarm) {
            const roof = new THREE.Mesh(new THREE.ConeGeometry(fp * 0.65, 1.5, 4), roofMat);
            roof.position.y = 3.0;
            roof.rotation.y = Math.PI / 4;
            this.stage2Group.add(roof);
        }
        this.stage2Group.traverse(obj => {
            if (obj.isMesh) obj.userData.building = this;
        });
    }

    // AoE2 Dinamik Otomatik Bağlanan Sur Duvarları (yatay/dikey/45° çapraz + kıyı su-kilidi) & Otomatik Hizalanan Kale Kapısı!
    refreshWallConnections(game) {
        if (this.type !== 'wall' && this.type !== 'gate') return;
        this._buildDynamicFortification(game);
    }

    _buildDynamicFortification(game) {
        if (!this.stage2Group) return;
        while (this.stage2Group.children.length > 0) {
            this.stage2Group.remove(this.stage2Group.children[0]);
        }
        this.flagMesh = null;
        this.portcullisMesh = null;

        const stonePBR = getStonePBR();
        const woodPBR = getWoodPBR();
        const ageTint = [0x9e9588, 0xbab2a4, 0xcac4b8, 0xdad5ca][this.ageIndex] || 0xbab2a4;
        const stoneMat = new THREE.MeshStandardMaterial({
            color: ageTint,
            map: stonePBR.map,
            bumpMap: stonePBR.bumpMap,
            bumpScale: 0.25,
            roughness: 0.86
        });
        const trimMat = new THREE.MeshStandardMaterial({
            color: 0x7c7468,
            map: stonePBR.map,
            roughness: 0.90
        });
        const teamMat = new THREE.MeshStandardMaterial({
            color: this.factionInfo.color,
            side: THREE.DoubleSide,
            roughness: 0.52
        });

        // 8 yöndeki bitişik sur, kapı ve kule komşularını bul (2.0 dikey/yatay, 2.83 çapraz)
        const neighbors = [];
        if (game && game.buildings) {
            for (const b of game.buildings) {
                if (!b.alive || b === this || b.faction !== this.faction) continue;
                if (b.type !== 'wall' && b.type !== 'gate' && b.type !== 'tower') continue;
                const d = Math.hypot(b.x - this.x, b.z - this.z);
                if (d > 0.5 && d <= CELL_SIZE * 1.62) {
                    neighbors.push({ b, dx: b.x - this.x, dz: b.z - this.z, dist: d });
                }
            }
        }

        const root = new THREE.Group();

        if (this.type === 'wall') {
            const wallH = 2.85 + this.ageIndex * 0.22;
            const pillarH = wallH + 0.42;

            // 1. Merkez taş burç direği (ek yerlerini sıfır boşlukla birleştirir)
            const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.06, pillarH, 1.06), stoneMat);
            pillar.position.y = pillarH * 0.5;
            pillar.castShadow = true;
            pillar.receiveShadow = true;
            root.add(pillar);

            const cap = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 1.18), trimMat);
            cap.position.y = pillarH + 0.10;
            cap.castShadow = true;
            root.add(cap);

            // 2. Her bitişik sur/kapı/kuleye tam yönlü, pürüzsüz taş perde duvar uzat!
            for (const n of neighbors) {
                const segLen = n.dist * 0.58;
                const ang = Math.atan2(n.dx, n.dz);
                const segGroup = new THREE.Group();
                segGroup.rotation.y = ang;

                const body = new THREE.Mesh(new THREE.BoxGeometry(0.84, wallH, segLen), stoneMat);
                body.position.set(0, wallH * 0.5, segLen * 0.5);
                body.castShadow = true;
                body.receiveShadow = true;
                segGroup.add(body);

                // Üst mazgal taşları (crenellations)
                for (let m = 0.25; m < segLen; m += 0.62) {
                    for (const side of [-0.30, 0.30]) {
                        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.36, 0.32), trimMat);
                        merlon.position.set(side, wallH + 0.18, m);
                        merlon.castShadow = true;
                        segGroup.add(merlon);
                    }
                }
                root.add(segGroup);
            }

            // 3. Tek başına kalan izole sursa iki yöne kısa duvar kanadı ekle
            if (neighbors.length === 0) {
                const body = new THREE.Mesh(new THREE.BoxGeometry(1.96, wallH, 0.84), stoneMat);
                body.position.y = wallH * 0.5;
                body.castShadow = true;
                body.receiveShadow = true;
                root.add(body);
            }

            // 4. Kıyı Su-Kilidi (Sea-Wall Abutment): Yakında su varsa doğrudan suya doğru taş duvar uzat ki adam geçemesin!
            for (let a = 0; a < 8; a++) {
                const ang = (a / 8) * Math.PI * 2;
                const wx = this.x + Math.sin(ang) * 2.7;
                const wz = this.z + Math.cos(ang) * 2.7;
                if (isWaterAt(wx, wz)) {
                    const seaGroup = new THREE.Group();
                    seaGroup.rotation.y = ang;
                    const seaLen = 2.45;
                    const seaWall = new THREE.Mesh(new THREE.BoxGeometry(0.92, wallH + 0.9, seaLen), trimMat);
                    seaWall.position.set(0, (wallH - 0.9) * 0.5, seaLen * 0.5);
                    seaWall.castShadow = true;
                    seaWall.receiveShadow = true;
                    seaGroup.add(seaWall);
                    root.add(seaGroup);
                    break;
                }
            }
        } else {
            // --- KALE KAPISI (GATE): Bitişik sur hattına otomatik hizalanır, kemerli geçit + açılır demir parmaklık! ---
            let wallLineAngle = this.customGateAngle ?? 0;
            if (this.customGateAngle === null && neighbors.length > 0) {
                // İlk komşunun yönünü sur ekseni olarak al (kapı geçidi bu eksene DİK açılır!)
                const n0 = neighbors[0];
                const rawAng = Math.atan2(n0.dx, n0.dz);
                // 45° artışlara kilitle ki tam düzgün dursun
                wallLineAngle = Math.round(rawAng / (Math.PI / 4)) * (Math.PI / 4);
            }

            const gateGroup = new THREE.Group();
            // Kapı kuleleri yerel X boyunca durur, geçit yerel Z boyunca açılır => yerel X = sur hattı!
            gateGroup.rotation.y = wallLineAngle - Math.PI / 2;

            const gateH = 4.3 + this.ageIndex * 0.25;
            // İki yanda görkemli taş kapı kuleleri
            for (const sx of [-1.05, 1.05]) {
                const turret = new THREE.Mesh(new THREE.BoxGeometry(0.92, gateH, 1.28), stoneMat);
                turret.position.set(sx, gateH * 0.5, 0);
                turret.castShadow = true;
                turret.receiveShadow = true;
                gateGroup.add(turret);

                const roof = new THREE.Mesh(new THREE.ConeGeometry(0.76, 1.15, 4), trimMat);
                roof.position.set(sx, gateH + 0.55, 0);
                roof.rotation.y = Math.PI / 4;
                roof.castShadow = true;
                gateGroup.add(roof);
            }

            // Üst taş kemer köprüsü (birlikler altından rahatça geçer!)
            const arch = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.05, 1.32), stoneMat);
            arch.position.set(0, gateH - 0.62, 0);
            arch.castShadow = true;
            arch.receiveShadow = true;
            gateGroup.add(arch);

            // Üst mazgal dişleri
            for (const mx of [-0.9, -0.3, 0.3, 0.9]) {
                const m = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.32), trimMat);
                m.position.set(mx, gateH + 0.08, 0.52);
                gateGroup.add(m);
                const m2 = m.clone();
                m2.position.z = -0.52;
                gateGroup.add(m2);
            }

            // Açılıp kapanan demir/ahşap kale parmaklığı (Portcullis)
            const portMat = new THREE.MeshStandardMaterial({
                color: 0x3b2a1d,
                map: woodPBR.map,
                metalness: 0.35,
                roughness: 0.65
            });
            const portcullis = new THREE.Mesh(new THREE.BoxGeometry(1.45, 2.55, 0.16), portMat);
            portcullis.position.set(0, 1.28, 0);
            portcullis.castShadow = true;
            gateGroup.add(portcullis);
            this.portcullisMesh = portcullis;

            // Üst faksiyon sancağı
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.6, 6), portMat);
            pole.position.set(0, gateH + 0.7, 0);
            gateGroup.add(pole);
            const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.50), teamMat);
            flag.position.set(0.48, gateH + 1.22, 0);
            gateGroup.add(flag);
            this.flagMesh = flag;

            root.add(gateGroup);
        }

        this.stage2Group.add(root);
        this.stage2Group.traverse(obj => {
            if (obj.isMesh) obj.userData.building = this;
        });
    }

    _buildSelectionAndBar() {
        const ringGeo = new THREE.RingGeometry(this.radius * 0.92, this.radius * 1.08, 32);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
            color: this.faction === 'player' ? 0x4ade80 : 0xef4444,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.85,
            depthWrite: false
        });
        this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
        this.selectionRing.position.y = 0.15;
        this.selectionRing.visible = false;
        this.mesh.add(this.selectionRing);

        this.hpBar = createHealthBarSprite();
        this.hpBar.sprite.position.set(0, this.type === 'castle' ? 9.8 : this.type === 'tower' ? 7.2 : 6.0, 0);
        this.hpBar.sprite.visible = false;
        this.mesh.add(this.hpBar.sprite);
    }

    // Tüm üretim binaları (Tersane, Şehir Merkezi, Kışla, Ahır, Kale vb.) için 3D Toplanma Bayrağı / Deniz Şamandırası + Kesikli Hat!
    _buildRallyVisual() {
        const marker = new THREE.Group();
        const isDock = !!this.def.isDock;
        const flagColor = isDock ? 0x38bdf8 : 0xfacc15;

        const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.05, 0.06, 2.4, 8),
            new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 })
        );
        pole.position.y = 1.2;
        marker.add(pole);

        if (isDock) {
            // Tersane için yüzen deniz şamandırası halkası
            const buoy = new THREE.Mesh(
                new THREE.TorusGeometry(0.55, 0.14, 8, 18),
                new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.45, roughness: 0.35 })
            );
            buoy.rotation.x = Math.PI / 2;
            buoy.position.y = 0.18;
            marker.add(buoy);
        }

        const flag = new THREE.Mesh(
            new THREE.PlaneGeometry(1.15, 0.65),
            new THREE.MeshBasicMaterial({ color: flagColor, side: THREE.DoubleSide })
        );
        flag.position.set(0.58, 2.05, 0);
        marker.add(flag);

        const baseRing = new THREE.Mesh(
            new THREE.RingGeometry(0.65, 0.92, 24),
            new THREE.MeshBasicMaterial({ color: flagColor, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false })
        );
        baseRing.rotation.x = -Math.PI / 2;
        baseRing.position.y = 0.14;
        marker.add(baseRing);

        marker.visible = false;
        this.rallyMarker = marker;
        this.scene.add(marker);

        const lineGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(this.x, this.y + 0.5, this.z),
            new THREE.Vector3(this.rallyPoint.x, this.y + 0.5, this.rallyPoint.z)
        ]);
        const lineMat = new THREE.LineDashedMaterial({
            color: flagColor,
            dashSize: 0.85,
            gapSize: 0.55,
            transparent: true,
            opacity: 0.9
        });
        this.rallyLine = new THREE.Line(lineGeo, lineMat);
        this.rallyLine.computeLineDistances();
        this.rallyLine.visible = false;
        this.scene.add(this.rallyLine);

        this._syncRallyVisual();
    }

    _syncRallyVisual() {
        if (!this.rallyMarker || !this.rallyLine) return;
        const rx = this.rallyPoint.x;
        const rz = this.rallyPoint.z;
        const ry = isWaterAt(rx, rz) ? WATER_LEVEL + 0.06 : getTerrainHeight(rx, rz) + 0.05;
        this.rallyMarker.position.set(rx, ry, rz);

        const sy = Math.max(WATER_LEVEL + 0.3, this.y + 0.4);
        const midX = (this.x + rx) * 0.5;
        const midZ = (this.z + rz) * 0.5;
        const midY = Math.max(sy, ry) + 1.1;
        const pts = [
            new THREE.Vector3(this.x, sy, this.z),
            new THREE.Vector3(midX, midY, midZ),
            new THREE.Vector3(rx, ry + 0.3, rz)
        ];
        this.rallyLine.geometry.setFromPoints(pts);
        this.rallyLine.computeLineDistances();
    }

    setRallyPoint(x, z, target = null) {
        this.rallyPoint = { x, z };
        this.rallyTarget = target || null;
        this._syncRallyVisual();
    }

    cancelLastQueueItem(factionState) {
        if (this.queue.length === 0) return null;
        const item = this.queue.pop();
        if (item.kind === 'unit') {
            const c = UNIT_DEFS[item.unitType]?.cost;
            if (c) {
                factionState.resources.wood += c.wood || 0;
                factionState.resources.food += c.food || 0;
                factionState.resources.gold += c.gold || 0;
                factionState.resources.stone += c.stone || 0;
            }
        } else if (item.kind === 'tech') {
            const c = TECH_DEFS[item.techId]?.cost;
            if (c) {
                factionState.resources.wood += c.wood || 0;
                factionState.resources.food += c.food || 0;
                factionState.resources.gold += c.gold || 0;
                factionState.resources.stone += c.stone || 0;
            }
        } else if (item.kind === 'age') {
            const c = AGES[item.targetAge]?.cost;
            factionState.advancingAge = false;
            if (c) {
                factionState.resources.wood += c.wood || 0;
                factionState.resources.food += c.food || 0;
                factionState.resources.gold += c.gold || 0;
                factionState.resources.stone += c.stone || 0;
            }
        }
        return item;
    }

    _syncConstructionStage() {
        if (this.completed || this.buildProgress >= 100) {
            this.completed = true;
            this.buildProgress = 100;
            this.stage0Group.visible = false;
            this.stage1Group.visible = false;
            this.stage2Group.visible = true;
        } else if (this.buildProgress < 35) {
            this.stage0Group.visible = true;
            this.stage1Group.visible = false;
            this.stage2Group.visible = false;
        } else {
            this.stage0Group.visible = false;
            this.stage1Group.visible = true;
            this.stage2Group.visible = false;
        }
    }

    addBuildProgress(deltaPercent) {
        if (!this.alive) return true;
        if (!this.completed) {
            this.buildProgress = Math.min(100, this.buildProgress + deltaPercent);
            this.hp = Math.min(this.maxHp, this.hp + (this.maxHp * deltaPercent) / 100);
            this._syncConstructionStage();
            if (this.completed) {
                this.hp = this.maxHp;
                return true;
            }
            return false;
        }
        if (this.hp < this.maxHp) {
            this.hp = Math.min(this.maxHp, this.hp + deltaPercent * 3.5);
            return this.hp >= this.maxHp;
        }
        return true;
    }

    // 4 Çağ Gerçek Medeniyet 3D Model Evrimi: Her çağda ilgili medeniyetin ayrı AI .glb modeline geçer!
    evolveToAge(newAgeIndex, scaleHp = true, masonryBonus = 1.0) {
        this.ageIndex = newAgeIndex;
        const ageDef = AGES[newAgeIndex];

        for (const m of this.roofMats) m.color.setHex(ageDef.roofColor);
        for (const m of this.wallMats) m.color.setHex(ageDef.wallTint);

        if (this.ageGroups) {
            for (let i = 0; i < 4; i++) {
                if (this.ageGroups[i]) this.ageGroups[i].visible = (i === newAgeIndex);
            }
        } else if (this.assets && !this.def.isFarm) {
            // AI modelini yeni çağ için anında yükle ve değiştir!
            this.assets.ensureBuildingAgeLoaded(this.civId, this.type, newAgeIndex).then(() => {
                if (this.alive && this.ageIndex === newAgeIndex) {
                    this._mountStage2Model(newAgeIndex);
                }
            });
        }

        if (scaleHp) {
            const civHpMult = this.civDef?.buildingHpMult || 1.0;
            const ratio = this.hp / Math.max(1, this.maxHp);
            this.maxHp = Math.round(this.def.hp * ageDef.hpBonus * masonryBonus * civHpMult);
            this.hp = Math.max(1, Math.round(this.maxHp * ratio));
        }
    }

    // Tarla hasadı
    harvestFarm(amount) {
        if (!this.def.isFarm || !this.completed || this.farmFood <= 0) return 0;
        const taken = Math.min(this.farmFood, amount);
        this.farmFood -= taken;
        if (this.farmFood <= 0) {
            // Otomatik yenilenebilir veya yeniden ekilebilir tarla: küçük bekleme yerine yeniden yeşersin
            this.farmFood = this.def.farmFoodAmount || 450;
        }
        return taken;
    }

    // Sığınak / Şehir Çanı (Town Bell)
    toggleTownBell(game) {
        if (!this.def.canGarrison || !this.completed) return;
        if (game.audio) game.audio.playBell();
        if (!this.townBellActive) {
            this.townBellActive = true;
            const nearbyVillagers = game.units.filter(
                u => u.alive && !u.garrisoned && u.faction === this.faction && u.type === 'villager' &&
                    Math.hypot(u.x - this.x, u.z - this.z) < 30
            );
            for (const v of nearbyVillagers) {
                if (this.garrisonedUnits.length >= (this.def.maxGarrison || 12)) break;
                v.enterGarrison(this);
            }
            if (game.isLocalFaction(this.faction)) {
                game.ui.showNotification(`🔔 Şehir Çanı çalındı! ${this.garrisonedUnits.length} köylü sığınağa alındı (Ok gücü arttı!).`, 'warn');
            }
        } else {
            this.townBellActive = false;
            const released = [...this.garrisonedUnits];
            this.garrisonedUnits = [];
            for (let i = 0; i < released.length; i++) {
                const ang = (i / Math.max(1, released.length)) * Math.PI * 2;
                released[i].exitGarrison(this.x + Math.cos(ang) * (this.radius + 1.8), this.z + Math.sin(ang) * (this.radius + 1.8));
            }
            if (game.isLocalFaction(this.faction)) {
                game.ui.showNotification(`🔔 Köylüler işlerine geri döndü (${released.length} birim).`, 'info');
            }
        }
    }

    getTrainList() {
        return getBuildingTrainsForCiv(this.type, this.civId);
    }

    queueUnit(unitType, factionState) {
        const trains = this.getTrainList();
        if (!this.completed || !trains.includes(unitType)) return { ok: false, reason: 'Bu bina bu birimi üretemez.' };
        const uDef = UNIT_DEFS[unitType];
        if (factionState.age < uDef.age) return { ok: false, reason: `${AGES[uDef.age].name} gereklidir.` };
        if (this.queue.length >= 20) return { ok: false, reason: 'Üretim kuyruğu dolu (Maks. 20).' };
        const cost = getCivUnitCost(this.civId, unitType);
        if (!hasResources(factionState.resources, cost)) return { ok: false, reason: 'Yetersiz kaynak!' };
        spendResources(factionState.resources, cost);
        const speedMult = this.civDef?.trainSpeedMult?.[unitType] || 1.0;
        const duration = Math.max(2.5, uDef.trainTime / speedMult);
        this.queue.push({
            kind: 'unit',
            unitType,
            name: uDef.name,
            cost,
            duration,
            remaining: duration
        });
        return { ok: true };
    }

    queueTech(techId, factionState) {
        const tech = TECH_DEFS[techId];
        if (!tech || !this.completed) return { ok: false, reason: 'Teknoloji mevcut değil.' };
        if (factionState.techs.has(techId)) return { ok: false, reason: 'Bu teknoloji zaten araştırıldı.' };
        if (this.queue.some(q => q.kind === 'tech' && q.techId === techId)) return { ok: false, reason: 'Zaten araştırılıyor.' };
        if (factionState.age < tech.age) return { ok: false, reason: `${AGES[tech.age].name} gereklidir.` };
        const cost = getCivTechCost(this.civId, techId);
        if (!hasResources(factionState.resources, cost)) return { ok: false, reason: 'Yetersiz kaynak!' };
        spendResources(factionState.resources, cost);
        this.queue.push({
            kind: 'tech',
            techId,
            name: tech.name,
            cost,
            duration: tech.researchTime,
            remaining: tech.researchTime
        });
        return { ok: true };
    }

    executeMarketTrade(tradeId, factionState) {
        if (!this.completed || !this.def.isMarket) return { ok: false, reason: 'Pazar tamamlanmadı.' };
        const trade = MARKET_TRADES.find(t => t.id === tradeId);
        if (!trade) return { ok: false, reason: 'Geçersiz ticaret.' };
        if (!hasResources(factionState.resources, trade.give)) return { ok: false, reason: 'Takas için yeterli kaynak yok!' };
        spendResources(factionState.resources, trade.give);
        for (const [res, amt] of Object.entries(trade.receive)) {
            factionState.resources[res] += amt;
        }
        return { ok: true, trade };
    }

    queueAgeAdvance(factionState) {
        if (!this.completed || !this.def.canAdvanceAge) return { ok: false, reason: 'Çağ atlamak için Şehir Merkezi seçin.' };
        const nextAge = factionState.age + 1;
        if (nextAge >= AGES.length) return { ok: false, reason: 'Zaten son çağdasınız!' };
        if (factionState.advancingAge || this.queue.some(q => q.kind === 'age')) return { ok: false, reason: 'Çağ geçişi zaten sürüyor.' };
        const ageDef = AGES[nextAge];
        if (!hasResources(factionState.resources, ageDef.cost)) return { ok: false, reason: 'Çağ atlamak için yetersiz kaynak!' };
        spendResources(factionState.resources, ageDef.cost);
        factionState.advancingAge = true;
        this.queue.push({
            kind: 'age',
            targetAge: nextAge,
            name: ageDef.name,
            duration: ageDef.researchTime,
            remaining: ageDef.researchTime
        });
        return { ok: true };
    }

    takeDamage(amount, game) {
        if (!this.alive) return;
        this.hp -= amount;
        if (game && game.isLocalFaction(this.faction)) game.notifyUnderAttack(this.x, this.z);
        if (this.hp <= 0) {
            // Sığınaktakileri dışarı çıkar
            for (const u of this.garrisonedUnits) {
                u.exitGarrison(this.x + (Math.random() - 0.5) * 3, this.z + (Math.random() - 0.5) * 3);
            }
            this.garrisonedUnits = [];
            this.hp = 0;
            this.alive = false;
            this.selected = false;
            this.scene.remove(this.mesh);
            if (this.rallyMarker) this.scene.remove(this.rallyMarker);
            if (this.rallyLine) this.scene.remove(this.rallyLine);
            if (game) {
                game.vfx.spawnBuildingDebris(this.x, this.y, this.z);
                if (!this.def.walkable) {
                    const half = getBuildingHalfExtent(this.type);
                    game.pathfinder.setBoxBlocked(this.x, this.z, half, half, false);
                }
                if (this._coastalSealPts && this._coastalSealPts.length > 0) {
                    for (const pt of this._coastalSealPts) {
                        game.pathfinder.setCircleBlocked(pt.x, pt.z, 1.35, false);
                    }
                    this._coastalSealPts = [];
                }
                if (this.type === 'wall' || this.type === 'gate' || this.type === 'tower') {
                    game.refreshWallNetworkNear(this.x, this.z);
                }
                game.onBuildingDestroyed(this);
            }
        }
    }

    updateHealthBar() {
        const show = this.selected || this.hovered || !this.completed || this.hp < this.maxHp;
        this.hpBar.sprite.visible = show && this.mesh.visible;
        if (!this.hpBar.sprite.visible) return;

        const ratio = Math.max(0, this.hp / this.maxHp);
        const key = `${Math.round(ratio * 100)}_${this.completed ? 1 : 0}`;
        if (this._lastHpBarKey === key) return;
        this._lastHpBarKey = key;

        const ctx = this.hpBar.canvas.getContext('2d');
        const w = this.hpBar.canvas.width;
        const h = this.hpBar.canvas.height;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(0,0,0,0.72)';
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = !this.completed ? '#38bdf8' : ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#eab308' : '#ef4444';
        ctx.fillRect(2, 2, (w - 4) * ratio, h - 4);
        this.hpBar.tex.needsUpdate = true;
    }

    update(dt, game) {
        if (!this.alive) return;

        if (this.windmillBlades && this.completed) {
            this.windmillBlades.rotation.z -= dt * 1.45;
        }
        if (this.flagMesh && this.completed && this.mesh.visible) {
            const ft = (game.elapsed || 0) * 3.8 + this.id * 1.3;
            this.flagMesh.rotation.y = Math.sin(ft) * 0.24;
            this.flagMesh.rotation.z = Math.cos(ft * 0.7) * 0.06;
        }
        // Kale Kapısı parmaklığı: dost birlik yaklaşınca akıcı şekilde yukarı açılır!
        if (this.portcullisMesh && this.completed && this.mesh.visible) {
            const friendNear = game.spatialGrid.queryRadius(
                this.x, this.z, 4.6,
                u => u.alive && !u.garrisoned && u.faction === this.faction
            ).length > 0;
            const targetY = friendNear ? 3.15 : 1.28;
            this.portcullisMesh.position.y += (targetY - this.portcullisMesh.position.y) * Math.min(1, dt * 8);
        }

        if (!game.isAlly(game.localFaction, this.faction)) {
            this.mesh.visible = game.world.getFogState(this.x, this.z) >= 1;
        } else {
            this.mesh.visible = true;
        }

        this.selectionRing.visible = this.selected && this.mesh.visible;
        if (this.rallyMarker && this.rallyLine) {
            const showRally = this.selected && this.alive && game.isLocalFaction(this.faction);
            this.rallyMarker.visible = showRally;
            this.rallyLine.visible = showRally;
            if (showRally) {
                this.rallyMarker.rotation.y += dt * 1.4;
            }
        }
        this.updateHealthBar();

        // Hasarlı binalarda AoE tarzı yükselen yangın & duman partikülleri!
        if (this.completed && this.mesh.visible && this.hp < this.maxHp * 0.6) {
            this._fireTimer = (this._fireTimer || 0) + dt;
            if (this._fireTimer > 0.28) {
                this._fireTimer = 0;
                const severe = this.hp < this.maxHp * 0.32;
                game.vfx.spawnParticle(
                    this.x + (Math.random() - 0.5) * this.radius,
                    this.y + 1.8,
                    this.z + (Math.random() - 0.5) * this.radius,
                    severe ? 0xf97316 : 0x52525b,
                    severe ? 3 : 2, 0.7, 2.8, severe ? 1.2 : 0.9, 0.85
                );
            }
        }

        if (!this.completed) return;

        // Manastır'daki Kutsal Kalıntılar pasif Altın üretir
        if (this.storedRelics > 0) {
            this.relicTimer += dt;
            if (this.relicTimer >= 1.0) {
                this.relicTimer -= 1.0;
                game.addResource(this.faction, 'gold', this.storedRelics * 3);
            }
        }

        // Üretim / Teknoloji / Çağ Atlama Kuyruğu
        if (this.queue.length > 0) {
            const item = this.queue[0];
            if (item.kind === 'unit') {
                const popInfo = game.getPopulation(this.faction);
                if (popInfo.current < popInfo.max || item.remaining > 0.05) {
                    item.remaining -= dt;
                }
                if (item.remaining <= 0 && popInfo.current < popInfo.max) {
                    this.queue.shift();
                    game.spawnUnitFromBuilding(this, item.unitType);
                }
            } else if (item.kind === 'tech') {
                item.remaining -= dt;
                if (item.remaining <= 0) {
                    this.queue.shift();
                    game.completeTechResearch(this.faction, item.techId);
                }
            } else if (item.kind === 'age') {
                item.remaining -= dt;
                if (item.remaining <= 0) {
                    this.queue.shift();
                    game.completeAgeAdvance(this.faction, item.targetAge);
                }
            }
        }

        // Kale, Kule ve Şehir Merkezi Otomatik Ok Savunması (Sığınaktaki köylüler ok sayısını artırır!)
        if (this.def.defenseRange) {
            this.defenseCooldown -= dt;
            if (this.defenseCooldown <= 0) {
                const enemies = game.spatialGrid.queryRadius(
                    this.x, this.z, this.def.defenseRange,
                    u => u.alive && !u.garrisoned && game.isEnemy(this.faction, u.faction)
                );
                if (enemies.length > 0) {
                    const arrows = 1 + Math.min(4, Math.floor(this.garrisonedUnits.length / 2));
                    this.defenseCooldown = this.def.defenseCooldown;
                    const dmg = Math.round(this.def.defenseDamage * AGES[this.ageIndex].damageBonus);
                    for (let a = 0; a < arrows; a++) {
                        const target = enemies[a % enemies.length];
                        game.vfx.spawnProjectile(
                            'arrow',
                            this.x + (a - 1) * 0.4,
                            this.y + (this.type === 'castle' ? 6.8 : this.type === 'tower' ? 5.6 : 4.2),
                            this.z,
                            target.x, target.y + 1.0, target.z,
                            () => { if (target.alive) target.takeDamage(dmg, 'archer', game); }
                        );
                    }
                }
            }
        }
    }
}

export function createPlacementGhost(type) {
    const def = BUILDING_DEFS[type];
    const span = (def.tiles || 2) * CELL_SIZE;
    const h = def.isFarm ? 0.35 : 2.35;

    const group = new THREE.Group();

    // 1. Bina gövde silüeti
    const geo = new THREE.BoxGeometry(span - 0.12, h, span - 0.12);
    const mat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.42
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = h / 2;
    group.add(mesh);

    // 2. Keskin AoE2 taban çerçevesi (Bina kenarlarını net gösterir)
    const borderPts = [
        new THREE.Vector3(-span / 2, 0.18, -span / 2),
        new THREE.Vector3(span / 2, 0.18, -span / 2),
        new THREE.Vector3(span / 2, 0.18, span / 2),
        new THREE.Vector3(-span / 2, 0.18, span / 2),
        new THREE.Vector3(-span / 2, 0.18, -span / 2)
    ];
    const borderMat = new THREE.LineBasicMaterial({ color: 0x4ade80 });
    const borderLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(borderPts), borderMat);
    group.add(borderLine);

    // 3. AoE2 Nizami Yerleşim Izgarası (etraftaki 10x10 kareyi gösterir — tarlaları ve evleri sıfır boşlukla dizmeyi kolaylaştırır!)
    const gridHelper = new THREE.GridHelper(CELL_SIZE * 10, 10, 0xfef08a, 0x94a3b8);
    gridHelper.position.y = 0.12;
    if ((def.tiles || 2) % 2 === 1) {
        // 1x1 ve 3x3 binalar hücre merkezinde olduğundan ızgara çizgilerini yarım hücre kaydır!
        gridHelper.position.x = CELL_SIZE * 0.5;
        gridHelper.position.z = CELL_SIZE * 0.5;
    }
    const gMats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material];
    for (const gm of gMats) { gm.transparent = true; gm.opacity = 0.34; }
    group.add(gridHelper);

    group.userData.bodyMat = mat;
    group.userData.borderMat = borderMat;
    return group;
}
