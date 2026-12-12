/**
 * ============================================================================
 * SHARED CLIENT ENGINE - WMS & INVENTORY GITHUB PAGES FRONTEND
 * PT KARYA NAPTHA BELIDE
 * ============================================================================
 */

// WAJIB DIISI: URL Web App Deployment Google Apps Script (/exec)
const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbyzxGZ1pixTDt3pc5Av6FjSIdnTG8sEolEAEs-mtsX48htAqNeedY_7nhidanfgCSKm/exec';

const STORAGE_KEYS = Object.freeze({
  SESSION_TOKEN: 'knb_wms_session_token'
});

const PAGE_MAP = Object.freeze({
  portal: 'index.html',
  mor: 'mor.html',
  pb: 'pb.html',
  bm: 'bm.html',
  batal_sisa: 'batal-sisa.html',
  stok: 'stok.html',
  retur: 'retur.html',
  file: 'file.html',
  print: 'print.html',
  wasign: 'wasign.html'
});

window.APP_STATE = {
  user: null,
  sessionToken: ''
};

window.escapeHtml = function (str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

window.getQueryParam = function (name) {
  const params = new URLSearchParams(window.location.search);
  return params.get(name) || '';
};

window.getSessionToken = function () {
  if (window.APP_STATE.sessionToken) return window.APP_STATE.sessionToken;
  try {
    return localStorage.getItem(STORAGE_KEYS.SESSION_TOKEN) || '';
  } catch (e) {
    return '';
  }
};

window.saveSessionToken = function (token) {
  window.APP_STATE.sessionToken = String(token || '').trim();
  try {
    if (window.APP_STATE.sessionToken) {
      localStorage.setItem(STORAGE_KEYS.SESSION_TOKEN, window.APP_STATE.sessionToken);
    } else {
      localStorage.removeItem(STORAGE_KEYS.SESSION_TOKEN);
    }
  } catch (e) {}
};

window.clearSessionToken = function () {
  window.APP_STATE.sessionToken = '';
  window.APP_STATE.user = null;
  try {
    localStorage.removeItem(STORAGE_KEYS.SESSION_TOKEN);
  } catch (e) {}
};

window.captureTokenFromUrl = function (preserveParams = []) {
  const params = new URLSearchParams(window.location.search);
  const urlToken = params.get('token');
  if (urlToken) {
    window.saveSessionToken(urlToken);
    const nextParams = new URLSearchParams();
    preserveParams.forEach((p) => {
      const val = params.get(p);
      if (val) nextParams.set(p, val);
    });
    const qs = nextParams.toString();
    const cleanUrl = window.location.pathname + (qs ? '?' + qs : '');
    try {
      window.history.replaceState({}, document.title, cleanUrl);
    } catch (e) {}
  }
  return window.getSessionToken();
};

/**
 * HTTP Client ke Backend Google Apps Script (text/plain agar bebas CORS preflight)
 */
window.apiCall = async function (apiAction, payload = {}, options = {}) {
  if (!GAS_API_URL || GAS_API_URL.includes('GANTI_DENGAN_DEPLOYMENT_ID_ANDA')) {
    throw new Error('GAS_API_URL di shared.js belum diisi dengan URL deployment Web App GAS (/exec).');
  }

  const tokenToUse = options.token !== undefined ? options.token : window.getSessionToken();

  let response;
  try {
    response = await fetch(GAS_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      redirect: 'follow',
      body: JSON.stringify({
        apiAction: apiAction,
        sessionToken: tokenToUse,
        payload: payload
      })
    });
  } catch (networkErr) {
    throw new Error('Gagal terhubung ke server backend. Periksa koneksi internet Anda.');
  }

  const rawText = await response.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch (parseErr) {
    throw new Error('Respons server tidak valid. Pastikan Web App GAS sudah di-deploy dengan akses "Anyone".');
  }

  if (!json || json.status !== 'success') {
    const errMsg = (json && json.message) ? json.message : 'Permintaan gagal diproses.';
    const isAuthError = /Sesi Anda telah berakhir|Sesi tidak ditemukan|Akses ditolak.*dicabut/i.test(errMsg);
    if (isAuthError && options.autoRedirectOnAuthError !== false) {
      window.clearSessionToken();
      window.location.replace('index.html?expired=1');
    }
    throw new Error(errMsg);
  }

  return json.data;
};

/**
 * Penegakan Sesi & Render Header + Navigasi Terisolasi per Halaman
 */
window.initAuthenticatedPage = async function (config = {}) {
  const minLevel = Number(config.minLevel || 1);
  const activeNav = config.activeNav || '';
  const preserveParams = config.preserveParams || [];

  const token = window.captureTokenFromUrl(preserveParams);
  const appHost = document.getElementById('appRoot');
  const gateHost = document.getElementById('authGate');

  if (!token) {
    if (gateHost) {
      gateHost.innerHTML = renderAuthRequiredCard('Sesi login belum ditemukan. Silakan masuk via Bot Telegram atau Login OTP.');
      gateHost.classList.remove('d-none');
    } else {
      window.location.replace('index.html');
    }
    if (appHost) appHost.classList.add('d-none');
    return null;
  }

  try {
    const sess = await window.apiCall('auth.getSession', {}, { autoRedirectOnAuthError: false });
    const user = sess && sess.user ? sess.user : null;
    if (!user) throw new Error('Profil pengguna tidak ditemukan.');

    if (Number(user.level || 1) < minLevel) {
      if (gateHost) {
        gateHost.innerHTML = renderAccessDeniedCard(`Halaman ini khusus untuk pengguna Level ${minLevel}+ (${user.role}).`);
        gateHost.classList.remove('d-none');
      }
      if (appHost) appHost.classList.add('d-none');
      return null;
    }

    window.APP_STATE.user = user;
    renderHeaderNavigation(user, activeNav);

    if (gateHost) gateHost.classList.add('d-none');
    if (appHost) appHost.classList.remove('d-none');
    return user;
  } catch (err) {
    window.clearSessionToken();
    if (gateHost) {
      gateHost.innerHTML = renderAuthRequiredCard(err.message || 'Sesi Anda telah berakhir.');
      gateHost.classList.remove('d-none');
    } else {
      window.location.replace('index.html?expired=1');
    }
    if (appHost) appHost.classList.add('d-none');
    return null;
  }
};

function renderAuthRequiredCard(message) {
  return `
    <div class="card" style="text-align:center; padding:28px 18px;">
      <div style="font-size:42px; margin-bottom:8px;">🔐</div>
      <h3 style="color:#1a365d; margin-bottom:6px; font-size:17px;">Sesi Diperlukan</h3>
      <p style="font-size:12.5px; color:#4a5568; line-height:1.5; margin-bottom:16px;">${window.escapeHtml(message)}</p>
      <a href="index.html" class="btn-submit" style="text-decoration:none; margin-top:0;">🔑 Masuk dengan OTP Telegram</a>
    </div>
  `;
}

function renderAccessDeniedCard(message) {
  return `
    <div class="card" style="text-align:center; padding:28px 18px; border-color:#feb2b2;">
      <div style="font-size:42px; margin-bottom:8px;">⛔</div>
      <h3 style="color:#9b2c2c; margin-bottom:6px; font-size:17px;">Akses Ditolak</h3>
      <p style="font-size:12.5px; color:#4a5568; line-height:1.5; margin-bottom:16px;">${window.escapeHtml(message)}</p>
      <a href="index.html?portal=1" class="btn-submit" style="text-decoration:none; background:#4a5568; margin-top:0;">🏠 Kembali ke Portal</a>
    </div>
  `;
}

function renderHeaderNavigation(user, activeNav) {
  const userSlot = document.getElementById('userInfoBar');
  if (userSlot) {
    userSlot.innerHTML = `
      <div>
        <div class="user-strip-name">👤 ${window.escapeHtml(user.nama)} (${window.escapeHtml(user.nik)})</div>
        <div class="user-strip-meta">${window.escapeHtml(user.divisi)} • Level ${window.escapeHtml(user.level)} (${window.escapeHtml(user.role)})</div>
      </div>
      <div style="display:flex; gap:6px; align-items:center;">
        <a href="index.html?portal=1" class="btn-secondary" style="padding:4px 8px; font-size:10.5px;">🏠 Portal</a>
        <button type="button" onclick="window.logoutAndRedirect()" class="btn-secondary" style="padding:4px 8px; font-size:10.5px; color:#c53030; border-color:#feb2b2; background:#fff5f5;">Keluar</button>
      </div>
    `;
  }

  const navSlot = document.getElementById('topNavBar');
  if (navSlot) {
    const level = Number(user.level || 1);
    const items = [
      { key: 'mor', href: 'mor.html', label: '📝 MOR', min: 1 },
      { key: 'pb', href: 'pb.html', label: '📦 PB', min: 1 },
      { key: 'bm', href: 'bm.html', label: '📥 Restock', min: 2 },
      { key: 'batal_sisa', href: 'batal-sisa.html', label: '🔒 Batal Sisa', min: 2 },
      { key: 'stok', href: 'stok.html', label: '📊 Kartu Stok', min: 1 },
      { key: 'retur', href: 'retur.html', label: '🔄 Retur', min: 1 },
      { key: 'file', href: 'file.html', label: '📄 Arsip PDF', min: 2 }
    ].filter((x) => level >= x.min);

    navSlot.innerHTML = items.map((it) => `
      <a href="${it.href}" class="nav-link ${activeNav === it.key ? 'active' : ''}">${it.label}</a>
    `).join('');
  }
}

window.logoutAndRedirect = async function () {
  const token = window.getSessionToken();
  try {
    if (token) await window.apiCall('auth.logout', {}, { token, autoRedirectOnAuthError: false });
  } catch (e) {}
  window.clearSessionToken();
  window.location.replace('index.html');
};

window.getLocalDateIso = function () {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

window.compressImageFile = function (file, maxDim = 1600, quality = 0.8) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve('');
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        URL.revokeObjectURL(objUrl);
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error('Gagal memproses file gambar.'));
    };
    img.src = objUrl;
  });
};

window.downloadBase64File = function (base64Data, mimeType, fileName) {
  const byteCharacters = atob(base64Data);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
};

window.downloadTextFile = function (content, mimeType, fileName, withBom = true) {
  const parts = withBom ? [new Uint8Array([0xEF, 0xBB, 0xBF]), String(content || '')] : [String(content || '')];
  const blob = new Blob(parts, { type: mimeType });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
};

/**
 * ============================================================================
 * MODUL KANVAS TANDA TANGAN KEBAL ERROR + MODE TTD KOSONG / BASAH
 * ============================================================================
 * - Menjaga ukuran kanvas minimum meski kontainer berubah / keyboard muncul
 * - Menjaga goresan tetap utuh saat resize layar
 * - Mendukung Pointer Events + Touch/Mouse fallback
 * - Otomatis beralih ke mode TTD Kosong / Basah jika perangkat gagal merender kanvas
 */
window.createSignatureWidget = function (opts) {
  const host = document.getElementById(opts.containerId);
  if (!host) throw new Error('Container tanda tangan tidak ditemukan: ' + opts.containerId);

  const uid = opts.containerId + '_' + Math.random().toString(36).slice(2, 7);
  const borderColor = opts.borderColor || '#cbd5e0';
  const labelColor = opts.labelColor || '#4a5568';
  const heightPx = Number(opts.height || 145);

  host.innerHTML = `
    <div class="sig-section" style="border-color:${borderColor};">
      <label class="form-label" style="color:${labelColor};">${window.escapeHtml(opts.label || '✍️ Tanda Tangan:')}</label>
      <div class="signature-wrapper" id="wrap_${uid}" style="border-color:${borderColor}; min-height:${heightPx}px;">
        <canvas id="canvas_${uid}" class="sigPad" style="height:${heightPx}px;"></canvas>
        <div class="signature-hint" id="hint_${uid}">${window.escapeHtml(opts.hint || 'Goreskan TTD di Sini')}</div>
      </div>
      <div class="sig-toolbar">
        <label class="sig-skip-label">
          <input type="checkbox" id="skip_${uid}" style="width:14px; height:14px; cursor:pointer;">
          <span>${window.escapeHtml(opts.skipLabel || 'Lewati TTD Digital (Cetak Kosong / TTD Basah)')}</span>
        </label>
        <button type="button" class="btn-clear" id="clear_${uid}">✖ Hapus</button>
      </div>
      <div class="sig-fallback-notice d-none" id="notice_${uid}"></div>
    </div>
  `;

  const canvas = document.getElementById(`canvas_${uid}`);
  const wrap = document.getElementById(`wrap_${uid}`);
  const hint = document.getElementById(`hint_${uid}`);
  const skipChk = document.getElementById(`skip_${uid}`);
  const clearBtn = document.getElementById(`clear_${uid}`);
  const notice = document.getElementById(`notice_${uid}`);

  let ctx = null;
  let hasDrawn = false;
  let canvasBroken = false;
  let isDrawing = false;
  let lastW = 0;
  let lastH = 0;

  function activateFallback(reason) {
    canvasBroken = true;
    skipChk.checked = true;
    wrap.style.opacity = '0.5';
    wrap.style.pointerEvents = 'none';
    notice.textContent = reason || 'Kanvas TTD tidak didukung di perangkat ini. Mode TTD Kosong / Tanda Tangan Basah diaktifkan otomatis agar proses tetap berjalan.';
    notice.classList.remove('d-none');
  }

  function fillWhiteBackground() {
    if (!ctx || !canvas) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  function initOrResizeCanvas(preserveExisting) {
    try {
      ctx = canvas.getContext('2d');
      if (!ctx) {
        activateFallback();
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(260, Math.round(rect.width || wrap.clientWidth || 320));
      const cssH = Math.max(120, Math.round(rect.height || heightPx));

      if (lastW > 0 && Math.abs(cssW - lastW) < 8 && Math.abs(cssH - lastH) < 8) {
        return;
      }

      let snapshotUrl = '';
      if (preserveExisting && hasDrawn && canvas.width > 0 && canvas.height > 0) {
        try { snapshotUrl = canvas.toDataURL('image/png'); } catch (e) {}
      }

      const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
      canvas.width = cssW * ratio;
      canvas.height = cssH * ratio;
      lastW = cssW;
      lastH = cssH;

      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#000080';

      fillWhiteBackground();

      if (snapshotUrl) {
        const img = new Image();
        img.onload = () => {
          try {
            ctx.drawImage(img, 0, 0, cssW, cssH);
          } catch (e) {}
        };
        img.src = snapshotUrl;
      }
    } catch (err) {
      activateFallback('Kanvas TTD mengalami kendala inisialisasi. Mode TTD Kosong / Basah diaktifkan otomatis.');
    }
  }

  function getPoint(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    const w = Math.max(1, r.width || lastW || 300);
    const h = Math.max(1, r.height || lastH || heightPx);
    return {
      x: ((clientX - r.left) * (lastW || w)) / w,
      y: ((clientY - r.top) * (lastH || h)) / h
    };
  }

  function startStroke(clientX, clientY) {
    if (canvasBroken || skipChk.checked) return;
    if (!ctx || canvas.width === 0) initOrResizeCanvas(false);
    isDrawing = true;
    hasDrawn = true;
    hint.style.display = 'none';
    const p = getPoint(clientX, clientY);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }

  function moveStroke(clientX, clientY) {
    if (!isDrawing || canvasBroken || skipChk.checked) return;
    const p = getPoint(clientX, clientY);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  function endStroke() {
    isDrawing = false;
  }

  function clear() {
    if (canvasBroken) return;
    initOrResizeCanvas(false);
    fillWhiteBackground();
    hasDrawn = false;
    hint.style.display = 'block';
  }

  skipChk.addEventListener('change', () => {
    if (skipChk.checked) {
      wrap.style.opacity = '0.45';
      wrap.style.pointerEvents = 'none';
      notice.textContent = 'Mode TTD Kosong / Tanda Tangan Basah aktif. Kolom tanda tangan di dokumen PDF akan dikosongkan untuk tanda tangan fisik.';
      notice.classList.remove('d-none');
    } else if (!canvasBroken) {
      wrap.style.opacity = '1';
      wrap.style.pointerEvents = 'auto';
      notice.classList.add('d-none');
    }
  });

  clearBtn.addEventListener('click', clear);

  try {
    if (window.PointerEvent) {
      canvas.addEventListener('pointerdown', (e) => {
        startStroke(e.clientX, e.clientY);
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        e.preventDefault();
      });
      canvas.addEventListener('pointermove', (e) => {
        moveStroke(e.clientX, e.clientY);
        if (isDrawing) e.preventDefault();
      });
      canvas.addEventListener('pointerup', endStroke);
      canvas.addEventListener('pointercancel', endStroke);
    } else {
      canvas.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches[0]) {
          startStroke(e.touches[0].clientX, e.touches[0].clientY);
          e.preventDefault();
        }
      }, { passive: false });
      canvas.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches[0]) {
          moveStroke(e.touches[0].clientX, e.touches[0].clientY);
          if (isDrawing) e.preventDefault();
        }
      }, { passive: false });
      canvas.addEventListener('touchend', endStroke);
      canvas.addEventListener('mousedown', (e) => startStroke(e.clientX, e.clientY));
      canvas.addEventListener('mousemove', (e) => moveStroke(e.clientX, e.clientY));
      window.addEventListener('mouseup', endStroke);
    }

    initOrResizeCanvas(false);
    window.addEventListener('resize', () => initOrResizeCanvas(true));
  } catch (err) {
    activateFallback();
  }

  return {
    clear,
    refreshSize: () => initOrResizeCanvas(true),
    getPayload: () => {
      if (canvasBroken || skipChk.checked) {
        return { isValid: true, skipSignature: true, base64: '' };
      }
      if (!hasDrawn) {
        return { isValid: false, skipSignature: false, base64: '' };
      }
      try {
        const dataUrl = canvas.toDataURL('image/png');
        if (!dataUrl || !dataUrl.startsWith('data:image/')) {
          return { isValid: true, skipSignature: true, base64: '' };
        }
        return { isValid: true, skipSignature: false, base64: dataUrl };
      } catch (err) {
        activateFallback('Gagal mengekspor gambar tanda tangan. Otomatis dialihkan ke mode TTD Kosong / Basah.');
        return { isValid: true, skipSignature: true, base64: '' };
      }
    }
  };
};
