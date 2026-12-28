// ============================================================================
// ai.js — Otonom Düşman Yapay Zekası (Ekonomi, Üs Kurma, Çağ Atlama, Ordu & Saldırı)
// ============================================================================

import { AGES, BUILDING_DEFS, UNIT_DEFS, BASE_COORD, MAP_SCALE, hasResources, snapToBuildingGrid, getCivBuildingCost, getCivUnitCost } from './config.js';

export class EnemyAI {
    constructor(game, faction = 'enemy') {
        this.game = game;
        this.faction = faction;
        this.thinkTimer = 1.2 + Math.random() * 1.4;
        this.waveCount = 0;
        const startPos = game.factionStartPos?.[faction] || game.enemyStartPos || { x: BASE_COORD, z: -BASE_COORD };
        this.baseCenter = { x: startPos.x, z: startPos.z };
    }

    update(dt) {
        this.thinkTimer -= dt;
        if (this.thinkTimer > 0) return;
        const diff = this.game.matchSettings?.difficulty || 'normal';
        this.thinkTimer = diff === 'hard' ? 1.45 : diff === 'easy' ? 3.8 : 2.3;

        const state = this.game.factions[this.faction];
        const myBuildings = this.game.buildings.filter(b => b.alive && b.faction === this.faction);
        const myUnits = this.game.units.filter(u => u.alive && u.faction === this.faction);
        const tc = myBuildings.find(b => b.type === 'towncenter' && b.completed);
        if (!tc) return;

        this.baseCenter.x = tc.x;
        this.baseCenter.z = tc.z;

        const villagers = myUnits.filter(u => u.type === 'villager');
        const army = myUnits.filter(u => u.type !== 'villager' && !u.isNaval);
        const warships = myUnits.filter(u => u.isNaval && u.type !== 'fishing_boat');
        const pop = this.game.getPopulation(this.faction);

        // Boş düşman gemilerini yalnızca Barış Süresi (Treaty) bittikten sonra saldırıya gönder!
        if (!this.game.isTreatyActive()) {
            for (const ship of warships) {
                if (ship.state === 'idle') {
                    const target = this.game.units.find(u => u.alive && this.game.isEnemy(this.faction, u.faction) && u.isNaval)
                        || this.game.buildings.find(b => b.alive && this.game.isEnemy(this.faction, b.faction) && b.def.isDock);
                    if (target) ship.commandAttack(target, this.game.waterPathfinder);
                }
            }
        }

        // 1. Boştaki köylüleri dengeli şekilde kaynaklara ve yarım binalara yönlendir
        this._manageVillagers(villagers, myBuildings, state);

        // 2. Şehir Merkezinden köylü üret (kapasiteye göre ölçekli hedef köylü)
        const targetVils = Math.min(24, Math.max(9, Math.round((this.game.maxPopLimit || 200) * 0.10)));
        if (villagers.length < targetVils && pop.current < pop.max && tc.queue.length === 0) {
            tc.queueUnit('villager', state);
        }

        // 3. Çağ Atlama kontrolü
        if (state.age < AGES.length - 1 && !state.advancingAge && tc.queue.length === 0) {
            const nextAge = AGES[state.age + 1];
            if (hasResources(state.resources, nextAge.cost) && villagers.length >= 5) {
                tc.queueAgeAdvance(state);
            }
        }

        // 4. Üs İnşası (Ev, Kışla, Okçuluk, Ahır, Kuşatma, Kale)
        this._manageBaseBuilding(myBuildings, villagers, pop, state);

        // 5. Asker, Gemi ve Demirci Teknolojisi Üretimi
        this._manageArmyProduction(myBuildings, pop, state);
        const bs = myBuildings.find(b => b.completed && b.type === 'blacksmith' && b.queue.length === 0);
        if (bs && bs.def.techs) {
            for (const tk of bs.def.techs) {
                if (!state.techs.has(tk)) { bs.queueTech(tk, state); break; }
            }
        }

        // 6. Üs Savunması ve Koordineli Saldırı Dalgaları
        this._manageTactics(army, myBuildings);
    }

    _manageVillagers(villagers, myBuildings, state) {
        // Yarım kalmış bina varsa boş köylüleri oraya yolla
        const unfinished = myBuildings.find(b => !b.completed);
        let woodWorkers = 0, foodWorkers = 0, goldWorkers = 0, stoneWorkers = 0;

        for (const v of villagers) {
            if (v.state === 'gather' || v.state === 'returnResource') {
                const rt = v.resourceTarget?.resourceType || v.carryType;
                if (rt === 'wood') woodWorkers++;
                else if (rt === 'food') foodWorkers++;
                else if (rt === 'gold') goldWorkers++;
                else if (rt === 'stone') stoneWorkers++;
            }
        }

        for (const v of villagers) {
            if (v.state !== 'idle') continue;
            if (unfinished) {
                v.commandBuild(unfinished, this.game.pathfinder);
                continue;
            }
            // İhtiyaca göre kaynak seç
            let desired = 'food';
            if (foodWorkers <= woodWorkers && foodWorkers < 4) {
                desired = 'food'; foodWorkers++;
            } else if (woodWorkers < 3) {
                desired = 'wood'; woodWorkers++;
            } else if (goldWorkers < 2 || state.resources.gold < 120) {
                desired = 'gold'; goldWorkers++;
            } else {
                desired = 'stone'; stoneWorkers++;
            }

            const searchR = Math.round(65 * Math.max(1, MAP_SCALE * 0.75));
            const node = this.game.findNearestResource(this.baseCenter.x, this.baseCenter.z, desired, searchR)
                || this.game.findNearestResource(this.baseCenter.x, this.baseCenter.z, 'wood', searchR + 15);
            if (node) {
                v.commandGather(node, this.game.pathfinder);
            }
        }
    }

    _manageBaseBuilding(myBuildings, villagers, pop, state) {
        const hasType = (t) => myBuildings.some(b => b.type === t);
        const countType = (t) => myBuildings.filter(b => b.type === t).length;
        const builder = villagers.find(v => v.state !== 'build');
        if (!builder) return;

        let toBuild = null;
        const maxHouses = Math.max(8, Math.ceil((this.game.maxPopLimit || 200) / Math.max(5, this.game.getBuildingPopProvided('house'))));
        if (!state.civ?.noHousesNeeded && pop.current >= pop.max - 3 && pop.max < (this.game.maxPopLimit || 200) && countType('house') < maxHouses) {
            toBuild = 'house';
        } else if (countType('farm') < 4 && state.resources.wood >= 80) {
            toBuild = 'farm';
        } else if (!hasType('barracks')) {
            toBuild = 'barracks';
        } else if (state.age >= 1 && !hasType('blacksmith')) {
            toBuild = 'blacksmith';
        } else if (state.age >= 1 && !hasType('archery')) {
            toBuild = 'archery';
        } else if (state.age >= 1 && !hasType('stable')) {
            toBuild = 'stable';
        } else if (state.age >= 1 && countType('tower') < 2) {
            toBuild = 'tower';
        } else if (state.age >= 2 && !hasType('monastery')) {
            toBuild = 'monastery';
        } else if (state.age >= 2 && !hasType('siege')) {
            toBuild = 'siege';
        } else if (state.age >= 2 && !hasType('castle')) {
            toBuild = 'castle';
        }

        if (!toBuild) return;
        const cost = getCivBuildingCost(state.civId, toBuild);
        if (!hasResources(state.resources, cost)) return;

        // Üs çevresinde nizami ızgarada uygun boş nokta ara
        for (let attempt = 0; attempt < 22; attempt++) {
            const angle = Math.random() * Math.PI * 2;
            const radius = 8 + Math.random() * 14;
            const sn = snapToBuildingGrid(toBuild, this.baseCenter.x + Math.cos(angle) * radius, this.baseCenter.z + Math.sin(angle) * radius);
            if (this.game.canPlaceBuildingAt(toBuild, sn.x, sn.z)) {
                const building = this.game.placeBuilding(this.faction, toBuild, sn.x, sn.z, builder);
                if (building) break;
            }
        }
    }

    _manageArmyProduction(myBuildings, pop, state) {
        if (pop.current >= pop.max) return;
        const prodBuildings = myBuildings.filter(b => b.completed && b.type !== 'towncenter' && b.getTrainList().length > 0 && b.queue.length < 2);

        for (const b of prodBuildings) {
            const validUnits = b.getTrainList().filter(ut => state.age >= UNIT_DEFS[ut].age);
            if (validUnits.length === 0) continue;
            const pick = validUnits[Math.floor(Math.random() * validUnits.length)];
            const cost = getCivUnitCost(state.civId, pick);
            if (hasResources(state.resources, cost)) {
                b.queueUnit(pick, state);
            }
        }
    }

    _manageTactics(army, myBuildings) {
        if (army.length === 0) return;

        // Önce üs savunması: düşman üsse yaklaşmış mı?
        const threats = this.game.spatialGrid.queryRadius(
            this.baseCenter.x,
            this.baseCenter.z,
            26,
            u => u.alive && this.game.isEnemy(this.faction, u.faction)
        );

        if (threats.length > 0) {
            const target = threats[0];
            for (const u of army) {
                if (u.state === 'idle' || u.state === 'move') {
                    u.commandAttack(target, this.game.pathfinder);
                }
            }
            return;
        }

        // Barış süresi (5 Dk Treaty) boyunca düşman kesinlikle saldırıya geçmez — yalnızca kendi şehrini kurar!
        if (this.game.isTreatyActive()) return;

        // Koordineli saldırı dalgası (zorluk ve nüfus kapasitesine göre ölçekli)
        const idleArmy = army.filter(u => u.state === 'idle');
        const diff = this.game.matchSettings?.difficulty || 'normal';
        const diffBonus = diff === 'hard' ? 2 : diff === 'easy' ? -2 : 0;
        const capScale = Math.min(28, Math.max(8, Math.round((this.game.maxPopLimit || 200) * 0.08)));
        const waveThreshold = Math.max(5, Math.min(capScale, 6 + this.waveCount * 2 + diffBonus));

        if (idleArmy.length >= waveThreshold) {
            const enemyTargets = [
                ...this.game.buildings.filter(b => b.alive && this.game.isEnemy(this.faction, b.faction)),
                ...this.game.units.filter(u => u.alive && this.game.isEnemy(this.faction, u.faction))
            ];
            if (enemyTargets.length === 0) return;

            // Öncelikli hedef: en yakın düşman binası veya birimi
            let bestTarget = enemyTargets[0];
            let bestDist = Infinity;
            for (const t of enemyTargets) {
                const d = Math.hypot(t.x - this.baseCenter.x, t.z - this.baseCenter.z);
                if (d < bestDist) { bestDist = d; bestTarget = t; }
            }

            this.waveCount++;
            for (const u of idleArmy) {
                u.commandAttack(bestTarget, this.game.pathfinder);
            }
        }
    }
}
