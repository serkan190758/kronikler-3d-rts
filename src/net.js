// ============================================================================
// net.js — Kronikler 3D RTS Online Çok Oyunculu Ağ Katmanı (2–8 Oyuncu)
// Çift Taşıyıcı:
//   1) Anında Sunucusuz Oda (WebRTC DataChannel + PeerJS Sinyal Köprüsü)
//   2) Özel WebSocket Oda Sunucusu (ws:// / wss:// — server/mp-server.mjs)
// ============================================================================

import { CIVILIZATIONS, FACTION_SLOT_IDS, getFactionInfo } from './config.js';
import { DEFAULT_MAP_ID } from './maps.js';
import { DEFAULT_WS_SERVER_URL, WEBRTC_ICE_SERVERS, normalizeWsServerUrl, wsUrlToHealthUrl } from './mpConfig.js';

const PEER_PREFIX = 'kronikler-rts-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode() {
    let s = '';
    for (let i = 0; i < 6; i++) {
        s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    return s;
}

export function normalizeRoomCode(raw) {
    return String(raw || '')
        .toUpperCase()
        .replace(/^KRN[-\s]?/, '')
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 10);
}

export class MultiplayerSession {
    constructor() {
        this.transport = 'webrtc'; // 'webrtc' | 'ws'
        this.role = null;          // 'host' | 'client' | null
        this.roomCode = '';
        this.wsUrl = '';
        this.localPeerId = '';
        this.localFaction = 'p1';
        this.playerName = 'Komutan';
        this.connected = false;
        this.roomState = null;

        // WebRTC (PeerJS) dahili durumu
        this._peer = null;
        this._hostConn = null;        // İstemci -> Kurucu bağlantısı
        this._clientConns = new Map();// Kurucu -> peerId => DataConnection

        // WebSocket dahili durumu
        this._ws = null;
        this._wsPingTimer = null;

        // Olay geri çağrıları (Lobi & Oyun Motoru)
        this.onStatus = null;           // (msg, kind) => void
        this.onRoomState = null;        // (state) => void
        this.onRoomList = null;         // (rooms[]) => void
        this.onLobbyChat = null;        // (sender, text, colorHex) => void
        this.onMatchStart = null;       // (payload) => void
        this.onGameCommand = null;      // (faction, cmd) => void
        this.onGameSnapshot = null;     // (snap) => void
        this.onGameChat = null;         // (sender, text, colorHex) => void
        this.onPeerDisconnected = null; // (slotInfo) => void
        this.onClosed = null;           // (reason) => void
    }

    _emitStatus(msg, kind = 'info') {
        if (this.onStatus) this.onStatus(msg, kind);
    }

    _makeInitialRoomState(roomCode, hostName, hostCiv, opts = {}) {
        const maxPlayers = Math.max(2, Math.min(8, Number(opts.maxPlayers) || 8));
        const civIds = Object.keys(CIVILIZATIONS);
        const slots = [];
        for (let i = 0; i < maxPlayers; i++) {
            const fid = FACTION_SLOT_IDS[i];
            const fi = getFactionInfo(fid);
            if (i === 0) {
                slots.push({
                    faction: fid,
                    name: hostName || 'Kurucu',
                    civId: CIVILIZATIONS[hostCiv] ? hostCiv : 'ottomans',
                    type: 'human',
                    team: 0,
                    ready: true,
                    peerId: this.localPeerId || 'host'
                });
            } else {
                const cId = civIds[i % civIds.length];
                slots.push({
                    faction: fid,
                    name: `Açık Slot ${i + 1}`,
                    civId: cId,
                    type: i === 1 ? 'open' : 'open',
                    team: 0,
                    ready: false,
                    peerId: null
                });
            }
        }
        return {
            roomCode,
            maxPlayers,
            mapId: opts.mapId || DEFAULT_MAP_ID,
            mapSize: opts.mapSize || 'ultra',
            maxPop: Number(opts.maxPop) || 200,
            townMode: opts.townMode || 'town',
            resourceMode: opts.resourceMode || 'standard',
            difficulty: opts.difficulty || 'normal',
            treatyMinutes: opts.treatyMinutes !== undefined ? Number(opts.treatyMinutes) : 5,
            started: false,
            slots
        };
    }

    // ------------------------------------------------------------------------
    // ODA KURMA (HOST) — WebRTC veya WebSocket
    // ------------------------------------------------------------------------
    async createRoom({ transport = 'webrtc', wsUrl = '', playerName = 'Kurucu', civId = 'ottomans', settings = {} }) {
        this.close(false);
        this.transport = transport;
        this.role = 'host';
        this.playerName = String(playerName || 'Kurucu').trim().slice(0, 20) || 'Kurucu';
        this.roomCode = generateRoomCode();
        this.localFaction = 'p1';
        this.wsUrl = wsUrl;

        if (transport === 'ws') {
            return this._createRoomWS(wsUrl, civId, settings);
        }
        return this._createRoomWebRTC(civId, settings);
    }

    _createRoomWebRTC(civId, settings) {
        return new Promise((resolve, reject) => {
            if (typeof window === 'undefined' || !window.Peer) {
                const err = new Error('PeerJS WebRTC kütüphanesi yüklenemedi.');
                this._emitStatus(err.message, 'danger');
                return reject(err);
            }
            this._emitStatus(`🌐 Online oda oluşturuluyor (KRN-${this.roomCode})...`, 'info');
            const peerId = `${PEER_PREFIX}${this.roomCode}`;
            const peer = new window.Peer(peerId, {
                debug: 0,
                config: { iceServers: WEBRTC_ICE_SERVERS }
            });
            this._peer = peer;
            let settled = false;

            const timeout = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    this.close(false);
                    reject(new Error('Sinyal sunucusuna bağlanılamadı (zaman aşımı). İnternet bağlantısını veya Özel Sunucu modunu deneyin.'));
                }
            }, 14000);

            peer.on('open', (id) => {
                clearTimeout(timeout);
                this.localPeerId = id;
                this.connected = true;
                this.roomState = this._makeInitialRoomState(this.roomCode, this.playerName, civId, settings);
                this._emitStatus(`✅ Oda hazır! Oda Kodu: KRN-${this.roomCode} (2–8 oyuncu katılabilir)`, 'success');
                if (this.onRoomState) this.onRoomState(this.roomState);
                if (!settled) { settled = true; resolve(this.roomState); }
            });

            peer.on('connection', (conn) => {
                this._handleIncomingWebRTCClient(conn);
            });

            peer.on('error', (err) => {
                clearTimeout(timeout);
                const msg = err?.type === 'unavailable-id'
                    ? 'Oda kodu çakıştı, tekrar deneyin.'
                    : `Ağ hatası: ${err?.message || err?.type || err}`;
                this._emitStatus(msg, 'danger');
                if (!settled) { settled = true; reject(new Error(msg)); }
            });
        });
    }

    _handleIncomingWebRTCClient(conn) {
        conn.on('open', () => {
            this._clientConns.set(conn.peer, conn);
        });
        conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            this._onHostReceiveMessage(conn.peer, msg, (payload) => {
                try { conn.send(payload); } catch (_) {}
            });
        });
        conn.on('close', () => {
            this._clientConns.delete(conn.peer);
            this._handleHostPeerLeft(conn.peer);
        });
        conn.on('error', () => {
            this._clientConns.delete(conn.peer);
            this._handleHostPeerLeft(conn.peer);
        });
    }

    // ------------------------------------------------------------------------
    // ODAYA KATILMA (CLIENT) — WebRTC veya WebSocket
    // ------------------------------------------------------------------------
    async joinRoom({ transport = 'webrtc', wsUrl = '', roomCode = '', playerName = 'Oyuncu', civId = 'persians' }) {
        this.close(false);
        const code = normalizeRoomCode(roomCode);
        if (!code || code.length < 4) {
            throw new Error('Geçerli bir oda kodu girin (örn. KRN-4829AB).');
        }
        this.transport = transport;
        this.role = 'client';
        this.roomCode = code;
        this.playerName = String(playerName || 'Oyuncu').trim().slice(0, 20) || 'Oyuncu';
        this.wsUrl = wsUrl;

        if (transport === 'ws') {
            return this._joinRoomWS(wsUrl, code, civId);
        }
        return this._joinRoomWebRTC(code, civId);
    }

    _joinRoomWebRTC(code, civId) {
        return new Promise((resolve, reject) => {
            if (typeof window === 'undefined' || !window.Peer) {
                return reject(new Error('PeerJS WebRTC kütüphanesi yüklenemedi.'));
            }
            this._emitStatus(`🔗 KRN-${code} odasına bağlanılıyor...`, 'info');
            const peer = new window.Peer(undefined, {
                debug: 0,
                config: { iceServers: WEBRTC_ICE_SERVERS }
            });
            this._peer = peer;
            let settled = false;
            const timeout = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    this.close(false);
                    reject(new Error(`KRN-${code} odasına ulaşılamadı. Oda kodunu kontrol edin.`));
                }
            }, 15000);

            peer.on('open', (myId) => {
                this.localPeerId = myId;
                const conn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });
                this._hostConn = conn;
                conn.on('open', () => {
                    conn.send({
                        t: 'join',
                        name: this.playerName,
                        civId: CIVILIZATIONS[civId] ? civId : 'persians'
                    });
                });
                conn.on('data', (msg) => {
                    if (!msg || typeof msg !== 'object') return;
                    if (msg.t === 'joinOk' && !settled) {
                        clearTimeout(timeout);
                        settled = true;
                        this.connected = true;
                        this.localFaction = msg.faction;
                        this.roomState = msg.state;
                        this._emitStatus(`✅ KRN-${code} odasına katıldın (${getFactionInfo(msg.faction).name})!`, 'success');
                        if (this.onRoomState) this.onRoomState(this.roomState);
                        resolve(this.roomState);
                        return;
                    }
                    if (msg.t === 'joinErr' && !settled) {
                        clearTimeout(timeout);
                        settled = true;
                        this.close(false);
                        reject(new Error(msg.reason || 'Odaya katılınamadı.'));
                        return;
                    }
                    this._onClientReceiveMessage(msg);
                });
                conn.on('close', () => {
                    this._emitStatus('⚠️ Oda kurucusuyla bağlantı kesildi.', 'danger');
                    if (this.onClosed) this.onClosed('Kurucu bağlantısı kesildi.');
                });
                conn.on('error', (err) => {
                    if (!settled) {
                        clearTimeout(timeout);
                        settled = true;
                        reject(new Error(`Bağlantı hatası: ${err?.message || err}`));
                    }
                });
            });

            peer.on('error', (err) => {
                clearTimeout(timeout);
                const msg = err?.type === 'peer-unavailable'
                    ? `KRN-${code} odası bulunamadı!`
                    : `WebRTC hatası: ${err?.message || err?.type || err}`;
                this._emitStatus(msg, 'danger');
                if (!settled) { settled = true; reject(new Error(msg)); }
            });
        });
    }

    // ------------------------------------------------------------------------
    // ÖZEL / KALICI WEBSOCKET SUNUCUSU MODU (server/mp-server.mjs — Render/Docker/LAN)
    // ------------------------------------------------------------------------
    async _wakeCloudServerIfNeeded(wsUrl) {
        if (typeof fetch !== 'function' || !/^wss:\/\//i.test(wsUrl)) return;
        const healthUrl = wsUrlToHealthUrl(wsUrl);
        if (!healthUrl) return;
        let slowNotice = setTimeout(() => {
            this._emitStatus('⏳ Bulut sunucu uyandırılıyor (ücretsiz plan ilk açılışta 15–30 sn sürebilir)...', 'warn');
        }, 1600);
        try {
            const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const abortT = ctrl ? setTimeout(() => ctrl.abort(), 35000) : null;
            await fetch(healthUrl, { mode: 'cors', cache: 'no-store', signal: ctrl?.signal });
            if (abortT) clearTimeout(abortT);
        } catch (_) {
            // Doğrudan WS bağlantısını yine de dene
        } finally {
            clearTimeout(slowNotice);
        }
    }

    async _connectWS(rawUrl) {
        const url = normalizeWsServerUrl(rawUrl || DEFAULT_WS_SERVER_URL) || this._defaultWsUrl();
        this._emitStatus(`🖥️ Sunucuya bağlanılıyor: ${url}`, 'info');
        await this._wakeCloudServerIfNeeded(url);

        return new Promise((resolve, reject) => {
            let ws;
            try {
                ws = new WebSocket(url);
            } catch (e) {
                return reject(new Error(`Geçersiz WebSocket adresi: ${url}`));
            }
            this._ws = ws;
            let done = false;
            const timeoutMs = /^wss:\/\//i.test(url) ? 35000 : 10000;
            const timer = setTimeout(() => {
                if (!done) {
                    done = true;
                    try { ws.close(); } catch (_) {}
                    reject(new Error(`Sunucuya bağlanılamadı (zaman aşımı): ${url}`));
                }
            }, timeoutMs);
            ws.onopen = () => {
                clearTimeout(timer);
                if (this._wsPingTimer) clearInterval(this._wsPingTimer);
                this._wsPingTimer = setInterval(() => {
                    this._sendWS({ t: 'ping' });
                }, 20000);
                if (!done) { done = true; resolve(ws); }
            };
            ws.onerror = () => {
                clearTimeout(timer);
                if (!done) { done = true; reject(new Error(`WebSocket bağlantı hatası: ${url}`)); }
            };
            ws.onclose = () => {
                if (this._wsPingTimer) { clearInterval(this._wsPingTimer); this._wsPingTimer = null; }
                if (this.connected) {
                    this.connected = false;
                    this._emitStatus('⚠️ Sunucu bağlantısı kapandı.', 'danger');
                    if (this.onClosed) this.onClosed('Sunucu bağlantısı kapandı.');
                }
            };
        });
    }

    _defaultWsUrl() {
        if (DEFAULT_WS_SERVER_URL) return normalizeWsServerUrl(DEFAULT_WS_SERVER_URL);
        if (typeof window !== 'undefined' && window.location && /^https?:/.test(window.location.protocol) && window.location.host !== 'kronikler.local') {
            const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            return `${proto}//${window.location.host}/ws`;
        }
        return 'ws://localhost:8080/ws';
    }

    async fetchPublicRooms(wsUrl) {
        const ws = await this._connectWS(wsUrl);
        return new Promise((resolve, reject) => {
            const t = setTimeout(() => { try { ws.close(); } catch (_) {} reject(new Error('Oda listesi zaman aşımı')); }, 6000);
            ws.onmessage = (ev) => {
                try {
                    const msg = JSON.parse(ev.data);
                    if (msg.t === 'roomList') {
                        clearTimeout(t);
                        try { ws.close(); } catch (_) {}
                        if (this.onRoomList) this.onRoomList(msg.rooms || []);
                        resolve(msg.rooms || []);
                    }
                } catch (_) {}
            };
            ws.send(JSON.stringify({ t: 'listRooms' }));
        });
    }

    async _createRoomWS(wsUrl, civId, settings) {
        const ws = await this._connectWS(wsUrl);
        return new Promise((resolve, reject) => {
            let settled = false;
            ws.onmessage = (ev) => {
                let msg;
                try { msg = JSON.parse(ev.data); } catch (_) { return; }
                if (msg.t === 'created' && !settled) {
                    settled = true;
                    this.connected = true;
                    this.localPeerId = msg.peerId;
                    this.roomCode = msg.roomCode;
                    this.roomState = this._makeInitialRoomState(this.roomCode, this.playerName, civId, settings);
                    this._sendWS({ t: 'roomState', state: this.roomState });
                    this._emitStatus(`✅ Sunucu odası kuruldu! Kod: KRN-${this.roomCode}`, 'success');
                    if (this.onRoomState) this.onRoomState(this.roomState);
                    resolve(this.roomState);
                    return;
                }
                if (msg.t === 'error' && !settled) {
                    settled = true;
                    reject(new Error(msg.reason || 'Oda kurulamadı.'));
                    return;
                }
                if (msg.t === 'peerLeft') {
                    this._handleHostPeerLeft(msg.peerId);
                    return;
                }
                if (msg.t === 'relay' && msg.from) {
                    this._onHostReceiveMessage(msg.from, msg.payload, (reply) => {
                        this._sendWS({ t: 'sendTo', to: msg.from, payload: reply });
                    });
                }
            };
            this._sendWS({
                t: 'createRoom',
                roomCode: this.roomCode,
                hostName: this.playerName,
                mapId: settings.mapId || DEFAULT_MAP_ID,
                mapSize: settings.mapSize || 'ultra',
                maxPlayers: Number(settings.maxPlayers) || 8
            });
        });
    }

    async _joinRoomWS(wsUrl, code, civId) {
        const ws = await this._connectWS(wsUrl);
        return new Promise((resolve, reject) => {
            let settled = false;
            ws.onmessage = (ev) => {
                let msg;
                try { msg = JSON.parse(ev.data); } catch (_) { return; }
                if (msg.t === 'joinedWS') {
                    this.localPeerId = msg.peerId;
                    this._sendWS({
                        t: 'toHost',
                        payload: { t: 'join', name: this.playerName, civId: CIVILIZATIONS[civId] ? civId : 'persians' }
                    });
                    return;
                }
                if (msg.t === 'error' && !settled) {
                    settled = true;
                    reject(new Error(msg.reason || 'Odaya katılınamadı.'));
                    return;
                }
                const payload = msg.t === 'relay' ? msg.payload : msg;
                if (payload.t === 'joinOk' && !settled) {
                    settled = true;
                    this.connected = true;
                    this.localFaction = payload.faction;
                    this.roomState = payload.state;
                    this._emitStatus(`✅ KRN-${code} sunucu odasına katıldın!`, 'success');
                    if (this.onRoomState) this.onRoomState(this.roomState);
                    resolve(this.roomState);
                    return;
                }
                if (payload.t === 'joinErr' && !settled) {
                    settled = true;
                    this.close(false);
                    reject(new Error(payload.reason || 'Oda dolu veya oyun başlamış.'));
                    return;
                }
                this._onClientReceiveMessage(payload);
            };
            this._sendWS({ t: 'joinRoom', roomCode: code });
        });
    }

    _sendWS(obj) {
        if (this._ws && this._ws.readyState === 1) {
            try { this._ws.send(JSON.stringify(obj)); } catch (_) {}
        }
    }

    // ------------------------------------------------------------------------
    // KURUCU (HOST) MESAJ İŞLEME & YAYIN
    // ------------------------------------------------------------------------
    _broadcastToClients(payload) {
        if (this.transport === 'ws') {
            this._sendWS({ t: 'broadcast', payload });
            return;
        }
        for (const conn of this._clientConns.values()) {
            try { if (conn.open) conn.send(payload); } catch (_) {}
        }
    }

    _syncRoomState() {
        if (!this.roomState) return;
        if (this.transport === 'ws') {
            this._sendWS({ t: 'roomState', state: this.roomState });
        }
        this._broadcastToClients({ t: 'roomState', state: this.roomState });
        if (this.onRoomState) this.onRoomState(this.roomState);
    }

    _onHostReceiveMessage(fromPeerId, msg, replyFn) {
        if (!this.roomState) return;
        if (msg.t === 'join') {
            if (this.roomState.started) {
                replyFn({ t: 'joinErr', reason: 'Bu odada maç zaten başlamış!' });
                return;
            }
            // Açık slot bul; yoksa AI slotu yerine geçebilir
            let slot = this.roomState.slots.find(s => s.type === 'open');
            if (!slot) slot = this.roomState.slots.find((s, i) => i > 0 && s.type === 'ai');
            if (!slot) {
                replyFn({ t: 'joinErr', reason: `Oda dolu (${this.roomState.maxPlayers}/${this.roomState.maxPlayers})!` });
                return;
            }
            slot.type = 'human';
            slot.peerId = fromPeerId;
            slot.name = String(msg.name || 'Oyuncu').trim().slice(0, 20) || 'Oyuncu';
            slot.civId = CIVILIZATIONS[msg.civId] ? msg.civId : slot.civId;
            slot.ready = false;

            replyFn({ t: 'joinOk', faction: slot.faction, state: this.roomState });
            this._syncRoomState();
            this._broadcastLobbyChat('🌐 Sistem', `${getFactionInfo(slot.faction).emoji} ${slot.name} odaya katıldı!`, '#4ade80');
            return;
        }

        const slot = this.roomState.slots.find(s => s.peerId === fromPeerId);
        if (!slot) return;

        if (msg.t === 'updateMySlot' && !this.roomState.started) {
            if (msg.civId && CIVILIZATIONS[msg.civId]) slot.civId = msg.civId;
            if (msg.team !== undefined) slot.team = Math.max(0, Math.min(4, Number(msg.team) || 0));
            if (msg.ready !== undefined) slot.ready = !!msg.ready;
            if (msg.name) slot.name = String(msg.name).trim().slice(0, 20) || slot.name;
            this._syncRoomState();
        } else if (msg.t === 'lobbyChat') {
            const text = String(msg.text || '').trim().slice(0, 180);
            if (text) {
                const fi = getFactionInfo(slot.faction);
                this._broadcastLobbyChat(`${fi.emoji} ${slot.name}`, text, fi.hex);
            }
        } else if (msg.t === 'cmd') {
            if (this.onGameCommand) this.onGameCommand(slot.faction, msg.cmd);
        } else if (msg.t === 'gameChat') {
            const fi = getFactionInfo(slot.faction);
            const sender = `${fi.emoji} ${slot.name}`;
            const text = String(msg.text || '').trim().slice(0, 180);
            if (text) {
                if (this.onGameChat) this.onGameChat(sender, text, fi.hex);
                this._broadcastToClients({ t: 'gameChat', sender, text, colorHex: fi.hex, from: fromPeerId });
            }
        }
    }

    _handleHostPeerLeft(peerId) {
        if (!this.roomState) return;
        const slot = this.roomState.slots.find(s => s.peerId === peerId);
        if (!slot) return;
        const prevInfo = { ...slot };
        if (this.roomState.started) {
            slot.type = 'ai';
            slot.peerId = null;
            if (this.onPeerDisconnected) this.onPeerDisconnected(prevInfo);
        } else {
            const idx = this.roomState.slots.indexOf(slot);
            slot.type = 'open';
            slot.peerId = null;
            slot.ready = false;
            slot.name = `Açık Slot ${idx + 1}`;
            this._syncRoomState();
            this._broadcastLobbyChat('🌐 Sistem', `${prevInfo.name} odadan ayrıldı.`, '#f59e0b');
        }
    }

    _broadcastLobbyChat(sender, text, colorHex = '#fde68a') {
        if (this.onLobbyChat) this.onLobbyChat(sender, text, colorHex);
        this._broadcastToClients({ t: 'lobbyChat', sender, text, colorHex });
    }

    // ------------------------------------------------------------------------
    // İSTEMCİ (CLIENT) MESAJ İŞLEME
    // ------------------------------------------------------------------------
    _sendToHost(payload) {
        if (this.transport === 'ws') {
            this._sendWS({ t: 'toHost', payload });
        } else if (this._hostConn && this._hostConn.open) {
            try { this._hostConn.send(payload); } catch (_) {}
        }
    }

    _onClientReceiveMessage(msg) {
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'roomState') {
            this.roomState = msg.state;
            if (this.onRoomState) this.onRoomState(this.roomState);
        } else if (msg.t === 'lobbyChat') {
            if (this.onLobbyChat) this.onLobbyChat(msg.sender, msg.text, msg.colorHex);
        } else if (msg.t === 'startMatch') {
            if (this.roomState) this.roomState.started = true;
            if (this.onMatchStart) this.onMatchStart(msg.payload);
        } else if (msg.t === 'snap') {
            if (this.onGameSnapshot) this.onGameSnapshot(msg.snap);
        } else if (msg.t === 'gameChat') {
            if (msg.from !== this.localPeerId && this.onGameChat) {
                this.onGameChat(msg.sender, msg.text, msg.colorHex);
            }
        } else if (msg.t === 'kicked') {
            this._emitStatus('Odadan çıkarıldınız.', 'danger');
            this.close(true);
        }
    }

    // ------------------------------------------------------------------------
    // LOBİ & OYUN İÇİ KAMU API'Sİ
    // ------------------------------------------------------------------------
    hostUpdateSettings(patch) {
        if (this.role !== 'host' || !this.roomState || this.roomState.started) return;
        if (patch.maxPlayers !== undefined) {
            const nextMax = Math.max(2, Math.min(8, Number(patch.maxPlayers) || 2));
            const civIds = Object.keys(CIVILIZATIONS);
            while (this.roomState.slots.length < nextMax) {
                const i = this.roomState.slots.length;
                this.roomState.slots.push({
                    faction: FACTION_SLOT_IDS[i],
                    name: `Açık Slot ${i + 1}`,
                    civId: civIds[i % civIds.length],
                    type: 'open',
                    team: 0,
                    ready: false,
                    peerId: null
                });
            }
            if (this.roomState.slots.length > nextMax) {
                const removed = this.roomState.slots.splice(nextMax);
                for (const r of removed) {
                    if (r.peerId) this.kickPeer(r.peerId);
                }
            }
            this.roomState.maxPlayers = nextMax;
        }
        for (const k of ['mapId', 'mapSize', 'maxPop', 'townMode', 'resourceMode', 'difficulty', 'treatyMinutes']) {
            if (patch[k] !== undefined) this.roomState[k] = patch[k];
        }
        this._syncRoomState();
    }

    hostUpdateSlot(index, patch) {
        if (this.role !== 'host' || !this.roomState || this.roomState.started) return;
        const slot = this.roomState.slots[index];
        if (!slot) return;
        if (patch.type && index > 0 && slot.type !== 'human') {
            slot.type = patch.type; // 'open' | 'ai'
            slot.name = patch.type === 'ai' ? `${getFactionInfo(slot.faction).name} (AI)` : `Açık Slot ${index + 1}`;
            slot.ready = patch.type === 'ai';
        }
        if (patch.civId && CIVILIZATIONS[patch.civId]) slot.civId = patch.civId;
        if (patch.team !== undefined) slot.team = Math.max(0, Math.min(4, Number(patch.team) || 0));
        this._syncRoomState();
    }

    kickPeer(peerId) {
        if (this.role !== 'host' || !peerId) return;
        if (this.transport === 'ws') {
            this._sendWS({ t: 'sendTo', to: peerId, payload: { t: 'kicked' } });
        } else {
            const conn = this._clientConns.get(peerId);
            if (conn) {
                try { conn.send({ t: 'kicked' }); conn.close(); } catch (_) {}
                this._clientConns.delete(peerId);
            }
        }
        this._handleHostPeerLeft(peerId);
    }

    updateMySlot(patch) {
        if (this.role === 'host') {
            this.hostUpdateSlot(0, patch);
            return;
        }
        this._sendToHost({ t: 'updateMySlot', ...patch });
    }

    sendLobbyChat(text) {
        const clean = String(text || '').trim().slice(0, 180);
        if (!clean) return;
        if (this.role === 'host') {
            const fi = getFactionInfo(this.localFaction);
            this._broadcastLobbyChat(`${fi.emoji} ${this.playerName}`, clean, fi.hex);
        } else {
            this._sendToHost({ t: 'lobbyChat', text: clean });
        }
    }

    hostStartMatch() {
        if (this.role !== 'host' || !this.roomState || this.roomState.started) return null;
        // Aktif insan + AI slotlarını derle; en az 2 imparatorluk olmasını sağla
        const activeSlots = this.roomState.slots
            .filter(s => s.type === 'human' || s.type === 'ai')
            .map(s => ({ ...s }));
        if (activeSlots.length < 2) {
            const nextOpen = this.roomState.slots.find(s => s.type === 'open');
            if (nextOpen) {
                activeSlots.push({
                    ...nextOpen,
                    type: 'ai',
                    name: `${getFactionInfo(nextOpen.faction).name} (AI)`
                });
            }
        }
        this.roomState.started = true;
        const payload = {
            slots: activeSlots,
            settings: {
                mapId: this.roomState.mapId,
                mapSize: this.roomState.mapSize,
                maxPop: this.roomState.maxPop,
                townMode: this.roomState.townMode,
                resourceMode: this.roomState.resourceMode,
                difficulty: this.roomState.difficulty,
                treatyMinutes: this.roomState.treatyMinutes,
                playerCount: activeSlots.length
            }
        };
        this._broadcastToClients({ t: 'startMatch', payload });
        if (this.onMatchStart) this.onMatchStart(payload);
        return payload;
    }

    sendCommand(cmd) {
        if (this.role === 'client') {
            this._sendToHost({ t: 'cmd', cmd });
        }
    }

    broadcastSnapshot(snap) {
        if (this.role === 'host') {
            this._broadcastToClients({ t: 'snap', snap });
        }
    }

    sendChat(sender, text, colorHex) {
        if (this.role === 'host') {
            this._broadcastToClients({ t: 'gameChat', sender, text, colorHex, from: this.localPeerId });
        } else if (this.role === 'client') {
            this._sendToHost({ t: 'gameChat', text });
        }
    }

    close(notify = true) {
        this.connected = false;
        this.role = null;
        this.roomState = null;
        for (const c of this._clientConns.values()) { try { c.close(); } catch (_) {} }
        this._clientConns.clear();
        if (this._hostConn) { try { this._hostConn.close(); } catch (_) {} this._hostConn = null; }
        if (this._peer) { try { this._peer.destroy(); } catch (_) {} this._peer = null; }
        if (this._wsPingTimer) { clearInterval(this._wsPingTimer); this._wsPingTimer = null; }
        if (this._ws) { try { this._ws.close(); } catch (_) {} this._ws = null; }
        if (notify && this.onClosed) this.onClosed('Oda kapatıldı.');
    }
}
