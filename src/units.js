// ============================================================================
// units.js — 11 Gerçekçi Birim & Osmanlı Gemileri + Hatasız Toplama/Teslimat Motoru
// ============================================================================

import * as THREE from 'three';
import { AGES, CIVILIZATIONS, FACTIONS, UNIT_DEFS, HALF_MAP, WATER_LEVEL, getCounterMultiplier } from './config.js';
import { getTerrainHeight, getWalkableHeight, isWaterAt, isBridgeAt } from './world.js';
import { computeSeparationForce } from './physics.js';

let nextUnitId = 1;

function createUnitHealthBar() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 10;
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.9, 0.3, 1);
    sprite.renderOrder = 30;
    return { sprite, canvas, tex };
}

export class RTSUnit {
    constructor(scene, type, faction, x, z, ageIndex = 0, assetManager = null, civId = 'ottomans') {
        this.id = nextUnitId++;
        this.entityKind = 'unit';
        this.scene = scene;
        this.assets = assetManager;
        this.type = type;
        this.def = UNIT_DEFS[type];
        this.role = this.def.role;
        this.isNaval = !!this.def.isNaval;
        this.isTransport = !!this.def.isTransport;
        this.cargoUnits = [];
        this.stance = 'aggressive'; // 'aggressive' | 'defensive' | 'stand'
        this._wakeTimer = 0;
        this.faction = faction;
        this.factionInfo = FACTIONS[faction] || FACTIONS.p1;
        this.civId = civId || 'ottomans';
        this.civDef = CIVILIZATIONS[this.civId] || CIVILIZATIONS.ottomans;
        this.ageIndex = ageIndex;

        this.x = x;
        this.z = z;
        this.y = this.isNaval ? WATER_LEVEL : getWalkableHeight(x, z);
        this.facing = 0;

        const civHpMult = this.civDef?.hpMult?.[this.role] || 1.0;
        this.maxHp = Math.round(this.def.hp * AGES[ageIndex].hpBonus * civHpMult);
        this.hp = this.maxHp;
        this.alive = true;
        this.dying = false;
        this.garrisoned = false;
        this.deathTimer = 0;
        this.selected = false;
        this.hovered = false;

        this.state = 'idle';
        this.path = [];
        this.attackTarget = null;
        this.resourceTarget = null;
        this.farmTarget = null;
        this.dropoffTarget = null;
        this.buildTarget = null;
        this.healTarget = null;
        this.convertTarget = null;
        this.convertProgress = 0;
        this.relicTarget = null;
        this.boardTarget = null;
        this.attackMoveDest = null;
        this.carryingRelic = false;

        this.carryType = null;
        this.carryAmount = 0;

        this.attackTimer = 0;
        this.gatherTimer = 0;
        this.repathTimer = 0;
        this.animTime = Math.random() * 10;
        this._lastHpBarKey = -1;
        this._stuckTimer = 0;
        this._lastCheckX = x;
        this._lastCheckZ = z;

        this.rig = {};
        this.mixer = null;
        this.actions = {};
        this.activeAnimKey = null;
        this.mesh = new THREE.Group();
        this.mesh.position.set(x, this.y, z);

        this._buildArticulatedModel();
        this._buildSelectionAndBar();

        this.mesh.traverse(obj => { if (obj.isMesh) obj.userData.unit = this; });
        this.scene.add(this.mesh);
    }

    _buildArticulatedModel() {
        if (this.assets && this.assets.hasUnit(this.type)) {
            const inst = this.assets.instantiateUnit(this.type, this.factionInfo.color);
            if (inst) {
                this.rig = inst.rig;
                this.mesh.add(inst.root);
                if (this.rig.hasSkeletalAnim && this.rig.clips && this.rig.clips.length > 0) {
                    this.mixer = new THREE.AnimationMixer(this.rig.modelRoot || this.rig.root);
                    for (const clip of this.rig.clips) {
                        const key = clip.name.toLowerCase();
                        const action = this.mixer.clipAction(clip);
                        if (key === 'death') {
                            action.setLoop(THREE.LoopOnce, 1);
                            action.clampWhenFinished = true;
                        }
                        this.actions[key] = action;
                    }
                    const startAct = this.actions.idle || Object.values(this.actions)[0];
                    if (startAct) {
                        startAct.play();
                        startAct.time = Math.random() * (startAct.getClip().duration || 1);
                        this.activeAnimKey = 'idle';
                    }
                }
                return;
            }
        }
        const teamMat = new THREE.MeshStandardMaterial({ color: this.factionInfo.color, roughness: 0.65 });
        const root = new THREE.Group();
        this.rig = { root, teamMats: [teamMat] };
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, 1.35, 8), teamMat);
        body.position.y = 0.7;
        root.add(body);
        this.mesh.add(root);
    }

    _buildSelectionAndBar() {
        const ringGeo = new THREE.RingGeometry(this.def.radius * 0.95, this.def.radius * 1.25, 24);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0x4ade80,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
            depthWrite: false
        });
        this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
        this.selectionRing.position.y = 0.12;
        this.selectionRing.visible = false;
        this.mesh.add(this.selectionRing);

        this.hpBar = createUnitHealthBar();
        this.hpBar.sprite.position.set(0, this.type === 'galleon' ? 6.2 : this.type === 'galley' ? 4.6 : this.type === 'trebuchet' ? 3.5 : this.type === 'knight' ? 2.85 : 2.35, 0);
        this.hpBar.sprite.visible = false;
        this.mesh.add(this.hpBar.sprite);
    }

    _getPathfinder(game) {
        return this.isNaval ? game.waterPathfinder : game.pathfinder;
    }

    changeFaction(newFaction, localFaction = 'player') {
        this.faction = newFaction;
        this.factionInfo = FACTIONS[newFaction] || FACTIONS.p1;
        this.selected = false;
        this.state = 'idle';
        this.attackTarget = null;
        this.selectionRing.material.color.setHex(newFaction === localFaction ? 0x4ade80 : 0xef4444);
        if (this.rig.teamMats) {
            for (const m of this.rig.teamMats) m.color.setHex(this.factionInfo.color);
        }
    }

    enterGarrison(building) {
        this.garrisoned = true;
        this.selected = false;
        this.state = 'idle';
        this.mesh.visible = false;
        this.x = building.x;
        this.z = building.z;
        building.garrisonedUnits.push(this);
    }

    exitGarrison(x, z) {
        this.garrisoned = false;
        this.x = x; this.z = z;
        this.y = getWalkableHeight(x, z);
        this.mesh.position.set(x, this.y, z);
        this.mesh.visible = true;
    }

    _clearTargets() {
        this.attackTarget = null;
        this.resourceTarget = null;
        this.farmTarget = null;
        this.buildTarget = null;
        this.healTarget = null;
        this.convertTarget = null;
        this.convertProgress = 0;
        this.relicTarget = null;
        this.boardTarget = null;
        this.attackMoveDest = null;
        this._stuckTimer = 0;
    }

    commandAttackMove(x, z, pathfinder) {
        this._clearTargets();
        this.attackMoveDest = { x, z };
        this.state = 'attackMove';
        this.path = pathfinder.findPath(this.x, this.z, x, z);
    }

    commandBoard(transportShip, pathfinder) {
        if (this.isNaval || !transportShip || !transportShip.alive || !transportShip.isTransport || transportShip.faction !== this.faction) return;
        if (transportShip.cargoUnits.length >= (transportShip.def.carryUnitsMax || 8)) return;
        this._clearTargets();
        this.boardTarget = transportShip;
        this.state = 'board';
        this.path = pathfinder.findPath(this.x, this.z, transportShip.x, transportShip.z);
    }

    unloadCargo(game) {
        if (!this.isTransport || this.cargoUnits.length === 0) return 0;
        // Yakın kıyı karasını bul
        let landPt = null;
        for (let r = 3; r <= 12 && !landPt; r += 2) {
            for (let a = 0; a < 16; a++) {
                const ang = (a / 16) * Math.PI * 2;
                const lx = this.x + Math.cos(ang) * r;
                const lz = this.z + Math.sin(ang) * r;
                if (!isWaterAt(lx, lz) && Math.abs(lx) < HALF_MAP - 4 && Math.abs(lz) < HALF_MAP - 4) {
                    landPt = { x: lx, z: lz };
                    break;
                }
            }
        }
        if (!landPt) {
            if (game.isLocalFaction(this.faction)) game.ui.showNotification('Çıkarma yapmak için gemiyi kıyıya yaklaştırın!', 'warn');
            return 0;
        }
        const unloaded = [...this.cargoUnits];
        this.cargoUnits = [];
        for (let i = 0; i < unloaded.length; i++) {
            const ang = (i / Math.max(1, unloaded.length)) * Math.PI * 2;
            const ux = landPt.x + Math.cos(ang) * 1.4;
            const uz = landPt.z + Math.sin(ang) * 1.4;
            unloaded[i].exitGarrison(isWaterAt(ux, uz) ? landPt.x : ux, isWaterAt(ux, uz) ? landPt.z : uz);
        }
        game.vfx.spawnSplash(this.x, this.z, false);
        if (game.isLocalFaction(this.faction)) game.ui.showNotification(`⛴️ ${unloaded.length} birlik kıyıya çıkarma yaptı!`, 'success');
        return unloaded.length;
    }

    commandMove(x, z, pathfinder) {
        this._clearTargets();
        this.state = 'move';
        this.path = pathfinder.findPath(this.x, this.z, x, z);
    }

    commandAttack(target, pathfinder) {
        if (!target || !target.alive || target.faction === this.faction) return;
        if (this.type === 'monk') { if (target.entityKind === 'unit') this.commandConvert(target, pathfinder); return; }
        if (this.def.damage <= 0) return;
        this._clearTargets();
        this.attackTarget = target;
        this.state = 'attack';
        this.repathTimer = 0;
        if (pathfinder) this.path = pathfinder.findPath(this.x, this.z, target.x, target.z);
    }

    commandGather(resourceNode, pathfinder) {
        if (!resourceNode || !resourceNode.alive) return;
        if (this.type === 'fishing_boat' && !resourceNode.isFish) return;
        if (this.type === 'villager' && resourceNode.isFish) return;
        if (this.type !== 'villager' && this.type !== 'fishing_boat') return;
        this._clearTargets();
        this.resourceTarget = resourceNode;
        this.state = 'gather';
        this.path = pathfinder.findPath(this.x, this.z, resourceNode.x, resourceNode.z);
    }

    commandFarm(farmBuilding, pathfinder) {
        if (this.type !== 'villager' || !farmBuilding || !farmBuilding.alive) return;
        this._clearTargets();
        this.farmTarget = farmBuilding;
        this.state = 'farm';
        this.path = pathfinder.findPath(this.x, this.z, farmBuilding.x, farmBuilding.z);
    }

    commandBuild(building, pathfinder) {
        if (this.type !== 'villager' || !building || !building.alive || building.faction !== this.faction) return;
        this._clearTargets();
        this.buildTarget = building;
        this.state = 'build';
        this.path = pathfinder.findPath(this.x, this.z, building.x, building.z);
    }

    commandHeal(friendlyUnit, pathfinder) {
        if (this.type !== 'monk' || !friendlyUnit || !friendlyUnit.alive || friendlyUnit.faction !== this.faction) return;
        this._clearTargets();
        this.healTarget = friendlyUnit;
        this.state = 'heal';
        this.path = pathfinder.findPath(this.x, this.z, friendlyUnit.x, friendlyUnit.z);
    }

    commandConvert(enemyUnit, pathfinder) {
        if (this.type !== 'monk' || !enemyUnit || !enemyUnit.alive || enemyUnit.faction === this.faction) return;
        this._clearTargets();
        this.convertTarget = enemyUnit;
        this.convertProgress = 0;
        this.state = 'convert';
        this.path = pathfinder.findPath(this.x, this.z, enemyUnit.x, enemyUnit.z);
    }

    commandFetchRelic(relic, pathfinder) {
        if (this.type !== 'monk' || !relic || !relic.alive || this.carryingRelic) return;
        this._clearTargets();
        this.relicTarget = relic;
        this.state = 'fetchRelic';
        this.path = pathfinder.findPath(this.x, this.z, relic.x, relic.z);
    }

    takeDamage(rawAmount, attackerRole, game) {
        if (!this.alive || this.garrisoned) return;
        let mult = getCounterMultiplier(attackerRole, this.role);
        // Bizans Katafraktı mızraklıların süvari bonusuna dirençlidir!
        if (this.def.antiSpear && attackerRole === 'spearman') mult = 1.1;
        const techArmor = game?.factions[this.faction]?.techs.has('scale_armor') && this.type !== 'villager' ? 2 : 0;
        const civArmor = this.civDef?.armorBonus?.[this.role] || 0;
        const dmg = Math.max(1, Math.round(rawAmount * mult) - (this.def.armor + techArmor + civArmor));
        this.hp -= dmg;
        if (game) {
            if (this.isNaval) game.vfx.spawnSplash(this.x, this.z, false);
            else game.vfx.spawnBlood(this.x, this.y, this.z);
            if (game.isLocalFaction(this.faction)) game.notifyUnderAttack(this.x, this.z);
        }
        if (this.hp <= 0) {
            // Taşıma gemisi batarsa içindeki birimler de batar
            if (this.isTransport && this.cargoUnits.length > 0) {
                for (const cu of this.cargoUnits) { cu.alive = false; cu.garrisoned = false; }
                this.cargoUnits = [];
            }
            this.hp = 0;
            this.alive = false;
            this.dying = true;
            this.deathTimer = 0.9;
            this.selected = false;
            this.selectionRing.visible = false;
            this.hpBar.sprite.visible = false;
            if (game) game.onUnitKilled(this);
        }
    }

    _updateCarryVisual() {
        if (!this.rig.carryPack) return;
        const show = this.carryingRelic || this.carryAmount > 0;
        this.rig.carryPack.visible = show;
        if (show && this.rig.carryPack.material) {
            const col = this.carryingRelic ? 0xfacc15 :
                this.carryType === 'wood' ? 0x7c4a21 :
                this.carryType === 'food' ? 0xd97706 :
                this.carryType === 'gold' ? 0xfacc15 : 0x94a3b8;
            this.rig.carryPack.material.color.setHex(col);
        }
    }

    _canStepTo(nx, nz, game = null) {
        if (this.isNaval) return isWaterAt(nx, nz);
        if (isWaterAt(nx, nz) && !isBridgeAt(nx, nz)) return false;
        // Düşman birlikleri kapalı düşman Kale Kapısından yürüyüp geçemez (yıkmaları gerekir), dostlar serbest geçer!
        if (game && game.buildings) {
            for (const b of game.buildings) {
                if (!b.alive || !b.completed || !b.def.isGate || game.isAlly(this.faction, b.faction)) continue;
                if (Math.abs(nx - b.x) < 1.25 && Math.abs(nz - b.z) < 1.25) return false;
            }
        }
        return true;
    }

    // Birimlerin üst üste binmesini önleyen pürüzsüz yanal kaydırma (yönü/bakışı ASLA bozmaz!)
    _resolveUnitOverlap(dt, game) {
        const sep = computeSeparationForce(this, game.spatialGrid);
        const mag = Math.hypot(sep.x, sep.z);
        if (mag < 0.02) return;
        const cap = Math.min(1.0, mag);
        const pushSpeed = Math.min(this.def.speed * 0.85, 3.8) * cap * dt;
        const nx = Math.max(-HALF_MAP + 2, Math.min(HALF_MAP - 2, this.x + (sep.x / mag) * pushSpeed));
        const nz = Math.max(-HALF_MAP + 2, Math.min(HALF_MAP - 2, this.z + (sep.z / mag) * pushSpeed));
        const prevX = this.x, prevZ = this.z;
        if (this._canStepTo(nx, nz, game)) {
            this.x = nx; this.z = nz;
        } else if (this._canStepTo(nx, this.z, game)) {
            this.x = nx;
        } else if (this._canStepTo(this.x, nz, game)) {
            this.z = nz;
        }
        if (this.x !== prevX || this.z !== prevZ) {
            this.y = this.isNaval ? WATER_LEVEL : getWalkableHeight(this.x, this.z);
            this.mesh.position.set(this.x, this.y, this.z);
        }
    }

    _stepVector(dirX, dirZ, dt, game) {
        const sep = computeSeparationForce(this, game.spatialGrid);
        // Hareket vektörü çarpışma önlemeyi içerir; BAKIS YÖNÜ ise saf hedef yönünü (dirX, dirZ) takip eder!
        // Böylece iki asker yan yana geçerken veya sıkıştığında yönleri asla sapıtmaz / geriye dönmez!
        let vx = dirX + sep.x * 1.15;
        let vz = dirZ + sep.z * 1.15;
        const totalLen = Math.hypot(vx, vz) || 1;
        vx /= totalLen;
        vz /= totalLen;

        const wheelMult = this.type === 'villager' && game.factions[this.faction].techs.has('wheelbarrow') ? 1.2 : 1.0;
        const civSpeedMult = this.civDef?.speedMult?.[this.role] || 1.0;
        const step = this.def.speed * wheelMult * civSpeedMult * dt;
        const nx = Math.max(-HALF_MAP + 2, Math.min(HALF_MAP - 2, this.x + vx * step));
        const nz = Math.max(-HALF_MAP + 2, Math.min(HALF_MAP - 2, this.z + vz * step));

        const prevX = this.x, prevZ = this.z;
        if (this._canStepTo(nx, nz, game)) { this.x = nx; this.z = nz; }
        else if (this._canStepTo(nx, this.z, game)) { this.x = nx; }
        else if (this._canStepTo(this.x, nz, game)) { this.z = nz; }

        this.y = this.isNaval ? WATER_LEVEL : getWalkableHeight(this.x, this.z);
        this.mesh.position.set(this.x, this.y, this.z);

        // Hedef yönüne (dirX, dirZ) pürüzsüz dön — komşu itmesi yüzünden asla 180° ters dönmez!
        const aimX = dirX * 0.88 + vx * 0.12;
        const aimZ = dirZ * 0.88 + vz * 0.12;
        if (Math.hypot(aimX, aimZ) > 0.15) {
            const targetAngle = Math.atan2(aimX, aimZ);
            let diff = targetAngle - this.facing;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const turnRate = (this.role === 'siege' || this.isNaval) ? 4.5 : 8.5;
            this.facing += diff * Math.min(1, dt * turnRate);
            this.mesh.rotation.y = this.facing;
        }

        const distMoved = Math.hypot(this.x - prevX, this.z - prevZ);
        if (distMoved > 0.02) {
            this._wakeTimer += dt;
            if (this.isNaval && this._wakeTimer > 0.22) {
                this._wakeTimer = 0;
                const bx = this.x - Math.sin(this.facing) * (this.def.radius * 1.1);
                const bz = this.z - Math.cos(this.facing) * (this.def.radius * 1.1);
                game.vfx.spawnParticle(bx, WATER_LEVEL + 0.08, bz, 0xe0f2fe, 2, 0.6, 0.5, 0.85, 0.65);
            } else if (this.type === 'knight' && this._wakeTimer > 0.28) {
                this._wakeTimer = 0;
                game.vfx.spawnParticle(this.x, this.y + 0.12, this.z, 0xb8a384, 1, 0.45, 0.7, 0.55, 0.4);
            }
        }
        return distMoved;
    }

    // DÜZELTİLDİ: Hedef noktada başka bir asker zaten duruyorsa üstüne binmeye çalışmak yerine hemen yanında nizami durur!
    _followPath(dt, game) {
        while (this.path.length > 0) {
            const wp = this.path[0];
            const dist = Math.hypot(wp.x - this.x, wp.z - this.z);
            if (dist <= (this.path.length === 1 ? 0.65 : 1.0)) {
                this.path.shift();
            } else {
                break;
            }
        }
        if (this.path.length === 0) return false;

        const wp = this.path[0];
        const dx = wp.x - this.x;
        const dz = wp.z - this.z;
        const len = Math.hypot(dx, dz) || 1;

        // Son hedefe çok yaklaştıysa ve o noktada zaten duran dost birim varsa -> üst üste binmeden hemen yanında dur!
        if (this.path.length === 1 && len <= this.def.radius * 2.8 + 1.2) {
            const blockers = game.spatialGrid.queryRadius(
                wp.x, wp.z, this.def.radius + 0.9,
                o => o !== this && o.alive && !o.garrisoned && !!o.isNaval === !!this.isNaval && o.state !== 'move'
            );
            if (blockers.length > 0) {
                let nearest = blockers[0];
                let nearestDist = Math.hypot(nearest.x - this.x, nearest.z - this.z);
                for (let i = 1; i < blockers.length; i++) {
                    const d = Math.hypot(blockers[i].x - this.x, blockers[i].z - this.z);
                    if (d < nearestDist) { nearestDist = d; nearest = blockers[i]; }
                }
                if (nearestDist <= this.def.radius + nearest.def.radius + 0.65) {
                    this.path = [];
                    this._stuckTimer = 0;
                    return false;
                }
            }
        }

        const moved = this._stepVector(dx / len, dz / len, dt, game);

        // Hareket ilerlemiyorsa (kalabalık hedef vb.) sonsuza dek yürümesini önle
        if (moved < this.def.speed * dt * 0.15) {
            this._stuckTimer += dt;
            if (this._stuckTimer > 1.4) {
                this.path = [];
                this._stuckTimer = 0;
                return false;
            }
        } else {
            this._stuckTimer = 0;
        }
        return true;
    }

    // KESİN ÇÖZÜM: Hedefe (Bina/Kaynak) güvenilir yaklaşma — ızgara sınırında asla takılıp kalmaz!
    _approachTarget(tx, tz, reachDist, dt, game) {
        const dist = Math.hypot(tx - this.x, tz - this.z);
        if (dist <= reachDist) {
            this.path = [];
            this._stuckTimer = 0;
            return true; // HEDEFE ULAŞILDI!
        }

        // 1. Önce A* yolunu takip et
        if (this.path.length > 0) {
            this._followPath(dt, game);
        } else if (dist <= reachDist + 3.4) {
            // 2. A* engelli hücrenin dibinde bitti -> doğrudan binanın/ağacın kenarına nazikçe yaklaş!
            const dx = tx - this.x;
            const dz = tz - this.z;
            const len = Math.hypot(dx, dz) || 1;
            const moved = this._stepVector(dx / len, dz / len, dt, game);
            if (moved < 0.015) {
                this._stuckTimer += dt;
                if (this._stuckTimer > 0.25) {
                    this._stuckTimer = 0;
                    return true; // Engelin tam dibinde -> teslimat/toplamayı hemen başlat!
                }
            }
        } else if (this.repathTimer <= 0) {
            this.path = this._getPathfinder(game).findPath(this.x, this.z, tx, tz);
            this.repathTimer = 0.85;
            if (this.path.length === 0) {
                // Yol bulunamazsa doğrudan yaklaşmayı dene
                const dx = tx - this.x;
                const dz = tz - this.z;
                const len = Math.hypot(dx, dz) || 1;
                this._stepVector(dx / len, dz / len, dt, game);
            }
        }

        const newDist = Math.hypot(tx - this.x, tz - this.z);
        if (newDist <= reachDist) {
            this.path = [];
            this._stuckTimer = 0;
            return true;
        }
        return false;
    }

    _facePoint(tx, tz, dt) {
        const targetAngle = Math.atan2(tx - this.x, tz - this.z);
        let diff = targetAngle - this.facing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turnRate = (this.role === 'siege' || this.isNaval) ? 5.0 : 12.0;
        this.facing += diff * Math.min(1, dt * turnRate);
        this.mesh.rotation.y = this.facing;
    }

    _playSkeletalAnim(mode, dt) {
        if (!this.mixer) return;
        const map = {
            idle: 'idle',
            move: 'walk',
            attack: 'attack',
            gather: 'gather',
            build: 'gather',
            cast: 'cast',
            death: 'death'
        };
        const targetKey = map[mode] || 'idle';
        const nextAct = this.actions[targetKey] || this.actions.idle;
        if (nextAct && this.activeAnimKey !== targetKey) {
            const prevAct = this.activeAnimKey ? this.actions[this.activeAnimKey] : null;
            nextAct.reset();
            if (targetKey === 'death') {
                nextAct.setLoop(THREE.LoopOnce, 1);
                nextAct.clampWhenFinished = true;
            }
            nextAct.setEffectiveTimeScale(targetKey === 'walk' ? (this.role === 'cavalry' ? 1.15 : 1.05) : 1.0);
            nextAct.setEffectiveWeight(1.0);
            nextAct.play();
            if (prevAct && prevAct !== nextAct) {
                prevAct.crossFadeTo(nextAct, targetKey === 'death' ? 0.12 : 0.18, true);
            }
            this.activeAnimKey = targetKey;
        }
        this.mixer.update(dt);
    }

    _animate(dt, mode) {
        this.animTime += dt;
        const t = this.animTime;

        // Gerçek ViTPose AI İskelet + Geodesic Skinning glTF AnimationMixer!
        if (this.mixer) {
            this._playSkeletalAnim(mode, dt);
            return;
        }

        // Yapay Zeka 3D heykelleri (tek parça yedek mesh) için canlı prosedürel RTS animasyonları!
        if (this.rig.isAISculpt && this.rig.root) {
            const r = this.rig.root;
            if (this.isNaval) {
                r.position.y = Math.sin(t * 2.3) * 0.10;
                r.rotation.z = Math.sin(t * 1.7) * 0.05;
                r.rotation.x = Math.cos(t * 1.9) * 0.035;
                return;
            }
            if (mode === 'move') {
                const freq = this.role === 'cavalry' ? 11.5 : 9.5;
                r.position.y = Math.abs(Math.sin(t * freq)) * (this.type === 'war_elephant' ? 0.16 : 0.12);
                r.rotation.z = Math.sin(t * freq) * 0.065;
                r.rotation.x = 0.06;
                r.position.z = 0;
            } else if (mode === 'attack') {
                const pulse = Math.max(0, Math.sin(t * 9.5));
                r.position.z = pulse * 0.24;
                r.rotation.x = pulse * 0.16;
                r.position.y = pulse * 0.06;
                r.rotation.z = 0;
            } else if (mode === 'gather' || mode === 'build') {
                r.rotation.x = Math.sin(t * 8.5) * 0.16;
                r.position.y = Math.abs(Math.sin(t * 8.5)) * 0.05;
                r.rotation.z = 0;
                r.position.z = 0;
            } else if (mode === 'cast') {
                r.position.y = 0.06 + Math.sin(t * 5) * 0.06;
                r.rotation.z = Math.sin(t * 4) * 0.06;
            } else {
                r.position.y = Math.sin(t * 2.2) * 0.025;
                r.rotation.x = 0;
                r.rotation.z = 0;
                r.position.z = 0;
            }
            return;
        }

        if (this.isNaval) {
            // Gemilerin suda gerçekçi dalga salınımı ve kadırga kürek çekme animasyonu!
            if (this.rig.hips) {
                this.rig.hips.position.y = (this.type === 'galleon' ? 0.38 : 0.28) + Math.sin(t * 2.2) * 0.09;
                this.rig.hips.rotation.z = Math.sin(t * 1.6) * 0.045;
                this.rig.hips.rotation.x = Math.cos(t * 1.9) * 0.03;
            }
            if (this.rig.oarsL && this.rig.oarsR) {
                const row = mode === 'move' ? Math.sin(t * 6.5) * 0.45 : Math.sin(t * 1.4) * 0.06;
                this.rig.oarsL.rotation.y = row;
                this.rig.oarsR.rotation.y = -row;
            }
            return;
        }

        if (this.type === 'trebuchet' || this.type === 'ram') {
            if (mode === 'move' && this.rig.wheels) {
                for (const w of this.rig.wheels) w.rotation.x += dt * 3.8;
            }
            if (this.rig.throwArm) {
                if (this.type === 'ram') this.rig.throwArm.position.z = mode === 'attack' ? Math.sin(t * 7) * 0.45 : 0;
                else this.rig.throwArm.rotation.x = THREE.MathUtils.lerp(this.rig.throwArm.rotation.x, mode === 'attack' ? Math.sin(t * 5) * 0.75 : -0.38, dt * 8);
            }
            return;
        }

        if (this.type === 'knight') {
            const swing = mode === 'move' ? Math.sin(t * 11) * 0.65 : 0;
            if (this.rig.frontLeftLeg) this.rig.frontLeftLeg.rotation.x = swing;
            if (this.rig.backRightLeg) this.rig.backRightLeg.rotation.x = swing;
            if (this.rig.frontRightLeg) this.rig.frontRightLeg.rotation.x = -swing;
            if (this.rig.backLeftLeg) this.rig.backLeftLeg.rotation.x = -swing;
            if (this.rig.hips) this.rig.hips.position.y = 0.96 + (mode === 'move' ? Math.abs(Math.sin(t * 11)) * 0.08 : Math.sin(t * 2) * 0.02);
            if (this.rig.rightArm) this.rig.rightArm.rotation.x = mode === 'attack' ? -0.9 + Math.sin(t * 12) * 0.8 : -0.2;
            return;
        }

        if (!this.rig.leftLeg || !this.rig.rightLeg || !this.rig.leftArm || !this.rig.rightArm || !this.rig.hips) return;

        if (mode === 'move') {
            const w = Math.sin(t * 10);
            this.rig.leftLeg.rotation.x = w * 0.65;
            this.rig.rightLeg.rotation.x = -w * 0.65;
            this.rig.leftArm.rotation.x = -w * 0.45;
            this.rig.rightArm.rotation.x = w * 0.45;
            this.rig.hips.position.y = 0.78 + Math.abs(w) * 0.05;
        } else if (mode === 'gather' || mode === 'build') {
            this.rig.leftLeg.rotation.x = 0;
            this.rig.rightLeg.rotation.x = 0;
            this.rig.rightArm.rotation.x = -1.1 + Math.sin(t * 9) * 0.85;
            this.rig.leftArm.rotation.x = -0.35;
        } else if (mode === 'cast') {
            this.rig.leftLeg.rotation.x = 0;
            this.rig.rightLeg.rotation.x = 0;
            this.rig.rightArm.rotation.x = -1.45 + Math.sin(t * 6) * 0.25;
            this.rig.leftArm.rotation.x = -1.1 + Math.cos(t * 6) * 0.2;
        } else if (mode === 'attack') {
            this.rig.leftLeg.rotation.x = 0.18;
            this.rig.rightLeg.rotation.x = -0.18;
            if (this.type === 'archer' || this.type === 'janissary') {
                this.rig.leftArm.rotation.x = -1.25;
                this.rig.rightArm.rotation.x = -1.15 + Math.sin(t * 6) * 0.22;
            } else {
                this.rig.rightArm.rotation.x = -1.1 + Math.sin(t * 11) * 0.95;
                this.rig.leftArm.rotation.x = -0.4;
            }
        } else {
            this.rig.leftLeg.rotation.x = 0;
            this.rig.rightLeg.rotation.x = 0;
            this.rig.leftArm.rotation.x = Math.sin(t * 2) * 0.05;
            this.rig.rightArm.rotation.x = -Math.sin(t * 2) * 0.05;
            this.rig.hips.position.y = 0.78 + Math.sin(t * 2.5) * 0.02;
        }
    }

    updateHealthBar() {
        const show = this.alive && !this.garrisoned && this.mesh.visible && (this.selected || this.hovered || this.hp < this.maxHp);
        this.hpBar.sprite.visible = show;
        if (!show) return;

        const ratio = Math.max(0, this.hp / this.maxHp);
        const key = Math.round(ratio * 100);
        if (this._lastHpBarKey === key) return;
        this._lastHpBarKey = key;

        const ctx = this.hpBar.canvas.getContext('2d');
        const w = this.hpBar.canvas.width, h = this.hpBar.canvas.height;
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#eab308' : '#ef4444';
        ctx.fillRect(2, 2, (w - 4) * ratio, h - 4);
        this.hpBar.tex.needsUpdate = true;
    }

    _depositToDropoff(game) {
        if (this.carryType && this.carryAmount > 0) {
            const amt = Math.round(this.carryAmount);
            game.addResource(this.faction, this.carryType, amt);
            if (game.isLocalFaction(this.faction)) {
                const icon = this.carryType === 'wood' ? '🪵' : this.carryType === 'food' ? (this.isNaval ? '🐟' : '🌾') : this.carryType === 'gold' ? '🪙' : '🪨';
                game.vfx.spawnFloatingText(this.x, this.y, this.z, `+${amt} ${icon}`, '#fef08a');
                if (game.audio) game.audio.playDeposit();
            }
            this.carryAmount = 0;
            this._updateCarryVisual();
        }
    }

    update(dt, game) {
        if (this.garrisoned) return;

        if (this.dying) {
            this.deathTimer -= dt;
            if (this.mixer) {
                this._playSkeletalAnim('death', dt);
                if (this.isNaval) this.mesh.position.y -= dt * 0.75;
            } else if (this.isNaval) {
                this.mesh.position.y -= dt * 1.4;
                this.rig.root.rotation.z += dt * 0.8;
            } else {
                this.rig.root.rotation.x = THREE.MathUtils.lerp(this.rig.root.rotation.x, Math.PI / 2, dt * 8);
                this.mesh.position.y -= dt * 0.35;
            }
            if (this.deathTimer <= 0) { this.dying = false; this.scene.remove(this.mesh); }
            return;
        }
        if (!this.alive) return;

        if (!game.isAlly(game.localFaction, this.faction)) {
            this.mesh.visible = game.world.getFogState(this.x, this.z) === 2;
        } else {
            this.mesh.visible = true;
        }

        this.selectionRing.visible = this.selected && this.mesh.visible;
        this.updateHealthBar();

        this.attackTimer = Math.max(0, this.attackTimer - dt);
        this.repathTimer = Math.max(0, this.repathTimer - dt);

        const fTechs = game.factions[this.faction].techs;
        const gatherMult = fTechs.has('double_axe') ? 1.35 : 1.0;
        const carryCap = (this.def.carryCapacity || 15) + (this.type === 'villager' && fTechs.has('wheelbarrow') ? 8 : 0);

        let animMode = 'idle';

        if (this.state === 'move') {
            const moving = this._followPath(dt, game);
            animMode = moving ? 'move' : 'idle';
            if (!moving) this.state = 'idle';

        } else if (this.state === 'attackMove') {
            // AoE2 Saldırarak İlerle (Attack-Move): Yolda düşman görünce anında saldır, bitince yürümeye devam et!
            if (this.def.damage > 0 && this.repathTimer <= 0) {
                this.repathTimer = 0.38;
                const scanRange = Math.max(this.def.range + 6, 14);
                const enemies = game.spatialGrid.queryRadius(
                    this.x, this.z, scanRange,
                    u => u.alive && !u.garrisoned && game.isEnemy(this.faction, u.faction)
                );
                let target = enemies.length > 0 ? enemies[0] : null;
                if (!target) {
                    target = game.buildings.find(
                        b => b.alive && game.isEnemy(this.faction, b.faction) && Math.hypot(b.x - this.x, b.z - this.z) <= scanRange
                    ) || null;
                }
                if (target) {
                    const savedDest = this.attackMoveDest;
                    this.commandAttack(target, this._getPathfinder(game));
                    this.attackMoveDest = savedDest;
                }
            }
            if (this.state === 'attackMove') {
                const moving = this._followPath(dt, game);
                animMode = moving ? 'move' : 'idle';
                if (!moving) {
                    this.attackMoveDest = null;
                    this.state = 'idle';
                }
            }

        } else if (this.state === 'gather') {
            if (!this.resourceTarget || !this.resourceTarget.alive) {
                const alt = this.isNaval
                    ? game.findNearestFish(this.x, this.z, 55)
                    : game.findNearestResource(this.x, this.z, this.carryType || 'wood', 30);
                if (alt) this.commandGather(alt, this._getPathfinder(game));
                else if (this.carryAmount > 0) {
                    this.dropoffTarget = this.isNaval
                        ? game.findNearestDock(this.faction, this.x, this.z)
                        : game.findNearestDropoff(this.faction, this.x, this.z, this.carryType || 'wood');
                    this.state = this.dropoffTarget ? 'returnResource' : 'idle';
                } else this.state = 'idle';
            } else {
                const reach = this.resourceTarget.radius + (this.isNaval ? 2.4 : 1.9);
                const arrived = this._approachTarget(this.resourceTarget.x, this.resourceTarget.z, reach, dt, game);
                if (!arrived) {
                    animMode = 'move';
                } else {
                    this._facePoint(this.resourceTarget.x, this.resourceTarget.z, dt);
                    animMode = 'gather';
                    this.gatherTimer += dt;
                    if (this.gatherTimer >= 0.55) {
                        this.gatherTimer = 0;
                        const amt = Math.min(this.def.gatherRate * gatherMult * 0.65, carryCap - this.carryAmount);
                        const taken = game.world.depleteResource(this.resourceTarget, amt, game.pathfinder);
                        if (taken > 0) {
                            this.carryType = this.resourceTarget.resourceType;
                            this.carryAmount += taken;
                            this._updateCarryVisual();
                            if (this.isNaval) game.vfx.spawnSplash(this.resourceTarget.x, this.resourceTarget.z, false);
                            else game.vfx.spawnGatherSpark(this.resourceTarget.x, this.resourceTarget.y, this.resourceTarget.z, this.carryType);
                            if (game.isLocalFaction(this.faction) && game.audio) {
                                if (this.carryType === 'wood') game.audio.playChop();
                                else if (this.carryType === 'gold' || this.carryType === 'stone') game.audio.playMine();
                            }
                        }
                        if (this.carryAmount >= carryCap || !this.resourceTarget.alive) {
                            this.dropoffTarget = this.isNaval
                                ? game.findNearestDock(this.faction, this.x, this.z)
                                : game.findNearestDropoff(this.faction, this.x, this.z, this.carryType);
                            if (this.dropoffTarget) {
                                this.path = this._getPathfinder(game).findPath(this.x, this.z, this.dropoffTarget.x, this.dropoffTarget.z);
                                this.state = 'returnResource';
                            } else {
                                this.state = 'idle';
                            }
                        }
                    }
                }
            }

        } else if (this.state === 'farm') {
            if (!this.farmTarget || !this.farmTarget.alive) {
                this.state = 'idle';
            } else {
                const arrived = this._approachTarget(this.farmTarget.x, this.farmTarget.z, 2.2, dt, game);
                if (!arrived) {
                    animMode = 'move';
                } else {
                    animMode = 'gather';
                    this.gatherTimer += dt;
                    if (this.gatherTimer >= 0.55) {
                        this.gatherTimer = 0;
                        const amt = Math.min(this.def.gatherRate * gatherMult * 0.7, carryCap - this.carryAmount);
                        const taken = this.farmTarget.harvestFarm(amt);
                        if (taken > 0) {
                            this.carryType = 'food';
                            this.carryAmount += taken;
                            this._updateCarryVisual();
                            game.vfx.spawnGatherSpark(this.x, this.y, this.z, 'food');
                        }
                        if (this.carryAmount >= carryCap) {
                            this.dropoffTarget = game.findNearestDropoff(this.faction, this.x, this.z, 'food');
                            if (this.dropoffTarget) {
                                this.path = game.pathfinder.findPath(this.x, this.z, this.dropoffTarget.x, this.dropoffTarget.z);
                                this.state = 'returnResource';
                            }
                        }
                    }
                }
            }

        } else if (this.state === 'returnResource') {
            if (!this.dropoffTarget || !this.dropoffTarget.alive) {
                this.dropoffTarget = this.isNaval
                    ? game.findNearestDock(this.faction, this.x, this.z)
                    : game.findNearestDropoff(this.faction, this.x, this.z, this.carryType || 'wood');
            }
            if (!this.dropoffTarget) {
                this.state = 'idle';
            } else {
                // DÜZELTİLDİ: Bina yarıçapı + 2.3 (Engelli ızgara marjından kesinlikle büyük!)
                const reach = this.dropoffTarget.radius + (this.isNaval ? 3.2 : 2.35);
                const arrived = this._approachTarget(this.dropoffTarget.x, this.dropoffTarget.z, reach, dt, game);
                if (!arrived) {
                    animMode = 'move';
                } else {
                    this._depositToDropoff(game);
                    if (this.farmTarget && this.farmTarget.alive) {
                        this.commandFarm(this.farmTarget, game.pathfinder);
                    } else if (this.resourceTarget && this.resourceTarget.alive) {
                        this.commandGather(this.resourceTarget, this._getPathfinder(game));
                    } else {
                        const alt = this.isNaval
                            ? game.findNearestFish(this.x, this.z, 55)
                            : game.findNearestResource(this.x, this.z, this.carryType || 'wood', 32);
                        if (alt) this.commandGather(alt, this._getPathfinder(game));
                        else this.state = 'idle';
                    }
                }
            }

        } else if (this.state === 'build') {
            if (!this.buildTarget || !this.buildTarget.alive) {
                this.buildTarget = null;
                this.state = 'idle';
            } else {
                const reach = this.buildTarget.radius + 2.3;
                const arrived = this._approachTarget(this.buildTarget.x, this.buildTarget.z, reach, dt, game);
                if (!arrived) {
                    animMode = 'move';
                } else {
                    this._facePoint(this.buildTarget.x, this.buildTarget.z, dt);
                    animMode = 'build';
                    const wasCompleted = this.buildTarget.completed;
                    const done = this.buildTarget.addBuildProgress(this.def.buildRate * dt);
                    this.gatherTimer += dt;
                    if (this.gatherTimer >= 0.65) {
                        this.gatherTimer = 0;
                        game.vfx.spawnGatherSpark(this.buildTarget.x, this.buildTarget.y + 0.6, this.buildTarget.z, 'wood');
                        if (game.isLocalFaction(this.faction) && game.audio) game.audio.playBuild();
                    }
                    if (done) {
                        const completedB = this.buildTarget;
                        if (!wasCompleted) {
                            game.onBuildingCompleted(completedB);
                        }
                        this.buildTarget = null;

                        // AoE2 AKILLI ZİNCİRLEME İNŞAAT: Yakında başka yarım bina varsa köylü anında onu tamamlamaya geçer!
                        let nextUnfinished = null;
                        let bestD = 30;
                        for (const b of game.buildings) {
                            if (!b.alive || b.completed || b.faction !== this.faction || b === completedB) continue;
                            const d = Math.hypot(b.x - this.x, b.z - this.z);
                            if (d < bestD) { bestD = d; nextUnfinished = b; }
                        }

                        if (nextUnfinished) {
                            this.commandBuild(nextUnfinished, game.pathfinder);
                        } else if (completedB.def.isFarm) {
                            this.commandFarm(completedB, game.pathfinder);
                        } else if (completedB.type === 'lumbercamp') {
                            const tree = game.findNearestResource(completedB.x, completedB.z, 'wood', 22);
                            if (tree) this.commandGather(tree, game.pathfinder);
                            else this.state = 'idle';
                        } else if (completedB.type === 'miningcamp') {
                            const mine = game.findNearestResource(completedB.x, completedB.z, 'gold', 22)
                                || game.findNearestResource(completedB.x, completedB.z, 'stone', 22);
                            if (mine) this.commandGather(mine, game.pathfinder);
                            else this.state = 'idle';
                        } else if (completedB.type === 'mill') {
                            const food = game.findNearestResource(completedB.x, completedB.z, 'food', 18);
                            if (food) this.commandGather(food, game.pathfinder);
                            else this.state = 'idle';
                        } else {
                            this.state = 'idle';
                        }
                    }
                }
            }

        } else if (this.state === 'heal') {
            if (!this.healTarget || !this.healTarget.alive || this.healTarget.hp >= this.healTarget.maxHp) {
                this.healTarget = null; this.state = 'idle';
            } else {
                const arrived = this._approachTarget(this.healTarget.x, this.healTarget.z, this.def.range, dt, game);
                if (!arrived) animMode = 'move';
                else {
                    this._facePoint(this.healTarget.x, this.healTarget.z, dt);
                    animMode = 'cast';
                    this.healTarget.hp = Math.min(this.healTarget.maxHp, this.healTarget.hp + (this.def.healRate || 14) * dt);
                    this.gatherTimer += dt;
                    if (this.gatherTimer >= 0.5) {
                        this.gatherTimer = 0;
                        game.vfx.spawnParticle(this.healTarget.x, this.healTarget.y + 1.2, this.healTarget.z, 0x4ade80, 3, 0.8, 2.2, 0.6, 0.5);
                    }
                }
            }

        } else if (this.state === 'convert') {
            if (!this.convertTarget || !this.convertTarget.alive || this.convertTarget.faction === this.faction) {
                this.convertTarget = null; this.state = 'idle';
            } else {
                const arrived = this._approachTarget(this.convertTarget.x, this.convertTarget.z, this.def.range, dt, game);
                if (!arrived) animMode = 'move';
                else {
                    this._facePoint(this.convertTarget.x, this.convertTarget.z, dt);
                    animMode = 'cast';
                    this.convertProgress += dt;
                    this.gatherTimer += dt;
                    if (this.gatherTimer >= 0.45) {
                        this.gatherTimer = 0;
                        game.vfx.spawnParticle(this.convertTarget.x, this.convertTarget.y + 1.4, this.convertTarget.z, 0xc084fc, 4, 1.0, 2.5, 0.65, 0.55);
                    }
                    if (this.convertProgress >= (this.def.convertTime || 4.2)) {
                        const victim = this.convertTarget;
                        victim.changeFaction(this.faction, game.localFaction);
                        game.vfx.spawnParticle(victim.x, victim.y + 1.2, victim.z, 0xfacc15, 14, 2.0, 3.6, 0.9, 0.8);
                        game.vfx.spawnFloatingText(victim.x, victim.y, victim.z, 'Wololo!', '#e879f9');
                        if (game.audio) game.audio.playWololo();
                        if (game.isLocalFaction(this.faction)) game.ui.showNotification(`✨ Wololo! Düşman ${victim.def.name} saflarımıza katıldı!`, 'success');
                        this.convertTarget = null; this.convertProgress = 0; this.state = 'idle';
                    }
                }
            }

        } else if (this.state === 'fetchRelic') {
            if (!this.relicTarget || !this.relicTarget.alive) { this.relicTarget = null; this.state = 'idle'; }
            else {
                const arrived = this._approachTarget(this.relicTarget.x, this.relicTarget.z, 1.8, dt, game);
                if (!arrived) animMode = 'move';
                else if (game.world.pickupRelic(this.relicTarget)) {
                    this.carryingRelic = true;
                    this._updateCarryVisual();
                    const mon = game.buildings.find(b => b.alive && b.completed && b.faction === this.faction && b.def.acceptsRelic);
                    if (mon) { this.dropoffTarget = mon; this.path = game.pathfinder.findPath(this.x, this.z, mon.x, mon.z); this.state = 'deliverRelic'; }
                    else { this.state = 'idle'; if (game.isLocalFaction(this.faction)) game.ui.showNotification('Kutsal Kalıntı alındı! Altın üretmesi için Manastıra götürün.', 'info'); }
                }
            }

        } else if (this.state === 'deliverRelic') {
            if (!this.dropoffTarget || !this.dropoffTarget.alive) this.state = 'idle';
            else {
                const arrived = this._approachTarget(this.dropoffTarget.x, this.dropoffTarget.z, this.dropoffTarget.radius + 2.3, dt, game);
                if (!arrived) animMode = 'move';
                else {
                    this.carryingRelic = false;
                    this._updateCarryVisual();
                    this.dropoffTarget.storedRelics++;
                    game.vfx.spawnFloatingText(this.dropoffTarget.x, this.dropoffTarget.y + 1.5, this.dropoffTarget.z, '+3 🪙/sn', '#fde047');
                    if (game.audio) game.audio.playFanfare();
                    if (game.isLocalFaction(this.faction)) game.ui.showNotification('🏆 Kutsal Kalıntı Manastıra yerleştirildi! (+3 Altın/sn)', 'success');
                    this.state = 'idle';
                }
            }

        } else if (this.state === 'board') {
            if (!this.boardTarget || !this.boardTarget.alive || this.boardTarget.cargoUnits.length >= (this.boardTarget.def.carryUnitsMax || 8)) {
                this.boardTarget = null; this.state = 'idle';
            } else {
                const arrived = this._approachTarget(this.boardTarget.x, this.boardTarget.z, 4.8, dt, game);
                if (!arrived) animMode = 'move';
                else {
                    this.garrisoned = true;
                    this.selected = false;
                    this.state = 'idle';
                    this.mesh.visible = false;
                    this.boardTarget.cargoUnits.push(this);
                    this.boardTarget = null;
                    if (game.isLocalFaction(this.faction)) game.ui.updateSelectionPanel(true);
                }
            }

        } else if (this.state === 'attack') {
            if (!this.attackTarget || !this.attackTarget.alive) {
                this.attackTarget = null;
                if (this.attackMoveDest) {
                    const dest = this.attackMoveDest;
                    this.commandAttackMove(dest.x, dest.z, this._getPathfinder(game));
                } else {
                    this.state = 'idle';
                }
            } else {
                const targetRadius = this.attackTarget.entityKind === 'building' ? this.attackTarget.radius : this.attackTarget.def.radius;
                const bonusRange = this.type === 'archer' && fTechs.has('fletching') ? 2.5 : 0;
                const effRange = this.def.range + bonusRange + targetRadius;
                const dist = Math.hypot(this.attackTarget.x - this.x, this.attackTarget.z - this.z);
                if (this.stance === 'stand' && dist > effRange) {
                    this.attackTarget = null; this.state = 'idle';
                } else {
                    const arrived = this._approachTarget(this.attackTarget.x, this.attackTarget.z, effRange, dt, game);
                    if (!arrived) {
                        animMode = 'move';
                    } else {
                        this._facePoint(this.attackTarget.x, this.attackTarget.z, dt);
                        animMode = 'attack';
                        if (this.attackTimer <= 0) {
                            this.attackTimer = this.def.attackCooldown;
                            this._performAttack(this.attackTarget, game);
                        }
                    }
                }
            }

        } else if (this.state === 'idle') {
            if (this.type === 'monk' && this.repathTimer <= 0) {
                this.repathTimer = 0.8;
                const injured = game.spatialGrid.queryRadius(this.x, this.z, 12, u => u.alive && game.isAlly(this.faction, u.faction) && u.hp < u.maxHp);
                if (injured.length > 0) this.commandHeal(injured[0], game.pathfinder);
            } else if (this.def.damage > 0 && this.type !== 'villager' && this.repathTimer <= 0 && !game.isTreatyActive()) {
                this.repathTimer = 0.55;
                const aggroRange = this.stance === 'stand' ? this.def.range + 1 : this.stance === 'defensive' ? Math.max(this.def.range + 2, 9) : Math.max(this.def.range + 5, 14);
                const enemies = game.spatialGrid.queryRadius(
                    this.x, this.z, aggroRange,
                    u => u.alive && !u.garrisoned && game.isEnemy(this.faction, u.faction)
                );
                if (enemies.length > 0) {
                    let best = enemies[0], bestD = Infinity;
                    for (const e of enemies) {
                        const d = Math.hypot(e.x - this.x, e.z - this.z);
                        if (d < bestD) { bestD = d; best = e; }
                    }
                    this.commandAttack(best, this._getPathfinder(game));
                }
            }
        }

        // Duran, savaşan veya kaynak toplayan birimler iç içe geçmez — komşunun hemen yanında nizami konumlanır!
        if (animMode !== 'move') {
            this._resolveUnitOverlap(dt, game);
        }

        // Ekrandaki TÜM birimler her kare tam 60Hz pürüzsüz animasyonla akar; yalnızca ekran dışındaki çok uzak birimler atlanır!
        if (this.mesh.visible) {
            const fx = game.controls?.target ? game.controls.target.x : (game.camera ? game.camera.position.x : this.x);
            const fz = game.controls?.target ? game.controls.target.z : (game.camera ? game.camera.position.z : this.z);
            const viewSpan = Math.max(85, (game.controls?.distance || 42) * 1.65);
            const dxF = this.x - fx;
            const dzF = this.z - fz;
            if (dxF * dxF + dzF * dzF <= viewSpan * viewSpan) {
                this._animate(dt, animMode);
            }
        }
    }

    _performAttack(target, game) {
        const fState = game.factions[this.faction];
        const ageBonus = AGES[fState.age].damageBonus;
        const civDmgMult = this.civDef?.damageMult?.[this.role] || 1.0;
        let techBonus = 0;
        if ((this.type === 'archer' || this.type === 'chukonu') && fState.techs.has('fletching')) techBonus += 2;
        if (['swordsman', 'spearman', 'knight', 'teutonic_knight', 'tarkan', 'cataphract', 'war_elephant'].includes(this.type) && fState.techs.has('forging')) techBonus += 3;
        const baseDmg = Math.round((this.def.damage + techBonus) * ageBonus * civDmgMult);

        if (this.def.projectile === 'arrow' || this.def.projectile === 'bullet') {
            if (game.audio) {
                if (this.def.projectile === 'bullet') game.audio.playMusket();
                else game.audio.playArrow();
            }
            game.vfx.spawnProjectile(this.def.projectile, this.x, this.y + 1.45, this.z, target.x, target.y + 1.0, target.z, () => {
                if (!target.alive) return;
                if (target.entityKind === 'building') target.takeDamage(Math.max(1, Math.round(baseDmg * getCounterMultiplier(this.role, 'building'))), game);
                else target.takeDamage(baseDmg, this.role, game);
            });
        } else if (this.def.projectile === 'cannonball' || this.def.projectile === 'boulder') {
            if (game.audio) game.audio.playCannon();
            const impactX = target.x, impactZ = target.z;
            game.vfx.spawnProjectile(this.def.projectile, this.x, this.y + 2.2, this.z, impactX, target.y + 0.5, impactZ, () => {
                const splash = this.def.splashRadius || 3.0;
                const hitUnits = game.spatialGrid.queryRadius(impactX, impactZ, splash, u => u.alive && game.isEnemy(this.faction, u.faction));
                for (const hu of hitUnits) hu.takeDamage(baseDmg, this.role, game);
                for (const b of game.buildings) {
                    if (b.alive && game.isEnemy(this.faction, b.faction) && Math.hypot(b.x - impactX, b.z - impactZ) <= splash + b.radius) {
                        b.takeDamage(Math.round(baseDmg * getCounterMultiplier(this.role, 'building')), game);
                    }
                }
            });
        } else {
            if (game.audio) game.audio.playSword();
            if (this.type !== 'ram') {
                game.vfx.spawnSwordSlash(this.x, this.y, this.z, this.facing, this.type === 'teutonic_knight' || this.type === 'swordsman' ? 0xf8fafc : 0xfef08a);
            }
            if (target.entityKind === 'building') {
                const mult = this.type === 'ram' ? 3.6 : (this.def.buildingBonus || getCounterMultiplier(this.role, 'building'));
                target.takeDamage(Math.max(1, Math.round(baseDmg * mult)), game);
                game.vfx.spawnImpactDust(target.x, target.y + 0.5, target.z, this.type === 'ram' || this.type === 'war_elephant');
            } else {
                target.takeDamage(baseDmg, this.role, game);
                // Pers Savaş Fili ezici yakın alan hasarı (splash melee)!
                if (this.def.splashRadius) {
                    const splashUnits = game.spatialGrid.queryRadius(target.x, target.z, this.def.splashRadius, u => u.alive && u !== target && game.isEnemy(this.faction, u.faction));
                    for (const su of splashUnits) su.takeDamage(Math.round(baseDmg * 0.55), this.role, game);
                    game.vfx.spawnImpactDust(target.x, target.y + 0.3, target.z, true);
                }
            }
        }
    }

    // Online İstemci Pürüzsüz 60 FPS İnterpolasyon Güncellemesi
    updateNetVisual(dt, game) {
        if (this.garrisoned) {
            this.mesh.visible = false;
            return;
        }
        if (!this.alive) return;
        const t = Math.min(1, dt * 11);
        if (this._netX !== undefined) {
            const dx = this._netX - this.x;
            const dz = this._netZ - this.z;
            if (dx * dx + dz * dz > 144) {
                this.x = this._netX;
                this.z = this._netZ;
            } else {
                this.x += dx * t;
                this.z += dz * t;
            }
            this.y = this.isNaval ? WATER_LEVEL : getWalkableHeight(this.x, this.z);
            this.mesh.position.set(this.x, this.y, this.z);
        }
        if (this._netRot !== undefined) {
            let diff = this._netRot - this.facing;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            this.facing += diff * Math.min(1, dt * 12);
            this.mesh.rotation.y = this.facing;
        }
        if (!game.isAlly(game.localFaction, this.faction)) {
            this.mesh.visible = game.world.getFogState(this.x, this.z) === 2;
        } else {
            this.mesh.visible = true;
        }
        this.selectionRing.visible = this.selected && this.mesh.visible;
        this.updateHealthBar();
        if (this.mesh.visible) {
            const mode = (this.state === 'move' || this.state === 'attackMove' || this.state === 'returnResource' || this.state === 'deliverRelic' || this.state === 'board')
                ? 'move'
                : (this.state === 'attack') ? 'attack'
                : (this.state === 'gather' || this.state === 'farm') ? 'gather'
                : (this.state === 'build') ? 'build'
                : (this.state === 'heal' || this.state === 'convert') ? 'cast'
                : 'idle';
            this._animate(dt, mode);
        }
    }
}
