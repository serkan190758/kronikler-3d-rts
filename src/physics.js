// ============================================================================
// physics.js — Uzamsal Bölümleme (Spatial Hash), A* Yol Bulma, Çarpışma Önleme
// ve Birim Formasyonları (Saf JS — Three.js bağımlılığı olmadan test edilebilir)
// ============================================================================

import { HALF_MAP, GRID_SIZE, CELL_SIZE } from './config.js';

// 1. Uzamsal Bölümleme (Spatial Hash Grid) — Yüzlerce birim için O(1) komşu arama
export class SpatialHashGrid {
    constructor(cellSize = 6) {
        this.cellSize = cellSize;
        this.buckets = new Map();
    }

    clear() {
        this.buckets.clear();
    }

    _key(cx, cz) {
        return `${cx},${cz}`;
    }

    insert(entity) {
        const cx = Math.floor(entity.x / this.cellSize);
        const cz = Math.floor(entity.z / this.cellSize);
        const k = this._key(cx, cz);
        let bucket = this.buckets.get(k);
        if (!bucket) {
            bucket = [];
            this.buckets.set(k, bucket);
        }
        bucket.push(entity);
    }

    queryRadius(x, z, radius, filterFn = null) {
        const minX = Math.floor((x - radius) / this.cellSize);
        const maxX = Math.floor((x + radius) / this.cellSize);
        const minZ = Math.floor((z - radius) / this.cellSize);
        const maxZ = Math.floor((z + radius) / this.cellSize);
        const r2 = radius * radius;
        const result = [];

        for (let cz = minZ; cz <= maxZ; cz++) {
            for (let cx = minX; cx <= maxX; cx++) {
                const bucket = this.buckets.get(this._key(cx, cz));
                if (!bucket) continue;
                for (let i = 0; i < bucket.length; i++) {
                    const e = bucket[i];
                    const dx = e.x - x;
                    const dz = e.z - z;
                    if (dx * dx + dz * dz <= r2) {
                        if (!filterFn || filterFn(e)) result.push(e);
                    }
                }
            }
        }
        return result;
    }
}

// 2. A* (A-Star) Yürünebilirlik Izgarası ve Akıllı Yol Bulucu
export class PathfinderGrid {
    constructor(isBlockedFn = null) {
        this.size = GRID_SIZE;
        this.cellSize = CELL_SIZE;
        // 0 = açık, >0 = engel sayacı (üst üste binen engelleri güvenle yönetmek için)
        const total = this.size * this.size;
        this.blocked = new Uint8Array(total);
        // Ultra (200x200) haritalarda O(1) sıfırlamalı (generation-stamp) A* tamponları — sıfır .fill() donması!
        this._gScore = new Float32Array(total);
        this._fScore = new Float32Array(total);
        this._cameFrom = new Int32Array(total);
        this._state = new Uint8Array(total); // 1 = open, 2 = closed
        this._stamp = new Uint32Array(total);
        this._curStamp = 0;
        this._heap = [];

        if (isBlockedFn) {
            for (let gz = 0; gz < this.size; gz++) {
                for (let gx = 0; gx < this.size; gx++) {
                    const wp = this.gridToWorld(gx, gz);
                    if (isBlockedFn(wp.x, wp.z)) {
                        this.blocked[gz * this.size + gx] = 1;
                    }
                }
            }
        }
    }

    worldToGrid(x, z) {
        const gx = Math.max(0, Math.min(this.size - 1, Math.floor((x + HALF_MAP) / this.cellSize)));
        const gz = Math.max(0, Math.min(this.size - 1, Math.floor((z + HALF_MAP) / this.cellSize)));
        return { gx, gz };
    }

    gridToWorld(gx, gz) {
        return {
            x: (gx + 0.5) * this.cellSize - HALF_MAP,
            z: (gz + 0.5) * this.cellSize - HALF_MAP
        };
    }

    isCellBlocked(gx, gz) {
        if (gx < 0 || gx >= this.size || gz < 0 || gz >= this.size) return true;
        return this.blocked[gz * this.size + gx] > 0;
    }

    setCircleBlocked(wx, wz, radius, isBlocked) {
        const { gx: cx, gz: cz } = this.worldToGrid(wx, wz);
        const rCells = Math.max(0, Math.ceil(radius / this.cellSize));
        for (let dz = -rCells; dz <= rCells; dz++) {
            for (let dx = -rCells; dx <= rCells; dx++) {
                const gx = cx + dx;
                const gz = cz + dz;
                if (gx < 0 || gx >= this.size || gz < 0 || gz >= this.size) continue;
                const wp = this.gridToWorld(gx, gz);
                if (Math.hypot(wp.x - wx, wp.z - wz) <= radius + this.cellSize * 0.35) {
                    const idx = gz * this.size + gx;
                    if (isBlocked) {
                        this.blocked[idx] = Math.min(255, this.blocked[idx] + 1);
                    } else {
                        this.blocked[idx] = Math.max(0, this.blocked[idx] - 1);
                    }
                }
            }
        }
    }

    // Nizami AoE2 kutu tabanlı bina engellemesi (bitişik binalar arasında fazladan engel bırakmaz!)
    setBoxBlocked(wx, wz, halfW, halfD, isBlocked) {
        const minG = this.worldToGrid(wx - halfW + 0.15, wz - halfD + 0.15);
        const maxG = this.worldToGrid(wx + halfW - 0.15, wz + halfD - 0.15);
        for (let gz = minG.gz; gz <= maxG.gz; gz++) {
            for (let gx = minG.gx; gx <= maxG.gx; gx++) {
                const idx = gz * this.size + gx;
                if (isBlocked) {
                    this.blocked[idx] = Math.min(255, this.blocked[idx] + 1);
                } else {
                    this.blocked[idx] = Math.max(0, this.blocked[idx] - 1);
                }
            }
        }
    }

    findNearestWalkable(gx, gz, maxRadius = 8, preferGx = gx, preferGz = gz) {
        if (!this.isCellBlocked(gx, gz)) return { gx, gz };
        let best = null;
        let bestScore = Infinity;
        let foundRing = -1;
        for (let r = 1; r <= maxRadius; r++) {
            // İlk açık halkadan en fazla 1 halka ötesini de tara ki ofsetli binalarda yakın taraf seçilsin
            if (foundRing !== -1 && r > foundRing + 1) break;
            for (let dz = -r; dz <= r; dz++) {
                for (let dx = -r; dx <= r; dx++) {
                    if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
                    const nx = gx + dx;
                    const nz = gz + dz;
                    if (!this.isCellBlocked(nx, nz)) {
                        if (foundRing === -1) foundRing = r;
                        const dGoal = Math.hypot(dx, dz);
                        const dStart = Math.hypot(nx - preferGx, nz - preferGz);
                        const score = dGoal * 1.35 + dStart * 1.0;
                        if (score < bestScore) {
                            bestScore = score;
                            best = { gx: nx, gz: nz };
                        }
                    }
                }
            }
        }
        return best || { gx, gz };
    }

    // İki hücre arasında engelsiz düz hat varsa A* çalıştırmadan anında (0.003ms) doğrudan yürü!
    _hasLineOfSight(x0, z0, x1, z1) {
        let dx = Math.abs(x1 - x0);
        let dz = Math.abs(z1 - z0);
        const sx = x0 < x1 ? 1 : -1;
        const sz = z0 < z1 ? 1 : -1;
        let err = dx - dz;
        let cx = x0, cz = z0;
        while (true) {
            if (this.isCellBlocked(cx, cz)) return false;
            if (cx === x1 && cz === z1) return true;
            const e2 = err * 2;
            let movedX = false, movedZ = false;
            if (e2 > -dz) { err -= dz; cx += sx; movedX = true; }
            if (e2 < dx) { err += dx; cz += sz; movedZ = true; }
            // Çapraz geçerken köşe hücrelerinin de açık olduğunu doğrula
            if (movedX && movedZ) {
                if (this.isCellBlocked(cx - sx, cz) || this.isCellBlocked(cx, cz - sz)) return false;
            }
        }
    }

    // 8 yönlü A* algoritması + köşe kesme koruması + O(1) damgalı bellek + yol sadeleştirme
    findPath(startX, startZ, goalX, goalZ, maxSteps = null) {
        const stepLimit = maxSteps ?? Math.max(3600, Math.round(this.size * this.size * 0.35));
        const startRaw = this.worldToGrid(startX, startZ);
        const goalRaw = this.worldToGrid(goalX, goalZ);

        const start = this.findNearestWalkable(startRaw.gx, startRaw.gz, 4, goalRaw.gx, goalRaw.gz);
        const goal = this.findNearestWalkable(goalRaw.gx, goalRaw.gz, 7, start.gx, start.gz);

        if (start.gx === goal.gx && start.gz === goal.gz) {
            const wp = this.gridToWorld(goal.gx, goal.gz);
            return [{ x: wp.x, z: wp.z }];
        }

        // Açık ovada düz görüş hattı varsa A* yükü sıfır!
        if (this._hasLineOfSight(start.gx, start.gz, goal.gx, goal.gz)) {
            const wp = this.gridToWorld(goal.gx, goal.gz);
            return [{ x: wp.x, z: wp.z }];
        }

        this._curStamp++;
        if (this._curStamp >= 0xfffffff0) {
            this._stamp.fill(0);
            this._curStamp = 1;
        }
        const stampId = this._curStamp;

        const gScore = this._gScore;
        const fScore = this._fScore;
        const cameFrom = this._cameFrom;
        const state = this._state;
        const stamp = this._stamp;

        const startIdx = start.gz * this.size + start.gx;
        const goalIdx = goal.gz * this.size + goal.gx;

        const heuristic = (ax, az, bx, bz) => {
            const dx = Math.abs(ax - bx);
            const dz = Math.abs(az - bz);
            return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
        };

        stamp[startIdx] = stampId;
        gScore[startIdx] = 0;
        fScore[startIdx] = heuristic(start.gx, start.gz, goal.gx, goal.gz);
        cameFrom[startIdx] = -1;
        state[startIdx] = 1;

        // Basit ikili yığın (Binary Min-Heap) — yeniden kullanılabilir tampon
        const heap = this._heap;
        heap.length = 0;
        heap.push(startIdx);

        const heapPush = (idx) => {
            heap.push(idx);
            let i = heap.length - 1;
            while (i > 0) {
                const p = (i - 1) >> 1;
                if (fScore[heap[p]] <= fScore[heap[i]]) break;
                const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp;
                i = p;
            }
        };

        const heapPop = () => {
            const top = heap[0];
            const last = heap.pop();
            if (heap.length > 0) {
                heap[0] = last;
                let i = 0;
                const n = heap.length;
                while (true) {
                    let smallest = i;
                    const l = 2 * i + 1;
                    const r = 2 * i + 2;
                    if (l < n && fScore[heap[l]] < fScore[heap[smallest]]) smallest = l;
                    if (r < n && fScore[heap[r]] < fScore[heap[smallest]]) smallest = r;
                    if (smallest === i) break;
                    const tmp = heap[i]; heap[i] = heap[smallest]; heap[smallest] = tmp;
                    i = smallest;
                }
            }
            return top;
        };

        const dirs = [
            [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
            [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]
        ];

        let steps = 0;
        let bestIdx = startIdx;
        let bestH = fScore[startIdx];

        while (heap.length > 0 && steps < stepLimit) {
            steps++;
            const current = heapPop();
            if (current === goalIdx) {
                bestIdx = current;
                break;
            }
            if (stamp[current] === stampId && state[current] === 2) continue;
            state[current] = 2;

            const cx = current % this.size;
            const cz = (current / this.size) | 0;

            const hNow = heuristic(cx, cz, goal.gx, goal.gz);
            if (hNow < bestH) {
                bestH = hNow;
                bestIdx = current;
            }

            for (let d = 0; d < 8; d++) {
                const nx = cx + dirs[d][0];
                const nz = cz + dirs[d][1];
                if (this.isCellBlocked(nx, nz)) continue;

                // Çapraz geçişte köşe takılmasını önle
                if (d >= 4) {
                    if (this.isCellBlocked(cx + dirs[d][0], cz) || this.isCellBlocked(cx, cz + dirs[d][1])) {
                        continue;
                    }
                }

                const nIdx = nz * this.size + nx;
                const seen = stamp[nIdx] === stampId;
                if (seen && state[nIdx] === 2) continue;

                const tentativeG = gScore[current] + dirs[d][2];
                if (!seen || tentativeG < gScore[nIdx]) {
                    stamp[nIdx] = stampId;
                    cameFrom[nIdx] = current;
                    gScore[nIdx] = tentativeG;
                    fScore[nIdx] = tentativeG + heuristic(nx, nz, goal.gx, goal.gz);
                    if (!seen || state[nIdx] !== 1) {
                        state[nIdx] = 1;
                        heapPush(nIdx);
                    }
                }
            }
        }

        // Yolu geri sar
        const rawPath = [];
        let cur = bestIdx;
        while (cur !== -1 && cur !== startIdx) {
            const gx = cur % this.size;
            const gz = (cur / this.size) | 0;
            rawPath.push(this.gridToWorld(gx, gz));
            cur = cameFrom[cur];
        }
        rawPath.reverse();

        if (rawPath.length === 0) {
            return [{ x: goalX, z: goalZ }];
        }

        // Aynı doğrusal yöndeki gereksiz ara noktaları sadeleştir
        const simplified = [];
        for (let i = 0; i < rawPath.length; i++) {
            if (i === 0 || i === rawPath.length - 1) {
                simplified.push(rawPath[i]);
                continue;
            }
            const prev = rawPath[i - 1];
            const curr = rawPath[i];
            const next = rawPath[i + 1];
            const dx1 = curr.x - prev.x;
            const dz1 = curr.z - prev.z;
            const dx2 = next.x - curr.x;
            const dz2 = next.z - curr.z;
            if (Math.abs(dx1 * dz2 - dz1 * dx2) > 0.01) {
                simplified.push(curr);
            }
        }

        // Son noktayı kesin hedefe yakınlaştır (hedef açıksa)
        if (!this.isCellBlocked(goalRaw.gx, goalRaw.gz)) {
            simplified[simplified.length - 1] = { x: goalX, z: goalZ };
        }
        return simplified;
    }
}

// 3. Birim Formasyon Konum Hesaplayıcı (Çizgi, Kare, Ok Ucu)
export function computeFormationOffsets(count, formation = 'box', dirX = 0, dirZ = 1, spacing = 2.15) {
    if (count <= 1) return [{ x: 0, z: 0 }];

    const len = Math.hypot(dirX, dirZ) || 1;
    const fx = dirX / len;
    const fz = dirZ / len;
    // Sağ vektör
    const rx = -fz;
    const rz = fx;

    const localPoints = [];

    if (formation === 'line') {
        const cols = Math.min(count, 8);
        for (let i = 0; i < count; i++) {
            const row = Math.floor(i / cols);
            const col = i % cols;
            const rowSize = Math.min(cols, count - row * cols);
            const lx = (col - (rowSize - 1) / 2) * spacing;
            const lz = -row * spacing;
            localPoints.push({ lx, lz });
        }
    } else if (formation === 'wedge') {
        // V / Ok ucu formasyonu
        localPoints.push({ lx: 0, lz: 0 });
        let rank = 1;
        while (localPoints.length < count) {
            localPoints.push({ lx: -rank * spacing * 0.85, lz: -rank * spacing * 0.9 });
            if (localPoints.length < count) {
                localPoints.push({ lx: rank * spacing * 0.85, lz: -rank * spacing * 0.9 });
            }
            rank++;
        }
    } else {
        // Kare (box) formasyonu
        const cols = Math.ceil(Math.sqrt(count));
        const rows = Math.ceil(count / cols);
        for (let i = 0; i < count; i++) {
            const row = Math.floor(i / cols);
            const col = i % cols;
            const lx = (col - (cols - 1) / 2) * spacing;
            const lz = ((rows - 1) / 2 - row) * spacing;
            localPoints.push({ lx, lz });
        }
    }

    return localPoints.map(({ lx, lz }) => ({
        x: rx * lx + fx * lz,
        z: rz * lx + fz * lz
    }));
}

// 4. Boids Ayırma / Çarpışma Önleme Kuvveti (Sıfır rastgele titreme + kara/deniz alanı ayrı!)
export function computeSeparationForce(unit, spatialGrid) {
    const queryDist = Math.max(unit.def.radius * 3.4, 2.4);
    const neighbors = spatialGrid.queryRadius(
        unit.x,
        unit.z,
        queryDist,
        other => other !== unit && other.alive && !other.garrisoned && !!other.isNaval === !!unit.isNaval
    );
    let sx = 0;
    let sz = 0;

    for (let i = 0; i < neighbors.length; i++) {
        const o = neighbors[i];
        const dx = unit.x - o.x;
        const dz = unit.z - o.z;
        const dist = Math.hypot(dx, dz);
        const minDist = unit.def.radius + o.def.radius + 0.35;
        if (dist > 0.005 && dist < minDist) {
            const push = (minDist - dist) / minDist;
            sx += (dx / dist) * push;
            sz += (dz / dist) * push;
        } else if (dist <= 0.005) {
            // Deterministik açı (Math.random() KULLANMA -> askerler asla titreyip dönmez!)
            const ang = (((unit.id || 1) * 2.399963) % (Math.PI * 2));
            sx += Math.cos(ang) * 0.6;
            sz += Math.sin(ang) * 0.6;
        }
    }
    return { x: sx, z: sz };
}
