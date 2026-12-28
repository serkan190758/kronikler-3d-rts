// ============================================================================
// world.js — Zengin 3D Ortaçağ Haritası: Taş Köprüler, Kervan Yolları, Sazlıklar,
// Çiçekli Çayırlar, Bulutlar, Kutsal Kalıntılar, Gece/Gündüz ve 3 Durumlu Savaş Sisi
// ============================================================================

import * as THREE from 'three';
import { MAP_SIZE, HALF_MAP, GRID_SIZE, CELL_SIZE, BASE_COORD, MAP_SCALE, ACTIVE_MAP_SIZE_PRESET, WATER_LEVEL } from './config.js';
import { getTerrainPBR, getWoodPBR, getWaterBump, getStonePBR } from './textures.js';
import {
    DEFAULT_MAP_ID, getMapById, getMapBridges, getMapRoadFactor,
    evaluateMapTerrain, getBridgeDeckHeightAt, computeBridgeArchDeckY,
    getMapGroveSpecs, getMapSeed, hexToRgb01
} from './maps.js';

// ============================================================================
// 5 Yapay Zeka Modeli Ortak 50-Harita Geometrisi: Tam Diyagonal Simetri M(x,z) = (z,x)
// ============================================================================
let ACTIVE_MAP = getMapById(DEFAULT_MAP_ID);

export function getRiverCenterAt(along) {
    const c = along * Math.SQRT1_2;
    return { x: c, z: c, along };
}

// Aktif haritanın simetrik taş köprü listesi (setActiveMap çağrıldığında yerinde güncellenir!)
export const BRIDGE_CROSSINGS = [...getMapBridges(ACTIVE_MAP)];

export function getActiveMap() {
    return ACTIVE_MAP;
}

export function setActiveMap(mapId) {
    ACTIVE_MAP = getMapById(mapId);
    const nextBridges = getMapBridges(ACTIVE_MAP);
    BRIDGE_CROSSINGS.length = 0;
    for (const b of nextBridges) BRIDGE_CROSSINGS.push(b);
    return ACTIVE_MAP;
}

function getRoadFactor(x, z) {
    return getMapRoadFactor(ACTIVE_MAP, x, z);
}

// Deterministik Tam Simetrik 50-Harita Arazi Yükseklik Fonksiyonu (Nehir tabanı dahil gerçek zemin)
export function getTerrainHeight(x, z) {
    return evaluateMapTerrain(ACTIVE_MAP, x, z);
}

// Yüksek kemerli köprü üst tabliye yüksekliği (köprü yoksa null)
export function getBridgeDeckHeight(x, z) {
    return getBridgeDeckHeightAt(ACTIVE_MAP, x, z);
}

export function isBridgeAt(x, z) {
    return getBridgeDeckHeightAt(ACTIVE_MAP, x, z) !== null;
}

// Kara birimlerinin bastığı gerçek yürüyüş yüksekliği (köprüdeyse yüksek kemer tabliyesi, değilse zemin!)
export function getWalkableHeight(x, z) {
    const bY = getBridgeDeckHeightAt(ACTIVE_MAP, x, z);
    const tY = evaluateMapTerrain(ACTIVE_MAP, x, z);
    return bY !== null ? Math.max(tY, bY) : tY;
}

export function isWaterAt(x, z) {
    return getTerrainHeight(x, z) < WATER_LEVEL + 0.05;
}

export function isCoastalDockSpot(x, z) {
    let hasLand = false;
    let hasWater = false;
    for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const sx = x + Math.cos(ang) * 4.5;
        const sz = z + Math.sin(ang) * 4.5;
        if (isWaterAt(sx, sz)) hasWater = true;
        else hasLand = true;
    }
    return hasLand && hasWater;
}

export class WorldManager {
    constructor(scene, assetManager = null) {
        this.scene = scene;
        this.assets = assetManager;
        this.terrain = null;
        this.waterMesh = null;
        this.bridgeDeckMeshes = [];
        this.waterBump = null;
        this.sunLight = null;
        this.hemiLight = null;
        this.ambientLight = null;

        this.timeOfDay = 0.27;
        this.daySpeed = 0.0038;
        this.cycleEnabled = true;

        this.resources = [];
        this.relics = [];
        this.swayingTrees = [];
        this.deerList = [];
        this.clouds = [];
        this.nextResourceId = 1;

        // 3 Durumlu Savaş Sisi (0: Keşfedilmemiş, 1: Gölge, 2: Görünür)
        this.fogGrid = new Uint8Array(GRID_SIZE * GRID_SIZE);
        this._prevFogGrid = new Uint8Array(GRID_SIZE * GRID_SIZE).fill(255);
        this.fogCanvas = document.createElement('canvas');
        this.fogCanvas.width = GRID_SIZE;
        this.fogCanvas.height = GRID_SIZE;
        this.fogCtx = this.fogCanvas.getContext('2d');
        this._fogImgData = this.fogCtx.createImageData(GRID_SIZE, GRID_SIZE);
        this.fogTexture = null;
        this.fogMesh = null;
        this._fogTimer = 0;
        this._swayFrame = 0;

        // Kare içi GC tahsisatını sıfırlayan yeniden kullanılabilir renk/vektör tamponları
        this._nightHoriz = new THREE.Color(0x0d1524);
        this._nightTop = new THREE.Color(0x050914);
        this._duskHoriz = new THREE.Color(0xc87444);
        this._tmpSunColor = new THREE.Color();
        this._tmpSkyColor = new THREE.Color();
        this._tmpFogColor = new THREE.Color();
        this._tmpSunDir = new THREE.Vector3();
        this._procTreeCache = null;

        this._initLighting();
        this._createSkyDome();
        this._createTerrain();
        this._createWater();
        this._createStoneBridges();
        this._createScenicPropsAndClouds();
        this._createFogOfWarMesh();
    }

    _initLighting() {
        const pal = ACTIVE_MAP.palette;
        this.mapPalette = pal;
        this._daySkyHorizon = new THREE.Color(pal.skyHorizon || '#9dc7e8');
        this._daySkyTop = new THREE.Color(pal.skyTop || '#1d4e89');
        this._dayFog = new THREE.Color(pal.fog || '#9bc4df');

        this.scene.background = this._daySkyHorizon.clone();
        const baseFog = ACTIVE_MAP.biome === 'moor' ? 0.0052 : ACTIVE_MAP.biome === 'volcanic' ? 0.0046 : 0.0034;
        const fogDens = baseFog * (ACTIVE_MAP_SIZE_PRESET?.fogDensMult ?? 1.0);
        this.scene.fog = new THREE.FogExp2(this._dayFog.getHex(), fogDens);

        const groundHemi = new THREE.Color(pal.grass || '#3b4d2b').multiplyScalar(0.65);
        this.hemiLight = new THREE.HemisphereLight(this._daySkyHorizon.getHex(), groundHemi.getHex(), 0.78);
        this.scene.add(this.hemiLight);

        this.ambientLight = new THREE.AmbientLight(0xffffff, 0.24);
        this.scene.add(this.ambientLight);

        this.sunLight = new THREE.DirectionalLight(0xfff4d6, 1.65);
        this.sunLight.position.set(45, 72, 35);
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.width = 1024;
        this.sunLight.shadow.mapSize.height = 1024;
        this.sunLight.shadow.camera.near = 10;
        this.sunLight.shadow.camera.far = 200;
        const d = 50;
        this.sunLight.shadow.camera.left = -d;
        this.sunLight.shadow.camera.right = d;
        this.sunLight.shadow.camera.top = d;
        this.sunLight.shadow.camera.bottom = -d;
        this.sunLight.shadow.bias = -0.0005;
        this.scene.add(this.sunLight);
        this.scene.add(this.sunLight.target);
    }

    _createSkyDome() {
        const skyR = ACTIVE_MAP_SIZE_PRESET?.skyRadius || 340;
        const geo = new THREE.SphereGeometry(skyR, 32, 20);
        this.skyUniforms = {
            uTopColor: { value: new THREE.Color(0x1d4e89) },
            uHorizonColor: { value: new THREE.Color(0x9dc7e8) },
            uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
            uSunColor: { value: new THREE.Color(0xfff2cc) },
            uNightFactor: { value: 0.0 }
        };
        const mat = new THREE.ShaderMaterial({
            side: THREE.BackSide,
            depthWrite: false,
            fog: false,
            uniforms: this.skyUniforms,
            vertexShader: `
                varying vec3 vWorldDir;
                void main() {
                    vec4 wp = modelMatrix * vec4(position, 1.0);
                    vWorldDir = normalize(position);
                    gl_Position = projectionMatrix * viewMatrix * wp;
                }
            `,
            fragmentShader: `
                precision highp float;
                uniform vec3 uTopColor;
                uniform vec3 uHorizonColor;
                uniform vec3 uSunDir;
                uniform vec3 uSunColor;
                uniform float uNightFactor;
                varying vec3 vWorldDir;
                void main() {
                    vec3 dir = normalize(vWorldDir);
                    float h = clamp(dir.y * 1.35 + 0.08, 0.0, 1.0);
                    vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.65));
                    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
                    col += uSunColor * pow(sunDot, 28.0) * 0.45 * (1.0 - uNightFactor);
                    col += uSunColor * smoothstep(0.996, 0.9992, sunDot) * 1.4 * (1.0 - uNightFactor);
                    // Gece yıldızları
                    if (uNightFactor > 0.15 && dir.y > 0.08) {
                        vec3 cell = floor(dir * 190.0);
                        float hash = fract(sin(dot(cell, vec3(12.9898, 78.233, 45.164))) * 43758.5453);
                        float star = smoothstep(0.992, 0.999, hash) * uNightFactor;
                        col += vec3(0.88, 0.92, 1.0) * star;
                    }
                    gl_FragColor = vec4(col, 1.0);
                }
            `
        });
        this.skyDome = new THREE.Mesh(geo, mat);
        this.scene.add(this.skyDome);
    }

    _createTerrain() {
        const segs = Math.min(144, ACTIVE_MAP_SIZE_PRESET?.terrainSegs || 128);
        const geo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, segs, segs);
        geo.rotateX(-Math.PI / 2);

        const pos = geo.attributes.position;
        const colors = new Float32Array(pos.count * 3);
        const col = new THREE.Color();

        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const z = pos.getZ(i);
            pos.setY(i, getTerrainHeight(x, z));
        }
        geo.computeVertexNormals();
        const normAttr = geo.attributes.normal;

        // Aktif haritanın biyom renk paleti ve simetrik sık orman koruları
        const pal = ACTIVE_MAP.palette;
        const cGrass = new THREE.Color(pal.grass || '#537b37');
        const cHigh = new THREE.Color(pal.high || '#71914b');
        const cSand = new THREE.Color(pal.sand || '#c9b478');
        const cRock = new THREE.Color(pal.rock || '#7b7870');
        const cWetSand = cSand.clone().multiplyScalar(0.62);
        const cSeabed = new THREE.Color(pal.water || '#1e6e91').multiplyScalar(0.28);
        const cPlain = cGrass.clone().lerp(cHigh, 0.35);
        const cForestFloor = ACTIVE_MAP.biome === 'winter'
            ? new THREE.Color('#9cb4c2')
            : ACTIVE_MAP.biome === 'autumn'
                ? new THREE.Color('#5c3419')
                : ACTIVE_MAP.biome === 'volcanic'
                    ? new THREE.Color('#232024')
                    : cGrass.clone().multiplyScalar(0.42);
        const cRoad = ACTIVE_MAP.biome === 'winter'
            ? new THREE.Color('#a8b4bd')
            : ACTIVE_MAP.biome === 'volcanic'
                ? new THREE.Color('#665a52')
                : cSand.clone().lerp(new THREE.Color('#8a724d'), 0.38);

        const rawGroves = getMapGroveSpecs(ACTIVE_MAP);
        const groveZones = [];
        for (const [gx, gz, rx, rz] of rawGroves) {
            groveZones.push([gx, gz, rx + 0.5, rz + 0.5]);
            groveZones.push([gz, gx, rz + 0.5, rx + 0.5]);
        }

        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const z = pos.getZ(i);
            const y = pos.getY(i);
            const ny = normAttr.getY(i);

            const road = getRoadFactor(x, z);
            const micro = Math.sin(x * 0.14) * Math.cos(z * 0.14) * 0.032 + Math.sin((x - z) * 0.07) * 0.020;
            const dBase = Math.min(Math.hypot(x + BASE_COORD, z - BASE_COORD), Math.hypot(x - BASE_COORD, z + BASE_COORD));

            let forestFloor = 0;
            for (const [gx, gz, rx, rz] of groveZones) {
                const ed = Math.hypot((x - gx) / rx, (z - gz) / rz);
                if (ed < 1.15) {
                    forestFloor = Math.max(forestFloor, Math.max(0, 1 - ed / 1.15));
                }
            }

            if (y < WATER_LEVEL - 0.30) {
                col.copy(cSeabed);
            } else if (y < WATER_LEVEL + 0.12) {
                col.copy(cWetSand);
            } else if (y < WATER_LEVEL + 0.48) {
                col.copy(cSand).offsetHSL(0, 0, micro * 0.35);
            } else {
                const plainT = Math.max(0, Math.min(1, (26 - dBase) / 10));
                const highT = Math.max(0, Math.min(1, (y - 1.15) / 1.35));
                const lush = Math.sin(x * 0.05 + 0.7) * Math.cos(z * 0.055) * 0.03;
                col.copy(cGrass).lerp(cHigh, highT * 0.75).lerp(cPlain, plainT * 0.55);
                col.r = Math.max(0, Math.min(1, col.r + micro + lush * 0.35));
                col.g = Math.max(0, Math.min(1, col.g + micro + lush));
                col.b = Math.max(0, Math.min(1, col.b + micro * 0.25));

                if (forestFloor > 0.05) {
                    col.lerp(cForestFloor, Math.min(0.78, forestFloor * 0.88));
                }

                const rockT = Math.max(0, Math.min(1, Math.max((0.91 - ny) / 0.18, (y - 2.35) / 1.45)));
                if (rockT > 0.02) {
                    col.lerp(cRock, rockT);
                }
            }

            if (road > 0.05 && y >= WATER_LEVEL + 0.15) {
                col.lerp(cRoad, Math.min(0.84, road * 0.88));
            }

            colors[i * 3] = col.r;
            colors[i * 3 + 1] = col.g;
            colors[i * 3 + 2] = col.b;
        }

        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        const pbr = getTerrainPBR();
        const mat = new THREE.MeshStandardMaterial({
            vertexColors: true,
            map: pbr.map,
            bumpMap: pbr.bumpMap,
            bumpScale: 0.30,
            roughness: 0.90,
            metalness: 0.03
        });

        this.terrain = new THREE.Mesh(geo, mat);
        this.terrain.receiveShadow = true;
        this.terrain.name = 'terrain';
        this.scene.add(this.terrain);
    }

    _createWater() {
        const segs = Math.min(84, ACTIVE_MAP_SIZE_PRESET?.waterSegs || 72);
        const geo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, segs, segs);
        geo.rotateX(-Math.PI / 2);

        // Kıyı köpüğü ve derinlik rengi için arazi derinlik özniteliği (aDepth)
        const pos = geo.attributes.position;
        const depths = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const z = pos.getZ(i);
            depths[i] = WATER_LEVEL - getTerrainHeight(x, z);
        }
        geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

        const baseW = new THREE.Color(ACTIVE_MAP.palette.water || '#1e6e91');
        const shallowW = baseW.clone().lerp(new THREE.Color('#64c7d6'), 0.28);
        const deepW = baseW.clone().multiplyScalar(0.36);

        this.waterUniforms = {
            uTime: { value: 0 },
            uSunDir: { value: new THREE.Vector3(0.4, 0.75, 0.35).normalize() },
            uSunColor: { value: new THREE.Color(0xfff4d6) },
            uSkyColor: { value: this._daySkyHorizon.clone() },
            uShallowColor: { value: shallowW },
            uDeepColor: { value: deepW }
        };

        const mat = new THREE.ShaderMaterial({
            transparent: true,
            uniforms: this.waterUniforms,
            vertexShader: `
                attribute float aDepth;
                uniform float uTime;
                varying vec3 vWorldPos;
                varying float vDepth;
                void main() {
                    vec3 p = position;
                    float wave = sin(p.x * 0.32 + uTime * 1.9) * 0.045 + cos(p.z * 0.28 + uTime * 1.5) * 0.04;
                    p.y += wave * clamp(aDepth, 0.0, 1.0);
                    vec4 wp = modelMatrix * vec4(p, 1.0);
                    vWorldPos = wp.xyz;
                    vDepth = aDepth;
                    gl_Position = projectionMatrix * viewMatrix * wp;
                }
            `,
            fragmentShader: `
                precision highp float;
                uniform float uTime;
                uniform vec3 uSunDir;
                uniform vec3 uSunColor;
                uniform vec3 uSkyColor;
                uniform vec3 uShallowColor;
                uniform vec3 uDeepColor;
                varying vec3 vWorldPos;
                varying float vDepth;
                void main() {
                    if (vDepth < -0.15) discard;
                    vec2 uv = vWorldPos.xz;
                    // Çok katmanlı deniz dalga normali
                    float nx = cos(uv.x * 0.55 + uTime * 2.1) * 0.14 + sin((uv.x + uv.y) * 0.42 - uTime * 1.6) * 0.10;
                    float nz = sin(uv.y * 0.52 - uTime * 1.8) * 0.14 + cos((uv.x - uv.y) * 0.38 + uTime * 1.4) * 0.10;
                    vec3 N = normalize(vec3(nx, 1.0, nz));
                    vec3 V = normalize(cameraPosition - vWorldPos);
                    vec3 L = normalize(uSunDir);

                    float dFactor = clamp(vDepth * 0.48, 0.0, 1.0);
                    vec3 waterCol = mix(uShallowColor, uDeepColor, dFactor);

                    // Fresnel gökyüzü yansıması & güneş pırıltısı
                    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
                    vec3 H = normalize(L + V);
                    float spec = pow(max(dot(N, H), 0.0), 72.0);

                    vec3 col = mix(waterCol, uSkyColor * 0.92, fresnel * 0.52);
                    col += uSunColor * spec * 1.15;

                    // Hareketli beyaz kıyı köpüğü
                    float foamBand = smoothstep(0.45, 0.0, vDepth) * smoothstep(-0.08, 0.06, vDepth);
                    float foamWave = 0.55 + 0.45 * sin(vDepth * 18.0 - uTime * 3.4 + sin(uv.x * 0.6) * 2.0);
                    col = mix(col, vec3(0.92, 0.97, 1.0), foamBand * foamWave * 0.68);

                    float alpha = clamp(0.58 + dFactor * 0.36 + foamBand * 0.25, 0.0, 0.94);
                    gl_FragColor = vec4(col, alpha);
                }
            `
        });

        this.waterMesh = new THREE.Mesh(geo, mat);
        this.waterMesh.position.y = WATER_LEVEL;
        this.scene.add(this.waterMesh);
    }

    // Yüksek Kemerli, Altından Gemilerin Geçebildiği Anıtsal Taş Köprüler (Mostar / Malabadi Mimarisi!)
    _createStoneBridges() {
        this.bridgeDeckMeshes = [];
        const stonePBR = getStonePBR();
        const stoneMat = new THREE.MeshStandardMaterial({
            color: 0xc8c0b2,
            map: stonePBR.map,
            bumpMap: stonePBR.bumpMap,
            bumpScale: 0.25,
            roughness: 0.85
        });
        const trimMat = new THREE.MeshStandardMaterial({
            color: 0x9b9283,
            map: stonePBR.map,
            roughness: 0.88
        });
        const archDarkMat = new THREE.MeshStandardMaterial({
            color: 0x7e7668,
            map: stonePBR.map,
            roughness: 0.90
        });
        const lampMat = new THREE.MeshStandardMaterial({
            color: 0xfef08a,
            emissive: 0xf59e0b,
            emissiveIntensity: 0.95
        });

        for (const c of BRIDGE_CROSSINGS) {
            const rotY = c.rotY ?? (Math.PI / 4);
            const rampHalfSpan = (c.halfSpan || 7.6) + 5.5;
            const totalSpan = rampHalfSpan * 2.0;
            const width = Math.max(8.0, (c.halfWidth || 4.5) * 1.92);
            const railZ = width * 0.48;

            const bridge = new THREE.Group();
            bridge.position.set(c.x, 0, c.z);
            bridge.rotation.y = rotY;

            // 1. Eğrisel yüksek kemerli taş yol tabliyesi & korkuluklar (gemiler için ortada +6.2m temiz geçiş yüksekliği!)
            const segCount = Math.max(10, Math.min(16, Math.round(totalSpan / 3.4)));
            const segLen = totalSpan / segCount;
            const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);

            for (let i = 0; i < segCount; i++) {
                const x0 = -rampHalfSpan + i * segLen;
                const x1 = x0 + segLen;
                const xm = (x0 + x1) * 0.5;
                const y0 = computeBridgeArchDeckY(Math.abs(x0), rampHalfSpan, 0.92);
                const y1 = computeBridgeArchDeckY(Math.abs(x1), rampHalfSpan, 0.92);
                const ym = (y0 + y1) * 0.5;
                const slope = Math.atan2(y1 - y0, segLen);
                const realLen = Math.hypot(segLen, y1 - y0) + 0.14;

                const deckSeg = new THREE.Mesh(unitBoxGeo, stoneMat);
                deckSeg.scale.set(realLen, 0.58, width);
                deckSeg.position.set(xm, ym - 0.24, 0);
                deckSeg.rotation.z = slope;
                deckSeg.receiveShadow = true;
                deckSeg.castShadow = true;
                bridge.add(deckSeg);
                this.bridgeDeckMeshes.push(deckSeg);

                // Alt kemer kilit taşı şeridi (sadece gemi geçiş kanalının altında derin taş kemer profili)
                const uFrac = Math.abs(xm) / rampHalfSpan;
                if (uFrac < 0.72) {
                    const rib = new THREE.Mesh(unitBoxGeo, archDarkMat);
                    rib.scale.set(realLen, 0.34, width + 0.16);
                    rib.position.set(xm, ym - 0.64, 0);
                    rib.rotation.z = slope;
                    bridge.add(rib);
                }

                // İki yanda eğriyi takip eden taş korkuluk duvarları
                for (const sz of [-railZ, railZ]) {
                    const parapet = new THREE.Mesh(unitBoxGeo, stoneMat);
                    parapet.scale.set(realLen, 0.96, 0.46);
                    parapet.position.set(xm, ym + 0.44, sz);
                    parapet.rotation.z = slope;
                    bridge.add(parapet);
                }
            }

            // 2. Kıyı Destek Ayakları (Piers) — ORTA GEMİ KANALINI ASLA KAPATMAZ! Yalnızca iki kıyı omzuna oturur!
            const pierFracs = totalSpan > 48 ? [-0.82, -0.58, 0.58, 0.82] : [-0.68, 0.68];
            for (const pf of pierFracs) {
                const px = pf * rampHalfSpan;
                const pyTop = computeBridgeArchDeckY(Math.abs(px), rampHalfSpan, 0.92) - 0.45;
                const pyBot = WATER_LEVEL - 2.6;
                const pH = Math.max(2.0, pyTop - pyBot);
                const pier = new THREE.Mesh(new THREE.BoxGeometry(2.2, pH, width + 0.9), trimMat);
                pier.position.set(px, pyBot + pH * 0.5, 0);
                pier.castShadow = true;
                pier.receiveShadow = true;
                bridge.add(pier);

                // Ayak uçlarında üçgen dalgakıran mahmuzları (Cutwaters)
                for (const sz of [-width * 0.52, width * 0.52]) {
                    const cut = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.95, pH * 0.85, 6), archDarkMat);
                    cut.position.set(px, pyBot + pH * 0.42, sz);
                    cut.castShadow = true;
                    bridge.add(cut);
                }
            }

            // 3. Kemer Babaları & Parlayan Altın Köprü Fenerleri (İki giriş + yüksek kemer zirvesi)
            for (const frac of [-0.94, -0.42, 0, 0.42, 0.94]) {
                const px = frac * rampHalfSpan;
                const py = computeBridgeArchDeckY(Math.abs(px), rampHalfSpan, 0.92);
                for (const sz of [-railZ, railZ]) {
                    const post = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.5, 0.76), trimMat);
                    post.position.set(px, py + 0.72, sz);
                    post.castShadow = true;
                    bridge.add(post);

                    const lantern = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 0), lampMat);
                    lantern.position.set(px, py + 1.66, sz);
                    bridge.add(lantern);
                }
            }
            this.scene.add(bridge);
        }

        // Ana Kervan Yolu boyunca yol gösterici taş fener kilometre taşları
        const mileFrac = [-0.66, -0.34, 0.34, 0.66];
        for (const mf of mileFrac) {
            const d = mf * BASE_COORD;
            const mx = d + 3.8;
            const mz = -d + 3.8;
            if (isWaterAt(mx, mz)) continue;
            const py = getTerrainHeight(mx, mz);
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.65, 0.55), trimMat);
            post.position.set(mx, py + 0.82, mz);
            post.castShadow = true;
            this.scene.add(post);
            const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.20, 0), lampMat);
            lamp.position.set(mx, py + 1.82, mz);
            this.scene.add(lamp);
        }
    }

    // Dekoratif Kayalar, Sazlıklar, Kır Çiçekleri ve Yüzen Gökyüzü Bulutları
    _createScenicPropsAndClouds() {
        const rand = (() => {
            let s = 9917;
            return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
        })();

        // 1. Kır çiçekleri — TEK InstancedMesh (220 draw call -> 1 draw call!)
        const flowerColors = [new THREE.Color(0xfef08a), new THREE.Color(0xfb7185), new THREE.Color(0xe0e7ff), new THREE.Color(0xfdba74)];
        const stemGeo = new THREE.ConeGeometry(0.16, 0.32, 5);
        const flowerCount = Math.min(200, Math.round(85 * Math.pow(MAP_SCALE, 1.15)));
        const flowerSpots = [];
        for (let i = 0; i < flowerCount; i++) {
            const x = (rand() - 0.5) * (MAP_SIZE - 22);
            const z = (rand() - 0.5) * (MAP_SIZE - 22);
            const y = getTerrainHeight(x, z);
            if (y < WATER_LEVEL + 0.55 || y > 2.4 || getRoadFactor(x, z) > 0.25) continue;
            flowerSpots.push({ x, y: y + 0.14, z, sc: 0.8 + rand() * 0.7, col: flowerColors[Math.floor(rand() * flowerColors.length)] });
        }
        if (flowerSpots.length > 0) {
            const flMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });
            const flInst = new THREE.InstancedMesh(stemGeo, flMat, flowerSpots.length);
            const dummy = new THREE.Object3D();
            for (let i = 0; i < flowerSpots.length; i++) {
                const s = flowerSpots[i];
                dummy.position.set(s.x, s.y, s.z);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.setScalar(s.sc);
                dummy.updateMatrix();
                flInst.setMatrixAt(i, dummy.matrix);
                flInst.setColorAt(i, s.col);
            }
            flInst.instanceMatrix.needsUpdate = true;
            if (flInst.instanceColor) flInst.instanceColor.needsUpdate = true;
            this.scene.add(flInst);
        }

        // 2. Nehir kıyısı sazlıkları — TEK InstancedMesh (480 draw call -> 1 draw call!)
        const reedMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.85 });
        const reedGeo = new THREE.CylinderGeometry(0.03, 0.05, 1.3, 4);
        const reedCount = Math.min(150, Math.round(60 * Math.pow(MAP_SCALE, 1.15)));
        const reedTransforms = [];
        for (let i = 0; i < reedCount; i++) {
            const x = (rand() - 0.5) * (MAP_SIZE - 20);
            const z = (rand() - 0.5) * (MAP_SIZE - 20);
            const y = getTerrainHeight(x, z);
            if (y > WATER_LEVEL - 0.05 && y < WATER_LEVEL + 0.38) {
                for (let k = 0; k < 3; k++) {
                    reedTransforms.push({
                        x: x + (rand() - 0.5) * 0.45,
                        y: y + 0.55,
                        z: z + (rand() - 0.5) * 0.45,
                        rz: (rand() - 0.5) * 0.28
                    });
                }
            }
        }
        if (reedTransforms.length > 0) {
            const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, reedTransforms.length);
            const dummy = new THREE.Object3D();
            for (let i = 0; i < reedTransforms.length; i++) {
                const rt = reedTransforms[i];
                dummy.position.set(rt.x, rt.y, rt.z);
                dummy.rotation.set(0, 0, rt.rz);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                reedInst.setMatrixAt(i, dummy.matrix);
            }
            reedInst.instanceMatrix.needsUpdate = true;
            this.scene.add(reedInst);
        }

        // 3. Gökyüzünde süzülen yumuşak ortaçağ bulutları (paylaşımlı tek geometri!)
        const cloudMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.95,
            transparent: true,
            opacity: 0.55
        });
        const cloudUnitGeo = new THREE.DodecahedronGeometry(1.0, 0);
        const cloudCount = Math.min(20, Math.round(9 * Math.pow(MAP_SCALE, 1.2)));
        for (let i = 0; i < cloudCount; i++) {
            const cloud = new THREE.Group();
            for (let p = 0; p < 4; p++) {
                const r = 3.2 + rand() * 2.5;
                const puff = new THREE.Mesh(cloudUnitGeo, cloudMat);
                puff.position.set((p - 1.5) * 3.1, (rand() - 0.5) * 1.1, (rand() - 0.5) * 2.4);
                puff.scale.set(r, r * 0.48, r);
                cloud.add(puff);
            }
            cloud.position.set((rand() - 0.5) * MAP_SIZE, 36 + rand() * 8, (rand() - 0.5) * MAP_SIZE);
            this.scene.add(cloud);
            this.clouds.push({ mesh: cloud, speed: 0.8 + rand() * 0.9 });
        }
    }

    _createFogOfWarMesh() {
        this.fogCtx.fillStyle = 'rgba(8, 12, 18, 0.94)';
        this.fogCtx.fillRect(0, 0, GRID_SIZE, GRID_SIZE);

        this.fogTexture = new THREE.CanvasTexture(this.fogCanvas);
        this.fogTexture.minFilter = THREE.LinearFilter;
        this.fogTexture.magFilter = THREE.LinearFilter;

        const fogSegs = ACTIVE_MAP_SIZE_PRESET?.fogSegs || 64;
        const geo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, fogSegs, fogSegs);
        geo.rotateX(-Math.PI / 2);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const z = pos.getZ(i);
            const y = Math.max(WATER_LEVEL, getTerrainHeight(x, z)) + 0.35;
            pos.setY(i, y);
        }

        const mat = new THREE.MeshBasicMaterial({
            map: this.fogTexture,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2
        });

        this.fogMesh = new THREE.Mesh(geo, mat);
        this.fogMesh.renderOrder = 20;
        this.scene.add(this.fogMesh);
    }

    // Harita Kaynakları, Sık Orman Koruları ve Simetrik Kutsal Kalıntılar (50-Harita Dinamik Motor)
    populateResources(pathfinder) {
        const rand = (() => {
            let s = getMapSeed(ACTIVE_MAP);
            return () => {
                s = (s * 16807) % 2147483647;
                return (s - 1) / 2147483646;
            };
        })();

        // Harita kenarı dağ silsilesini A* yol bulmadan kapat (köşe kaçaklarını engeller)
        if (pathfinder) {
            for (let gz = 0; gz < GRID_SIZE; gz++) {
                for (let gx = 0; gx < GRID_SIZE; gx++) {
                    const wx = -HALF_MAP + (gx + 0.5) * CELL_SIZE;
                    const wz = -HALF_MAP + (gz + 0.5) * CELL_SIZE;
                    if (Math.abs(wx) > HALF_MAP - 6 || Math.abs(wz) > HALF_MAP - 6) {
                        pathfinder.blocked[gz * GRID_SIZE + gx] = 1;
                    }
                }
            }
        }

        // Kullanıcı Özel Haritası: Kullanıcının yerleştirdiği tüm kaynakları birebir üret!
        if (ACTIVE_MAP.isCustom) {
            const list = ACTIVE_MAP.customResources || [];
            for (const r of list) {
                if (Math.abs(r.x) > HALF_MAP - 5 || Math.abs(r.z) > HALF_MAP - 5) continue;
                const water = isWaterAt(r.x, r.z);
                if (r.type === 'fish') {
                    if (water) this.spawnFishShoal(r.x, r.z, rand);
                } else if (!water) {
                    if (r.type === 'deer') this.spawnDeer(r.x, r.z, rand);
                    else if (r.type === 'relic') this.spawnRelic(r.x, r.z);
                    else this.spawnResource(r.type, r.x, r.z, rand, pathfinder);
                }
            }
            return;
        }

        const canPlace = (x, z, minClear = 2.4, isTree = false) => {
            if (Math.abs(x) > HALF_MAP - 8 || Math.abs(z) > HALF_MAP - 8) return false;
            const y = getTerrainHeight(x, z);
            if (y < WATER_LEVEL + (isTree ? 0.58 : 0.25)) return false;
            if (getRoadFactor(x, z) > (isTree ? 0.08 : 0.22)) return false;
            // Şehir inşa meydanları (r=20) ve köprü başları (r=12) tamamen açık ve temiz!
            const baseClear = isTree ? 19.5 : 15.0;
            if (Math.hypot(x + BASE_COORD, z - BASE_COORD) < baseClear) return false;
            if (Math.hypot(x - BASE_COORD, z + BASE_COORD) < baseClear) return false;
            // Güneydoğu tersane kıyıları temiz
            if (Math.hypot(x - 26 * MAP_SCALE, z - 46 * MAP_SCALE) < 9.0 || Math.hypot(x - 46 * MAP_SCALE, z - 26 * MAP_SCALE) < 9.0) return false;
            for (const bc of BRIDGE_CROSSINGS) {
                if (Math.hypot(x - bc.x, z - bc.z) < 12.5) return false;
            }
            for (const r of this.resources) {
                if (Math.hypot(r.x - x, r.z - z) < minClear) return false;
            }
            return true;
        };

        // 1. Sık Altıgen-Izgara AoE2 Orman Korusu Üreteci (Diyagonal M(x,z)=(z,x) ile %100 simetrik!)
        const s = MAP_SCALE || 1.0;
        const isFullForest = ACTIVE_MAP.forestDensity === 'full_woods' || ACTIVE_MAP.forestDensity === 'michi_wall';
        const treeSpacingMult = Math.pow(Math.max(1, s), 0.36) * (isFullForest ? 0.94 : 1.0);
        const maxTreesTotal = isFullForest
            ? Math.round(760 + Math.min(420, (s - 1) * 240))
            : Math.round(520 + Math.min(340, (s - 1) * 180));
        let spawnedTrees = 0;
        const addSymmetricForestGrove = (cx, cz, rx, rz, angleDeg) => {
            const rad = (angleDeg * Math.PI) / 180;
            const ca = Math.cos(rad), sa = Math.sin(rad);
            const dx = 2.18 * treeSpacingMult, dz = 1.92 * treeSpacingMult;
            const maxR = Math.max(rx, rz) * 1.15;
            const rows = Math.ceil((maxR * 2) / dz);
            const cols = Math.ceil((maxR * 2) / dx);

            for (let r = -rows; r <= rows; r++) {
                for (let c = -cols; c <= cols; c++) {
                    if (spawnedTrees >= maxTreesTotal) return;
                    const lx = c * dx + (r % 2 !== 0 ? dx * 0.5 : 0) + (rand() - 0.5) * 0.42;
                    const lz = r * dz + (rand() - 0.5) * 0.42;
                    const theta = Math.atan2(lz, lx);
                    const organic = 1.0 + 0.14 * Math.sin(2 * theta + cx * 0.1) + 0.08 * Math.cos(3 * theta + cz * 0.1);
                    const normD = Math.hypot(lx / (rx * organic), lz / (rz * organic));
                    if (normD > 1.0) continue;

                    const wx = cx + lx * ca - lz * sa;
                    const wz = cz + lx * sa + lz * ca;
                    const isEdge = normD > 0.72;

                    if (canPlace(wx, wz, 1.82 * treeSpacingMult, true)) {
                        const node = this.spawnResource('wood', wx, wz, rand, pathfinder);
                        if (isEdge && node?.mesh) node.mesh.scale.multiplyScalar(0.86);
                        spawnedTrees++;
                    }
                    // Tam diyagonal ayna (x, z) <-> (z, x)
                    if (canPlace(wz, wx, 1.82 * treeSpacingMult, true)) {
                        const nodeM = this.spawnResource('wood', wz, wx, rand, pathfinder);
                        if (isEdge && nodeM?.mesh) nodeM.mesh.scale.multiplyScalar(0.86);
                        spawnedTrees++;
                    }
                }
            }
        };

        // Haritanın orman yoğunluğu stiline göre simetrik sık orman koruları
        const groveSpecs = getMapGroveSpecs(ACTIVE_MAP);
        for (const [gx, gz, rx, rz, ang] of groveSpecs) {
            addSymmetricForestGrove(gx, gz, rx, rz, ang);
        }

        // 2. Simetrik Sık Maden ve Böğürtlen Kümeleri (harita boyutuna & zenginliğine göre ölçekli)
        const goldM = ACTIVE_MAP.goldMult || 1.0;
        const stoneM = ACTIVE_MAP.stoneMult || 1.0;
        const addSymmetricCluster = (cx, cz, count, spread, type) => {
            for (let i = 0; i < count; i++) {
                const ang = (i / Math.max(1, count)) * Math.PI * 2 + rand() * 0.45;
                const dist = (i === 0 ? 0.2 : 0.65 + rand() * 0.35) * spread;
                const x = cx + Math.cos(ang) * dist;
                const z = cz + Math.sin(ang) * dist;
                if (canPlace(x, z, type === 'food' ? 1.9 : 2.35, false)) {
                    this.spawnResource(type, x, z, rand, pathfinder);
                }
                if (canPlace(z, x, type === 'food' ? 1.9 : 2.35, false)) {
                    this.spawnResource(type, z, x, rand, pathfinder);
                }
            }
        };

        // A. Güvenli Üs Kaynakları (her harita boyutunda başlangıç kasabasının hemen yanında!)
        addSymmetricCluster(-BASE_COORD + 23, BASE_COORD - 3, 6, 3.0, 'food');
        addSymmetricCluster(-BASE_COORD - 3, BASE_COORD - 26, Math.round(5.5 * Math.min(1.35, goldM)), 3.3, 'gold');
        addSymmetricCluster(-BASE_COORD + 24, BASE_COORD + 13, Math.round(4.5 * Math.min(1.4, stoneM)), 3.1, 'stone');

        // B. İkincil Genişleme & Orta Harita Çekişmeli Madenler (harita ölçeğine göre yaygın!)
        addSymmetricCluster(-34 * s, 18 * s, Math.round(4.5 * goldM), 3.3, 'gold');
        addSymmetricCluster(-12 * s, 38 * s, Math.round(3.8 * stoneM), 3.1, 'stone');
        addSymmetricCluster(-8 * s, 16 * s, Math.round(4.5 * goldM), 3.5, 'gold');
        addSymmetricCluster(-36 * s, -12 * s, Math.round(4.5 * goldM), 3.5, 'gold');
        addSymmetricCluster(4 * s, 38 * s, Math.round(3.8 * stoneM), 3.3, 'stone');

        // Büyük / Çok Büyük / Ultra haritalarda keşif sınır madenleri ve böğürtlen bahçeleri!
        if (s >= 1.35) {
            addSymmetricCluster(-26 * s, 42 * s, Math.round(4.5 * goldM), 3.4, 'gold');
            addSymmetricCluster(-44 * s, 12 * s, Math.round(4.0 * stoneM), 3.2, 'stone');
            addSymmetricCluster(-18 * s, 28 * s, 5, 3.0, 'food');
        }
        if (s >= 1.8) {
            addSymmetricCluster(-50 * s, 30 * s, Math.round(5.0 * goldM), 3.6, 'gold');
            addSymmetricCluster(-30 * s, -22 * s, Math.round(4.5 * goldM), 3.5, 'gold');
            addSymmetricCluster(-10 * s, 54 * s, Math.round(4.5 * stoneM), 3.4, 'stone');
        }

        // C. Merkez Altın Hücumu / Hazine Adası / Yüksek Yayla Bonus Altınları
        if (ACTIVE_MAP.centralGold) {
            const cGoldCount = Math.max(4, Math.round(5 * Math.min(2.2, goldM)));
            addSymmetricCluster(-5 * s, 5 * s, cGoldCount, 4.4, 'gold');
            addSymmetricCluster(0, 0, Math.round(3 * Math.min(2.2, stoneM)), 4.8, 'stone');
        }

        // D. Zengin Kaynak & Bolluk Haritaları (Had safhada altın / taş / yiyecek / hepsi!)
        const boost = ACTIVE_MAP.resourceBoost;
        if (boost === 'gold' || boost === 'all') {
            addSymmetricCluster(-22 * s, 32 * s, 7, 4.2, 'gold');
            addSymmetricCluster(-42 * s, 6 * s, 7, 4.2, 'gold');
            addSymmetricCluster(-18 * s, -12 * s, 6, 4.0, 'gold');
            addSymmetricCluster(-4 * s, 26 * s, 6, 4.0, 'gold');
        }
        if (boost === 'stone' || boost === 'all') {
            addSymmetricCluster(-30 * s, 40 * s, 7, 4.2, 'stone');
            addSymmetricCluster(-44 * s, -4 * s, 7, 4.2, 'stone');
            addSymmetricCluster(-14 * s, 14 * s, 6, 4.0, 'stone');
            addSymmetricCluster(8 * s, 44 * s, 6, 4.0, 'stone');
        }
        if (boost === 'all') {
            addSymmetricCluster(-34 * s, 28 * s, 7, 3.6, 'food');
            addSymmetricCluster(-16 * s, 46 * s, 7, 3.6, 'food');
        }

        // 3. Simetrik Vahşi Geyik Sürüleri (ev yakını + büyük haritalarda sınır sürüleri)
        const deerPairs = [
            [-BASE_COORD + 21, BASE_COORD - 15],
            [-BASE_COORD + 3, BASE_COORD - 41]
        ];
        if (s >= 1.35) deerPairs.push([-24 * s, 24 * s]);
        if (s >= 1.8) deerPairs.push([-42 * s, 20 * s], [-16 * s, 44 * s]);
        for (const [dx, dz] of deerPairs) {
            for (let i = 0; i < 3; i++) {
                const ox = (rand() - 0.5) * 6;
                const oz = (rand() - 0.5) * 6;
                if (canPlace(dx + ox, dz + oz, 1.8, false)) this.spawnDeer(dx + ox, dz + oz, rand);
                if (canPlace(dz + oz, dx + ox, 1.8, false)) this.spawnDeer(dz + oz, dx + ox, rand);
            }
        }

        // 4. Eşit Mesafeli Simetrik Kutsal Kalıntılar (Relics — Büyük/Ultra'da 6'ya kadar!)
        const relicSpots = [
            [-14 * s, 24 * s], [24 * s, -14 * s],
            [-32 * s, -2 * s], [-2 * s, -32 * s],
            [-18 * s, -18 * s], [18 * s, 18 * s],
            [-40 * s, 12 * s], [12 * s, -40 * s]
        ];
        const maxRelics = s >= 1.8 ? 6 : 4;
        let spawnedRelics = 0;
        for (const [rx, rz] of relicSpots) {
            if (spawnedRelics >= maxRelics) break;
            if (!isWaterAt(rx, rz)) {
                this.spawnRelic(rx, rz);
                spawnedRelics++;
            }
        }

        // 5. Dinamik Simetrik Açık Su Balık Sürüleri (harita boyutuna ve bolluğuna göre otomatik tarama!)
        const fishMult = ACTIVE_MAP.fishMult ?? 1.0;
        if (ACTIVE_MAP.waterMode !== 'none' && fishMult > 0) {
            const maxPairs = Math.max(4, Math.min(28, Math.round(7 * fishMult * Math.sqrt(s))));
            const fishPts = [];
            const limF = Math.round(HALF_MAP - 14);
            const stepF = fishMult >= 2.0 ? Math.max(7, Math.round(7 * Math.sqrt(s))) : Math.max(10, Math.round(10 * Math.sqrt(s)));
            const minFishSep = fishMult >= 2.0 ? Math.max(8, 8 * Math.sqrt(s)) : Math.max(11, 11 * Math.sqrt(s));
            for (let wz = -limF; wz <= limF; wz += stepF) {
                for (let wx = -limF; wx <= wz; wx += stepF) {
                    if (fishPts.length >= maxPairs) break;
                    if (!isWaterAt(wx, wz)) continue;
                    let nearBridge = false;
                    for (const bc of BRIDGE_CROSSINGS) {
                        if (Math.hypot(wx - bc.x, wz - bc.z) < 9.5) { nearBridge = true; break; }
                    }
                    if (nearBridge) continue;
                    if (fishPts.some(p => Math.hypot(p[0] - wx, p[1] - wz) < minFishSep)) continue;
                    fishPts.push([wx, wz]);
                }
            }
            for (const [fx, fz] of fishPts) {
                this.spawnFishShoal(fx, fz, rand);
                if (Math.hypot(fx - fz, fz - fx) > 4 && isWaterAt(fz, fx)) {
                    this.spawnFishShoal(fz, fx, rand);
                }
            }
        }
    }

    spawnFishShoal(x, z, rand) {
        const group = new THREE.Group();
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, side: THREE.DoubleSide, transparent: true, opacity: 0.65 });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.25, 20), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.06;
        group.add(ring);

        const fishMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.2 });
        const fishMeshes = [];
        for (let i = 0; i < 4; i++) {
            const f = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 6), fishMat);
            f.rotation.x = Math.PI / 2;
            f.position.set(Math.cos(i * 1.6) * 0.65, 0.12, Math.sin(i * 1.6) * 0.65);
            group.add(f);
            fishMeshes.push(f);
        }

        group.position.set(x, WATER_LEVEL, z);
        this.scene.add(group);

        const node = {
            id: this.nextResourceId++,
            resourceType: 'food',
            isFish: true,
            name: 'Balık Sürüsü',
            x, z, y: WATER_LEVEL,
            amount: 350,
            maxAmount: 350,
            radius: 1.5,
            mesh: group,
            fishMeshes,
            swayPhase: rand() * Math.PI * 2,
            alive: true,
            isAnimal: true
        };
        group.traverse(c => { if (c.isMesh) c.userData.resourceNode = node; });
        this.resources.push(node);
        return node;
    }

    spawnRelic(x, z) {
        const y = getTerrainHeight(x, z);
        const group = new THREE.Group();
        let gemMesh = null;

        const aiRelic = this.assets ? this.assets.instantiateNature('relic') : null;
        if (aiRelic) {
            group.add(aiRelic);
            gemMesh = aiRelic;
        } else {
            const pedMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.7 });
            const goldMat = new THREE.MeshStandardMaterial({
                color: 0xfacc15, emissive: 0xb45309, emissiveIntensity: 0.45, metalness: 0.92, roughness: 0.18
            });
            const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.58, 0.65, 8), pedMat);
            ped.position.y = 0.32; ped.castShadow = true;
            group.add(ped);
            gemMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), goldMat);
            gemMesh.position.y = 1.25; gemMesh.castShadow = true;
            group.add(gemMesh);
        }

        const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.85, 1.15, 24),
            new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.08;
        group.add(ring);

        group.position.set(x, y, z);
        this.scene.add(group);

        const relic = {
            id: this.nextResourceId++,
            entityKind: 'relic',
            name: 'Kutsal Kalıntı',
            x, z, y,
            radius: 1.0,
            mesh: group,
            gemMesh,
            isAI: !!aiRelic,
            alive: true
        };
        group.traverse(c => { if (c.isMesh) c.userData.relic = relic; });
        this.relics.push(relic);
        return relic;
    }

    pickupRelic(relic) {
        if (!relic || !relic.alive) return false;
        relic.alive = false;
        this.scene.remove(relic.mesh);
        return true;
    }

    spawnResource(type, x, z, rand, pathfinder) {
        const y = getTerrainHeight(x, z);
        let mesh;
        let maxAmount = 250;
        let radius = 1.1;

        if (type === 'wood') {
            mesh = this._createTreeMesh(rand);
            maxAmount = 220;
            radius = 0.95;
        } else if (type === 'food') {
            mesh = this._createBerryBushMesh(rand);
            maxAmount = 240;
            radius = 1.05;
        } else if (type === 'gold') {
            mesh = this._createMineMesh('gold', rand);
            maxAmount = 650;
            radius = 1.45;
        } else {
            mesh = this._createMineMesh('stone', rand);
            maxAmount = 550;
            radius = 1.45;
        }

        mesh.position.set(x, y, z);
        this.scene.add(mesh);

        const node = {
            id: this.nextResourceId++,
            resourceType: type,
            name:
                type === 'wood' ? 'Orman Ağacı' :
                type === 'food' ? 'Böğürtlen Çalısı' :
                type === 'gold' ? 'Altın Madeni' : 'Taş Ocağı',
            x,
            z,
            y,
            amount: maxAmount,
            maxAmount,
            radius,
            mesh,
            alive: true,
            isAnimal: false,
            swayPhase: rand() * Math.PI * 2
        };

        mesh.traverse(child => {
            if (child.isMesh) child.userData.resourceNode = node;
        });

        this.resources.push(node);
        if (type === 'wood') this.swayingTrees.push(node);
        if (pathfinder && type !== 'food') {
            pathfinder.setCircleBlocked(x, z, radius * 0.85, true);
        }
        return node;
    }

    spawnDeer(x, z, rand) {
        const group = new THREE.Group();
        const aiDeer = this.assets ? this.assets.instantiateNature('deer') : null;
        if (aiDeer) {
            group.add(aiDeer);
        } else {
            const coatMat = new THREE.MeshStandardMaterial({ color: 0x9c6b3b, roughness: 0.85 });
            const darkMat = new THREE.MeshStandardMaterial({ color: 0x4b331d, roughness: 0.9 });
            const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 1.05), coatMat);
            body.position.y = 0.72; body.castShadow = true;
            group.add(body);
            const neck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, 0.25), coatMat);
            neck.position.set(0, 1.02, 0.46); neck.rotation.x = 0.25;
            group.add(neck);
            const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.36), coatMat);
            head.position.set(0, 1.24, 0.62);
            group.add(head);
            for (const side of [-0.1, 0.1]) {
                const antler = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.32, 5), darkMat);
                antler.position.set(side, 1.44, 0.56);
                antler.rotation.z = side > 0 ? -0.35 : 0.35;
                group.add(antler);
            }
            const legGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.58, 5);
            for (const [lx, lz] of [[-0.17, 0.34], [0.17, 0.34], [-0.17, -0.34], [0.17, -0.34]]) {
                const leg = new THREE.Mesh(legGeo, darkMat);
                leg.position.set(lx, 0.29, lz);
                group.add(leg);
            }
        }

        const y = getTerrainHeight(x, z);
        group.position.set(x, y, z);
        this.scene.add(group);

        const node = {
            id: this.nextResourceId++,
            resourceType: 'food',
            name: 'Vahşi Geyik',
            x, z, y,
            homeX: x, homeZ: z,
            targetX: x, targetZ: z,
            wanderTimer: 2 + rand() * 4,
            amount: 180,
            maxAmount: 180,
            radius: 0.9,
            mesh: group,
            alive: true,
            isAnimal: true,
            mixer: null,
            actions: {},
            activeAnim: null
        };

        if (aiDeer && aiDeer.userData._clips && aiDeer.userData._clips.length > 0) {
            node.mixer = new THREE.AnimationMixer(aiDeer.userData._modelRoot || aiDeer);
            for (const clip of aiDeer.userData._clips) {
                node.actions[clip.name.toLowerCase()] = node.mixer.clipAction(clip);
            }
            if (node.actions.idle) {
                node.actions.idle.play();
                node.actions.idle.time = rand() * 2.0;
                node.activeAnim = 'idle';
            }
        }

        group.traverse(c => { if (c.isMesh) c.userData.resourceNode = node; });
        this.resources.push(node);
        this.deerList.push(node);
    }

    _createTreeMesh(rand) {
        // Aktif haritanın biyomuna uygun, tropik olmayan Avrupa/Anadolu ağaç karışımı!
        const mix = (ACTIVE_MAP.treeMix && ACTIVE_MAP.treeMix.length > 0) ? ACTIVE_MAP.treeMix : ['pine', 'cypress', 'birch', 'oak'];
        const chosen = mix[Math.floor(rand() * mix.length)];
        const biome = ACTIVE_MAP.biome || 'temperate';

        if (this.assets && (chosen === 'pine' || chosen === 'cypress')) {
            const kind = chosen === 'cypress' ? 'tree_cypress' : 'tree_pine';
            const glbTree = this.assets.instantiateTree(kind);
            if (glbTree) {
                const scaleY = 0.88 + rand() * 0.24;
                const scaleXZ = scaleY * (0.90 + rand() * 0.16);
                glbTree.scale.set(scaleXZ, scaleY, scaleXZ);
                glbTree.rotation.y = rand() * Math.PI * 2;
                // Kış / Sonbahar / Volkanik biyomlarda hafif doğal ton uyumu
                if (biome === 'winter' || biome === 'autumn' || biome === 'volcanic') {
                    const tint = biome === 'winter' ? new THREE.Color('#d8eef7') : biome === 'autumn' ? new THREE.Color('#f0c898') : new THREE.Color('#8e8580');
                    glbTree.traverse((o) => {
                        if (o.isMesh && o.material) {
                            const mats = Array.isArray(o.material) ? o.material : [o.material];
                            o.material = mats.map(m => {
                                const cm = m.clone();
                                if (cm.color) cm.color.multiply(tint);
                                return cm;
                            });
                            if (!Array.isArray(o.material) || o.material.length === 1) o.material = o.material[0];
                        }
                    });
                }
                return glbTree;
            }
        }

        // İnce Yapraklı Avrupa Huş / Kavak veya Dengeli Anadolu Meşesi (paylaşımlı GPU geometrisi & materyal paleti!)
        if (!this._procTreeCache) {
            const makeLeafPalette = (isB) => {
                const arr = [];
                for (let k = 0; k < 4; k++) {
                    const f = k / 3;
                    let c;
                    if (biome === 'autumn') c = new THREE.Color().setHSL(0.05 + f * 0.08, 0.66, 0.36 + f * 0.10);
                    else if (biome === 'winter') c = new THREE.Color().setHSL(0.54 + f * 0.04, 0.18, 0.72 + f * 0.14);
                    else if (biome === 'volcanic') c = new THREE.Color().setHSL(0.09 + f * 0.06, 0.16, 0.22 + f * 0.06);
                    else if (biome === 'desert' || biome === 'steppe' || biome === 'canyon') c = new THREE.Color().setHSL(0.20 + f * 0.05, 0.30, 0.28 + f * 0.07);
                    else c = new THREE.Color().setHSL((isB ? 0.22 : 0.25) + f * 0.04, 0.33, (isB ? 0.28 : 0.21) + f * 0.07);
                    arr.push(new THREE.MeshStandardMaterial({ color: c, roughness: 0.83, flatShading: true }));
                }
                return arr;
            };
            this._procTreeCache = {
                birchTrunkGeo: new THREE.CylinderGeometry(0.06, 0.12, 2.15, 5),
                oakTrunkGeo: new THREE.CylinderGeometry(0.11, 0.19, 1.75, 5),
                leafGeo: new THREE.IcosahedronGeometry(1.0, 0),
                birchTrunkMat: new THREE.MeshStandardMaterial({ color: 0xcfc9be, roughness: 0.90 }),
                oakTrunkMat: new THREE.MeshStandardMaterial({ color: biome === 'volcanic' ? 0x3b3532 : 0x5c4330, roughness: 0.90 }),
                birchLeafMats: makeLeafPalette(true),
                oakLeafMats: makeLeafPalette(false)
            };
        }
        const tc = this._procTreeCache;
        const group = new THREE.Group();
        const isBirch = chosen === 'birch' || (chosen !== 'oak' && rand() < 0.55);
        const scaleY = 0.88 + rand() * 0.24;

        const trunkH = isBirch ? 2.15 : 1.75;
        const trunk = new THREE.Mesh(isBirch ? tc.birchTrunkGeo : tc.oakTrunkGeo, isBirch ? tc.birchTrunkMat : tc.oakTrunkMat);
        trunk.position.y = trunkH * 0.5;
        group.add(trunk);

        const leafList = isBirch ? tc.birchLeafMats : tc.oakLeafMats;
        const leafMat = leafList[Math.floor(rand() * leafList.length)];

        const puffs = isBirch
            ? [[0, 2.55, 0, 0.56, 0.72], [0.32, 2.05, 0.18, 0.44, 0.52], [-0.30, 2.15, -0.22, 0.42, 0.50], [0.12, 3.05, -0.10, 0.38, 0.48]]
            : [[0, 2.35, 0, 0.76, 0.62], [0.48, 1.95, 0.28, 0.55, 0.46], [-0.45, 2.00, -0.25, 0.56, 0.48], [0.15, 2.75, -0.20, 0.50, 0.44]];
        for (const [px, py, pz, pr, sy] of puffs) {
            const m = new THREE.Mesh(tc.leafGeo, leafMat);
            m.position.set(px, py, pz);
            m.scale.set(isBirch ? pr : pr * 1.05, sy, isBirch ? pr * 0.95 : pr);
            group.add(m);
        }

        group.scale.set(scaleY, scaleY, scaleY);
        group.rotation.y = rand() * Math.PI * 2;
        return group;
    }

    _createBerryBushMesh(rand) {
        if (this.assets && this.assets.hasNature('berry_bush')) {
            const aiBush = this.assets.instantiateNature('berry_bush');
            if (aiBush) {
                aiBush.scale.multiplyScalar(0.9 + rand() * 0.25);
                aiBush.rotation.y = rand() * Math.PI * 2;
                return aiBush;
            }
        }
        const group = new THREE.Group();
        const bushMat = new THREE.MeshStandardMaterial({ color: 0x2a6627, roughness: 0.82, flatShading: true });
        const berryMat = new THREE.MeshStandardMaterial({ color: 0xc81e45, roughness: 0.35, metalness: 0.1 });

        for (let i = 0; i < 3; i++) {
            const clump = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65 + rand() * 0.22, 1), bushMat);
            clump.position.set((rand() - 0.5) * 0.7, 0.45, (rand() - 0.5) * 0.7);
            clump.castShadow = true;
            group.add(clump);
        }
        const cloudCount = Math.min(26, Math.round(10 * Math.pow(MAP_SCALE, 1.25)));
        for (let i = 0; i < cloudCount; i++) {
            const berry = new THREE.Mesh(new THREE.SphereGeometry(0.09, 5, 5), berryMat);
            const ang = rand() * Math.PI * 2;
            const rad = 0.4 + rand() * 0.45;
            berry.position.set(Math.cos(ang) * rad, 0.5 + rand() * 0.45, Math.sin(ang) * rad);
            group.add(berry);
        }
        return group;
    }

    _createMineMesh(type, rand) {
        const key = type === 'gold' ? 'mine_gold' : 'mine_stone';
        if (this.assets && this.assets.hasNature(key)) {
            const aiMine = this.assets.instantiateNature(key);
            if (aiMine) {
                aiMine.scale.multiplyScalar(0.92 + rand() * 0.25);
                aiMine.rotation.y = rand() * Math.PI * 2;
                return aiMine;
            }
        }
        const group = new THREE.Group();
        const stonePBR = getStonePBR();
        const baseRockMat = new THREE.MeshStandardMaterial({
            color: type === 'gold' ? 0x6b665e : 0x8f9499,
            map: stonePBR.map,
            bumpMap: stonePBR.bumpMap,
            bumpScale: 0.18,
            roughness: 0.82,
            metalness: 0.12,
            flatShading: true
        });
        const oreMat = new THREE.MeshStandardMaterial({
            color: type === 'gold' ? 0xf5c542 : 0xb8c0c8,
            roughness: type === 'gold' ? 0.24 : 0.72,
            metalness: type === 'gold' ? 0.92 : 0.18,
            flatShading: true
        });

        for (let i = 0; i < 4; i++) {
            const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85 + rand() * 0.45, 0), baseRockMat);
            rock.position.set((rand() - 0.5) * 1.4, 0.42 + rand() * 0.3, (rand() - 0.5) * 1.4);
            rock.rotation.set(rand(), rand(), rand());
            rock.castShadow = true;
            rock.receiveShadow = true;
            group.add(rock);
        }
        for (let i = 0; i < 5; i++) {
            const vein = new THREE.Mesh(new THREE.OctahedronGeometry(0.32 + rand() * 0.22, 0), oreMat);
            vein.position.set((rand() - 0.5) * 1.4, 0.65 + rand() * 0.45, (rand() - 0.5) * 1.4);
            vein.castShadow = true;
            group.add(vein);
        }
        return group;
    }

    depleteResource(node, amount, pathfinder) {
        if (!node || !node.alive) return 0;
        const taken = Math.min(node.amount, amount);
        node.amount -= taken;

        const ratio = Math.max(0.28, node.amount / node.maxAmount);
        if (!node.isAnimal && node.mesh) {
            node.mesh.scale.y = Math.max(0.45, ratio);
        }

        if (node.amount <= 0) {
            node.alive = false;
            if (node.mesh) this.scene.remove(node.mesh);
            if (pathfinder && node.resourceType !== 'food') {
                pathfinder.setCircleBlocked(node.x, node.z, node.radius * 0.85, false);
            }
        }
        return taken;
    }

    getFogState(x, z) {
        const gx = Math.floor((x + HALF_MAP) / CELL_SIZE);
        const gz = Math.floor((z + HALF_MAP) / CELL_SIZE);
        if (gx < 0 || gx >= GRID_SIZE || gz < 0 || gz >= GRID_SIZE) return 0;
        return this.fogGrid[gz * GRID_SIZE + gx];
    }

    updateFogOfWar(units, buildings, dt, localFaction = 'player', isAllyFn = null) {
        this._fogTimer += dt;
        if (this._fogTimer < 0.28) return;
        this._fogTimer = 0;

        for (let i = 0; i < this.fogGrid.length; i++) {
            if (this.fogGrid[i] === 2) this.fogGrid[i] = 1;
        }

        const revealCircle = (wx, wz, visionWorld) => {
            const cx = Math.floor((wx + HALF_MAP) / CELL_SIZE);
            const cz = Math.floor((wz + HALF_MAP) / CELL_SIZE);
            const r = Math.ceil(visionWorld / CELL_SIZE);
            const r2 = r * r;
            const minX = Math.max(0, cx - r);
            const maxX = Math.min(GRID_SIZE - 1, cx + r);
            const minZ = Math.max(0, cz - r);
            const maxZ = Math.min(GRID_SIZE - 1, cz + r);

            for (let gz = minZ; gz <= maxZ; gz++) {
                const dz = gz - cz;
                for (let gx = minX; gx <= maxX; gx++) {
                    const dx = gx - cx;
                    if (dx * dx + dz * dz <= r2) {
                        this.fogGrid[gz * GRID_SIZE + gx] = 2;
                    }
                }
            }
        };

        const canSee = (f) => f === localFaction || (isAllyFn ? isAllyFn(localFaction, f) : false);
        for (const u of units) {
            if (u.alive && !u.garrisoned && canSee(u.faction)) {
                revealCircle(u.x, u.z, u.def.vision);
            }
        }
        for (const b of buildings) {
            if (b.alive && canSee(b.faction)) {
                revealCircle(b.x, b.z, b.def.vision);
            }
        }

        const img = this._fogImgData;
        const data = img.data;
        const prev = this._prevFogGrid;
        let dirty = false;
        for (let i = 0; i < this.fogGrid.length; i++) {
            const state = this.fogGrid[i];
            if (state === prev[i]) continue;
            prev[i] = state;
            dirty = true;
            const p = i * 4;
            if (state === 2) {
                data[p] = 0; data[p + 1] = 0; data[p + 2] = 0; data[p + 3] = 0;
            } else if (state === 1) {
                data[p] = 10; data[p + 1] = 15; data[p + 2] = 24; data[p + 3] = 128;
            } else {
                data[p] = 6; data[p + 1] = 9; data[p + 2] = 15; data[p + 3] = 235;
            }
        }
        if (dirty) {
            this.fogCtx.putImageData(img, 0, 0);
            this.fogTexture.needsUpdate = true;
        }
    }

    update(dt, elapsed, focusX = 0, focusZ = 0) {
        if (this.cycleEnabled) {
            this.timeOfDay = (this.timeOfDay + dt * this.daySpeed) % 1;
        }
        const angle = this.timeOfDay * Math.PI * 2;
        const sunY = Math.sin(angle);
        const sunX = Math.cos(angle);

        const daylight = Math.max(0, Math.min(1, sunY * 1.45 + 0.25));
        const sunOffsetX = sunX * 72;
        const sunOffsetY = Math.max(22, Math.abs(sunY) * 78 + 16);
        const sunOffsetZ = 38;

        // Kamera odağını takip eden keskin PCF gölgeler
        const snapX = Math.round(focusX / 2) * 2;
        const snapZ = Math.round(focusZ / 2) * 2;
        this.sunLight.target.position.set(snapX, 0, snapZ);
        this.sunLight.position.set(snapX + sunOffsetX, sunOffsetY, snapZ + sunOffsetZ);
        this.sunLight.intensity = 0.36 + daylight * 1.35;

        const duskFactor = Math.exp(-Math.pow(sunY * 4.5, 2));
        const sunColor = this._tmpSunColor.setRGB(
            1.0,
            0.78 + daylight * 0.18 - duskFactor * 0.2,
            0.62 + daylight * 0.28 - duskFactor * 0.35
        );
        if (sunY < -0.1) sunColor.setRGB(0.55, 0.68, 0.95);
        this.sunLight.color.copy(sunColor);

        this.hemiLight.intensity = 0.28 + daylight * 0.55;

        const skyColor = this._tmpSkyColor.copy(this._nightHoriz).lerp(this._daySkyHorizon, daylight).lerp(this._duskHoriz, duskFactor * 0.36);
        const fogColor = this._tmpFogColor.copy(this._nightHoriz).lerp(this._dayFog, daylight).lerp(this._duskHoriz, duskFactor * 0.28);
        this.scene.background.copy(skyColor);
        this.scene.fog.color.copy(fogColor);

        // Gökyüzü Kubbesi & Su Shader Uniform Güncelleme
        const sunDir = this._tmpSunDir.set(sunOffsetX, sunOffsetY, sunOffsetZ).normalize();
        if (this.skyUniforms) {
            this.skyUniforms.uSunDir.value.copy(sunDir);
            this.skyUniforms.uSunColor.value.copy(sunColor);
            this.skyUniforms.uHorizonColor.value.copy(skyColor);
            this.skyUniforms.uTopColor.value.copy(this._nightTop).lerp(this._daySkyTop, daylight);
            this.skyUniforms.uNightFactor.value = Math.max(0, 1 - daylight * 1.5);
        }
        if (this.waterUniforms) {
            this.waterUniforms.uTime.value = elapsed;
            this.waterUniforms.uSunDir.value.copy(sunDir);
            this.waterUniforms.uSunColor.value.copy(sunColor);
            this.waterUniforms.uSkyColor.value.copy(skyColor);
        }

        // Yalnızca kameraya yakın ağaçları rüzgarda salla (ekran dışı yüzlerce ağacın matrisini boşuna kirletme!)
        this._swayFrame++;
        if ((this._swayFrame & 1) === 0) {
            const swayRadSq = 68 * 68;
            for (let i = 0; i < this.swayingTrees.length; i++) {
                const tree = this.swayingTrees[i];
                if (!tree.alive) continue;
                const ddx = tree.x - focusX;
                const ddz = tree.z - focusZ;
                if (ddx * ddx + ddz * ddz > swayRadSq) continue;
                tree.mesh.rotation.z = Math.sin(elapsed * 1.5 + tree.swayPhase) * 0.032;
                tree.mesh.rotation.x = Math.cos(elapsed * 1.1 + tree.swayPhase) * 0.018;
            }
        }

        // Balık sürülerinin suda sıçraması
        for (const r of this.resources) {
            if (r.alive && r.isFish && r.fishMeshes) {
                r.mesh.rotation.y += dt * 0.8;
                for (let k = 0; k < r.fishMeshes.length; k++) {
                    r.fishMeshes[k].position.y = Math.max(-0.08, Math.sin(elapsed * 3.2 + r.swayPhase + k * 1.5) * 0.25);
                }
            }
        }

        // Kutsal Kalıntı parlama ve dönme animasyonu
        for (const r of this.relics) {
            if (!r.alive) continue;
            r.gemMesh.rotation.y += dt * 1.4;
            r.gemMesh.position.y = (r.isAI ? 0.12 : 1.25) + Math.sin(elapsed * 2.5 + r.id) * 0.12;
            r.mesh.visible = this.getFogState(r.x, r.z) >= 1;
        }

        // Yüzen bulutlar
        for (const c of this.clouds) {
            c.mesh.position.x += c.speed * dt;
            if (c.mesh.position.x > HALF_MAP + 15) c.mesh.position.x = -HALF_MAP - 15;
        }

        // Geyiklerin dolaşması
        for (let i = 0; i < this.deerList.length; i++) {
            const d = this.deerList[i];
            if (!d.alive) continue;
            d.wanderTimer -= dt;
            if (d.wanderTimer <= 0) {
                d.wanderTimer = 3.5 + Math.random() * 4.5;
                const ang = Math.random() * Math.PI * 2;
                const rad = 2 + Math.random() * 5;
                const nx = d.homeX + Math.cos(ang) * rad;
                const nz = d.homeZ + Math.sin(ang) * rad;
                if (!isWaterAt(nx, nz) && Math.abs(nx) < HALF_MAP - 6 && Math.abs(nz) < HALF_MAP - 6) {
                    d.targetX = nx;
                    d.targetZ = nz;
                }
            }
            const dx = d.targetX - d.x;
            const dz = d.targetZ - d.z;
            const dist = Math.hypot(dx, dz);
            const moving = dist > 0.25;
            if (moving) {
                const step = Math.min(dist, 1.3 * dt);
                d.x += (dx / dist) * step;
                d.z += (dz / dist) * step;
                d.y = getTerrainHeight(d.x, d.z);
                d.mesh.position.set(d.x, d.y, d.z);
                d.mesh.rotation.y = Math.atan2(dx, dz);
            }
            if (d.mixer) {
                const ddx = d.x - focusX, ddz = d.z - focusZ;
                if (ddx * ddx + ddz * ddz < 85 * 85 && this.getFogState(d.x, d.z) >= 1) {
                    const want = moving ? 'walk' : 'idle';
                    if (d.activeAnim !== want && d.actions[want]) {
                        const prev = d.activeAnim ? d.actions[d.activeAnim] : null;
                        d.actions[want].reset().play();
                        if (prev && prev !== d.actions[want]) prev.crossFadeTo(d.actions[want], 0.25, true);
                        d.activeAnim = want;
                    }
                    d.mixer.update(dt);
                }
            }
        }
    }

    getTimeLabel() {
        const hour = Math.floor(((this.timeOfDay + 0.25) % 1) * 24);
        const min = Math.floor(((((this.timeOfDay + 0.25) % 1) * 24) - hour) * 60);
        const icon = hour >= 6 && hour < 18 ? '☀️' : '🌙';
        return `${icon} ${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
}
