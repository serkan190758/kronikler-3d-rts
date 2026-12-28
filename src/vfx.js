// ============================================================================
// vfx.js — Object Pooling Mermiler (Ok, Mancınık Kayası, Top Güllesi), Su Sıçraması,
// Partiküller ve Uçuşan Kaynak/Hasar Metinleri (+15 🪵, Wololo!)
// ============================================================================

import * as THREE from 'three';
import { getTerrainHeight, getWalkableHeight, isWaterAt, isBridgeAt } from './world.js';
import { WATER_LEVEL } from './config.js';

export class VFXManager {
    constructor(scene) {
        this.scene = scene;
        this.particles = [];
        this.projectiles = [];
        this.waypoints = [];
        this.slashes = [];
        this.floatingTexts = [];

        this._initPools();
    }

    _initPools() {
        const boxGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
        for (let i = 0; i < 300; i++) {
            const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
            const mesh = new THREE.Mesh(boxGeo, mat);
            mesh.visible = false;
            this.scene.add(mesh);
            this.particles.push({ mesh, active: false, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, gravity: 9.8, scale: 1 });
        }

        // Ok havuzu
        const arrowGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.05, 4);
        arrowGeo.rotateX(Math.PI / 2);
        const arrowMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xb45309, emissiveIntensity: 0.45, roughness: 0.4 });
        for (let i = 0; i < 56; i++) {
            const mesh = new THREE.Mesh(arrowGeo, arrowMat);
            mesh.visible = false;
            this.scene.add(mesh);
            this.projectiles.push({ kind: 'arrow', mesh, active: false, start: new THREE.Vector3(), end: new THREE.Vector3(), t: 0, duration: 0.5, arc: 3, onHit: null });
        }

        // Mancınık kayası havuzu
        const rockGeo = new THREE.DodecahedronGeometry(0.45, 0);
        const rockMat = new THREE.MeshStandardMaterial({ color: 0x57534e, emissive: 0x3b1705, roughness: 0.85, flatShading: true });
        for (let i = 0; i < 12; i++) {
            const mesh = new THREE.Mesh(rockGeo, rockMat);
            mesh.visible = false;
            mesh.castShadow = true;
            this.scene.add(mesh);
            this.projectiles.push({ kind: 'boulder', mesh, active: false, start: new THREE.Vector3(), end: new THREE.Vector3(), t: 0, duration: 1.2, arc: 11, onHit: null });
        }

        // Kalyon Top Güllesi & Yeniçeri Tüfek Mermisi havuzu
        const cbGeo = new THREE.SphereGeometry(0.28, 8, 8);
        const cbMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0xea580c, emissiveIntensity: 0.35, metalness: 0.85, roughness: 0.3 });
        for (let i = 0; i < 18; i++) {
            const mesh = new THREE.Mesh(cbGeo, cbMat);
            mesh.visible = false;
            this.scene.add(mesh);
            this.projectiles.push({ kind: 'cannonball', mesh, active: false, start: new THREE.Vector3(), end: new THREE.Vector3(), t: 0, duration: 0.65, arc: 3.5, onHit: null });
        }
        const bulGeo = new THREE.SphereGeometry(0.11, 6, 6);
        const bulMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
        for (let i = 0; i < 24; i++) {
            const mesh = new THREE.Mesh(bulGeo, bulMat);
            mesh.visible = false;
            this.scene.add(mesh);
            this.projectiles.push({ kind: 'bullet', mesh, active: false, start: new THREE.Vector3(), end: new THREE.Vector3(), t: 0, duration: 0.2, arc: 0.2, onHit: null });
        }

        // Hareket işareti halkası
        const ringGeo = new THREE.RingGeometry(0.45, 0.70, 24);
        ringGeo.rotateX(-Math.PI / 2);
        for (let i = 0; i < 8; i++) {
            const ringMat = new THREE.MeshBasicMaterial({ color: 0x4ade80, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false });
            const mesh = new THREE.Mesh(ringGeo, ringMat);
            mesh.visible = false;
            this.scene.add(mesh);
            this.waypoints.push({ mesh, active: false, life: 0, maxLife: 0.65 });
        }

        // Çelik kılıç / yakın dövüş savurma izi havuzu (Object Pooling)
        const slashGeo = new THREE.RingGeometry(0.65, 1.25, 16, 1, -Math.PI * 0.45, Math.PI * 0.9);
        for (let i = 0; i < 28; i++) {
            const slashMat = new THREE.MeshBasicMaterial({
                color: 0xf8fafc,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.9,
                depthWrite: false
            });
            const mesh = new THREE.Mesh(slashGeo, slashMat);
            mesh.visible = false;
            this.scene.add(mesh);
            this.slashes.push({ mesh, active: false, life: 0, maxLife: 0.24, spin: 0 });
        }

        // Havuzlanmış uçuşan metin sprite'ları (+15 🪵, Wololo!)
        for (let i = 0; i < 16; i++) {
            const canvas = document.createElement('canvas');
            canvas.width = 160;
            canvas.height = 44;
            const tex = new THREE.CanvasTexture(canvas);
            const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
            const sprite = new THREE.Sprite(mat);
            sprite.scale.set(3.2, 0.88, 1);
            sprite.renderOrder = 40;
            sprite.visible = false;
            this.scene.add(sprite);
            this.floatingTexts.push({ sprite, canvas, tex, active: false, life: 0, maxLife: 1.25 });
        }
    }

    spawnFloatingText(x, y, z, text, color = '#fef08a') {
        const ft = this.floatingTexts.find(f => !f.active) || this.floatingTexts[0];
        ft.active = true;
        ft.life = ft.maxLife;
        ft.sprite.visible = true;
        ft.sprite.position.set(x, y + 2.2, z);
        ft.sprite.material.opacity = 1;

        const ctx = ft.canvas.getContext('2d');
        ctx.clearRect(0, 0, ft.canvas.width, ft.canvas.height);
        ctx.font = 'bold 24px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 4;
        ctx.strokeText(text, 80, 30);
        ctx.fillStyle = color;
        ctx.fillText(text, 80, 30);
        ft.tex.needsUpdate = true;
    }

    spawnParticle(x, y, z, colorHex, count = 6, spread = 2.5, upSpeed = 3.2, size = 1.0, life = 0.65) {
        let spawned = 0;
        for (let i = 0; i < this.particles.length && spawned < count; i++) {
            const p = this.particles[i];
            if (p.active) continue;
            p.active = true;
            p.mesh.visible = true;
            p.mesh.material.color.setHex(colorHex);
            p.mesh.material.opacity = 1;
            p.mesh.position.set(x, y, z);
            p.scale = size * (0.65 + Math.random() * 0.7);
            p.mesh.scale.setScalar(p.scale);
            p.vx = (Math.random() - 0.5) * spread * 2;
            p.vy = upSpeed * (0.55 + Math.random() * 0.7);
            p.vz = (Math.random() - 0.5) * spread * 2;
            p.life = life * (0.7 + Math.random() * 0.5);
            p.maxLife = p.life;
            p.gravity = 9.5;
            spawned++;
        }
    }

    spawnSwordSlash(x, y, z, facing = 0, colorHex = 0xfef3c7) {
        const s = this.slashes.find(item => !item.active) || this.slashes[0];
        s.active = true;
        s.life = s.maxLife;
        s.mesh.visible = true;
        s.mesh.material.color.setHex(colorHex);
        s.mesh.material.opacity = 0.95;
        s.mesh.position.set(x + Math.sin(facing) * 0.65, y + 1.15, z + Math.cos(facing) * 0.65);
        s.mesh.rotation.set(Math.PI * 0.42, facing, (Math.random() - 0.5) * 0.8);
        s.mesh.scale.setScalar(0.85);
        s.spin = (Math.random() > 0.5 ? 1 : -1) * 9.5;
        this.spawnParticle(x + Math.sin(facing) * 0.9, y + 1.1, z + Math.cos(facing) * 0.9, 0xfef08a, 4, 1.4, 2.0, 0.5, 0.25);
    }

    spawnBlood(x, y, z) { this.spawnParticle(x, y + 0.9, z, 0xb91c1c, 6, 1.8, 2.4, 0.7, 0.5); }

    spawnSplash(x, z, heavy = false) {
        this.spawnParticle(x, WATER_LEVEL + 0.2, z, 0xbae6fd, heavy ? 16 : 8, heavy ? 3.4 : 1.8, heavy ? 5.2 : 3.2, heavy ? 1.4 : 0.9, 0.75);
        this.spawnParticle(x, WATER_LEVEL + 0.2, z, 0xffffff, heavy ? 10 : 5, heavy ? 2.6 : 1.4, heavy ? 4.2 : 2.6, 1.0, 0.6);
    }

    spawnGatherSpark(x, y, z, resourceType) {
        const color =
            resourceType === 'wood' ? 0x8b5a2b :
            resourceType === 'gold' ? 0xfacc15 :
            resourceType === 'stone' ? 0x9ca3af : 0x4ade80;
        this.spawnParticle(x, y + 0.8, z, color, 4, 1.5, 2.2, 0.65, 0.45);
    }

    spawnBuildingDebris(x, y, z) {
        this.spawnParticle(x, y + 1.5, z, 0x78716c, 18, 4.5, 5.8, 1.8, 1.15);
        this.spawnParticle(x, y + 1.2, z, 0x92400e, 10, 3.8, 4.5, 1.4, 1.0);
        this.spawnParticle(x, y + 1.8, z, 0xf97316, 10, 2.6, 4.0, 1.6, 0.75);
    }

    spawnImpactDust(x, y, z, heavy = false) {
        if (isWaterAt(x, z) && !isBridgeAt(x, z)) { this.spawnSplash(x, z, heavy); return; }
        this.spawnParticle(x, y + 0.4, z, 0xa8a29e, heavy ? 14 : 5, heavy ? 3.8 : 1.5, heavy ? 4.2 : 1.8, heavy ? 1.5 : 0.7, heavy ? 0.9 : 0.45);
        if (heavy) this.spawnParticle(x, y + 0.6, z, 0xf59e0b, 9, 2.6, 3.8, 1.3, 0.6);
    }

    spawnWaypoint(x, z, colorHex = 0x4ade80) {
        const w = this.waypoints.find(item => !item.active) || this.waypoints[0];
        w.active = true;
        w.life = w.maxLife;
        w.mesh.visible = true;
        w.mesh.material.color.setHex(colorHex);
        const y = Math.max(WATER_LEVEL, getWalkableHeight(x, z)) + 0.16;
        w.mesh.position.set(x, y, z);
        w.mesh.scale.setScalar(1.3);
    }

    spawnProjectile(kind, fromX, fromY, fromZ, toX, toY, toZ, onHit) {
        const p = this.projectiles.find(item => item.kind === kind && !item.active);
        if (!p) { if (onHit) onHit(); return; }
        p.active = true;
        p.mesh.visible = true;
        p.start.set(fromX, fromY, fromZ);
        p.end.set(toX, toY, toZ);
        const dist = p.start.distanceTo(p.end);
        p.t = 0;
        p.duration =
            kind === 'boulder' ? Math.max(0.75, dist / 15) :
            kind === 'cannonball' ? Math.max(0.32, dist / 26) :
            kind === 'bullet' ? Math.max(0.12, dist / 52) :
            Math.max(0.22, dist / 28);
        p.arc =
            kind === 'boulder' ? Math.max(5, dist * 0.42) :
            kind === 'cannonball' ? Math.max(1.5, dist * 0.14) :
            kind === 'bullet' ? 0.15 :
            Math.max(1.2, dist * 0.16);
        p.onHit = onHit;
        p.mesh.position.copy(p.start);
        if (kind === 'cannonball' || kind === 'bullet') {
            this.spawnParticle(fromX, fromY, fromZ, 0xf97316, kind === 'bullet' ? 3 : 6, 0.9, 1.4, kind === 'bullet' ? 0.6 : 1.1, 0.3);
            this.spawnParticle(fromX, fromY, fromZ, 0xe5e7eb, kind === 'bullet' ? 4 : 6, 1.1, 1.8, kind === 'bullet' ? 0.75 : 1.2, 0.5);
        }
    }

    update(dt) {
        for (let i = 0; i < this.particles.length; i++) {
            const p = this.particles[i];
            if (!p.active) continue;
            p.life -= dt;
            if (p.life <= 0) { p.active = false; p.mesh.visible = false; continue; }
            p.vy -= p.gravity * dt;
            p.mesh.position.x += p.vx * dt;
            p.mesh.position.y += p.vy * dt;
            p.mesh.position.z += p.vz * dt;
            p.mesh.rotation.x += 4 * dt;
            p.mesh.rotation.y += 3 * dt;
            const alpha = Math.max(0, p.life / p.maxLife);
            p.mesh.material.opacity = alpha;
            p.mesh.scale.setScalar(p.scale * (0.4 + alpha * 0.6));
        }

        for (let i = 0; i < this.projectiles.length; i++) {
            const pr = this.projectiles[i];
            if (!pr.active) continue;
            pr.t += dt / pr.duration;
            if (pr.t >= 1) {
                pr.active = false;
                pr.mesh.visible = false;
                this.spawnImpactDust(pr.end.x, pr.end.y, pr.end.z, pr.kind !== 'arrow');
                if (pr.onHit) pr.onHit();
                continue;
            }
            const t = pr.t;
            const x = THREE.MathUtils.lerp(pr.start.x, pr.end.x, t);
            const z = THREE.MathUtils.lerp(pr.start.z, pr.end.z, t);
            const y = THREE.MathUtils.lerp(pr.start.y, pr.end.y, t) + Math.sin(t * Math.PI) * pr.arc;

            const prevPos = pr.mesh.position.clone();
            pr.mesh.position.set(x, y, z);
            if (pr.kind === 'arrow') {
                const nt = Math.min(1, t + 0.05);
                pr.mesh.lookAt(
                    THREE.MathUtils.lerp(pr.start.x, pr.end.x, nt),
                    THREE.MathUtils.lerp(pr.start.y, pr.end.y, nt) + Math.sin(nt * Math.PI) * pr.arc,
                    THREE.MathUtils.lerp(pr.start.z, pr.end.z, nt)
                );
                if (Math.random() < 0.35) this.spawnParticle(prevPos.x, prevPos.y, prevPos.z, 0xfef08a, 1, 0.15, 0.1, 0.3, 0.2);
            } else {
                pr.mesh.rotation.x += 5 * dt;
                if (Math.random() < 0.55) this.spawnParticle(x, y, z, pr.kind === 'cannonball' ? 0xfb923c : 0x9ca3af, 1, 0.3, 0.4, 0.7, 0.32);
            }
        }

        for (let i = 0; i < this.waypoints.length; i++) {
            const w = this.waypoints[i];
            if (!w.active) continue;
            w.life -= dt;
            if (w.life <= 0) { w.active = false; w.mesh.visible = false; continue; }
            const ratio = w.life / w.maxLife;
            w.mesh.material.opacity = ratio;
            w.mesh.scale.setScalar(0.35 + ratio * 1.15);
        }

        for (let i = 0; i < this.slashes.length; i++) {
            const s = this.slashes[i];
            if (!s.active) continue;
            s.life -= dt;
            if (s.life <= 0) { s.active = false; s.mesh.visible = false; continue; }
            const ratio = s.life / s.maxLife;
            s.mesh.rotation.z += s.spin * dt;
            s.mesh.material.opacity = ratio * 0.92;
            s.mesh.scale.setScalar(0.85 + (1 - ratio) * 0.65);
        }

        for (let i = 0; i < this.floatingTexts.length; i++) {
            const ft = this.floatingTexts[i];
            if (!ft.active) continue;
            ft.life -= dt;
            if (ft.life <= 0) { ft.active = false; ft.sprite.visible = false; continue; }
            ft.sprite.position.y += dt * 1.6;
            ft.sprite.material.opacity = Math.min(1, (ft.life / ft.maxLife) * 1.5);
        }
    }
}
