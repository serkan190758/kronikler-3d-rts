// ============================================================================
// assets.js — Yapay Zeka (SDXL Turbo + Hunyuan3D-2mini) 3D .GLB Varlık Yöneticisi
// 6 Tarihi Medeniyet x 4 Çağ Mimari Evrimi + 18 Birim/Gemi + 8 Doğa/Harita Modeli
// + Otomatik Boyutlandırma, Takım Sancağı ve Anlık Arka Plan Çağ Önyüklemesi
// ============================================================================

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { BUILDING_DEFS, CELL_SIZE, CIV_SIGNATURE_BUILDINGS } from './config.js';

export const UNIT_MODEL_IDS = [
    'villager', 'swordsman', 'spearman', 'archer', 'knight', 'monk', 'ram', 'trebuchet',
    'janissary', 'war_elephant', 'chukonu', 'teutonic_knight', 'tarkan', 'cataphract',
    'fishing_boat', 'transport_ship', 'galley', 'galleon'
];

export const BUILDING_MODEL_IDS = [
    'towncenter', 'house', 'farm', 'lumbercamp', 'mill', 'miningcamp',
    'barracks', 'blacksmith', 'market', 'archery', 'stable', 'monastery',
    'siege', 'castle', 'tower', 'wall', 'gate', 'dock'
];

export const NATURE_MODEL_IDS = [
    'tree_oak', 'tree_pine', 'tree_cypress', 'mine_gold', 'mine_stone', 'berry_bush', 'deer', 'relic'
];

// AI 3D birim ve gemiler için gerçekçi AoE2 oyun ölçekleri (hedef yükseklik veya uzunluk)
const UNIT_TARGET_SCALE = {
    villager: 1.80,
    swordsman: 1.92,
    spearman: 2.05,
    archer: 1.88,
    monk: 1.90,
    janissary: 2.05,
    chukonu: 1.92,
    teutonic_knight: 2.15,
    knight: 2.65,
    tarkan: 2.60,
    cataphract: 2.75,
    war_elephant: 3.65,
    ram: 3.10,
    trebuchet: 3.70,
    fishing_boat: 3.40,
    transport_ship: 5.20,
    galley: 5.50,
    galleon: 6.80
};

const NATURE_TARGET_SCALE = {
    tree_oak: 3.1,
    tree_pine: 3.5,
    tree_cypress: 3.9,
    mine_gold: 2.6,
    mine_stone: 2.6,
    berry_bush: 1.55,
    deer: 1.65,
    relic: 1.75
};

export class AssetManager {
    constructor(aiBasePath = '../assets/models_ai', fallbackBasePath = '../assets/models') {
        this.aiBasePath = aiBasePath.replace(/\/$/, '');
        this.fallbackBasePath = fallbackBasePath.replace(/\/$/, '');
        this.loader = new GLTFLoader();

        this.unitPrototypes = new Map();
        this.naturePrototypes = new Map();
        this.buildingPrototypes = new Map(); // key: "civ:type:age" veya "common:type:age"
        this._pendingLoads = new Map();

        this.loadedCount = 0;
        this.totalCount = 0;

        // Paylaşımlı hafif geometriler/materyaller (her bina ve birim için yeniden GPU tamponu oluşturmaz!)
        this._sharedPoleGeo = new THREE.CylinderGeometry(0.05, 0.06, 2.0, 5);
        this._sharedPoleMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.8 });
        this._sharedFlagGeo = new THREE.PlaneGeometry(0.95, 0.52);
        this._sharedFlagMats = new Map();
        this._sharedPackGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
        this._sharedPackMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
        this._sharedRingGeos = new Map();
    }

    _getBuildingKey(civId, type, age) {
        if (type === 'farm') return 'common:farm:0';
        if (CIV_SIGNATURE_BUILDINGS.includes(type)) return `${civId || 'ottomans'}:${type}:${age}`;
        return `common:${type}:${age}`;
    }

    _getBuildingUrl(civId, type, age) {
        if (type === 'farm') return `${this.aiBasePath}/buildings/common/farm.glb`;
        if (CIV_SIGNATURE_BUILDINGS.includes(type)) {
            return `${this.aiBasePath}/buildings/${civId || 'ottomans'}/${type}_age${age}.glb`;
        }
        return `${this.aiBasePath}/buildings/common/${type}_age${age}.glb`;
    }

    // Seçilen tüm medeniyetler (2-8 oyuncu!) için başlangıç AI 3D modellerini hızlı önyükler,
    // ardından Çağ 1..3 modellerini oyun akarken arka planda sessizce önbelleğe alır!
    async preloadForMatch(playerCivOrList = 'ottomans', enemyCivOrProgress = 'persians', onProgress = null) {
        let activeCivs;
        let progressCb = onProgress;
        if (Array.isArray(playerCivOrList)) {
            activeCivs = Array.from(new Set(playerCivOrList.filter(Boolean)));
            if (typeof enemyCivOrProgress === 'function') progressCb = enemyCivOrProgress;
        } else {
            activeCivs = Array.from(new Set([playerCivOrList, enemyCivOrProgress].filter(Boolean)));
        }
        if (activeCivs.length === 0) activeCivs = ['ottomans'];
        onProgress = progressCb;
        const tasks = [];
        let done = 0;

        // 1. Tüm 18 Birim & Gemi + 8 Doğa + Aktif Medeniyetlerin Çağ 0 Binaları
        const bldKeysAge0 = new Map();
        for (const civ of activeCivs) {
            for (const bType of BUILDING_MODEL_IDS) {
                const key = this._getBuildingKey(civ, bType, 0);
                if (!bldKeysAge0.has(key)) {
                    bldKeysAge0.set(key, { civ, bType, age: 0 });
                }
            }
        }

        this.totalCount = UNIT_MODEL_IDS.length + NATURE_MODEL_IDS.length + bldKeysAge0.size;
        this.loadedCount = 0;

        for (const id of UNIT_MODEL_IDS) {
            tasks.push({
                label: `AI Birim: ${id}.glb`,
                run: async () => {
                    const scene = await this._loadWithFallback(
                        `${this.aiBasePath}/units/${id}.glb`,
                        `${this.fallbackBasePath}/units/${id}.glb`
                    );
                    if (scene) { this.unitPrototypes.set(id, scene); this.loadedCount++; }
                }
            });
        }

        for (const id of NATURE_MODEL_IDS) {
            tasks.push({
                label: `AI Doğa: ${id}.glb`,
                run: async () => {
                    const scene = await this._loadWithFallback(
                        `${this.aiBasePath}/nature/${id}.glb`,
                        `${this.fallbackBasePath}/nature/${id}.glb`
                    );
                    if (scene) { this.naturePrototypes.set(id, scene); this.loadedCount++; }
                }
            });
        }

        for (const [, info] of bldKeysAge0.entries()) {
            tasks.push({
                label: `AI Mimari: ${info.bType} (Çağ 1)`,
                run: async () => {
                    const scene = await this.ensureBuildingAgeLoaded(info.civ, info.bType, 0);
                    if (scene) this.loadedCount++;
                }
            });
        }

        // Proxy/Drive tıkanmasını önlemek için 6'lı kontrollü paralel havuz (worker pool)
        let cursor = 0;
        const workerCount = Math.min(6, tasks.length);
        const workers = Array.from({ length: workerCount }, async () => {
            while (cursor < tasks.length) {
                const task = tasks[cursor++];
                try {
                    await task.run();
                } catch (_) {
                    // Tekil model hatası yüklemeyi durdurmaz
                } finally {
                    done++;
                    if (onProgress) onProgress(done, this.totalCount, task.label);
                }
            }
        });

        await Promise.all(workers);

        // 2. Çağ 1, 2, 3 AI Mimari Modellerini arka planda kademeli önyükle (ekranı bekletmeden!)
        this._preloadRemainingAgesBackground(activeCivs);
        return { loaded: this.loadedCount, total: this.totalCount };
    }

    async _preloadRemainingAgesBackground(activeCivs) {
        for (let age = 1; age <= 3; age++) {
            for (const civ of activeCivs) {
                for (const bType of BUILDING_MODEL_IDS) {
                    if (bType === 'farm') continue;
                    await this.ensureBuildingAgeLoaded(civ, bType, age);
                }
            }
        }
    }

    async ensureBuildingAgeLoaded(civId, type, age) {
        const key = this._getBuildingKey(civId, type, age);
        if (this.buildingPrototypes.has(key)) return this.buildingPrototypes.get(key);
        if (this._pendingLoads.has(key)) return this._pendingLoads.get(key);

        const aiUrl = this._getBuildingUrl(civId, type, age);
        const fbUrl = `${this.fallbackBasePath}/buildings/${type}.glb`;

        const prom = this._loadWithFallback(aiUrl, fbUrl).then((scene) => {
            if (scene) this.buildingPrototypes.set(key, scene);
            this._pendingLoads.delete(key);
            return scene;
        });
        this._pendingLoads.set(key, prom);
        return prom;
    }

    async _loadWithFallback(primaryUrl, fallbackUrl) {
        const primary = await this._loadGLB(primaryUrl);
        if (primary) {
            primary.userData._isAIModel = true;
            return primary;
        }
        if (fallbackUrl) {
            const fb = await this._loadGLB(fallbackUrl);
            if (fb) {
                fb.userData._isAIModel = false;
                return fb;
            }
        }
        return null;
    }

    _loadGLB(url) {
        const bustedUrl = url.includes('?') ? url : `${url}?v=hd9_smooth`;
        return new Promise((resolve) => {
            this.loader.load(
                bustedUrl,
                (gltf) => {
                    let hasSkinned = false;
                    gltf.scene.traverse((obj) => {
                        if (obj.isSkinnedMesh) {
                            hasSkinned = true;
                            obj.frustumCulled = false;
                        }
                        if (obj.isMesh && obj.material) {
                            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                            for (const m of mats) {
                                for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
                                    if (m[key]) {
                                        m[key].anisotropy = 4;
                                        m[key].needsUpdate = true;
                                    }
                                }
                                if (m.map) {
                                    // Gerçek 360° UV dokulu HD modellerde saf sRGB renk bütünlüğünü koru!
                                    m.map.colorSpace = THREE.SRGBColorSpace;
                                    m.vertexColors = false;
                                    if (m.color) m.color.setHex(0xffffff);
                                    if (!m.roughnessMap) m.roughness = 0.72;
                                    if (!m.metalnessMap) m.metalness = 0.08;
                                    m.envMapIntensity = 0.85;
                                } else {
                                    if (obj.geometry?.attributes?.color) {
                                        m.vertexColors = true;
                                    }
                                    if (m.roughness !== undefined && m.roughness < 0.25 && !m.metalness) {
                                        m.roughness = 0.65;
                                    }
                                    m.envMapIntensity = 1.05;
                                }
                                m.needsUpdate = true;
                            }
                        }
                    });
                    gltf.scene.userData._clips = gltf.animations || [];
                    gltf.scene.userData._hasSkinned = hasSkinned;
                    resolve(gltf.scene);
                },
                undefined,
                () => resolve(null)
            );
        });
    }

    _normalizeAndScaleClone(proto, targetSize, fitHorizontal = false, fitHeight = false, castShadow = true, receiveShadow = true) {
        const useSkeletonClone = !!(proto.userData._hasSkinned || (proto.userData._clips && proto.userData._clips.length > 0));
        const clone = useSkeletonClone ? SkeletonUtils.clone(proto) : proto.clone(true);
        const wrapper = new THREE.Group();
        wrapper.add(clone);

        if (proto.userData._isAIModel) {
            clone.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(clone);
            const size = new THREE.Vector3();
            const center = new THREE.Vector3();
            box.getSize(size);
            box.getCenter(center);

            const refDim = fitHeight
                ? Math.max(size.y, 0.01)
                : fitHorizontal
                    ? Math.max(size.x, size.z, 0.01)
                    : Math.max(size.x, size.y, size.z, 0.01);
            const scale = targetSize / refDim;
            clone.scale.multiplyScalar(scale);

            clone.updateMatrixWorld(true);
            const box2 = new THREE.Box3().setFromObject(clone);
            const c2 = new THREE.Vector3();
            box2.getCenter(c2);
            clone.position.x -= c2.x;
            clone.position.z -= c2.z;
            clone.position.y -= box2.min.y;
        }

        wrapper.traverse((obj) => {
            if (obj.isMesh) {
                obj.castShadow = castShadow;
                obj.receiveShadow = receiveShadow;
                if (obj.isSkinnedMesh) obj.frustumCulled = false;
            }
        });
        wrapper.userData._modelRoot = clone;
        wrapper.userData._clips = proto.userData._clips || [];
        return wrapper;
    }

    hasUnit(type) { return this.unitPrototypes.has(type); }
    hasNature(type) { return this.naturePrototypes.has(type); }

    instantiateNature(kind) {
        const proto = this.naturePrototypes.get(kind);
        if (!proto) return null;
        const target = NATURE_TARGET_SCALE[kind] || 3.2;
        const isTree = kind.startsWith('tree_');
        // Yüksek poligonlu 20K üçgenli doğa nesnelerinin (yüzlerce ağaç/maden) gölge geçişine girmesi
        // GPU'yu 5M+ gölge üçgeniyle yorar — sadece geyik ve kalıntılar dinamik gölge atar!
        const castS = kind === 'deer' || kind === 'relic';
        return this._normalizeAndScaleClone(proto, target, false, isTree, castS, false);
    }

    instantiateTree(kind = 'tree_oak') {
        return this.instantiateNature(kind);
    }

    instantiateUnit(type, factionColorHex) {
        const proto = this.unitPrototypes.get(type);
        if (!proto) return null;

        const isAI = !!proto.userData._isAIModel;
        const targetSize = UNIT_TARGET_SCALE[type] || 1.95;
        const root = isAI ? this._normalizeAndScaleClone(proto, targetSize, false) : proto.clone(true);
        const clips = proto.userData._clips || [];
        const rig = {
            root,
            modelRoot: root.userData._modelRoot || root,
            clips,
            hasSkeletalAnim: clips.length > 0,
            wheels: [],
            teamMats: [],
            isAISculpt: isAI && clips.length === 0
        };
        let sharedTeamMat = null;

        root.traverse((obj) => {
            const n = obj.name || '';
            if (n === 'hips') rig.hips = obj;
            else if (n === 'torso') rig.torso = obj;
            else if (n === 'head') rig.head = obj;
            else if (n === 'leftLeg') rig.leftLeg = obj;
            else if (n === 'rightLeg') rig.rightLeg = obj;
            else if (n === 'leftArm') rig.leftArm = obj;
            else if (n === 'rightArm') rig.rightArm = obj;
            else if (n === 'frontLeftLeg') rig.frontLeftLeg = obj;
            else if (n === 'frontRightLeg') rig.frontRightLeg = obj;
            else if (n === 'backLeftLeg') rig.backLeftLeg = obj;
            else if (n === 'backRightLeg') rig.backRightLeg = obj;
            else if (n === 'throwArm') rig.throwArm = obj;
            else if (n === 'oarsL') rig.oarsL = obj;
            else if (n === 'oarsR') rig.oarsR = obj;
            else if (n.startsWith('wheel_')) rig.wheels.push(obj);
            else if (n === 'carryPack') {
                rig.carryPack = obj;
                obj.visible = false;
            }

            if (obj.isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = false;
                if (obj.material) {
                    const matName = obj.material.name || '';
                    if (matName.startsWith('TeamColor') || matName.startsWith('TeamBanner')) {
                        if (!sharedTeamMat) {
                            sharedTeamMat = obj.material.clone();
                            sharedTeamMat.color.setHex(factionColorHex);
                            rig.teamMats.push(sharedTeamMat);
                        }
                        obj.material = sharedTeamMat;
                    } else if (matName.startsWith('CarryPackMat')) {
                        obj.material = obj.material.clone();
                    }
                }
            }
        });

        // AI 3D heykellerde faksiyonun (Mavi vs Kırmızı) savaşta anında ayırt edilebilmesi için şık takım rozeti & taban halkası!
        if (isAI) {
            const teamMat = new THREE.MeshStandardMaterial({
                color: factionColorHex,
                emissive: factionColorHex,
                emissiveIntensity: 0.25,
                roughness: 0.45
            });
            rig.teamMats.push(teamMat);

            const isBig = ['galleon', 'galley', 'transport_ship', 'war_elephant', 'trebuchet'].includes(type);
            const discR = isBig ? 0.95 : 0.48;
            if (!this._sharedRingGeos.has(discR)) {
                const rg = new THREE.RingGeometry(discR * 0.72, discR, 16);
                rg.rotateX(-Math.PI / 2);
                this._sharedRingGeos.set(discR, rg);
            }
            const ring = new THREE.Mesh(this._sharedRingGeos.get(discR), new THREE.MeshBasicMaterial({
                color: factionColorHex,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.65,
                depthWrite: false
            }));
            ring.position.y = 0.06;
            root.add(ring);
            rig.teamMats.push(ring.material);

            // Köylü / Rahip taşıma paketi
            if (type === 'villager' || type === 'monk') {
                const pack = new THREE.Mesh(this._sharedPackGeo, this._sharedPackMat.clone());
                pack.position.set(0, 1.15, -0.35);
                pack.visible = false;
                root.add(pack);
                rig.carryPack = pack;
            }
        }

        return { root, rig };
    }

    // Belirli bir Medeniyet ve Çağ için AI 3D bina örneği üretir (izgaraya milimetrik oturur + faksiyon sancağı ekler!)
    instantiateBuildingForAge(civId, type, ageIndex, factionColorHex) {
        const key = this._getBuildingKey(civId, type, ageIndex);
        let proto = this.buildingPrototypes.get(key);
        // Hedef çağ henüz arka planda yüklenmediyse mevcut çağ 0'ı geçici göster
        if (!proto) proto = this.buildingPrototypes.get(this._getBuildingKey(civId, type, 0));
        if (!proto) return null;

        const def = BUILDING_DEFS[type];
        const span = (def?.tiles || 2) * CELL_SIZE;
        const isAI = !!proto.userData._isAIModel;
        const visualSpecs = {
            farm: { spanMult: 0.98, minH: 0 },
            tower: { spanMult: 1.18, minH: 6.4 },
            castle: { spanMult: 1.06, minH: 7.4 },
            towncenter: { spanMult: 1.03, minH: 5.8 },
            monastery: { spanMult: 1.02, minH: 5.8 },
            mill: { spanMult: 0.98, minH: 5.2 },
            barracks: { spanMult: 0.98, minH: 4.3 },
            archery: { spanMult: 0.98, minH: 4.2 },
            stable: { spanMult: 0.98, minH: 4.2 },
            siege: { spanMult: 0.98, minH: 4.3 },
            blacksmith: { spanMult: 0.98, minH: 4.0 },
            market: { spanMult: 0.98, minH: 4.2 },
            dock: { spanMult: 1.02, minH: 4.4 },
            house: { spanMult: 0.98, minH: 3.5 },
            lumbercamp: { spanMult: 0.96, minH: 3.3 },
            miningcamp: { spanMult: 0.96, minH: 3.3 },
            wall: { spanMult: 1.02, minH: 3.1 },
            gate: { spanMult: 1.05, minH: 4.2 }
        };
        const spec = visualSpecs[type] || { spanMult: 0.96, minH: 3.6 };
        const targetSpan = span * spec.spanMult;

        const root = isAI ? this._normalizeAndScaleClone(proto, targetSpan, true) : proto.clone(true);
        if (isAI && spec.minH > 0) {
            const bCheck = new THREE.Box3().setFromObject(root);
            const curH = Math.max(0.1, bCheck.max.y - bCheck.min.y);
            if (curH < spec.minH) {
                const boostY = Math.min(2.15, spec.minH / curH);
                const boostXZ = type === 'tower' ? Math.min(1.22, Math.sqrt(boostY)) : 1.0;
                root.scale.set(root.scale.x * boostXZ, root.scale.y * boostY, root.scale.z * boostXZ);
            }
        }
        const ageGroups = [null, null, null, null];
        let windmillBlades = null;
        let sharedBannerMat = null;

        if (isAI && type === 'farm') {
            // Tarlanın yassı ve üzerinden yürünebilir olması için Y yüksekliğini düzenle
            root.scale.y *= 0.32;
        }

        root.traverse((obj) => {
            const n = obj.name || '';
            if (n === 'windmillBlades') windmillBlades = obj;
            else if (n === 'Age0') ageGroups[0] = obj;
            else if (n === 'Age1') ageGroups[1] = obj;
            else if (n === 'Age2') ageGroups[2] = obj;
            else if (n === 'Age3') ageGroups[3] = obj;

            if (obj.isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
                if (obj.material) {
                    const matName = obj.material.name || '';
                    if (matName.startsWith('TeamBanner') || matName.startsWith('TeamColor')) {
                        if (!sharedBannerMat) {
                            sharedBannerMat = obj.material.clone();
                            sharedBannerMat.color.setHex(factionColorHex);
                        }
                        obj.material = sharedBannerMat;
                    }
                }
            }
        });

        // AI binalara faksiyon sancağı ekle (Tarla & Sur hariç — paylaşımlı GPU geometrisi!)
        let flagMesh = null;
        if (isAI && type !== 'farm' && type !== 'wall') {
            const box = new THREE.Box3().setFromObject(root);
            const h = Math.max(2.0, box.max.y);
            const pole = new THREE.Mesh(this._sharedPoleGeo, this._sharedPoleMat);
            pole.position.set(span * 0.38, h * 0.72, span * 0.38);
            root.add(pole);

            if (!this._sharedFlagMats.has(factionColorHex)) {
                this._sharedFlagMats.set(factionColorHex, new THREE.MeshStandardMaterial({
                    color: factionColorHex,
                    side: THREE.DoubleSide,
                    roughness: 0.55
                }));
            }
            flagMesh = new THREE.Mesh(this._sharedFlagGeo, this._sharedFlagMats.get(factionColorHex));
            flagMesh.position.set(span * 0.38 + 0.48, h * 0.72 + 0.7, span * 0.38);
            root.add(flagMesh);
        }

        const hasAgeGroups = ageGroups.some(g => g !== null);
        return { root, isAI, roofMats: [], wallMats: [], windmillBlades, flagMesh, ageGroups: hasAgeGroups ? ageGroups : null };
    }
}
