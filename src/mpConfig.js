// ============================================================================
// mpConfig.js — Kalıcı Online Çok Oyunculu Sunucu Yapılandırması
// Render.com / Railway / Fly.io adresinizi buraya yazabilir veya tek komutla:
//   bash scripts/set_mp_server_and_build_apk.sh https://SUNUCU_ADRESINIZ.onrender.com
// komutuyla güncelleyip APK'ya gömebilirsiniz.
// ============================================================================

export const DEFAULT_WS_SERVER_URL = 'wss://kronikler-rts-mp.onrender.com/ws';

export const WEBRTC_ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:global.stun.twilio.com:3478' }
];

// Kullanıcı "https://kronikler-rts-mp.onrender.com", "kronikler.onrender.com"
// veya "ws://192.168.1.10:8080" yazsa bile otomatik doğru ws(s)://.../ws biçimine çevirir!
export function normalizeWsServerUrl(raw) {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (/^https:\/\//i.test(s)) s = 'wss://' + s.slice(8);
    else if (/^http:\/\//i.test(s)) s = 'ws://' + s.slice(7);
    else if (!/^wss?:\/\//i.test(s)) {
        const isLocal = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(s);
        s = (isLocal ? 'ws://' : 'wss://') + s;
    }
    s = s.replace(/\/+$/, '');
    if (!/\/ws$/i.test(s)) s += '/ws';
    return s;
}

export function wsUrlToHealthUrl(wsUrl) {
    const norm = normalizeWsServerUrl(wsUrl);
    if (!norm) return '';
    return norm
        .replace(/^wss:\/\//i, 'https://')
        .replace(/^ws:\/\//i, 'http://')
        .replace(/\/ws$/i, '/health');
}
