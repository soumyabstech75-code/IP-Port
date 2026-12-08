/**
 * IoT Device Packet Sender - Frontend Application Logic
 * Modern, robust client for dynamic packet generation and socket transmission.
 */

(function () {
  'use strict';

  // API Base URL - uses Render backend on Netlify/static hosts, while preserving local & direct Render origins
  const RENDER_BACKEND_URL = 'https://ip-port-2.onrender.com';
  const API_BASE = (() => {
    if (window.API_BASE_URL) {
      return String(window.API_BASE_URL).replace(/\/+$/, '');
    }
    const host = window.location.hostname;
    if (
      window.location.protocol.startsWith('http') &&
      (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.onrender.com'))
    ) {
      return window.location.origin;
    }
    const meta = document.querySelector('meta[name="api-base-url"]');
    if (meta && meta.content && meta.content.trim()) {
      return meta.content.trim().replace(/\/+$/, '');
    }
    return RENDER_BACKEND_URL;
  })();

  // State Management
  const state = {
    isSending: false,
    isTesting: false,
    repeatTimer: null,
    repeatActive: false,
    repeatCount: 0,
    repeatMax: 5,
    backendOnline: false,
    lastBackendDate: null,
    history: [],
    uploadedVehicles: [],
    currentVehicleIndex: -1,
    liveUtcSync: true,
    defaultDest: {
      ip: '127.0.0.1',
      port: '8080',
      protocol: 'TCP',
      timeout: '4.0'
    }
  };

  // DOM Elements Cache
  const el = {
    // Top Nav
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    backendStatusPill: document.getElementById('backendStatusPill'),
    backendStatusText: document.getElementById('backendStatusText'),
    serverClockText: document.getElementById('serverClockText'),

    // Destination
    btnOpenDestModal: document.getElementById('btnOpenDestModal'),
    destModal: document.getElementById('destModal'),
    destModalCloseBtn: document.getElementById('destModalCloseBtn'),
    destModalSaveBtn: document.getElementById('destModalSaveBtn'),
    destModalCancelBtn: document.getElementById('destModalCancelBtn'),
    destPresetSelect: document.getElementById('destPresetSelect'),
    destIp: document.getElementById('destIp'),
    destPort: document.getElementById('destPort'),
    destIpHint: document.getElementById('destIpHint'),
    labelTcp: document.getElementById('labelTcp'),
    labelUdp: document.getElementById('labelUdp'),
    protocolRadios: document.getElementsByName('protocol'),
    btnTestConn: document.getElementById('btnTestConn'),

    // Vehicle File Upload & Selection
    vehicleFileInput: document.getElementById('vehicleFileInput'),
    vehicleFileDropzone: document.getElementById('vehicleFileDropzone'),
    btnBrowseFile: document.getElementById('btnBrowseFile'),
    fileUploadPrompt: document.getElementById('fileUploadPrompt'),
    fileLoadedBanner: document.getElementById('fileLoadedBanner'),
    loadedFileName: document.getElementById('loadedFileName'),
    btnClearUploadedFile: document.getElementById('btnClearUploadedFile'),
    vehicleSelectGroup: document.getElementById('vehicleSelectGroup'),
    vehicleSelect: document.getElementById('vehicleSelect'),
    vehicleCountText: document.getElementById('vehicleCountText'),
    btnPrevVehicle: document.getElementById('btnPrevVehicle'),
    btnNextVehicle: document.getElementById('btnNextVehicle'),
    btnDownloadSampleCsv: document.getElementById('btnDownloadSampleCsv'),

    // Telemetry & Vehicle Inputs
    imeiInput: document.getElementById('imeiInput'),
    imeiCount: document.getElementById('imeiCount'),
    imeiHint: document.getElementById('imeiHint'),
    vehicleNoInput: document.getElementById('vehicleNoInput'),
    btnSampleVehicle: document.getElementById('btnSampleVehicle'),
    dateInput: document.getElementById('dateInput'),
    btnTodayDate: document.getElementById('btnTodayDate'),
    dateDisplayFormatted: document.getElementById('dateDisplayFormatted'),
    dateFormattedHint: document.getElementById('dateFormattedHint'),
    timeInput: document.getElementById('timeInput'),
    btnNowUtcTime: document.getElementById('btnNowUtcTime'),
    timeDisplay12: document.getElementById('timeDisplay12'),
    timeFormattedHint: document.getElementById('timeFormattedHint'),
    chkLiveUtcSync: document.getElementById('chkLiveUtcSync'),
    utcSyncDot: document.getElementById('utcSyncDot'),
    utcSyncStatusTitle: document.getElementById('utcSyncStatusTitle'),
    utcSyncStatusSub: document.getElementById('utcSyncStatusSub'),
    latInput: document.getElementById('latInput'),
    lonInput: document.getElementById('lonInput'),
    btnRandomImei: document.getElementById('btnRandomImei'),
    presetPills: document.querySelectorAll('.preset-pill'),

    // Template & Packet Modal
    btnOpenPacketModal: document.getElementById('btnOpenPacketModal'),
    packetModal: document.getElementById('packetModal'),
    packetModalCloseBtn: document.getElementById('packetModalCloseBtn'),
    packetModalSaveBtn: document.getElementById('packetModalSaveBtn'),
    packetModalCancelBtn: document.getElementById('packetModalCancelBtn'),
    templateArea: document.getElementById('templateArea'),
    templatePresetSelect: document.getElementById('templatePresetSelect'),
    chipBtns: document.querySelectorAll('.chip-btn'),
    btnPasteValuesToPacket: document.getElementById('btnPasteValuesToPacket'),
    chkAutoPasteValues: document.getElementById('chkAutoPasteValues'),
    section3LivePreviewBox: document.getElementById('section3LivePreviewBox'),
    section3PreviewContent: document.getElementById('section3PreviewContent'),
    section3ByteBadge: document.getElementById('section3ByteBadge'),
    btnCopySection3Payload: document.getElementById('btnCopySection3Payload'),

    // Controls
    btnSendPacket: document.getElementById('btnSendPacket'),
    sendBtnLabel: document.getElementById('sendBtnLabel'),
    sendIcon: document.getElementById('sendIcon'),
    sendSpinner: document.getElementById('sendSpinner'),
    btnResetForm: document.getElementById('btnResetForm'),
    chkRepeatMode: document.getElementById('chkRepeatMode'),
    repeatControls: document.getElementById('repeatControls'),
    repeatInterval: document.getElementById('repeatInterval'),
    repeatLimit: document.getElementById('repeatLimit'),
    btnStopRepeat: document.getElementById('btnStopRepeat'),

    // Preview
    previewContent: document.getElementById('previewContent'),
    previewByteBadge: document.getElementById('previewByteBadge'),
    btnCopyPreview: document.getElementById('btnCopyPreview'),
    copyPreviewText: document.getElementById('copyPreviewText'),

    // Status & Telemetry Card
    statusBadge: document.getElementById('statusBadge'),
    dispConnStatus: document.getElementById('dispConnStatus'),
    dispTimestamp: document.getElementById('dispTimestamp'),
    dispBytes: document.getElementById('dispBytes'),
    dispDest: document.getElementById('dispDest'),
    deliveryNoticeText: document.getElementById('deliveryNoticeText'),
    errorAlert: document.getElementById('errorAlert'),
    errorTitle: document.getElementById('errorTitle'),
    errorMsg: document.getElementById('errorMsg'),
    errorDetails: document.getElementById('errorDetails'),

    // History & History Modal
    btnOpenHistoryModal: document.getElementById('btnOpenHistoryModal'),
    headerHistoryBadge: document.getElementById('headerHistoryBadge'),
    historyModal: document.getElementById('historyModal'),
    historyModalCloseBtn: document.getElementById('historyModalCloseBtn'),
    historyModalDoneBtn: document.getElementById('historyModalDoneBtn'),
    historyTable: document.getElementById('historyTable'),
    historyBody: document.getElementById('historyBody'),
    historyCount: document.getElementById('historyCount'),
    btnClearHistory: document.getElementById('btnClearHistory'),

    // Toast
    toast: document.getElementById('toast'),

    // Destination Timeout
    timeoutInput: document.getElementById('timeoutInput'),

    // Alert Actions & Mock Receiver
    alertActions: document.getElementById('alertActions'),
    btnSwitchToUdp: document.getElementById('btnSwitchToUdp'),
    btnUseMockReceiver: document.getElementById('btnUseMockReceiver'),
    btnStartCustomReceiver: document.getElementById('btnStartCustomReceiver'),
    btnStartCustomReceiverText: document.getElementById('btnStartCustomReceiverText'),
    receiverLiveBanner: document.getElementById('receiverLiveBanner'),
    receiverLastPktText: document.getElementById('receiverLastPktText'),

    // Mobile Error Alert
    errorAlertMobile: document.getElementById('errorAlertMobile'),
    errorTitleMobile: document.getElementById('errorTitleMobile'),
    errorMsgMobile: document.getElementById('errorMsgMobile'),
    errorDetailsMobile: document.getElementById('errorDetailsMobile'),
    alertActionsMobile: document.getElementById('alertActionsMobile'),
    btnSwitchToUdpMobile: document.getElementById('btnSwitchToUdpMobile'),
    btnUseMockReceiverMobile: document.getElementById('btnUseMockReceiverMobile'),
    btnStartCustomReceiverMobile: document.getElementById('btnStartCustomReceiverMobile'),
    btnStartCustomReceiverTextMobile: document.getElementById('btnStartCustomReceiverTextMobile'),

    // Error Popup Modal
    errorModal: document.getElementById('errorModal'),
    errorModalCloseBtn: document.getElementById('errorModalCloseBtn'),
    errorModalDismissBtn: document.getElementById('errorModalDismissBtn'),
    errorModalTitle: document.getElementById('errorModalTitle'),
    errorModalSubtitle: document.getElementById('errorModalSubtitle'),
    errorModalMsg: document.getElementById('errorModalMsg'),
    errorModalDetails: document.getElementById('errorModalDetails'),
    errorModalDest: document.getElementById('errorModalDest'),
    errorModalProto: document.getElementById('errorModalProto'),
    errorModalBtnUdp: document.getElementById('errorModalBtnUdp'),
    errorModalBtnLocal: document.getElementById('errorModalBtnLocal'),
    errorModalBtnCustomRec: document.getElementById('errorModalBtnCustomRec'),
    errorModalBtnCustomRecText: document.getElementById('errorModalBtnCustomRecText'),

    // Success Popup Modal
    successModal: document.getElementById('successModal'),
    modalCloseBtn: document.getElementById('modalCloseBtn'),
    modalDoneBtn: document.getElementById('modalDoneBtn'),
    modalSendAgainBtn: document.getElementById('modalSendAgainBtn'),
    modalCopyBtn: document.getElementById('modalCopyBtn'),
    modalCopyText: document.getElementById('modalCopyText'),
    modalPayloadText: document.getElementById('modalPayloadText'),
    modalSubtitle: document.getElementById('modalSubtitle'),
    modalDest: document.getElementById('modalDest'),
    modalVehicle: document.getElementById('modalVehicle'),
    modalProto: document.getElementById('modalProto'),
    modalBytes: document.getElementById('modalBytes'),
    modalLatency: document.getElementById('modalLatency'),
    modalTimestamp: document.getElementById('modalTimestamp'),

    // Mobile Navigation Tabs & Panes
    mobileTabs: document.querySelectorAll('.mobile-tab-btn'),
    mobileHistoryBadge: document.getElementById('mobileHistoryBadge'),
    paneSend: document.getElementById('paneSend'),
    paneInfo: document.getElementById('paneInfo'),
    paneMonitor: document.getElementById('paneMonitor'),
    paneHistory: document.getElementById('paneHistory'),
    destBannerText: document.getElementById('destBannerText'),
    btnEditDest: document.getElementById('btnEditDest'),

    // QR Code Mobile Preview
    qrCodeImg: document.getElementById('qrCodeImg'),
    qrUrlInput: document.getElementById('qrUrlInput'),
    btnCopyQrUrl: document.getElementById('btnCopyQrUrl'),
    copyQrUrlText: document.getElementById('copyQrUrlText'),
    btnOpenMobileUrl: document.getElementById('btnOpenMobileUrl'),
    qrNetworkLabel: document.getElementById('qrNetworkLabel')
  };

  // Template Presets
  const TEMPLATE_PRESETS = {
    ais140: '$PVT,BSTPL,BSTV1.0,NR,01,L,{IMEI},{VEHICLE_NO},1,{DATE_DDMMYYYY},{TIME_HHMMSS},{LATITUDE},N,{LONGITUDE},E,000.00,251,28,0496,0.00,0.62,airtel,1,1,15.44,4.2,0,O,28,404,49,4b3d,dea1b17,dea1b16,4b3d,93,dea1b16,4b3d,94,dc01a0d,4b3d,87,dea1b21,4b3d,92,0000,00,000283,240*',
    keyvalue: 'IMEI={IMEI},VEHICLE={VEHICLE_NO},LAT={LATITUDE},LONG={LONGITUDE},DATE={DATE},TIME={UTC_TIME}',
    json: '{"imei":"{IMEI}","vehicle_no":"{VEHICLE_NO}","latitude":{LATITUDE},"longitude":{LONGITUDE},"date":"{DATE}","utc_time":"{UTC_TIME}","timestamp":"{TIMESTAMP}"}',
    nmea: '$GPRMC,{TIME_HHMMSS},A,{LATITUDE},N,{LONGITUDE},E,0.0,0.0,{DATE_DDMMYYYY},,,A*{IMEI}',
    csv: '{IMEI},{VEHICLE_NO},{DATE_DDMMYYYY},{TIME_HHMMSS},{LATITUDE},{LONGITUDE}',
    hello: 'hello',
    hello_time: 'hello {TIMESTAMP}'
  };

  // ==========================================================================
  // Initialization
  // ==========================================================================

  function init() {
    initTheme();
    applyDestinationFromConfig();
    applyPacketFromStorage();
    initDateTimePickers();
    bindEvents();
    bindVehicleFileEvents();
    updateLivePreview();
    updateImeiCounter();
    updateDestinationDisplay();
    if (el.qrCodeImg) {
      const initialPreviewUrl = (window.location.protocol.startsWith('http') && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1')
        ? `${window.location.origin}/`
        : '';
      if (initialPreviewUrl) {
        if (el.qrUrlInput) el.qrUrlInput.value = initialPreviewUrl;
        if (el.btnOpenMobileUrl) el.btnOpenMobileUrl.href = initialPreviewUrl;
        el.qrCodeImg.src = `${API_BASE}/qr-code?url=${encodeURIComponent(initialPreviewUrl)}`;
      } else {
        el.qrCodeImg.src = `${API_BASE}/qr-code`;
      }
    }
    checkBackendHealth();
    fetchHistory();

    // Poll backend health and authoritative clock every 5 seconds
    setInterval(checkBackendHealth, 5000);

    // Live clock ticker advances every second
    setInterval(tickServerClock, 1000);

    // Live UTC clock ticker advances every second
    setInterval(tickUtcClock, 1000);
  }

  function applyPacketFromStorage() {
    try {
      const raw = localStorage.getItem('iot_packet_template');
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return;
      if (saved.preset && el.templatePresetSelect) {
        el.templatePresetSelect.value = saved.preset;
      }
      if (typeof saved.autoPaste === 'boolean' && el.chkAutoPasteValues) {
        el.chkAutoPasteValues.checked = saved.autoPaste;
      }
      if (typeof saved.template === 'string' && saved.template.trim() && el.templateArea) {
        el.templateArea.value = saved.template;
      }
    } catch {
      // Ignore storage errors in private mode
    }
  }

  function applyDestinationFromConfig() {
    const params = new URLSearchParams(window.location.search);
    const cfg = window.APP_DEST_CONFIG || {};
    let saved = {};
    try {
      const raw = localStorage.getItem('iot_packet_dest');
      if (raw) saved = JSON.parse(raw) || {};
    } catch {
      saved = {};
    }

    const ip = (params.get('ip') || saved.ip || cfg.ip || (el.destIp ? el.destIp.value : '') || '127.0.0.1').trim();
    const port = String(params.get('port') || saved.port || cfg.port || (el.destPort ? el.destPort.value : '') || '8080').trim();
    const protoRaw = (params.get('protocol') || params.get('proto') || saved.protocol || cfg.protocol || getSelectedProtocol() || 'TCP').toUpperCase();
    const protocol = (protoRaw === 'UDP') ? 'UDP' : 'TCP';
    const timeout = String(params.get('timeout') || saved.timeout || cfg.timeout || (el.timeoutInput ? el.timeoutInput.value : '') || '4.0').trim();

    state.defaultDest = { ip, port, protocol, timeout };

    if (el.destIp) el.destIp.value = ip;
    if (el.destPort) el.destPort.value = port;
    if (el.timeoutInput) el.timeoutInput.value = timeout;
    const protoRadio = document.querySelector(`input[name="protocol"][value="${protocol}"]`);
    if (protoRadio) {
      protoRadio.checked = true;
      applyProtocolSelection(protocol);
    }
    syncDestPresetSelect();
  }

  function syncDestPresetSelect() {
    if (!el.destPresetSelect || !el.destIp || !el.destPort) return;
    const key = `${el.destIp.value.trim()}:${el.destPort.value.trim()}|${getSelectedProtocol()}`;
    const hasMatch = Array.from(el.destPresetSelect.options).some(opt => opt.value === key);
    el.destPresetSelect.value = hasMatch ? key : 'custom';
  }

  let destSnapshot = null;

  function openDestModal() {
    if (!el.destModal) return;
    destSnapshot = {
      ip: el.destIp ? el.destIp.value : '127.0.0.1',
      port: el.destPort ? el.destPort.value : '8080',
      timeout: el.timeoutInput ? el.timeoutInput.value : '4.0',
      protocol: getSelectedProtocol()
    };
    syncDestPresetSelect();
    el.destModal.style.display = 'flex';
  }

  function closeDestModal(restoreSnapshot = false) {
    if (restoreSnapshot && destSnapshot) {
      if (el.destIp) {
        el.destIp.value = destSnapshot.ip;
        el.destIp.classList.remove('is-invalid');
      }
      if (el.destPort) {
        el.destPort.value = destSnapshot.port;
        el.destPort.classList.remove('is-invalid');
      }
      if (el.timeoutInput) el.timeoutInput.value = destSnapshot.timeout;
      const protoRadio = document.querySelector(`input[name="protocol"][value="${destSnapshot.protocol}"]`);
      if (protoRadio) {
        protoRadio.checked = true;
        applyProtocolSelection(destSnapshot.protocol);
      }
      updateDestinationDisplay();
    }
    destSnapshot = null;
    if (el.destModal) el.destModal.style.display = 'none';
  }

  function saveDestModal() {
    const ip = el.destIp ? el.destIp.value.trim() : '';
    const portNum = parseInt(el.destPort ? el.destPort.value : '', 10);
    const timeoutVal = el.timeoutInput ? (el.timeoutInput.value.trim() || '4.0') : '4.0';
    const protocol = getSelectedProtocol();

    let valid = true;
    if (!ip) {
      if (el.destIp) el.destIp.classList.add('is-invalid');
      valid = false;
    }
    if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
      if (el.destPort) el.destPort.classList.add('is-invalid');
      valid = false;
    }
    if (!valid) {
      showToast('Enter a valid Host/IP and Port (1 - 65535).');
      return;
    }

    const updated = { ip, port: String(portNum), protocol, timeout: timeoutVal };
    state.defaultDest = updated;
    try {
      localStorage.setItem('iot_packet_dest', JSON.stringify(updated));
    } catch {
      // Ignore storage errors in private mode
    }
    updateDestinationDisplay();
    closeDestModal(false);
    showToast('Destination IP & Port updated.');
  }

  let packetSnapshot = null;

  function openPacketModal() {
    if (!el.packetModal) return;
    packetSnapshot = {
      template: el.templateArea ? el.templateArea.value : '',
      preset: el.templatePresetSelect ? el.templatePresetSelect.value : 'ais140',
      autoPaste: el.chkAutoPasteValues ? el.chkAutoPasteValues.checked : true
    };
    el.packetModal.style.display = 'flex';
  }

  function closePacketModal(restoreSnapshot = false) {
    if (restoreSnapshot && packetSnapshot) {
      if (el.templateArea) {
        el.templateArea.value = packetSnapshot.template;
        el.templateArea.classList.remove('is-invalid');
      }
      if (el.templatePresetSelect) {
        el.templatePresetSelect.value = packetSnapshot.preset;
      }
      if (el.chkAutoPasteValues) {
        el.chkAutoPasteValues.checked = packetSnapshot.autoPaste;
      }
      updateLivePreview();
    }
    packetSnapshot = null;
    if (el.packetModal) el.packetModal.style.display = 'none';
  }

  function savePacketModal() {
    const template = el.templateArea ? el.templateArea.value.trim() : '';
    if (!template) {
      if (el.templateArea) el.templateArea.classList.add('is-invalid');
      showToast('Packet template cannot be empty.');
      return;
    }
    if (el.templateArea) el.templateArea.classList.remove('is-invalid');
    try {
      localStorage.setItem('iot_packet_template', JSON.stringify({
        template: el.templateArea ? el.templateArea.value : template,
        preset: el.templatePresetSelect ? el.templatePresetSelect.value : 'ais140',
        autoPaste: el.chkAutoPasteValues ? el.chkAutoPasteValues.checked : true
      }));
    } catch {
      // Ignore storage errors in private mode
    }
    updateLivePreview();
    closePacketModal(false);
    showToast('Packet template saved.');
  }

  function openHistoryModal() {
    if (!el.historyModal) return;
    renderHistoryTable();
    el.historyModal.style.display = 'flex';
  }

  function closeHistoryModal() {
    if (el.historyModal) el.historyModal.style.display = 'none';
  }

  function initTheme() {
    const savedTheme = localStorage.getItem('iot_packet_theme') || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeButton(savedTheme);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    const newTheme = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('iot_packet_theme', newTheme);
    updateThemeButton(newTheme);
    showToast(`Switched to ${newTheme === 'light' ? 'Light' : 'Dark'} Mode`);
  }

  function updateThemeButton(theme) {
    if (el.themeToggleBtn) {
      el.themeToggleBtn.setAttribute('title', `Current: ${theme === 'light' ? 'Light' : 'Dark'} Mode (Click to toggle)`);
    }
  }

  // ==========================================================================
  // Date & Time Handling
  // ==========================================================================

  function initDateTimePickers() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');

    // Default Date: Today (YYYY-MM-DD)
    if (el.dateInput && !el.dateInput.value) {
      const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      el.dateInput.value = todayStr;
    }

    // Default UTC Time: Current UTC (HH:MM:SS)
    if (el.timeInput && !el.timeInput.value) {
      const utcTimeStr = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
      el.timeInput.value = utcTimeStr;
    }

    updateDateFormattedHint();
    updateTimeFormattedHint();
    updateSyncBarUI(state.liveUtcSync);
  }

  function updateDateFormattedHint() {
    if (!el.dateInput) return;
    const val = el.dateInput.value.trim();
    if (!val) {
      if (el.dateDisplayFormatted) el.dateDisplayFormatted.textContent = '--';
      if (el.dateFormattedHint) el.dateFormattedHint.textContent = 'DDMMYYYY';
      return;
    }
    const parts = val.split(/[-/]/);
    if (parts.length === 3) {
      let day, month, year;
      if (parts[0].length === 4) {
        year = parts[0];
        month = parts[1].padStart(2, '0');
        day = parts[2].padStart(2, '0');
      } else {
        day = parts[0].padStart(2, '0');
        month = parts[1].padStart(2, '0');
        year = parts[2];
      }
      if (el.dateDisplayFormatted) el.dateDisplayFormatted.textContent = `${day}-${month}-${year}`;
      if (el.dateFormattedHint) el.dateFormattedHint.textContent = `${day}${month}${year}`;
    } else {
      if (el.dateDisplayFormatted) el.dateDisplayFormatted.textContent = val;
      if (el.dateFormattedHint) el.dateFormattedHint.textContent = 'DDMMYYYY';
    }
  }

  function updateTimeFormattedHint() {
    if (!el.timeInput) return;
    const val = el.timeInput.value.trim();
    if (!val) {
      if (el.timeDisplay12) el.timeDisplay12.textContent = '--';
      if (el.timeFormattedHint) el.timeFormattedHint.textContent = 'HHMMSS';
      return;
    }
    const parts = val.split(':');
    if (parts.length >= 2) {
      const hNum = parseInt(parts[0], 10) || 0;
      const hh = String(hNum).padStart(2, '0');
      const mm = parts[1].padStart(2, '0');
      const ss = parts.length >= 3 ? parts[2].padStart(2, '0') : '00';

      const ampm = hNum >= 12 ? 'PM' : 'AM';
      const h12 = String(hNum % 12 || 12).padStart(2, '0');

      if (el.timeDisplay12) el.timeDisplay12.textContent = `${h12}:${mm}:${ss} ${ampm}`;
      if (el.timeFormattedHint) el.timeFormattedHint.textContent = `${hh}${mm}${ss}`;
    } else {
      if (el.timeDisplay12) el.timeDisplay12.textContent = val;
      if (el.timeFormattedHint) el.timeFormattedHint.textContent = 'HHMMSS';
    }
  }

  function updateSyncBarUI(isLive) {
    if (el.utcSyncDot) {
      el.utcSyncDot.classList.toggle('paused', !isLive);
    }
    if (el.utcSyncStatusTitle) {
      el.utcSyncStatusTitle.textContent = isLive
        ? 'Live UTC Clock Synchronized'
        : 'Manual Time Mode (Live Sync Paused)';
    }
    if (el.utcSyncStatusSub) {
      el.utcSyncStatusSub.textContent = isLive
        ? 'Updating second-by-second for real-time AIS-140 packet telemetry'
        : 'Time is locked. Tap "Now (UTC)" or flip the switch to resume live UTC sync.';
    }
  }

  function tickUtcClock() {
    if (!state.liveUtcSync) return;
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const utcTimeStr = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
    if (el.timeInput && document.activeElement !== el.timeInput) {
      el.timeInput.value = utcTimeStr;
      updateTimeFormattedHint();
      updateLivePreview();
    }
  }

  // ==========================================================================
  // Event Listeners
  // ==========================================================================

  function bindEvents() {
    // Theme toggle
    if (el.themeToggleBtn) {
      el.themeToggleBtn.addEventListener('click', toggleTheme);
    }

    // Protocol toggle listeners (Radio change)
    document.querySelectorAll('input[name="protocol"]').forEach(radio => {
      radio.addEventListener('change', () => {
        applyProtocolSelection(radio.value);
      });
    });

    // Protocol card click wrappers for instant responsive clicking
    if (el.labelTcp) {
      el.labelTcp.addEventListener('click', () => {
        const radio = el.labelTcp.querySelector('input[type="radio"]');
        if (radio && !radio.checked) {
          radio.checked = true;
          applyProtocolSelection('TCP');
        }
      });
    }

    if (el.labelUdp) {
      el.labelUdp.addEventListener('click', () => {
        const radio = el.labelUdp.querySelector('input[type="radio"]');
        if (radio && !radio.checked) {
          radio.checked = true;
          applyProtocolSelection('UDP');
        }
      });
    }

    // Real-time input change updates for Preview and validation clearing
    [el.imeiInput, el.vehicleNoInput, el.dateInput, el.timeInput, el.latInput, el.lonInput, el.templateArea, el.destIp, el.destPort].forEach(input => {
      if (!input) return;
      input.addEventListener('input', () => {
        input.classList.remove('is-invalid');
        if (!document.querySelector('input.is-invalid, textarea.is-invalid')) {
          hideErrorAlert();
        }
        updateLivePreview();
        updateDestinationDisplay();
      });
    });

    // IMEI Counter
    if (el.imeiInput) {
      el.imeiInput.addEventListener('input', updateImeiCounter);
    }

    // Random IMEI Button
    if (el.btnRandomImei) {
      el.btnRandomImei.addEventListener('click', generateRandomImei);
    }

    // Preset Location Pills (only pills carrying lat/lon attributes)
    document.querySelectorAll('.preset-pill[data-lat][data-lon]').forEach(pill => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('.preset-pill[data-lat][data-lon]').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        el.latInput.value = pill.dataset.lat;
        el.lonInput.value = pill.dataset.lon;
        el.latInput.classList.remove('is-invalid');
        el.lonInput.classList.remove('is-invalid');
        updateLivePreview();
      });
    });

    // Quick preset-select pills (e.g. AIS-140 PVT)
    document.querySelectorAll('.preset-pill[data-preset-select]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.presetSelect;
        if (TEMPLATE_PRESETS[key]) {
          if (el.templatePresetSelect) el.templatePresetSelect.value = key;
          const rawPreset = TEMPLATE_PRESETS[key];
          el.templateArea.value = (el.chkAutoPasteValues && el.chkAutoPasteValues.checked)
            ? applyFormValuesToText(rawPreset, true)
            : rawPreset;
          el.templateArea.classList.remove('is-invalid');
          updateLivePreview();
          showToast(`Template set to: ${btn.textContent.trim()}`);
        }
      });
    });

    // Template Preset Dropdown
    if (el.templatePresetSelect) {
      el.templatePresetSelect.addEventListener('change', (e) => {
        const selected = e.target.value;
        if (TEMPLATE_PRESETS[selected]) {
          const rawPreset = TEMPLATE_PRESETS[selected];
          el.templateArea.value = (el.chkAutoPasteValues && el.chkAutoPasteValues.checked)
            ? applyFormValuesToText(rawPreset, true)
            : rawPreset;
          el.templateArea.classList.remove('is-invalid');
          updateLivePreview();
        }
      });
    }

    // Paste Form Values into Packet Button
    if (el.btnPasteValuesToPacket) {
      el.btnPasteValuesToPacket.addEventListener('click', handlePasteValuesToPacket);
    }

    // Auto-Paste Toggle Checkbox
    if (el.chkAutoPasteValues) {
      el.chkAutoPasteValues.addEventListener('change', () => {
        if (el.chkAutoPasteValues.checked) {
          handlePasteValuesToPacket();
          showToast('Auto-paste enabled: Packet will stay synced with form values.');
        } else {
          showToast('Auto-paste paused: Packet template can now be manually edited.');
        }
      });
    }

    // Copy Section 3 Payload Button
    if (el.btnCopySection3Payload) {
      el.btnCopySection3Payload.addEventListener('click', () => {
        const text = el.section3PreviewContent ? el.section3PreviewContent.textContent : '';
        if (text && text !== '--') {
          navigator.clipboard.writeText(text).then(() => {
            showToast('Ready packet payload copied to clipboard.');
          });
        }
      });
    }

    // Insert Placeholder Chips
    el.chipBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const placeholder = btn.dataset.insert;
        insertPlaceholderAtCursor(placeholder);
      });
    });

    // Quick sample message buttons
    document.querySelectorAll('[data-quick-msg]').forEach(btn => {
      btn.addEventListener('click', () => {
        const rawMsg = btn.dataset.quickMsg;
        el.templateArea.value = (el.chkAutoPasteValues && el.chkAutoPasteValues.checked)
          ? applyFormValuesToText(rawMsg, true)
          : rawMsg;
        el.templateArea.classList.remove('is-invalid');
        updateLivePreview();
        showToast(`Template set to: ${btn.dataset.quickMsg}`);
      });
    });

    // Repeat Mode Toggle
    if (el.chkRepeatMode) {
      el.chkRepeatMode.addEventListener('change', (e) => {
        el.repeatControls.style.display = e.target.checked ? 'inline-flex' : 'none';
        if (!e.target.checked && state.repeatActive) {
          stopRepeatTransmission();
        }
      });
    }

    // Action Buttons
    if (el.btnSendPacket) el.btnSendPacket.addEventListener('click', handleSendClick);
    if (el.btnStopRepeat) el.btnStopRepeat.addEventListener('click', stopRepeatTransmission);
    if (el.btnTestConn) el.btnTestConn.addEventListener('click', handleTestConnection);
    if (el.btnResetForm) el.btnResetForm.addEventListener('click', handleResetForm);
    if (el.btnCopyPreview) el.btnCopyPreview.addEventListener('click', handleCopyPreview);
    if (el.btnClearHistory) el.btnClearHistory.addEventListener('click', handleClearHistory);

    // Mobile Navigation Tab Listeners
    if (el.mobileTabs && el.mobileTabs.length > 0) {
      el.mobileTabs.forEach(tab => {
        tab.addEventListener('click', () => {
          switchMobileTab(tab.dataset.tab);
        });
      });
    }

    // Destination Banner Edit button
    if (el.btnEditDest) {
      el.btnEditDest.addEventListener('click', () => {
        switchMobileTab('info');
      });
    }

    // Success Modal Action Listeners
    if (el.modalCloseBtn) el.modalCloseBtn.addEventListener('click', closeSuccessModal);
    if (el.modalDoneBtn) el.modalDoneBtn.addEventListener('click', closeSuccessModal);
    if (el.modalSendAgainBtn) {
      el.modalSendAgainBtn.addEventListener('click', () => {
        closeSuccessModal();
        switchMobileTab('send');
      });
    }
    if (el.modalCopyBtn) el.modalCopyBtn.addEventListener('click', handleCopyModalPayload);

    // QR Code Mobile URL Copy
    if (el.btnCopyQrUrl) {
      el.btnCopyQrUrl.addEventListener('click', () => {
        const url = el.qrUrlInput ? el.qrUrlInput.value : '';
        if (url) {
          navigator.clipboard.writeText(url).then(() => {
            if (el.copyQrUrlText) el.copyQrUrlText.textContent = 'Copied!';
            showToast('Mobile preview URL copied to clipboard.');
            setTimeout(() => {
              if (el.copyQrUrlText) el.copyQrUrlText.textContent = 'Copy';
            }, 2000);
          }).catch(() => {
            showToast('Failed to copy URL.');
          });
        }
      });
    }

    // Close modals on backdrop click
    if (el.successModal) {
      el.successModal.addEventListener('click', (e) => {
        if (e.target === el.successModal) {
          closeSuccessModal();
        }
      });
    }

    if (el.errorModal) {
      el.errorModal.addEventListener('click', (e) => {
        if (e.target === el.errorModal) {
          closeErrorModal();
        }
      });
    }

    if (el.errorModalCloseBtn) el.errorModalCloseBtn.addEventListener('click', closeErrorModal);
    if (el.errorModalDismissBtn) el.errorModalDismissBtn.addEventListener('click', closeErrorModal);

    // Destination Picker Modal
    if (el.btnOpenDestModal) el.btnOpenDestModal.addEventListener('click', openDestModal);
    if (el.destModalCloseBtn) el.destModalCloseBtn.addEventListener('click', () => closeDestModal(true));
    if (el.destModalCancelBtn) el.destModalCancelBtn.addEventListener('click', () => closeDestModal(true));
    if (el.destModalSaveBtn) el.destModalSaveBtn.addEventListener('click', saveDestModal);
    if (el.destModal) {
      el.destModal.addEventListener('click', (e) => {
        if (e.target === el.destModal) closeDestModal(true);
      });
    }
    if (el.destPresetSelect) {
      el.destPresetSelect.addEventListener('change', (e) => {
        const val = e.target.value;
        if (val === 'custom') {
          if (el.destIp) el.destIp.focus();
          return;
        }
        const [hostPort, proto] = val.split('|');
        const [ip, port] = hostPort.split(':');
        if (el.destIp && ip) {
          el.destIp.value = ip;
          el.destIp.classList.remove('is-invalid');
        }
        if (el.destPort && port) {
          el.destPort.value = port;
          el.destPort.classList.remove('is-invalid');
        }
        if (proto) {
          const rad = document.querySelector(`input[name="protocol"][value="${proto}"]`);
          if (rad) {
            rad.checked = true;
            applyProtocolSelection(proto);
          }
        }
      });
    }
    [el.destIp, el.destPort].forEach(inp => {
      if (inp) inp.addEventListener('input', syncDestPresetSelect);
    });
    document.querySelectorAll('input[name="protocol"]').forEach(rad => {
      rad.addEventListener('change', syncDestPresetSelect);
    });

    // Packet Editor Modal
    if (el.btnOpenPacketModal) el.btnOpenPacketModal.addEventListener('click', openPacketModal);
    if (el.packetModalCloseBtn) el.packetModalCloseBtn.addEventListener('click', () => closePacketModal(true));
    if (el.packetModalCancelBtn) el.packetModalCancelBtn.addEventListener('click', () => closePacketModal(true));
    if (el.packetModalSaveBtn) el.packetModalSaveBtn.addEventListener('click', savePacketModal);
    if (el.packetModal) {
      el.packetModal.addEventListener('click', (e) => {
        if (e.target === el.packetModal) closePacketModal(true);
      });
    }

    // History Modal
    if (el.btnOpenHistoryModal) el.btnOpenHistoryModal.addEventListener('click', openHistoryModal);
    if (el.historyModalCloseBtn) el.historyModalCloseBtn.addEventListener('click', closeHistoryModal);
    if (el.historyModalDoneBtn) el.historyModalDoneBtn.addEventListener('click', closeHistoryModal);
    if (el.historyModal) {
      el.historyModal.addEventListener('click', (e) => {
        if (e.target === el.historyModal) closeHistoryModal();
      });
    }

    // Close modals on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (el.destModal && el.destModal.style.display !== 'none') closeDestModal(true);
        if (el.packetModal && el.packetModal.style.display !== 'none') closePacketModal(true);
        if (el.historyModal && el.historyModal.style.display !== 'none') closeHistoryModal();
        if (el.successModal && el.successModal.style.display !== 'none') closeSuccessModal();
        if (el.errorModal && el.errorModal.style.display !== 'none') closeErrorModal();
      }
    });

    // --- Intelligent Recovery Action Handlers ---
    function triggerSwitchToUdp() {
      hideErrorAlert();
      closeErrorModal();
      const udpRadio = document.querySelector('input[name="protocol"][value="UDP"]');
      if (udpRadio) {
        udpRadio.checked = true;
        applyProtocolSelection('UDP');
      }
      showToast('Switched protocol to UDP. Sending packet...');
      handleSendClick();
    }

    function triggerUseMockReceiver() {
      hideErrorAlert();
      closeErrorModal();
      el.destIp.value = '127.0.0.1';
      el.destPort.value = '8080';
      const tcpRadio = document.querySelector('input[name="protocol"][value="TCP"]');
      if (tcpRadio) {
        tcpRadio.checked = true;
        applyProtocolSelection('TCP');
      }
      updateDestinationDisplay();
      showToast('Configured to Local Test Receiver (127.0.0.1:8080). Sending...');
      handleSendClick();
    }

    async function triggerStartCustomReceiver() {
      const port = parseInt(el.destPort ? el.destPort.value : '8080', 10);
      if (!port || port < 1 || port > 65535) {
        showToast('Invalid port specified.');
        return;
      }
      showToast(`Starting local listener on port ${port}...`);
      try {
        const res = await fetch(`${API_BASE}/mock-receiver/listen`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ port: port })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          showToast(`Active listener running on port ${port}! Retrying packet...`);
          hideErrorAlert();
          closeErrorModal();
          await handleSendClick();
        } else {
          showToast(`Could not start listener: ${data.detail || data.message || 'Error'}`);
        }
      } catch (err) {
        showToast(`Failed to start receiver on port ${port}: ${err.message}`);
      }
    }

    // Bind recovery triggers to desktop and mobile alert buttons and modal buttons
    [el.btnSwitchToUdp, el.btnSwitchToUdpMobile, el.errorModalBtnUdp].forEach(btn => {
      if (btn) btn.addEventListener('click', triggerSwitchToUdp);
    });

    [el.btnUseMockReceiver, el.btnUseMockReceiverMobile, el.errorModalBtnLocal].forEach(btn => {
      if (btn) btn.addEventListener('click', triggerUseMockReceiver);
    });

    [el.btnStartCustomReceiver, el.btnStartCustomReceiverMobile, el.errorModalBtnCustomRec].forEach(btn => {
      if (btn) btn.addEventListener('click', triggerStartCustomReceiver);
    });
  }

  // ==========================================================================
  // Vehicle File Upload & Selection Logic
  // ==========================================================================

  function bindVehicleFileEvents() {
    if (el.btnBrowseFile && el.vehicleFileInput) {
      el.btnBrowseFile.addEventListener('click', (e) => {
        e.stopPropagation();
        el.vehicleFileInput.click();
      });
    }

    if (el.vehicleFileDropzone && el.vehicleFileInput) {
      el.vehicleFileDropzone.addEventListener('click', () => {
        el.vehicleFileInput.click();
      });

      el.vehicleFileDropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.vehicleFileDropzone.classList.add('drag-over');
      });

      el.vehicleFileDropzone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.vehicleFileDropzone.classList.remove('drag-over');
      });

      el.vehicleFileDropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.vehicleFileDropzone.classList.remove('drag-over');
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          processVehicleFile(e.dataTransfer.files[0]);
        }
      });

      el.vehicleFileInput.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length > 0) {
          processVehicleFile(e.target.files[0]);
        }
      });
    }

    if (el.btnClearUploadedFile) {
      el.btnClearUploadedFile.addEventListener('click', clearUploadedVehicles);
    }

    if (el.btnPrevVehicle) {
      el.btnPrevVehicle.addEventListener('click', () => {
        if (state.uploadedVehicles.length > 0) {
          const newIdx = (state.currentVehicleIndex - 1 + state.uploadedVehicles.length) % state.uploadedVehicles.length;
          selectVehicleByIndex(newIdx);
        }
      });
    }

    if (el.btnNextVehicle) {
      el.btnNextVehicle.addEventListener('click', () => {
        if (state.uploadedVehicles.length > 0) {
          const newIdx = (state.currentVehicleIndex + 1) % state.uploadedVehicles.length;
          selectVehicleByIndex(newIdx);
        }
      });
    }

    if (el.vehicleSelect) {
      el.vehicleSelect.addEventListener('change', (e) => {
        const idx = parseInt(e.target.value, 10);
        selectVehicleByIndex(idx);
      });
    }

    if (el.btnDownloadSampleCsv) {
      el.btnDownloadSampleCsv.addEventListener('click', downloadSampleCsv);
    }

    if (el.btnSampleVehicle) {
      el.btnSampleVehicle.addEventListener('click', () => {
        if (el.vehicleNoInput) {
          el.vehicleNoInput.value = 'RJ40GA5790';
          el.vehicleNoInput.classList.remove('is-invalid');
          updateLivePreview();
          showToast('Sample Vehicle Number applied: RJ40GA5790');
        }
      });
    }

    if (el.btnTodayDate) {
      el.btnTodayDate.addEventListener('click', () => {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        if (el.dateInput) {
          el.dateInput.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
          el.dateInput.classList.remove('is-invalid');
          updateDateFormattedHint();
          updateLivePreview();
          showToast("Date set to today's date.");
        }
      });
    }

    if (el.btnNowUtcTime) {
      el.btnNowUtcTime.addEventListener('click', () => {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const utcTimeStr = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
        if (el.timeInput) {
          el.timeInput.value = utcTimeStr;
          el.timeInput.classList.remove('is-invalid');
          updateTimeFormattedHint();
          updateLivePreview();
          if (el.chkLiveUtcSync) {
            el.chkLiveUtcSync.checked = true;
            state.liveUtcSync = true;
            updateSyncBarUI(true);
          }
          showToast(`UTC Time set to current: ${utcTimeStr}`);
        }
      });
    }

    if (el.chkLiveUtcSync) {
      el.chkLiveUtcSync.addEventListener('change', (e) => {
        state.liveUtcSync = e.target.checked;
        updateSyncBarUI(state.liveUtcSync);
        if (state.liveUtcSync) {
          tickUtcClock();
          showToast('Live UTC clock synchronization enabled.');
        } else {
          showToast('Live UTC clock sync paused (Manual time mode).');
        }
      });
    }

    if (el.dateInput) {
      el.dateInput.addEventListener('input', () => {
        el.dateInput.classList.remove('is-invalid');
        updateDateFormattedHint();
        updateLivePreview();
      });
    }

    if (el.timeInput) {
      el.timeInput.addEventListener('input', () => {
        el.timeInput.classList.remove('is-invalid');
        updateTimeFormattedHint();
        updateLivePreview();
        // If user is actively typing in time input, pause live sync so it doesn't get overwritten
        if (state.liveUtcSync && el.chkLiveUtcSync && document.activeElement === el.timeInput) {
          state.liveUtcSync = false;
          el.chkLiveUtcSync.checked = false;
          updateSyncBarUI(false);
        }
      });
    }

    if (el.vehicleNoInput) {
      el.vehicleNoInput.addEventListener('input', () => {
        el.vehicleNoInput.classList.remove('is-invalid');
        updateLivePreview();
      });
    }
  }

  async function processVehicleFile(file) {
    if (!file) return;
    showToast(`Reading file: ${file.name}...`);
    try {
      const text = await file.text();
      let vehicles = [];

      // Try server-side parser endpoint first
      try {
        const res = await fetch(`${API_BASE}/parse-vehicles`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: text, file_content: text, filename: file.name })
        });
        if (res.ok) {
          const data = await res.json();
          vehicles = data.vehicles || [];
        }
      } catch {
        // Fallback to client-side parsing
        vehicles = parseVehiclesClientSide(text);
      }

      if (!vehicles || vehicles.length === 0) {
        vehicles = parseVehiclesClientSide(text);
      }

      if (vehicles && vehicles.length > 0) {
        state.uploadedVehicles = vehicles;
        state.currentVehicleIndex = 0;

        // Update UI
        if (el.loadedFileName) {
          el.loadedFileName.textContent = `${file.name} (${vehicles.length} vehicle${vehicles.length > 1 ? 's' : ''})`;
        }
        if (el.fileLoadedBanner) el.fileLoadedBanner.style.display = 'flex';
        if (el.fileUploadPrompt) el.fileUploadPrompt.style.display = 'none';
        if (el.vehicleSelectGroup) el.vehicleSelectGroup.style.display = 'block';

        populateVehicleDropdown();
        selectVehicleByIndex(0);

        showToast(`Successfully loaded ${vehicles.length} vehicle(s) from ${file.name}!`);
      } else {
        showToast('No valid IMEI or Vehicle Number pairs found in file.');
        showErrorAlert('File Format Notice', 'Could not detect IMEI or Vehicle Number in the uploaded file.', 'Please upload a CSV or TXT file with columns: imei, vehicle_no');
      }
    } catch (err) {
      showToast(`Error reading file: ${err.message}`);
    }
  }

  function parseVehiclesClientSide(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const results = [];
    for (const line of lines) {
      if (/^imei\b/i.test(line) && /vehicle/i.test(line)) continue;
      const imeiMatch = line.match(/\b\d{15}\b/);
      if (imeiMatch) {
        const imei = imeiMatch[0];
        let remainder = line.replace(imei, '').replace(/^[,\t;| "]+|[,\t;| "]+$/g, '');
        let vehicleNo = '';
        const vMatch = remainder.match(/[A-Z0-9-]{4,15}/i);
        if (vMatch) {
          vehicleNo = vMatch[0].trim();
        }
        results.push({ imei: imei, vehicle_no: vehicleNo || 'VEHICLE-1' });
      }
    }
    return results;
  }

  function populateVehicleDropdown() {
    if (!el.vehicleSelect) return;
    el.vehicleSelect.innerHTML = state.uploadedVehicles.map((v, idx) => {
      const label = v.vehicle_no ? `${v.vehicle_no} - IMEI: ${v.imei}` : `IMEI: ${v.imei}`;
      return `<option value="${idx}">${idx + 1}. ${escapeHtml(label)}</option>`;
    }).join('');
  }

  function selectVehicleByIndex(index) {
    if (index < 0 || index >= state.uploadedVehicles.length) return;
    state.currentVehicleIndex = index;
    const v = state.uploadedVehicles[index];
    if (el.vehicleSelect) el.vehicleSelect.value = index;
    if (el.imeiInput) {
      el.imeiInput.value = v.imei;
      el.imeiInput.classList.remove('is-invalid');
      updateImeiCounter();
    }
    if (el.vehicleNoInput && v.vehicle_no) {
      el.vehicleNoInput.value = v.vehicle_no;
      el.vehicleNoInput.classList.remove('is-invalid');
    }
    if (el.vehicleCountText) {
      el.vehicleCountText.textContent = `${index + 1} of ${state.uploadedVehicles.length}`;
    }
    updateLivePreview();
  }

  function clearUploadedVehicles() {
    state.uploadedVehicles = [];
    state.currentVehicleIndex = -1;
    if (el.vehicleFileInput) el.vehicleFileInput.value = '';
    if (el.fileLoadedBanner) el.fileLoadedBanner.style.display = 'none';
    if (el.fileUploadPrompt) el.fileUploadPrompt.style.display = 'block';
    if (el.vehicleSelectGroup) el.vehicleSelectGroup.style.display = 'none';
    if (el.vehicleSelect) el.vehicleSelect.innerHTML = '';
    showToast('Uploaded vehicles list cleared.');
  }

  function downloadSampleCsv() {
    const csvContent = 'imei,vehicle_no\n867253040182901,RJ40GA5790\n867253040182902,DL01AB1234\n867253040182903,MH02CD5678\n867253040182904,KA03EF9012\n867253040182905,TS07GH3456\n';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'sample_vehicles.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Downloaded sample_vehicles.csv');
  }

  function applyProtocolSelection(protocol) {
    const isTcp = protocol.toUpperCase() === 'TCP';
    if (el.labelTcp) el.labelTcp.classList.toggle('active', isTcp);
    if (el.labelUdp) el.labelUdp.classList.toggle('active', !isTcp);
    updateDestinationDisplay();
  }

  // ==========================================================================
  // Validation Helpers
  // ==========================================================================

  function getSelectedProtocol() {
    const selected = document.querySelector('input[name="protocol"]:checked');
    return selected ? selected.value.toUpperCase() : 'TCP';
  }

  function validateInputs() {
    let isValid = true;
    const errors = [];

    // Clear previous invalid classes
    [el.destIp, el.destPort, el.imeiInput, el.vehicleNoInput, el.dateInput, el.timeInput, el.latInput, el.lonInput, el.templateArea].forEach(i => {
      if (i) i.classList.remove('is-invalid');
    });

    // Destination Host / IP (or DNS)
    const ip = el.destIp.value.trim();
    if (!ip) {
      el.destIp.classList.add('is-invalid');
      errors.push('Destination Host / IP address (or DNS) cannot be empty.');
      isValid = false;
    }

    // Port Number
    const port = parseInt(el.destPort.value, 10);
    if (isNaN(port) || port < 1 || port > 65535) {
      el.destPort.classList.add('is-invalid');
      errors.push('Port must be a valid number between 1 and 65535.');
      isValid = false;
    }

    // Template / Message: not empty
    const template = el.templateArea.value.trim();
    if (!template) {
      el.templateArea.classList.add('is-invalid');
      errors.push('Packet message / template cannot be empty.');
      isValid = false;
    }

    // IMEI: required only if template uses {IMEI} or user typed custom digits
    const imei = el.imeiInput.value.trim();
    if (template.includes('{IMEI}') || (imei !== '' && imei !== '123456789012345')) {
      if (!/^\d{15}$/.test(imei)) {
        el.imeiInput.classList.add('is-invalid');
        errors.push(`IMEI must contain exactly 15 numeric digits (currently ${imei.length}).`);
        isValid = false;
      }
    } else if (!imei) {
      el.imeiInput.value = '123456789012345';
      updateImeiCounter();
    }

    // Latitude & Longitude: manual entry validation
    const latStr = el.latInput.value.trim();
    if (template.includes('{LATITUDE}') || latStr !== '') {
      const lat = parseFloat(latStr);
      if (isNaN(lat) || lat < -90 || lat > 90) {
        el.latInput.classList.add('is-invalid');
        errors.push('Latitude must be a valid number between -90 and +90.');
        isValid = false;
      }
    } else if (!latStr) {
      el.latInput.value = '17.3850';
    }

    const lonStr = el.lonInput.value.trim();
    if (template.includes('{LONGITUDE}') || lonStr !== '') {
      const lon = parseFloat(lonStr);
      if (isNaN(lon) || lon < -180 || lon > 180) {
        el.lonInput.classList.add('is-invalid');
        errors.push('Longitude must be a valid number between -180 and +180.');
        isValid = false;
      }
    } else if (!lonStr) {
      el.lonInput.value = '78.4867';
    }

    if (!isValid) {
      showErrorAlert('Validation Error', errors.join(' '));
      const firstError = errors[0] || 'Please fix invalid fields.';
      const isDestError = firstError.includes('Host') || firstError.includes('IP') || firstError.includes('Port');
      showToast(isDestError ? `${firstError} (Tap 'Device Info' tab)` : firstError);
    } else {
      hideErrorAlert();
    }

    return isValid;
  }

  function updateImeiCounter() {
    if (!el.imeiInput) return;
    const val = el.imeiInput.value.replace(/\D/g, '');
    el.imeiInput.value = val;
    const len = val.length;
    if (el.imeiCount) el.imeiCount.textContent = `${len}/15`;

    if (len === 15) {
      if (el.imeiCount) el.imeiCount.className = 'char-counter valid';
      if (el.imeiHint) el.imeiHint.textContent = 'Valid 15-digit IMEI format';
    } else {
      if (el.imeiCount) el.imeiCount.className = 'char-counter invalid';
      if (el.imeiHint) el.imeiHint.textContent = `${15 - len} digits remaining`;
    }
  }

  function generateRandomImei() {
    let imei = '';
    for (let i = 0; i < 15; i++) {
      imei += Math.floor(Math.random() * 10);
    }
    el.imeiInput.value = imei;
    el.imeiInput.classList.remove('is-invalid');
    updateImeiCounter();
    updateLivePreview();
  }

  function insertPlaceholderAtCursor(placeholder) {
    const textarea = el.templateArea;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = textarea.value;

    textarea.value = text.substring(0, start) + placeholder + text.substring(end);
    textarea.focus();
    textarea.selectionStart = textarea.selectionEnd = start + placeholder.length;
    textarea.classList.remove('is-invalid');
    updateLivePreview();
  }

  // ==========================================================================
  // Dynamic Packet Generation & Form Values Substitution
  // ==========================================================================

  function applyFormValuesToText(text, updateLiteralsInPvt = true) {
    if (!text) return '';
    const imei = (el.imeiInput && el.imeiInput.value.trim()) || '123456789012345';
    const vehNo = (el.vehicleNoInput && el.vehicleNoInput.value.trim()) || 'RJ40GA5790';
    const lat = (el.latInput && el.latInput.value !== '') ? el.latInput.value : '17.3850';
    const lon = (el.lonInput && el.lonInput.value !== '') ? el.lonInput.value : '78.4867';

    // Date formatting
    let rawDate = (el.dateInput && el.dateInput.value.trim()) || new Date().toISOString().split('T')[0];
    let ddmmyyyy = '25112026';
    const dateParts = rawDate.split(/[-/]/);
    if (dateParts.length === 3) {
      if (dateParts[0].length === 4) {
        ddmmyyyy = `${dateParts[2].padStart(2, '0')}${dateParts[1].padStart(2, '0')}${dateParts[0]}`;
      } else {
        ddmmyyyy = `${dateParts[0].padStart(2, '0')}${dateParts[1].padStart(2, '0')}${dateParts[2]}`;
      }
    } else {
      ddmmyyyy = rawDate.replace(/\D/g, '') || '25112026';
    }

    // Time formatting
    let rawTime = (el.timeInput && el.timeInput.value.trim()) || '00:00:00';
    let hhmmss = '000000';
    const timeParts = rawTime.split(':');
    if (timeParts.length >= 2) {
      const hh = timeParts[0].padStart(2, '0');
      const mm = timeParts[1].padStart(2, '0');
      const ss = timeParts.length >= 3 ? timeParts[2].padStart(2, '0') : '00';
      hhmmss = `${hh}${mm}${ss}`;
    } else {
      hhmmss = rawTime.replace(/\D/g, '') || '000000';
    }

    // Timestamp
    let previewTime = '{TIMESTAMP}';
    if (state.lastBackendDate) {
      previewTime = formatDateTime(state.lastBackendDate);
    } else {
      previewTime = new Date().toISOString().replace('T', ' ').substring(0, 19);
    }

    let res = text
      .replace(/\{IMEI\}/gi, imei)
      .replace(/\{VEHICLE_NO\}/gi, vehNo)
      .replace(/\{VEHICLE\}/gi, vehNo)
      .replace(/\{DATE_DDMMYYYY\}/gi, ddmmyyyy)
      .replace(/\{DATE\}/gi, rawDate)
      .replace(/\{TIME_HHMMSS\}/gi, hhmmss)
      .replace(/\{UTC_TIME\}/gi, rawTime)
      .replace(/\{TIME\}/gi, rawTime)
      .replace(/\{LATITUDE\}/gi, lat)
      .replace(/\{LAT\}/gi, lat)
      .replace(/\{LONGITUDE\}/gi, lon)
      .replace(/\{LONG\}/gi, lon)
      .replace(/\{LON\}/gi, lon)
      .replace(/\{TIMESTAMP\}/gi, previewTime);

    // If it is an AIS-140 $PVT packet and updateLiteralsInPvt is true, update comma fields
    if (updateLiteralsInPvt && res.startsWith('$PVT,') && res.includes(',')) {
      const fields = res.split(',');
      if (fields.length >= 14) {
        if (imei) fields[6] = imei;
        if (vehNo) fields[7] = vehNo;
        if (ddmmyyyy) fields[9] = ddmmyyyy;
        if (hhmmss) fields[10] = hhmmss;
        if (lat) fields[11] = lat;
        if (lon) fields[13] = lon;
        res = fields.join(',');
      }
    }

    return res;
  }

  function handlePasteValuesToPacket() {
    if (!el.templateArea) return;
    const current = el.templateArea.value;
    const filled = applyFormValuesToText(current, true);
    el.templateArea.value = filled;
    el.templateArea.classList.remove('is-invalid');
    updateLivePreview();
    showToast('Pasted form values (IMEI, Vehicle No, Date, Time, Coordinates) into packet!');
  }

  function updateLivePreview() {
    if (!el.templateArea) return;

    // Auto-paste current values directly into template textarea if enabled and user isn't actively typing in it
    if (el.chkAutoPasteValues && el.chkAutoPasteValues.checked && document.activeElement !== el.templateArea) {
      const synced = applyFormValuesToText(el.templateArea.value, true);
      if (synced !== el.templateArea.value) {
        el.templateArea.value = synced;
      }
    }

    const preview = applyFormValuesToText(el.templateArea.value, true);

    if (el.previewContent) el.previewContent.textContent = preview;
    if (el.section3PreviewContent) el.section3PreviewContent.textContent = preview;

    // Calculate byte size (UTF-8 encoding length)
    const byteCount = new TextEncoder().encode(preview).length;
    if (el.previewByteBadge) el.previewByteBadge.textContent = `${byteCount} Bytes`;
    if (el.section3ByteBadge) el.section3ByteBadge.textContent = `${byteCount} Bytes`;
  }

  function updateDestinationDisplay() {
    const ip = (el.destIp && el.destIp.value.trim()) || '127.0.0.1';
    const port = (el.destPort && el.destPort.value) || '8080';
    const proto = getSelectedProtocol();
    if (el.dispDest) el.dispDest.textContent = `${ip}:${port} (${proto})`;
    if (el.destBannerText) el.destBannerText.textContent = `${ip}:${port} (${proto})`;
  }

  function formatDateTime(d) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function tickServerClock() {
    if (state.lastBackendDate) {
      state.lastBackendDate = new Date(state.lastBackendDate.getTime() + 1000);
      const pad = (n) => String(n).padStart(2, '0');
      const timeStr = `${pad(state.lastBackendDate.getHours())}:${pad(state.lastBackendDate.getMinutes())}:${pad(state.lastBackendDate.getSeconds())}`;
      if (el.serverClockText) el.serverClockText.textContent = timeStr;
    }
  }

  // ==========================================================================
  // Status & Telemetry Handling
  // ==========================================================================

  function setStatus(statusName, details = '') {
    if (!el.statusBadge || !el.dispConnStatus) return;

    el.statusBadge.className = 'status-indicator-badge';
    el.dispConnStatus.textContent = statusName;

    const normalized = statusName.toLowerCase().replace(/\s+/g, '-');
    el.statusBadge.classList.add(normalized);
    el.statusBadge.textContent = statusName;

    // Protocol semantic messaging
    const proto = getSelectedProtocol();
    if (!el.deliveryNoticeText) return;

    if (statusName === 'Sent Successfully') {
      if (proto === 'TCP') {
        el.deliveryNoticeText.textContent =
          'TCP: Sockets connected and payload transmitted via sendall(). Transport delivery confirmed.';
      } else {
        el.deliveryNoticeText.textContent =
          'UDP: Datagram handed to local networking stack via sendto(). (Connectionless; delivery not guaranteed without receiver ACK).';
      }
    } else if (statusName === 'Connecting') {
      el.deliveryNoticeText.textContent = `Attempting connection to ${(el.destIp.value || 'destination').trim()}:${el.destPort.value}...`;
    } else if (statusName === 'Sending') {
      el.deliveryNoticeText.textContent = `Transmitting ${proto} datagram payload...`;
    } else if (statusName === 'Connection Failed' || statusName === 'Timeout' || statusName === 'Transmission Error') {
      el.deliveryNoticeText.textContent = details || `${statusName}: Check destination host availability, firewall, and port listener.`;
    } else {
      el.deliveryNoticeText.textContent =
        'Ready for packet transmission. Select TCP or UDP and click "Send Packet".';
    }
  }

  function showErrorAlert(title, message, details = '', shouldOpenModal = false) {
    // 1. Desktop Alert Box
    if (el.errorAlert) {
      el.errorAlert.style.display = 'flex';
      if (el.errorTitle) el.errorTitle.textContent = title;
      if (el.errorMsg) el.errorMsg.textContent = message;
      if (el.errorDetails) el.errorDetails.textContent = details;
    }

    // 2. Mobile-Visible Alert Box
    if (el.errorAlertMobile) {
      el.errorAlertMobile.style.display = 'flex';
      if (el.errorTitleMobile) el.errorTitleMobile.textContent = title;
      if (el.errorMsgMobile) el.errorMsgMobile.textContent = message;
      if (el.errorDetailsMobile) el.errorDetailsMobile.textContent = details;
    }

    // Check if recovery actions should be shown
    const isConnIssue = (title && (title.toLowerCase().includes('timeout') || title.toLowerCase().includes('failed') || title.toLowerCase().includes('error'))) ||
      (message && (message.toLowerCase().includes('timed out') || message.toLowerCase().includes('refused') || message.toLowerCase().includes('failed') || message.toLowerCase().includes('error'))) ||
      (details && (details.toLowerCase().includes('timed out') || details.toLowerCase().includes('listening') || details.toLowerCase().includes('firewall')));

    const destHost = (el.destIp ? el.destIp.value : '').trim();
    const destPort = parseInt(el.destPort ? el.destPort.value : '0', 10);
    const isLocal = destHost === '127.0.0.1' || destHost.toLowerCase() === 'localhost' || destHost === '0.0.0.0';
    const canStartCustom = isLocal && destPort > 0 && destPort !== 8080;

    if (el.alertActions) el.alertActions.style.display = isConnIssue ? 'flex' : 'none';
    if (el.alertActionsMobile) el.alertActionsMobile.style.display = isConnIssue ? 'flex' : 'none';

    // Toggle custom receiver button
    if (el.btnStartCustomReceiver) {
      el.btnStartCustomReceiver.style.display = canStartCustom ? 'inline-flex' : 'none';
      if (el.btnStartCustomReceiverText) el.btnStartCustomReceiverText.textContent = `▶ Start Receiver on Port ${destPort} & Retry`;
    }
    if (el.btnStartCustomReceiverMobile) {
      el.btnStartCustomReceiverMobile.style.display = canStartCustom ? 'inline-flex' : 'none';
      if (el.btnStartCustomReceiverTextMobile) el.btnStartCustomReceiverTextMobile.textContent = `▶ Start Receiver (${destPort}) & Send`;
    }

    // 3. Open Error Modal popup if requested
    if (shouldOpenModal) {
      openErrorModal(title, message, details, canStartCustom, destPort);
    }
  }

  function hideErrorAlert() {
    if (el.errorAlert) el.errorAlert.style.display = 'none';
    if (el.alertActions) el.alertActions.style.display = 'none';
    if (el.errorAlertMobile) el.errorAlertMobile.style.display = 'none';
    if (el.alertActionsMobile) el.alertActionsMobile.style.display = 'none';
  }

  function openErrorModal(title, message, details, canStartCustom, port) {
    if (!el.errorModal) return;
    if (el.errorModalTitle) el.errorModalTitle.textContent = title;
    if (el.errorModalSubtitle) {
      el.errorModalSubtitle.textContent = title.toLowerCase().includes('timeout')
        ? 'Destination host did not respond before timeout'
        : 'Socket connection could not be established';
    }
    if (el.errorModalMsg) el.errorModalMsg.textContent = message;
    if (el.errorModalDetails) el.errorModalDetails.textContent = details;
    if (el.errorModalDest) {
      el.errorModalDest.textContent = `${el.destIp.value}:${el.destPort.value}`;
    }
    if (el.errorModalProto) {
      const proto = getSelectedProtocol();
      el.errorModalProto.innerHTML = `<span class="protocol-badge ${proto.toLowerCase()}">${proto}</span>`;
    }
    if (el.errorModalBtnCustomRec) {
      el.errorModalBtnCustomRec.style.display = canStartCustom ? 'inline-flex' : 'none';
      if (el.errorModalBtnCustomRecText) {
        el.errorModalBtnCustomRecText.textContent = `▶ Start Receiver on Port ${port} & Retry`;
      }
    }
    el.errorModal.style.display = 'flex';
  }

  function closeErrorModal() {
    if (el.errorModal) el.errorModal.style.display = 'none';
  }

  function showToast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.add('show');
    setTimeout(() => {
      el.toast.classList.remove('show');
    }, 2800);
  }

  function extractErrorMessage(data, fallback = 'Operation failed.') {
    if (!data) return fallback;
    if (data.message) return data.message;
    if (data.detail) {
      if (typeof data.detail === 'string') return data.detail;
      if (Array.isArray(data.detail)) {
        return data.detail.map(d => {
          const loc = Array.isArray(d.loc) && d.loc.length > 1 ? `[${d.loc[1]}]: ` : '';
          return `${loc}${d.msg || JSON.stringify(d)}`;
        }).join('; ');
      }
      if (typeof data.detail === 'object') {
        return data.detail.message || data.detail.msg || JSON.stringify(data.detail);
      }
    }
    if (data.error) return data.error;
    return fallback;
  }

  // ==========================================================================
  // Backend Communication & API Calls
  // ==========================================================================

  async function checkBackendHealth() {
    try {
      const res = await fetch(`${API_BASE}/info`, { method: 'GET' });
      if (res.ok) {
        const data = await res.json();
        state.backendOnline = true;
        // Parse backend timestamp (YYYY-MM-DD HH:MM:SS)
        if (data.backend_time) {
          const parts = data.backend_time.split(/[- :]/);
          if (parts.length >= 6) {
            state.lastBackendDate = new Date(
              parseInt(parts[0], 10),
              parseInt(parts[1], 10) - 1,
              parseInt(parts[2], 10),
              parseInt(parts[3], 10),
              parseInt(parts[4], 10),
              parseInt(parts[5], 10)
            );
          }
        }
        if (el.backendStatusPill) el.backendStatusPill.className = 'server-status-pill';
        if (el.backendStatusText) el.backendStatusText.textContent = 'Backend Online';
        if (el.serverClockText && data.backend_time) {
          el.serverClockText.textContent = data.backend_time.split(' ')[1] || data.backend_time;
        }

        // Sync QR code and mobile preview URL
        const isPublicFrontend = window.location.protocol.startsWith('http')
          && window.location.hostname !== 'localhost'
          && window.location.hostname !== '127.0.0.1';
        const mobilePreviewUrl = isPublicFrontend
          ? `${window.location.origin}/`
          : (data.mobile_url || '');

        if (mobilePreviewUrl) {
          if (el.qrUrlInput && el.qrUrlInput.value !== mobilePreviewUrl) {
            el.qrUrlInput.value = mobilePreviewUrl;
          }
          if (el.btnOpenMobileUrl) {
            el.btnOpenMobileUrl.href = mobilePreviewUrl;
          }
          if (el.qrNetworkLabel) {
            el.qrNetworkLabel.textContent = isPublicFrontend
              ? 'Public HTTPS Live'
              : (data.lan_ip ? `Wi-Fi: ${data.lan_ip}` : 'Wi-Fi LAN Active');
          }
          if (el.qrCodeImg && (!el.qrCodeImg.dataset.loadedUrl || el.qrCodeImg.dataset.loadedUrl !== mobilePreviewUrl)) {
            el.qrCodeImg.dataset.loadedUrl = mobilePreviewUrl;
            el.qrCodeImg.src = `${API_BASE}/qr-code?url=${encodeURIComponent(mobilePreviewUrl)}`;
          }
        }

        // Keep built-in test receiver banner hidden; update metadata only if needed
        if (data.mock_receiver_active && el.receiverLastPktText) {
          if (data.mock_last_packet) {
            const pkt = data.mock_last_packet;
            const timeOnly = pkt.received_at ? (pkt.received_at.split(' ')[1] || pkt.received_at) : '';
            el.receiverLastPktText.textContent = `Last: "${pkt.payload}" (${pkt.bytes}B via ${pkt.protocol} at ${timeOnly})`;
          } else {
            el.receiverLastPktText.textContent = `Listening on port ${data.mock_receiver_port || 8080} (TCP + UDP) - Ready for test packets`;
          }
        }
      } else {
        markBackendOffline();
      }
    } catch {
      markBackendOffline();
    }
  }

  function markBackendOffline() {
    state.backendOnline = false;
    if (el.backendStatusPill) el.backendStatusPill.className = 'server-status-pill offline';
    if (el.backendStatusText) el.backendStatusText.textContent = 'Backend Offline';
  }

  async function handleSendClick() {
    if (state.isSending) return;

    if (!validateInputs()) return;

    if (el.chkRepeatMode && el.chkRepeatMode.checked) {
      startRepeatTransmission();
    } else {
      await executePacketTransmission();
    }
  }

  async function executePacketTransmission() {
    state.isSending = true;
    hideErrorAlert();
    setSendingUIState(true);
    setStatus('Connecting');

    const proto = getSelectedProtocol();
    const payload = {
      ip_address: el.destIp.value.trim(),
      port: parseInt(el.destPort.value, 10),
      protocol: proto,
      imei: el.imeiInput.value.trim() || '123456789012345',
      vehicle_no: (el.vehicleNoInput ? el.vehicleNoInput.value.trim() : '') || 'RJ40GA5790',
      date: (el.dateInput ? el.dateInput.value.trim() : ''),
      utc_time: (el.timeInput ? el.timeInput.value.trim() : ''),
      latitude: isNaN(parseFloat(el.latInput.value)) ? 17.3850 : parseFloat(el.latInput.value),
      longitude: isNaN(parseFloat(el.lonInput.value)) ? 78.4867 : parseFloat(el.lonInput.value),
      packet_template: el.templateArea.value,
      timeout: el.timeoutInput ? (parseFloat(el.timeoutInput.value) || 4.0) : 4.0
    };

    let alertMessage = '';

    try {
      setStatus('Sending');
      const response = await fetch(`${API_BASE}/send-packet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await response.json();

      if (response.ok && data.success) {
        if (el.dispTimestamp) el.dispTimestamp.textContent = data.timestamp;
        if (el.dispBytes) el.dispBytes.textContent = `${data.bytes_transmitted} Bytes`;
        setStatus('Sent Successfully');
        addHistoryEntry(data);
        showToast(`Packet sent successfully (${data.bytes_transmitted} B)`);
        openSuccessModal(data);
        alertMessage = `Packet Sent Successfully!\n\nStatus: ${data.status || 'Sent Successfully'}\nBytes Transmitted: ${data.bytes_transmitted} Bytes\nTimestamp: ${data.timestamp}`;
      } else {
        const statusType = data.status || 'Connection Failed';
        const errMsg = extractErrorMessage(data, 'Failed to transmit packet to destination.');
        setStatus(statusType, errMsg);
        if (el.dispTimestamp) el.dispTimestamp.textContent = data.timestamp || '--';
        if (el.dispBytes) el.dispBytes.textContent = '0 Bytes';
        showErrorAlert(
          statusType,
          errMsg,
          data.details || 'Verify destination IP, port availability, firewall settings, and allowlist rules.',
          true
        );
        showToast(`${statusType}: ${errMsg.substring(0, 48)}...`);
        addHistoryEntry({
          timestamp: data.timestamp || formatDateTime(new Date()),
          protocol: payload.protocol,
          destination_ip: payload.ip_address,
          destination_port: payload.port,
          vehicle_no: payload.vehicle_no,
          status: statusType,
          bytes_transmitted: 0,
          packet_data: data.packet_data || 'Transmission failed before assembly.',
          message: errMsg
        });
        alertMessage = `Packet Send Failed!\n\nStatus: ${statusType}\nReason: ${errMsg}`;
      }
    } catch (err) {
      const errStatus = 'Transmission Error';
      setStatus(errStatus);
      showErrorAlert('Network / API Error', `Could not reach backend API at ${API_BASE}. Ensure server is running. (${err.message})`, '', true);
      showToast('Backend API Error: Server unreachable.');
      alertMessage = `Packet Send Failed!\n\nStatus: ${errStatus}\nReason: Could not reach backend API (${err.message})`;
    } finally {
      state.isSending = false;
      setSendingUIState(false);
    }

    if (alertMessage) {
      window.alert(alertMessage);
    }
  }

  function setSendingUIState(sending) {
    if (el.btnSendPacket) el.btnSendPacket.disabled = sending;
    if (el.btnTestConn) el.btnTestConn.disabled = sending;
    if (el.btnResetForm) el.btnResetForm.disabled = sending;
    if (el.sendSpinner) el.sendSpinner.style.display = sending ? 'inline-block' : 'none';
    if (el.sendIcon) el.sendIcon.style.display = sending ? 'none' : 'inline-block';
    if (el.sendBtnLabel) el.sendBtnLabel.textContent = sending ? 'Transmitting...' : 'Send Packet';
  }

  // ==========================================================================
  // Repeat Transmission Mode
  // ==========================================================================

  function startRepeatTransmission() {
    state.repeatActive = true;
    state.repeatCount = 0;
    state.repeatMax = parseInt(el.repeatLimit.value, 10) || 5;
    const intervalSec = Math.max(1, parseInt(el.repeatInterval.value, 10) || 3);

    if (el.btnStopRepeat) el.btnStopRepeat.style.display = 'inline-flex';
    if (el.btnSendPacket) el.btnSendPacket.style.display = 'none';

    sendRepeatCycle();

    state.repeatTimer = setInterval(() => {
      if (state.repeatCount >= state.repeatMax) {
        stopRepeatTransmission();
        showToast(`Completed repeat sequence of ${state.repeatMax} packets.`);
        return;
      }
      sendRepeatCycle();
    }, intervalSec * 1000);
  }

  async function sendRepeatCycle() {
    if (!state.repeatActive) return;
    state.repeatCount++;
    showToast(`Sending repeat packet ${state.repeatCount}/${state.repeatMax}...`);
    await executePacketTransmission();
  }

  function stopRepeatTransmission() {
    state.repeatActive = false;
    if (state.repeatTimer) {
      clearInterval(state.repeatTimer);
      state.repeatTimer = null;
    }
    if (el.btnStopRepeat) el.btnStopRepeat.style.display = 'none';
    if (el.btnSendPacket) el.btnSendPacket.style.display = 'inline-flex';
    showToast('Repeat transmission stopped.');
  }

  // ==========================================================================
  // Connection Test Option
  // ==========================================================================

  async function handleTestConnection() {
    if (state.isTesting) return;

    const ip = el.destIp.value.trim();
    const port = parseInt(el.destPort.value, 10);
    const proto = getSelectedProtocol();

    if (!ip || isNaN(port) || port < 1 || port > 65535) {
      showErrorAlert('Test Connection Error', 'Please specify a valid Destination IP and Port first.');
      return;
    }

    state.isTesting = true;
    el.btnTestConn.disabled = true;
    hideErrorAlert();
    setStatus('Connecting');

    try {
      const response = await fetch(`${API_BASE}/test-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip_address: ip,
          port: port,
          protocol: proto,
          timeout: el.timeoutInput ? (parseFloat(el.timeoutInput.value) || 3.0) : 3.0
        })
      });

      const data = await response.json();
      if (response.ok && data.success) {
        setStatus(data.status || 'Connected');
        showToast(`Connection test passed: ${data.message}`);
      } else {
        const errMsg = extractErrorMessage(data, 'Destination test failed.');
        setStatus(data.status || 'Connection Failed', errMsg);
        showErrorAlert('Connection Test Failed', errMsg, data.details || '', true);
      }
    } catch (err) {
      setStatus('Connection Failed');
      showErrorAlert('Connection Test Error', `Could not execute connection test: ${err.message}`, '', true);
    } finally {
      state.isTesting = false;
      el.btnTestConn.disabled = false;
    }
  }

  // ==========================================================================
  // Form Actions: Reset, Copy
  // ==========================================================================

  function handleResetForm() {
    const destCfg = state.defaultDest || { ip: '127.0.0.1', port: '8080', protocol: 'TCP', timeout: '4.0' };
    el.destIp.value = destCfg.ip;
    el.destPort.value = destCfg.port;
    if (el.timeoutInput) el.timeoutInput.value = destCfg.timeout;
    const protoRadio = document.querySelector(`input[name="protocol"][value="${destCfg.protocol}"]`);
    if (protoRadio) protoRadio.checked = true;
    applyProtocolSelection(destCfg.protocol);

    el.imeiInput.value = '123456789012345';
    if (el.vehicleNoInput) el.vehicleNoInput.value = 'RJ40GA5790';
    initDateTimePickers();
    el.latInput.value = '17.3850';
    el.lonInput.value = '78.4867';

    if (el.templatePresetSelect) el.templatePresetSelect.value = 'ais140';
    el.templateArea.value = TEMPLATE_PRESETS.ais140;
    try {
      localStorage.removeItem('iot_packet_template');
    } catch {
      // Ignore storage errors
    }
    document.querySelectorAll('.preset-pill[data-lat][data-lon]').forEach((p, idx) => p.classList.toggle('active', idx === 0));

    [el.destIp, el.destPort, el.imeiInput, el.vehicleNoInput, el.dateInput, el.timeInput, el.latInput, el.lonInput, el.templateArea].forEach(i => {
      if (i) i.classList.remove('is-invalid');
    });

    updateImeiCounter();
    updateLivePreview();
    updateDestinationDisplay();
    setStatus('Ready');
    hideErrorAlert();
    showToast('Form reset to default AIS-140 configuration.');
  }

  function handleCopyPreview() {
    const text = el.previewContent.textContent;
    if (!text) return;

    navigator.clipboard.writeText(text).then(() => {
      if (el.copyPreviewText) el.copyPreviewText.textContent = 'Copied!';
      showToast('Packet preview copied to clipboard.');
      setTimeout(() => {
        if (el.copyPreviewText) el.copyPreviewText.textContent = 'Copy';
      }, 2000);
    }).catch(() => {
      showToast('Failed to copy to clipboard.');
    });
  }

  // ==========================================================================
  // Transmission History
  // ==========================================================================

  async function fetchHistory() {
    try {
      const res = await fetch(`${API_BASE}/history`);
      if (res.ok) {
        const data = await res.json();
        state.history = data.history || [];
        renderHistoryTable();
      }
    } catch {
      // Standalone mode fallback
    }
  }

  function addHistoryEntry(entry) {
    state.history.unshift(entry);
    if (state.history.length > 50) state.history.pop();
    renderHistoryTable();
  }

  function renderHistoryTable() {
    if (!el.historyTable || !el.historyBody) return;
    if (el.historyCount) el.historyCount.textContent = `${state.history.length} records`;
    if (el.mobileHistoryBadge) el.mobileHistoryBadge.textContent = state.history.length;
    if (el.headerHistoryBadge) el.headerHistoryBadge.textContent = state.history.length;

    if (state.history.length === 0) {
      el.historyBody.innerHTML = `
        <tr class="empty-row">
          <td colspan="8">No packet transmissions yet. Configure parameters and click 'Send Packet'.</td>
        </tr>
      `;
      return;
    }

    el.historyBody.innerHTML = state.history.map((item, idx) => {
      const isSuccess = item.status === 'Sent Successfully' || item.status === 'Connected';
      const statusClass = isSuccess ? 'status-tag success' : 'status-tag fail';
      const timeStr = item.timestamp ? item.timestamp.split(' ')[1] || item.timestamp : '--';
      const cleanSnippet = escapeHtml(item.packet_data || item.message || '');
      const proto = item.protocol || 'TCP';
      const vehNo = item.vehicle_no || '--';

      return `
        <tr>
          <td class="font-mono">${timeStr}</td>
          <td><span class="protocol-badge ${proto.toLowerCase()}">${proto}</span></td>
          <td class="font-mono">${item.destination_ip}:${item.destination_port}</td>
          <td class="font-mono">${escapeHtml(vehNo)}</td>
          <td><span class="${statusClass}">${item.status}</span></td>
          <td class="font-mono">${item.bytes_transmitted || 0} B</td>
          <td><span class="packet-snippet" title="${cleanSnippet}">${cleanSnippet}</span></td>
          <td>
            <div style="display:flex;gap:4px;">
              <button type="button" class="table-action-btn load-btn" data-load-idx="${idx}" title="Load into form">Load</button>
              <button type="button" class="table-action-btn" data-copy-idx="${idx}" title="Copy packet data">Copy</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    // Attach copy actions
    el.historyBody.querySelectorAll('[data-copy-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.copyIdx, 10);
        const record = state.history[idx];
        if (record && record.packet_data) {
          navigator.clipboard.writeText(record.packet_data).then(() => {
            showToast('Packet data copied from history.');
          });
        }
      });
    });

    // Attach load configuration actions
    el.historyBody.querySelectorAll('[data-load-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.loadIdx, 10);
        const record = state.history[idx];
        if (record) {
          if (record.destination_ip) el.destIp.value = record.destination_ip;
          if (record.destination_port) el.destPort.value = record.destination_port;
          if (record.protocol) {
            const rad = document.querySelector(`input[name="protocol"][value="${record.protocol.toUpperCase()}"]`);
            if (rad) {
              rad.checked = true;
              applyProtocolSelection(record.protocol);
            }
          }
          if (record.vehicle_no && el.vehicleNoInput) {
            el.vehicleNoInput.value = record.vehicle_no;
            el.vehicleNoInput.classList.remove('is-invalid');
          }
          if (record.imei && el.imeiInput) {
            el.imeiInput.value = record.imei;
            el.imeiInput.classList.remove('is-invalid');
            updateImeiCounter();
          }
          updateLivePreview();
          updateDestinationDisplay();
          closeHistoryModal();
          showToast(`Loaded configuration from history (${record.protocol || 'TCP'}).`);
        }
      });
    });
  }

  async function handleClearHistory() {
    state.history = [];
    renderHistoryTable();
    try {
      await fetch(`${API_BASE}/history`, { method: 'DELETE' });
    } catch {
      // Backend offline
    }
    showToast('Transmission history cleared.');
  }

  // ==========================================================================
  // Mobile Tab Navigation
  // ==========================================================================

  function switchMobileTab(tabName) {
    if (!tabName) return;
    if (el.mobileTabs) {
      el.mobileTabs.forEach(t => {
        t.classList.toggle('active', t.dataset.tab === tabName);
      });
    }

    const paneMap = {
      send: el.paneSend,
      info: el.paneInfo,
      monitor: el.paneMonitor,
      history: el.paneHistory
    };

    Object.entries(paneMap).forEach(([name, pane]) => {
      if (pane) {
        if (name === tabName) {
          pane.classList.add('active');
        } else {
          pane.classList.remove('active');
        }
      }
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ==========================================================================
  // Success Popup Modal
  // ==========================================================================

  function openSuccessModal(data) {
    if (!el.successModal) return;

    if (el.modalPayloadText) {
      el.modalPayloadText.textContent = data.packet_data || el.previewContent.textContent;
    }
    if (el.modalSubtitle) {
      el.modalSubtitle.textContent = data.delivery_guarantee || 'Transmitted to destination socket';
    }
    if (el.modalDest) {
      el.modalDest.textContent = `${data.destination_ip || el.destIp.value}:${data.destination_port || el.destPort.value}`;
    }
    if (el.modalVehicle) {
      el.modalVehicle.textContent = data.vehicle_no || (el.vehicleNoInput ? el.vehicleNoInput.value : '--');
    }
    if (el.modalProto) {
      const proto = (data.protocol || getSelectedProtocol()).toUpperCase();
      el.modalProto.innerHTML = `<span class="protocol-badge ${proto.toLowerCase()}">${proto}</span>`;
    }
    if (el.modalBytes) {
      el.modalBytes.textContent = `${data.bytes_transmitted || 0} Bytes`;
    }
    if (el.modalLatency) {
      const latVal = (data.total_time_ms !== undefined && data.total_time_ms !== null)
        ? data.total_time_ms.toFixed(1)
        : ((data.connection_time_ms !== undefined && data.connection_time_ms !== null)
          ? data.connection_time_ms.toFixed(1)
          : '1.2');
      el.modalLatency.textContent = `${latVal} ms`;
    }
    if (el.modalTimestamp) {
      el.modalTimestamp.textContent = data.timestamp || formatDateTime(new Date());
    }

    el.successModal.style.display = 'flex';
  }

  function closeSuccessModal() {
    if (el.successModal) {
      el.successModal.style.display = 'none';
    }
  }

  function handleCopyModalPayload() {
    const text = el.modalPayloadText ? el.modalPayloadText.textContent : '';
    if (!text) return;

    navigator.clipboard.writeText(text).then(() => {
      if (el.modalCopyText) el.modalCopyText.textContent = 'Copied!';
      showToast('Payload copied to clipboard.');
      setTimeout(() => {
        if (el.modalCopyText) el.modalCopyText.textContent = 'Copy';
      }, 2000);
    }).catch(() => {
      showToast('Failed to copy to clipboard.');
    });
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Kickstart on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
