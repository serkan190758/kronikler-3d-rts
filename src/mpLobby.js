// ============================================================================
// mpLobby.js — 2–8 Oyunculu Online Çok Oyunculu Oda & Ultra Harita Lobi Yöneticisi
// ============================================================================

import { CIVILIZATIONS, getFactionInfo } from './config.js';
import { getAllMaps } from './maps.js';
import { MultiplayerSession } from './net.js';
import { DEFAULT_WS_SERVER_URL, normalizeWsServerUrl } from './mpConfig.js';

export function initMultiplayerLobby({ getSelectedCiv, getSelectedMapId, launchOnlineMatch }) {
    const modal = document.getElementById('mp-modal');
    if (!modal) return null;

    const statusEl = document.getElementById('mp-status');
    const connectView = document.getElementById('mp-connect-view');
    const roomView = document.getElementById('mp-room-view');
    const nameInput = document.getElementById('mp-player-name');
    const transportSel = document.getElementById('mp-transport-select');
    const wsBox = document.getElementById('mp-ws-box');
    const wsUrlInput = document.getElementById('mp-ws-url');
    const publicRoomsEl = document.getElementById('mp-public-rooms');
    const createPlayersSel = document.getElementById('mp-create-players');
    const createSizeSel = document.getElementById('mp-create-size');
    const joinCodeInput = document.getElementById('mp-join-code');

    const codeDisplay = document.getElementById('mp-room-code-display');
    const countBadge = document.getElementById('mp-room-count-badge');
    const slotsList = document.getElementById('mp-slots-list');
    const chatLog = document.getElementById('mp-lobby-chat-log');
    const chatInput = document.getElementById('mp-lobby-chat-input');
    const readyBtn = document.getElementById('btn-mp-ready');
    const startBtn = document.getElementById('btn-mp-start');
    const fillAiBtn = document.getElementById('btn-mp-fill-ai');
    const hintEl = document.getElementById('mp-room-hint');

    const selMaxPlayers = document.getElementById('mp-room-maxplayers');
    const selMap = document.getElementById('mp-room-map');
    const selSize = document.getElementById('mp-room-size');
    const selTown = document.getElementById('mp-room-town');
    const selTreaty = document.getElementById('mp-room-treaty');
    const selPop = document.getElementById('mp-room-pop');

    // Kayıtlı oyuncu adı & kalıcı bulut sunucu URL'si (mpConfig.js + localStorage)
    let initialWs = DEFAULT_WS_SERVER_URL ? normalizeWsServerUrl(DEFAULT_WS_SERVER_URL) : '';
    try {
        const savedName = localStorage.getItem('kronikler_mp_name');
        if (savedName && nameInput) nameInput.value = savedName;
        const savedWs = localStorage.getItem('kronikler_mp_ws');
        if (!initialWs && savedWs) initialWs = normalizeWsServerUrl(savedWs);
    } catch (_) {}
    if (initialWs && wsUrlInput) {
        wsUrlInput.value = initialWs;
        if (transportSel) transportSel.value = 'ws';
        if (wsBox) wsBox.style.display = 'flex';
    }

    // Harita listesini doldur (58+ harita)
    function populateMapSelect() {
        if (!selMap) return;
        const allMaps = getAllMaps();
        selMap.innerHTML = allMaps
            .map(m => `<option value="${m.id}">${m.index}. ${m.icon} ${m.name}</option>`)
            .join('');
    }
    populateMapSelect();

    const session = new MultiplayerSession();

    function setStatus(msg, kind = 'info') {
        if (!statusEl) return;
        statusEl.textContent = msg;
        statusEl.style.color = kind === 'danger' ? '#fecaca' : kind === 'success' ? '#bbf7d0' : kind === 'warn' ? '#fde68a' : '#93c5fd';
        statusEl.style.borderColor = kind === 'danger' ? '#ef4444' : kind === 'success' ? '#22c55e' : 'var(--border-soft)';
    }

    function appendChat(sender, text, colorHex = '#fde68a') {
        if (!chatLog) return;
        const row = document.createElement('div');
        row.style.marginBottom = '3px';
        const b = document.createElement('b');
        b.style.color = colorHex;
        b.textContent = `${sender}: `;
        const s = document.createElement('span');
        s.textContent = text;
        row.appendChild(b);
        row.appendChild(s);
        chatLog.appendChild(row);
        chatLog.scrollTop = chatLog.scrollHeight;
    }

    function showRoomView(inRoom) {
        if (connectView) connectView.style.display = inRoom ? 'none' : 'flex';
        if (roomView) roomView.style.display = inRoom ? 'flex' : 'none';
    }

    function renderRoomState(state) {
        if (!state) return;
        showRoomView(true);
        const isHost = session.role === 'host';
        if (codeDisplay) codeDisplay.textContent = `KRN-${state.roomCode}`;
        const humans = state.slots.filter(s => s.type === 'human').length;
        const ais = state.slots.filter(s => s.type === 'ai').length;
        if (countBadge) countBadge.textContent = `${humans} İnsan • ${ais} AI / ${state.maxPlayers} Slot`;

        if (selMaxPlayers) { selMaxPlayers.value = String(state.maxPlayers); selMaxPlayers.disabled = !isHost; }
        if (selMap) { selMap.value = state.mapId; selMap.disabled = !isHost; }
        if (selSize) { selSize.value = state.mapSize; selSize.disabled = !isHost; }
        if (selTown) { selTown.value = state.townMode; selTown.disabled = !isHost; }
        if (selTreaty) { selTreaty.value = String(state.treatyMinutes); selTreaty.disabled = !isHost; }
        if (selPop) { selPop.value = String(state.maxPop); selPop.disabled = !isHost; }
        if (fillAiBtn) fillAiBtn.style.display = isHost ? 'inline-block' : 'none';
        if (startBtn) startBtn.style.display = isHost ? 'inline-block' : 'none';
        if (readyBtn) readyBtn.style.display = isHost ? 'none' : 'inline-block';

        const mySlot = state.slots.find(s => s.faction === session.localFaction);
        if (readyBtn && mySlot) {
            readyBtn.textContent = mySlot.ready ? '✅ Hazırım (İptal Et)' : '⏳ Hazır İşaretle';
            readyBtn.classList.toggle('active-mode', !!mySlot.ready);
        }
        if (hintEl) {
            hintEl.textContent = isHost
                ? `Oda kodu KRN-${state.roomCode} — 2–8 oyuncu bağlanabilir. Hazır olduğunda savaşı başlat!`
                : `Kurucunun (${state.slots[0]?.name || 'Kurucu'}) maçı başlatması bekleniyor...`;
        }

        if (!slotsList) return;
        slotsList.innerHTML = '';
        const civOpts = Object.values(CIVILIZATIONS).map(c => `<option value="${c.id}">${c.flag} ${c.shortName}</option>`).join('');
        const teamOpts = [
            '<option value="0">⚔️ Tek (FFA)</option>',
            '<option value="1">🔵 Takım 1</option>',
            '<option value="2">🔴 Takım 2</option>',
            '<option value="3">🟢 Takım 3</option>',
            '<option value="4">🟡 Takım 4</option>'
        ].join('');

        state.slots.forEach((slot, idx) => {
            const fi = getFactionInfo(slot.faction);
            const isMe = slot.faction === session.localFaction;
            const canEditCivTeam = isMe || (isHost && slot.type !== 'human');

            const row = document.createElement('div');
            row.className = `mp-slot-row ${isMe ? 'is-me' : ''}`;

            const badge = document.createElement('div');
            badge.style.cssText = 'text-align:center;font-size:17px;';
            badge.textContent = fi.emoji;
            row.appendChild(badge);

            const nameCell = document.createElement('div');
            nameCell.style.cssText = 'font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
            const roleTag = idx === 0 ? ' 👑' : slot.type === 'ai' ? ' 🤖' : slot.type === 'open' ? ' 🔓' : '';
            nameCell.textContent = `${slot.name}${roleTag}${isMe ? ' (Sen)' : ''}`;
            nameCell.style.color = slot.type === 'open' ? '#94a3b8' : '#fef3c7';
            row.appendChild(nameCell);

            const civSel = document.createElement('select');
            civSel.className = 'mp-select';
            civSel.style.cssText = 'padding:4px 6px;font-size:11.5px;';
            civSel.innerHTML = civOpts;
            civSel.value = slot.civId;
            civSel.disabled = !canEditCivTeam || slot.type === 'open';
            civSel.addEventListener('change', () => {
                if (isMe) session.updateMySlot({ civId: civSel.value });
                else if (isHost) session.hostUpdateSlot(idx, { civId: civSel.value });
            });
            row.appendChild(civSel);

            const teamSel = document.createElement('select');
            teamSel.className = 'mp-select';
            teamSel.style.cssText = 'padding:4px 5px;font-size:11px;';
            teamSel.innerHTML = teamOpts;
            teamSel.value = String(slot.team || 0);
            teamSel.disabled = !canEditCivTeam || slot.type === 'open';
            teamSel.addEventListener('change', () => {
                const tVal = Number(teamSel.value) || 0;
                if (isMe) session.updateMySlot({ team: tVal });
                else if (isHost) session.hostUpdateSlot(idx, { team: tVal });
            });
            row.appendChild(teamSel);

            const statusCell = document.createElement('div');
            statusCell.style.cssText = 'text-align:center;font-size:11px;font-weight:700;';
            if (slot.type === 'human') {
                statusCell.textContent = slot.ready ? '✅ Hazır' : '⏳ Bekliyor';
                statusCell.style.color = slot.ready ? '#4ade80' : '#fde68a';
            } else if (slot.type === 'ai') {
                statusCell.textContent = '🤖 Yapay Zeka';
                statusCell.style.color = '#93c5fd';
            } else {
                statusCell.textContent = 'Boş Slot';
                statusCell.style.color = '#64748b';
            }
            row.appendChild(statusCell);

            const actCell = document.createElement('div');
            actCell.style.cssText = 'display:flex;justify-content:flex-end;gap:4px;';
            if (isHost && idx > 0) {
                if (slot.type === 'human') {
                    const kickBtn = document.createElement('button');
                    kickBtn.type = 'button';
                    kickBtn.className = 'mini-btn';
                    kickBtn.style.cssText = 'padding:3px 7px;font-size:11px;border-color:#ef4444;color:#fecaca;';
                    kickBtn.textContent = 'At';
                    kickBtn.addEventListener('click', () => session.kickPeer(slot.peerId));
                    actCell.appendChild(kickBtn);
                } else {
                    const togBtn = document.createElement('button');
                    togBtn.type = 'button';
                    togBtn.className = 'mini-btn';
                    togBtn.style.cssText = 'padding:3px 7px;font-size:11px;';
                    togBtn.textContent = slot.type === 'ai' ? '🔓 Aç' : '🤖 AI';
                    togBtn.addEventListener('click', () => {
                        session.hostUpdateSlot(idx, { type: slot.type === 'ai' ? 'open' : 'ai' });
                    });
                    actCell.appendChild(togBtn);
                }
            }
            row.appendChild(actCell);
            slotsList.appendChild(row);
        });
    }

    session.onStatus = setStatus;
    session.onRoomState = renderRoomState;
    session.onLobbyChat = appendChat;
    session.onClosed = (reason) => {
        showRoomView(false);
        setStatus(reason || 'Odadan ayrıldın.', 'warn');
    };
    session.onMatchStart = (payload) => {
        const settings = {
            ...payload.settings,
            slots: payload.slots,
            localFaction: session.localFaction,
            netSession: session
        };
        const mySlot = payload.slots.find(s => s.faction === session.localFaction) || payload.slots[0];
        const enemySlot = payload.slots.find(s => s.faction !== session.localFaction) || payload.slots[1] || mySlot;
        launchOnlineMatch(mySlot.civId, enemySlot.civId, settings);
    };

    const refreshPublicRooms = async () => {
        const rawWs = wsUrlInput?.value.trim() || DEFAULT_WS_SERVER_URL || '';
        const wsUrl = normalizeWsServerUrl(rawWs);
        if (wsUrl && wsUrlInput) wsUrlInput.value = wsUrl;
        const t0 = performance.now();
        try {
            const list = await session.fetchPublicRooms(wsUrl);
            const pingMs = Math.max(1, Math.round(performance.now() - t0));
            setStatus(`✅ Kalıcı sunucu aktif (${pingMs} ms) • ${list.length} açık oda bulundu.`, 'success');
            if (!publicRoomsEl) return;
            if (list.length === 0) {
                publicRoomsEl.innerHTML = '<div style="font-size:11.5px;color:#94a3b8;">Şu an açık sunucu odası yok — yeni oda kurabilirsin!</div>';
                return;
            }
            publicRoomsEl.innerHTML = '';
            for (const r of list) {
                const row = document.createElement('button');
                row.type = 'button';
                row.className = 'mini-btn';
                row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left;';
                row.innerHTML = `<span><b>KRN-${r.roomCode}</b> • ${r.hostName} (${r.mapSize})</span><span>${r.players}/${r.maxPlayers} ${r.started ? '⚔️' : '🟢'}</span>`;
                row.addEventListener('click', () => {
                    if (joinCodeInput) joinCodeInput.value = `KRN-${r.roomCode}`;
                    document.getElementById('btn-mp-join')?.click();
                });
                publicRoomsEl.appendChild(row);
            }
        } catch (err) {
            setStatus(`⚠️ ${err.message}`, 'danger');
        }
    };

    const openModal = () => {
        populateMapSelect();
        modal.style.display = 'flex';
        showRoomView(!!session.roomState);
        if (session.roomState) {
            renderRoomState(session.roomState);
        } else if (transportSel?.value === 'ws' && (wsUrlInput?.value.trim() || DEFAULT_WS_SERVER_URL)) {
            refreshPublicRooms();
        }
    };
    const closeModal = () => {
        modal.style.display = 'none';
    };

    document.getElementById('btn-open-mp')?.addEventListener('click', openModal);
    document.getElementById('btn-open-mp-top')?.addEventListener('click', openModal);
    document.getElementById('btn-mp-close')?.addEventListener('click', closeModal);

    transportSel?.addEventListener('change', () => {
        if (wsBox) wsBox.style.display = transportSel.value === 'ws' ? 'flex' : 'none';
    });

    document.getElementById('btn-mp-list-rooms')?.addEventListener('click', refreshPublicRooms);

    document.getElementById('btn-mp-create')?.addEventListener('click', async () => {
        const playerName = nameInput?.value.trim() || 'Kurucu';
        const transport = transportSel?.value || 'webrtc';
        const wsUrl = wsUrlInput?.value.trim() || '';
        try {
            localStorage.setItem('kronikler_mp_name', playerName);
            if (wsUrl) localStorage.setItem('kronikler_mp_ws', wsUrl);
        } catch (_) {}
        if (chatLog) chatLog.innerHTML = '';
        try {
            await session.createRoom({
                transport,
                wsUrl,
                playerName,
                civId: getSelectedCiv(),
                settings: {
                    maxPlayers: Number(createPlayersSel?.value || 8),
                    mapId: getSelectedMapId(),
                    mapSize: createSizeSel?.value || 'ultra',
                    maxPop: 200,
                    townMode: 'town',
                    resourceMode: 'standard',
                    difficulty: 'normal',
                    treatyMinutes: 5
                }
            });
            appendChat('🌐 Sistem', `Oda kuruldu! Kod: KRN-${session.roomCode} — 2–8 oyuncu katılabilir.`, '#4ade80');
        } catch (err) {
            setStatus(`⚠️ ${err.message}`, 'danger');
        }
    });

    document.getElementById('btn-mp-join')?.addEventListener('click', async () => {
        const playerName = nameInput?.value.trim() || 'Oyuncu';
        const transport = transportSel?.value || 'webrtc';
        const wsUrl = wsUrlInput?.value.trim() || '';
        const roomCode = joinCodeInput?.value.trim() || '';
        try {
            localStorage.setItem('kronikler_mp_name', playerName);
            if (wsUrl) localStorage.setItem('kronikler_mp_ws', wsUrl);
        } catch (_) {}
        if (chatLog) chatLog.innerHTML = '';
        try {
            await session.joinRoom({
                transport,
                wsUrl,
                roomCode,
                playerName,
                civId: getSelectedCiv()
            });
        } catch (err) {
            setStatus(`⚠️ ${err.message}`, 'danger');
        }
    });

    document.getElementById('btn-mp-copy-code')?.addEventListener('click', async () => {
        const txt = `KRN-${session.roomCode}`;
        try {
            if (navigator.clipboard) await navigator.clipboard.writeText(txt);
            setStatus(`📋 Oda kodu kopyalandı: ${txt}`, 'success');
        } catch (_) {
            setStatus(`Oda kodu: ${txt}`, 'info');
        }
    });

    document.getElementById('btn-mp-leave')?.addEventListener('click', () => {
        session.close(true);
    });

    selMaxPlayers?.addEventListener('change', () => session.hostUpdateSettings({ maxPlayers: Number(selMaxPlayers.value) }));
    selMap?.addEventListener('change', () => session.hostUpdateSettings({ mapId: selMap.value }));
    selSize?.addEventListener('change', () => session.hostUpdateSettings({ mapSize: selSize.value }));
    selTown?.addEventListener('change', () => session.hostUpdateSettings({ townMode: selTown.value }));
    selTreaty?.addEventListener('change', () => session.hostUpdateSettings({ treatyMinutes: Number(selTreaty.value) }));
    selPop?.addEventListener('change', () => session.hostUpdateSettings({ maxPop: Number(selPop.value) }));

    fillAiBtn?.addEventListener('click', () => {
        if (session.role !== 'host' || !session.roomState) return;
        session.roomState.slots.forEach((s, idx) => {
            if (idx > 0 && s.type === 'open') session.hostUpdateSlot(idx, { type: 'ai' });
        });
    });

    readyBtn?.addEventListener('click', () => {
        const mySlot = session.roomState?.slots?.find(s => s.faction === session.localFaction);
        session.updateMySlot({ ready: !(mySlot?.ready) });
    });

    startBtn?.addEventListener('click', () => {
        session.hostStartMatch();
    });

    const sendChat = () => {
        const txt = chatInput?.value.trim() || '';
        if (!txt) return;
        chatInput.value = '';
        session.sendLobbyChat(txt);
    };
    document.getElementById('btn-mp-lobby-chat-send')?.addEventListener('click', sendChat);
    chatInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); sendChat(); }
    });

    return { openModal, closeModal, session };
}
