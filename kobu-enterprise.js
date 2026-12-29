/* ============================================================================
   KOBU ENTERPRISE V2 CONTROLLER (kobu-enterprise.js)
   - Smooth Inline SPA Router (Dashboard, Infographic, GIS, Registry, ADS-B,
     Analytics, Telemetry, ULog Studio, KML OCR, Regulations, Settings, Profile, Admin)
   - 3 Dashboard Display Modes: V3 (Aviation Sky), V2 (Mission Control), V1 (Klasik)
   - Full Enterprise Permit Registry Data Table + CSV Export + Pagination
   - Live Chart.js Infographic Poster (4 Charts + PNG Export) & Analytics Trends
   - Unified Light Slate & Pure Dark OLED (#000000) Theme Controller
   ============================================================================ */

(function () {
  'use strict';

  // ── Persistent Settings State ──────────────────────────────────────────────
  let currentView = 'dashboard';
  let dashboardMode = localStorage.getItem('puta_dashboard_mode') || 'v3';
  let opSettings = {
    expiryDays: 14,
    stdCeiling: 400,
    kkopRadius: 25
  };
  try {
    const savedOp = localStorage.getItem('puta_op_settings');
    if (savedOp) Object.assign(opSettings, JSON.parse(savedOp));
  } catch (_) {}

  // Registry Table Pagination State
  let regPage = 1;
  let regPageSize = 25;

  // Chart & Overview Map Instances
  let overviewMiniMap = null;
  let overviewLayerGroup = null;
  let infoCharts = {};
  let analyticsCharts = {};
  let analyticsYearlyType = 'bar';

  // Metadata for Breadcrumbs
  const VIEW_META = {
    dashboard:   { section: 'Navigasi Utama',            title: 'Dashboard' },
    infographic: { section: 'Navigasi Utama',            title: 'Infographic' },
    gis:         { section: 'Pengawasan',                title: 'GIS Airspace Map' },
    registry:    { section: 'Pengawasan',                title: 'Data Lengkap Perizinan' },
    adsb:        { section: 'Pengawasan',                title: 'ADS-B Live Radar' },
    analytics:   { section: 'Pengendalian & Audit',      title: 'Analytics & Tren' },
    telemetry:   { section: 'Pengendalian & Audit',      title: 'Flight Telemetry Analyzer' },
    ulg:         { section: 'Pengendalian & Audit',      title: 'Universal Flight Inspector Studio' },
    kml:         { section: 'Pengendalian & Audit',      title: 'KML & NOTAM Converter' },
    regulations: { section: 'Pengendalian & Audit',      title: 'Regulasi Penerbangan (CASR 107)' },
    settings:    { section: 'Sistem & Pengaturan',       title: 'Pengaturan' },
    author:      { section: 'Sistem & Pengaturan',       title: 'Profil Pengembang & Lisensi' },
    admin:       { section: 'Sistem & Pengaturan',       title: 'Admin Approval & Diagnostics' }
  };

  // Dockable Modals Map
  const DOCKED_MODALS = {
    adsb:        'adsb-modal',
    telemetry:   'telemetry-modal',
    ulg:         'ulg-converter-modal',
    kml:         'kml-converter-modal',
    regulations: 'regulations-modal',
    author:      'author-modal',
    admin:       'admin-modal'
  };

  // ── Helper Utilities ───────────────────────────────────────────────────────
  function getPermitsList() {
    return (typeof permits !== 'undefined' && Array.isArray(permits)) ? permits : [];
  }

  function statusOf(p) {
    if (typeof getPermitCategory === 'function') return getPermitCategory(p);
    if (typeof getPermitStatus === 'function') {
      const s = getPermitStatus(p);
      if (s === 'STANDBY') return 'ACTIVE';
      return s;
    }
    const today = new Date().toLocaleDateString('en-CA');
    if (today < p.date_start) return 'PENDING';
    if (today > p.date_end) return 'EXPIRED';
    return 'ACTIVE';
  }

  function hasOfficialPolygon(p) {
    if (!p) return false;
    if (typeof countCoordinatesVertices === 'function') {
      return countCoordinatesVertices(p.coordinates) >= 3;
    }
    return Array.isArray(p.coordinates) && p.coordinates.length >= 3;
  }

  function daysUntilEnd(p) {
    if (!p || !p.date_end) return 999;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const end = new Date(p.date_end + 'T00:00:00');
    return Math.round((end - now) / (1000 * 60 * 60 * 24));
  }

  function classifyProvince(loc) {
    const s = (loc || '').toLowerCase();
    if (/padang|pesisir|solok|bukittinggi|minangkabau|mukomuko|siti nurbaya|sumbar/.test(s)) return 'Sumatera Barat';
    if (/jambi|muaro|merlung|tanjung jabung|sekernan|kerinci|bungo/.test(s)) return 'Jambi';
    if (/palembang|muara enim|tanjung enim|lahat|oki|ogan|musi|kayu agung|benakat|subanjeriji|sumsel/.test(s)) return 'Sumatera Selatan';
    if (/bangka|belitung|pangkal|timah/.test(s)) return 'Bangka Belitung';
    if (/bengkulu|tlb|manjunto/.test(s)) return 'Bengkulu';
    return 'Lintas Sumatera / Lainnya';
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ── Undock All Inline Modals Safely ────────────────────────────────────────
  function undockAllModals() {
    Object.entries(DOCKED_MODALS).forEach(([key, modalId]) => {
      const el = document.getElementById(modalId);
      if (!el) return;
      if (el.classList.contains('kobu-inline-docked')) {
        el.classList.remove('kobu-inline-docked');
        el.classList.add('hidden', 'opacity-0');
        if (key === 'adsb' && typeof closeAdsbMonitor === 'function') {
          try { closeAdsbMonitor(); } catch (_) {}
        }
      }
    });
  }

  // ── Main Smooth SPA Router ─────────────────────────────────────────────────
  window.switchKobuView = function (viewId, optionalFilter) {
    if (!VIEW_META[viewId]) viewId = 'dashboard';
    currentView = viewId;

    // 1. Undock any previously docked tool page
    undockAllModals();

    // 2. Hide all standard workspace pages & GIS container
    document.querySelectorAll('[data-kobu-page]').forEach((page) => {
      page.classList.add('hidden');
      page.classList.remove('kobu-view-animate');
    });
    const gisWorkspace = document.getElementById('app-workspace-container');
    if (gisWorkspace) {
      gisWorkspace.classList.add('hidden');
      gisWorkspace.classList.remove('kobu-view-animate');
    }

    // 3. Update Breadcrumb & Active Sidebar Pill
    const meta = VIEW_META[viewId];
    const secEl = document.getElementById('kobu-breadcrumb-section');
    const pageEl = document.getElementById('kobu-breadcrumb-page');
    if (secEl) secEl.textContent = meta.section;
    if (pageEl) pageEl.textContent = meta.title;

    document.querySelectorAll('#kobu-sidebar .sidebar-nav-btn').forEach((btn) => {
      const target = btn.getAttribute('data-kobu-nav');
      const isActive = target === viewId;
      btn.classList.remove('bg-slate-900', 'text-white', 'shadow-2xs');
      if (btn.id !== 'sidebar-nav-admin') {
        btn.classList.add('text-slate-600', 'hover:text-slate-900', 'hover:bg-slate-100');
      }
      if (isActive) {
        btn.classList.remove('text-slate-600', 'hover:text-slate-900', 'hover:bg-slate-100');
        btn.classList.add('bg-slate-900', 'text-white', 'shadow-2xs');
      }
    });

    // 4. Mount Requested View Inline
    if (DOCKED_MODALS[viewId]) {
      const modalId = DOCKED_MODALS[viewId];
      const modalEl = document.getElementById(modalId);
      const host = document.getElementById('kobu-content-host');
      if (modalEl && host) {
        if (modalEl.parentElement !== host) {
          host.appendChild(modalEl);
        }
        // Trigger native initializer first so state/maps/tabs populate cleanly
        if (viewId === 'adsb' && typeof openAdsbMonitor === 'function') openAdsbMonitor();
        else if (viewId === 'telemetry' && typeof openTelemetryAnalyzer === 'function') openTelemetryAnalyzer();
        else if (viewId === 'ulg' && typeof openUlgConverterModal === 'function') openUlgConverterModal();
        else if (viewId === 'kml' && typeof openConverterModal === 'function') openConverterModal();
        else if (viewId === 'regulations' && typeof openRegulationsLibrary === 'function') openRegulationsLibrary();
        else if (viewId === 'author' && typeof openAuthorModal === 'function') openAuthorModal();
        else if (viewId === 'admin' && typeof openAdminModal === 'function') openAdminModal();

        modalEl.classList.remove('hidden', 'opacity-0');
        modalEl.classList.add('kobu-inline-docked');

        // Ensure inner maps resize cleanly after docking
        setTimeout(() => {
          window.dispatchEvent(new Event('resize'));
          if (typeof adsbMap !== 'undefined' && adsbMap && adsbMap.invalidateSize) {
            adsbMap.invalidateSize();
          }
        }, 120);
      }
      return;
    }

    if (viewId === 'gis') {
      if (gisWorkspace) {
        gisWorkspace.classList.remove('hidden');
        gisWorkspace.classList.add('kobu-view-animate');
        if (optionalFilter) {
          const btnMap = {
            All: 'status-all',
            ACTIVE: 'status-active',
            PENDING: 'status-pending',
            EXPIRED: 'status-expired'
          };
          const fBtn = document.getElementById(btnMap[optionalFilter]);
          if (fBtn) fBtn.click();
        }
        setTimeout(() => {
          if (typeof map !== 'undefined' && map && typeof map.invalidateSize === 'function') {
            map.invalidateSize({ animate: false });
          }
        }, 80);
      }
      return;
    }

    const pageNode = document.querySelector(`[data-kobu-page="${viewId}"]`);
    if (pageNode) {
      pageNode.classList.remove('hidden');
      void pageNode.offsetWidth;
      pageNode.classList.add('kobu-view-animate');
    }

    if (viewId === 'dashboard') {
      refreshDashboardData();
      setTimeout(initOrRefreshOverviewMap, 90);
    } else if (viewId === 'registry') {
      if (optionalFilter === 'HIGH_ALT') {
        const gf = document.getElementById('reg-filter-geo');
        if (gf) gf.value = 'HIGH_ALT';
      }
      regPage = 1;
      window.renderKobuRegistryTable();
    } else if (viewId === 'infographic') {
      setTimeout(renderInfographicPage, 60);
    } else if (viewId === 'analytics') {
      setTimeout(renderAnalyticsPage, 60);
    } else if (viewId === 'settings') {
      syncSettingsUI();
    }
  };

  // Override legacy showPortal / showDashboard so existing buttons route through our smooth SPA router
  window.showPortal = function () {
    window.switchKobuView('dashboard');
  };
  window.showDashboard = function () {
    window.switchKobuView('gis');
  };

  // Open Add Permit Modal from any screen
  window.openAddPermitFromAnywhere = function () {
    const addBtn = document.getElementById('btn-add-permit');
    if (addBtn) addBtn.click();
  };

  // Inspect a specific permit directly on the GIS Map
  window.inspectPermitOnGis = function (permitId) {
    const list = getPermitsList();
    const target = list.find((p) => p.permit_id === permitId);
    window.switchKobuView('gis', 'All');
    const allYear = document.getElementById('tab-all');
    if (allYear) allYear.click();
    if (target && typeof selectPermitCard === 'function') {
      setTimeout(() => selectPermitCard(target), 140);
    }
  };

  // Open a permit's PDF document
  window.openKobuPermitPdf = function (permitId) {
    const list = getPermitsList();
    const p = list.find((item) => item.permit_id === permitId);
    if (!p) return;
    if (window.api && window.api.openPDF && p.file_name) {
      window.api.openPDF(p.file_name, p.year);
    } else if (typeof showToast === 'function') {
      showToast('File PDF izin tidak tersedia.', 'warning');
    }
  };

  // ── 3-Mode Dashboard Controller (V3 Aviation Sky, V2 Mission Control, V1) ──
  window.setKobuDashboardMode = function (mode) {
    if (!['v3', 'v2', 'v1'].includes(mode)) mode = 'v3';
    dashboardMode = mode;
    localStorage.setItem('puta_dashboard_mode', mode);
    applyDashboardModeLayout();
    syncSettingsUI();
    if (typeof showToast === 'function') {
      const labels = {
        v3: 'V3 (Aviation Sky)',
        v2: 'V2 (Compact Table)',
        v1: 'V1 (Klasik)'
      };
      showToast(`Mode tampilan dashboard diubah ke ${labels[mode]}`, 'info');
    }
  };

  function applyDashboardModeLayout() {
    const hV3 = document.getElementById('kobu-hero-v3');
    const hV2 = document.getElementById('kobu-hero-v2');
    const hV1 = document.getElementById('kobu-hero-v1');
    const barWrap = document.getElementById('dash-compliance-bar-wrap');
    const v2Dispatch = document.getElementById('kobu-v2-dispatch-card');
    const annCol = document.getElementById('kobu-announcements-col');
    const mapCol = document.getElementById('kobu-overview-map-col');
    const badge = document.getElementById('kobu-topbar-mode-badge');

    if (hV3) hV3.classList.toggle('hidden', dashboardMode !== 'v3');
    if (hV2) hV2.classList.toggle('hidden', dashboardMode !== 'v2');
    if (hV1) hV1.classList.toggle('hidden', dashboardMode !== 'v1');

    // V1 Klasik hides the progress bar; V3 & V2 show it
    if (barWrap) barWrap.classList.toggle('hidden', dashboardMode === 'v1');

    // V2 Mission Control shows the live Dispatch Matrix table
    if (v2Dispatch) v2Dispatch.classList.toggle('hidden', dashboardMode !== 'v2');

    // V3 shows split Announcements + Map; V2 & V1 show Full-Width Map
    if (annCol && mapCol) {
      if (dashboardMode === 'v3') {
        annCol.classList.remove('hidden');
        mapCol.classList.remove('lg:col-span-12');
        mapCol.classList.add('lg:col-span-7');
      } else {
        annCol.classList.add('hidden');
        mapCol.classList.remove('lg:col-span-7');
        mapCol.classList.add('lg:col-span-12');
      }
    }

    if (badge) {
      badge.textContent = dashboardMode.toUpperCase();
    }
    document.querySelectorAll('[data-popover-mode]').forEach((item) => {
      item.setAttribute('aria-checked', String(item.getAttribute('data-popover-mode') === dashboardMode));
    });

    if (overviewMiniMap) {
      setTimeout(() => overviewMiniMap.invalidateSize(), 80);
    }
  }

  // ── Dashboard Live Data Computation ────────────────────────────────────────
  function refreshDashboardData() {
    const all = getPermitsList();
    const total = all.length;

    let activeAll = 0, pendingAll = 0, expiredAll = 0;
    const uniquePilots = new Set();
    const uniqueAircraft = new Set();
    let polyAll = 0, notamAll = 0, kkopNearCount = 0;
    let count2026 = 0;

    all.forEach((p) => {
      const st = statusOf(p);
      if (st === 'ACTIVE') activeAll++;
      else if (st === 'PENDING') pendingAll++;
      else expiredAll++;

      if (String(p.year) === '2026') count2026++;
      if (hasOfficialPolygon(p)) polyAll++;
      if (p.notam_file || p.notam_reference || (Array.isArray(p.notams) && p.notams.length > 0)) notamAll++;

      if (Array.isArray(p.pilot_name)) {
        p.pilot_name.forEach((n) => { if (n && n.trim()) uniquePilots.add(n.trim().toLowerCase()); });
      }
      if (Array.isArray(p.puta_registry)) {
        p.puta_registry.forEach((r) => { if (r && r.trim()) uniqueAircraft.add(r.trim().toLowerCase()); });
      }
      if (typeof isPermitNearAirport === 'function' && typeof REGION_AIRPORTS !== 'undefined' && Array.isArray(REGION_AIRPORTS)) {
        const radiusMeters = (Number(opSettings.kkopRadius) || 25) * 1000;
        if (REGION_AIRPORTS.some((ap) => isPermitNearAirport(p, ap, radiusMeters))) kkopNearCount++;
      }
    });

    // Update Topbar & Sidebar Badges
    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setTxt('kobu-top-active', activeAll);
    setTxt('kobu-top-pending', pendingAll);
    setTxt('kobu-top-expired', expiredAll);
    setTxt('sidebar-badge-total-permits', total);

    // Top 4 KPI Cards
    setTxt('dash-kpi-total', total);
    setTxt('dash-kpi-yoy-pill', `↑ +${count2026} di 2026`);
    setTxt('dash-kpi-pilots', uniquePilots.size);
    setTxt('dash-kpi-aircraft', uniqueAircraft.size);
    const polyPctAll = total > 0 ? ((polyAll / total) * 100).toFixed(1) : '0.0';
    setTxt('dash-kpi-poly-rate', `${polyPctAll}%`);
    setTxt('dash-kpi-poly-sub', `${polyAll} Poligon Resmi • ${notamAll} NOTAM AirNav`);

    // Officer Greeting Sync
    const emailTxt = (document.getElementById('user-display-email')?.textContent || '').trim();
    const roleTxt = (document.getElementById('user-display-role')?.textContent || '').trim();
    const displayName = (emailTxt && emailTxt !== '-') ? emailTxt.split('@')[0].toUpperCase() : 'INSPEKTUR OBU VI';
    setTxt('v3-officer-badge', `PETUGAS: ${displayName}${roleTxt && roleTxt !== '-' ? ' • ' + roleTxt.toUpperCase() : ''}`);
    setTxt('v2-greeting-title', `Selamat Bertugas, ${displayName}`);
    setTxt('v1-greeting-title', `Selamat Datang, ${displayName}`);

    // Summary Strip Filtered by Year
    const yrSel = document.getElementById('dash-summary-year')?.value || 'All';
    const subset = yrSel === 'All' ? all : all.filter((p) => String(p.year) === String(yrSel));
    let sAct = 0, sExpSoon = 0, sDone = 0, sHigh = 0, sPoly = 0, sNotam = 0;

    subset.forEach((p) => {
      const st = statusOf(p);
      const dLeft = daysUntilEnd(p);
      if (st === 'ACTIVE') {
        sAct++;
        if (dLeft >= 0 && dLeft <= opSettings.expiryDays) sExpSoon++;
      } else if (st === 'PENDING') {
        sExpSoon++;
      } else {
        sDone++;
      }
      if ((Number(p.max_altitude_ft) || 0) > opSettings.stdCeiling) sHigh++;
      if (hasOfficialPolygon(p)) sPoly++;
      if (p.notam_file || p.notam_reference || (Array.isArray(p.notams) && p.notams.length > 0)) sNotam++;
    });

    const subTotal = subset.length;
    setTxt('dash-tile-total', subTotal);
    setTxt('dash-tile-active', sAct);
    setTxt('dash-tile-expiring', sExpSoon);
    setTxt('dash-tile-expiring-sub', `≤ ${opSettings.expiryDays} Hari / Pending`);
    setTxt('dash-tile-expired', sDone);
    setTxt('dash-tile-highalt', sHigh);

    const subPct = subTotal > 0 ? ((sPoly / subTotal) * 100).toFixed(1) : '0.0';
    setTxt('dash-bar-pct', `${subPct}% Terpenuhi`);
    setTxt('dash-bar-detail', `${sPoly} poligon resmi (${sNotam} NOTAM) • ${Math.max(0, subTotal - sPoly)} radius estimasi`);
    const barPoly = document.getElementById('dash-bar-fill-poly');
    if (barPoly) barPoly.style.width = `${subTotal > 0 ? (sPoly / subTotal) * 100 : 0}%`;

    // 3-Column Module Summary Stats
    setTxt('dash-mod-notam-count', `${notamAll} NOTAM / ${polyAll} Poligon`);
    setTxt('dash-mod-kkop-count', `${kkopNearCount} Area Terpantau`);

    let sortieCount = 0, gpsPoints = 0;
    if (typeof permitFlightSorties !== 'undefined' && permitFlightSorties) {
      Object.values(permitFlightSorties).forEach((arr) => {
        if (Array.isArray(arr)) {
          sortieCount += arr.length;
          arr.forEach((s) => {
            gpsPoints += (s.points?.length || s.point_count || 0);
          });
        }
      });
    }
    setTxt('dash-mod-sortie-count', `${sortieCount} Sortie Penerbangan`);
    setTxt('dash-mod-gps-points', `${gpsPoints.toLocaleString('id-ID')} Titik`);

    // Render Alerts / Announcements List (V3)
    const alertsEl = document.getElementById('dash-alerts-list');
    setTxt('dash-alert-threshold-label', `Ambang peringatan: ${opSettings.expiryDays} hari`);
    if (alertsEl) {
      const attention = all
        .filter((p) => statusOf(p) === 'ACTIVE' || statusOf(p) === 'PENDING')
        .sort((a, b) => daysUntilEnd(a) - daysUntilEnd(b));

      if (attention.length === 0) {
        alertsEl.innerHTML = `<div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-500">Tidak ada izin aktif yang mendekati masa kedaluwarsa saat ini.</div>`;
      } else {
        alertsEl.innerHTML = attention.slice(0, 6).map((p) => {
          const dLeft = daysUntilEnd(p);
          const isUrgent = dLeft >= 0 && dLeft <= opSettings.expiryDays;
          const badgeCls = isUrgent ? 'wf-badge-pending' : 'wf-badge-active';
          const badgeTxt = dLeft < 0 ? 'PENDING' : (dLeft === 0 ? 'BERAKHIR HARI INI' : `SISA ${dLeft} HARI`);
          return `
            <div class="p-3 bg-slate-50/80 border border-slate-200/80 flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="${badgeCls}">${badgeTxt}</span>
                  <span class="text-[10px] font-mono text-slate-500 truncate">${escapeHtml(p.permit_id)}</span>
                </div>
                <div class="text-xs font-bold text-slate-900 truncate mt-1">${escapeHtml(p.operator_name)}</div>
                <div class="text-[11px] text-slate-500 truncate">${escapeHtml(p.location)} / s/d ${escapeHtml(p.date_end)}</div>
              </div>
              <button type="button" data-kobu-inspect-id="${escapeHtml(p.permit_id)}" class="px-2.5 py-1.5 bg-white border border-slate-900 hover:bg-slate-900 hover:text-white text-[11px] font-bold text-slate-900 shrink-0 cursor-pointer">
                Lihat
              </button>
            </div>`;
        }).join('');
      }
    }

    // Render V2 Mission Control Dispatch Table
    const v2Body = document.getElementById('kobu-v2-dispatch-tbody');
    if (v2Body) {
      const sorted = [...all].sort((a, b) => {
        const order = { ACTIVE: 0, PENDING: 1, EXPIRED: 2 };
        return (order[statusOf(a)] ?? 3) - (order[statusOf(b)] ?? 3);
      }).slice(0, 8);

      v2Body.innerHTML = sorted.map((p) => {
        const st = statusOf(p);
        const stPill = st === 'ACTIVE'
          ? '<span class="wf-badge-active">AKTIF</span>'
          : st === 'PENDING'
          ? '<span class="wf-badge-pending">PENDING</span>'
          : '<span class="wf-badge-done">SELESAI</span>';
        return `
          <tr>
            <td class="font-mono text-[11px] font-semibold">${escapeHtml(p.permit_id)}</td>
            <td class="font-bold text-slate-900">${escapeHtml(p.operator_name)}</td>
            <td>${escapeHtml(p.location)}</td>
            <td class="tabular-nums text-[11px]">${escapeHtml(p.date_start)} / ${escapeHtml(p.date_end)}</td>
            <td class="tabular-nums font-semibold">${p.max_altitude_ft ? `${escapeHtml(p.max_altitude_ft)} ft` : '<span class="text-slate-400 font-normal">No data</span>'}</td>
            <td>${stPill}</td>
            <td class="text-right">
              <button type="button" data-kobu-inspect-id="${escapeHtml(p.permit_id)}" class="px-2.5 py-1 bg-slate-900 text-white text-[11px] font-bold hover:bg-blue-700 cursor-pointer">Peta</button>
            </td>
          </tr>`;
      }).join('');
    }
  }

  // ── Overview Mini Map (Dashboard Bottom Row) ───────────────────────────────
  function initOrRefreshOverviewMap() {
    const container = document.getElementById('kobu-overview-mini-map');
    if (!container || typeof L === 'undefined') return;

    if (!overviewMiniMap) {
      overviewMiniMap = L.map('kobu-overview-mini-map', {
        zoomControl: true,
        attributionControl: false
      }).setView([-1.9, 102.6], 6);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18
      }).addTo(overviewMiniMap);

      overviewLayerGroup = L.layerGroup().addTo(overviewMiniMap);
    }

    overviewMiniMap.invalidateSize();
    overviewLayerGroup.clearLayers();

    // Plot OBU VI Airports if available
    if (typeof REGION_AIRPORTS !== 'undefined' && Array.isArray(REGION_AIRPORTS)) {
      REGION_AIRPORTS.forEach((ap) => {
        L.circleMarker([ap.lat, ap.lng], {
          radius: 5,
          color: '#1e293b',
          weight: 1.5,
          fillColor: '#38bdf8',
          fillOpacity: 0.9
        }).bindTooltip(`<strong>${ap.iata || ap.code || ''}</strong> • ${ap.name}`, { direction: 'top' })
          .addTo(overviewLayerGroup);
      });
    }

    // Plot Permits on Mini Map
    getPermitsList().forEach((p) => {
      const st = statusOf(p);
      let lat = null, lng = null;
      if (Array.isArray(p.coordinates) && p.coordinates.length > 0) {
        const first = Array.isArray(p.coordinates[0][0]) ? p.coordinates[0][0] : p.coordinates[0];
        if (Array.isArray(first) && first.length >= 2) {
          lat = first[0];
          lng = first[1];
        }
      } else if (typeof getCoordsFromLocation === 'function') {
        const fallback = getCoordsFromLocation(p.location);
        if (fallback) { lat = fallback[0]; lng = fallback[1]; }
      }
      if (lat != null && lng != null) {
        const color = st === 'ACTIVE' ? '#10b981' : (st === 'PENDING' ? '#f59e0b' : '#94a3b8');
        const marker = L.circleMarker([lat, lng], {
          radius: st === 'ACTIVE' ? 6.5 : 4.5,
          color: '#ffffff',
          weight: 1.2,
          fillColor: color,
          fillOpacity: st === 'ACTIVE' ? 0.95 : 0.65
        }).bindTooltip(`<strong>${escapeHtml(p.operator_name)}</strong><br>${escapeHtml(p.location)} (${st})`);
        marker.on('click', () => window.inspectPermitOnGis(p.permit_id));
        marker.addTo(overviewLayerGroup);
      }
    });
  }

  // ── Enterprise Data Lengkap Perizinan Table ────────────────────────────────
  window.renderKobuRegistryTable = function () {
    const all = getPermitsList();
    const q = (document.getElementById('reg-search-input')?.value || '').trim().toLowerCase();
    const fStatus = document.getElementById('reg-filter-status')?.value || 'All';
    const fGeo = document.getElementById('reg-filter-geo')?.value || 'All';
    const fYear = document.getElementById('reg-filter-year')?.value || 'All';
    regPageSize = Number(document.getElementById('reg-page-size')?.value || 25);

    const filtered = all.filter((p) => {
      const st = statusOf(p);
      if (fStatus !== 'All' && st !== fStatus) return false;
      if (fYear !== 'All' && String(p.year) !== String(fYear)) return false;
      if (fGeo === 'NOTAM' && !(p.notam_file || p.notam_reference || (Array.isArray(p.notams) && p.notams.length > 0))) return false;
      if (fGeo === 'POLYGON' && !hasOfficialPolygon(p)) return false;
      if (fGeo === 'HIGH_ALT' && (Number(p.max_altitude_ft) || 0) <= opSettings.stdCeiling) return false;

      if (q) {
        const hay = [
          p.permit_id,
          p.operator_name,
          p.location,
          ...(Array.isArray(p.pilot_name) ? p.pilot_name : []),
          ...(Array.isArray(p.puta_registry) ? p.puta_registry : []),
          p.notam_reference || ''
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / regPageSize));
    if (regPage > totalPages) regPage = totalPages;
    const start = (regPage - 1) * regPageSize;
    const pageItems = filtered.slice(start, start + regPageSize);

    const countLbl = document.getElementById('registry-count-label');
    if (countLbl) countLbl.textContent = `Menampilkan ${pageItems.length} dari ${filtered.length} data (Total Database: ${all.length})`;

    const pageInfo = document.getElementById('reg-page-info');
    if (pageInfo) pageInfo.textContent = `Halaman ${regPage} dari ${totalPages}`;

    const prevBtn = document.getElementById('reg-btn-prev');
    const nextBtn = document.getElementById('reg-btn-next');
    if (prevBtn) prevBtn.disabled = regPage <= 1;
    if (nextBtn) nextBtn.disabled = regPage >= totalPages;

    const tbody = document.getElementById('registry-table-body');
    if (!tbody) return;

    if (all.length === 0) {
      tbody.innerHTML = Array.from({ length: 5 }).map(() => `
        <tr>
          <td colspan="9" class="py-3 px-3">
            <div class="grid grid-cols-6 gap-3 items-center">
              <span class="kobu-skeleton col-span-1"></span>
              <span class="kobu-skeleton col-span-2"></span>
              <span class="kobu-skeleton col-span-1"></span>
              <span class="kobu-skeleton col-span-1"></span>
              <span class="kobu-skeleton col-span-1"></span>
            </div>
          </td>
        </tr>`).join('');
      return;
    }

    if (pageItems.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="text-center py-10 text-slate-500">Tidak ada data perizinan yang sesuai dengan filter pencarian.</td></tr>`;
      return;
    }

    tbody.innerHTML = pageItems.map((p, idx) => {
      const st = statusOf(p);
      const hasPoly = hasOfficialPolygon(p);
      const hasNotam = !!(p.notam_file || p.notam_reference || (Array.isArray(p.notams) && p.notams.length > 0));
      const pilots = Array.isArray(p.pilot_name) ? p.pilot_name : [];
      const regs = Array.isArray(p.puta_registry) ? p.puta_registry : [];

      const stBadge = st === 'ACTIVE'
        ? '<span class="wf-badge-active">AKTIF</span>'
        : st === 'PENDING'
        ? '<span class="wf-badge-pending">PENDING</span>'
        : '<span class="wf-badge-done">SELESAI</span>';

      const geoBadge = hasNotam
        ? `<span class="wf-badge-notam">${escapeHtml(p.notam_reference || 'NOTAM')}</span>`
        : hasPoly
        ? '<span class="wf-badge-active">Poligon DNP</span>'
        : '<span class="wf-badge-done">Radius Est.</span>';

      return `
        <tr>
          <td class="tabular-nums text-slate-500 font-semibold">${start + idx + 1}</td>
          <td>
            <div class="font-mono text-[11px] font-bold text-slate-900">${escapeHtml(p.permit_id)}</div>
            <div class="text-[10px] text-slate-500">Tahun ${escapeHtml(p.year)}</div>
          </td>
          <td>
            <div class="font-bold text-slate-900 max-w-[210px] truncate" title="${escapeHtml(p.operator_name)}">${escapeHtml(p.operator_name)}</div>
            <div class="text-[10px] text-slate-500">${escapeHtml(classifyProvince(p.location))}</div>
          </td>
          <td>
            <div class="font-medium text-slate-800 max-w-[180px] truncate" title="${escapeHtml(p.location)}">${escapeHtml(p.location)}</div>
          </td>
          <td class="tabular-nums">
            <div class="text-[11px] font-semibold">${escapeHtml(p.date_start)} s/d ${escapeHtml(p.date_end)}</div>
            <div class="text-[10px] text-slate-500">${escapeHtml(p.time_start || '07:00')} – ${escapeHtml(p.time_end || '17:00')}</div>
          </td>
          <td>
            <div class="font-bold tabular-nums ${Number(p.max_altitude_ft) > 400 ? 'text-blue-600' : (p.max_altitude_ft ? 'text-slate-800' : 'text-slate-400 font-normal')}">${p.max_altitude_ft ? `${escapeHtml(p.max_altitude_ft)} ft` : 'No data'}</div>
            <div class="mt-0.5">${geoBadge}</div>
          </td>
          <td>
            <div class="text-[11px] font-semibold text-slate-800">${pilots.length} Pilot RPC</div>
            <div class="text-[10px] font-mono text-slate-500 max-w-[140px] truncate" title="${escapeHtml(regs.join(', '))}">${escapeHtml(regs[0] || '-')}${regs.length > 1 ? ` +${regs.length - 1}` : ''}</div>
          </td>
          <td>${stBadge}</td>
          <td class="text-right whitespace-nowrap">
            <div class="wf-swipe-actions" data-swipe-row="${escapeHtml(p.permit_id)}">
              <button type="button" class="wf-swipe-reveal" data-kobu-delete-id="${escapeHtml(p.permit_id)}" title="Hapus izin dari database">Hapus</button>
              <div class="wf-swipe-front">
                <button type="button" data-kobu-pdf-id="${escapeHtml(p.permit_id)}" class="px-2 py-1 border border-slate-900 hover:bg-slate-200 text-[11px] font-semibold cursor-pointer" title="Buka Dokumen Surat Izin PDF">PDF</button>
                <button type="button" data-kobu-inspect-id="${escapeHtml(p.permit_id)}" class="px-2.5 py-1 bg-slate-900 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer" title="Inspeksi Poligon & Koridor 3D di Peta">Peta</button>
                <button type="button" data-kobu-swipe-toggle="${escapeHtml(p.permit_id)}" class="px-1.5 py-1 border border-slate-300 hover:border-red-600 hover:text-red-600 text-slate-500 text-[11px] font-bold cursor-pointer" aria-label="Tampilkan opsi hapus" title="Geser kiri atau klik untuk hapus">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </div>
            </div>
          </td>
        </tr>`;
    }).join('');
  };

  // Export Registry helpers (PDF / Word / Excel / Fixed CSV)
  function collectRegistryExportData() {
    const all = getPermitsList();
    let active = 0, pending = 0, expired = 0, withPolygon = 0;
    const rows = all.map((p) => {
      const st = statusOf(p);
      if (st === 'ACTIVE') active++;
      else if (st === 'PENDING') pending++;
      else expired++;
      const hasPoly = hasOfficialPolygon(p);
      if (hasPoly) withPolygon++;
      return {
        permit_id: p.permit_id || '',
        operator_name: p.operator_name || '',
        location: p.location || '',
        province: classifyProvince(p.location),
        year: p.year || '',
        date_start: p.date_start || '',
        date_end: p.date_end || '',
        max_altitude_ft: (p.max_altitude_ft === null || p.max_altitude_ft === undefined || p.max_altitude_ft === '') ? 'No data' : p.max_altitude_ft,
        status: st,
        has_polygon: hasPoly,
        notam_reference: p.notam_reference || '',
        pilots: (p.pilot_name || []).join('; '),
        puta_registry: (p.puta_registry || []).join('; ')
      };
    });
    const summary = {
      total: rows.length,
      active,
      pending,
      expired,
      with_polygon: withPolygon,
      generated_at: new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
    };
    return { rows, summary };
  }

  window.exportRegistryFormat = async function (format, source = 'registry') {
    document.querySelectorAll('#registry-export-popover, #analytics-export-popover').forEach((p) => p.classList.remove('is-open'));
    document.querySelectorAll('#btn-registry-export, #btn-analytics-export').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    if (!window.api || !window.api.exportRegistryReport) {
      if (typeof showToast === 'function') showToast('Restart Electron untuk mengaktifkan ekspor ' + format.toUpperCase(), 'warning');
      return;
    }
    const { rows, summary } = collectRegistryExportData();
    summary.prefix = source === 'analytics' ? 'Analytics_Rekap_PUTA_OBU_VI' : 'Data_Perizinan_PUTA_OBU_VI';
    try {
      const res = await window.api.exportRegistryReport(format, rows, summary);
      if (res && res.canceled) return;
      if (res && res.success) {
        if (typeof showToast === 'function') showToast(`Berhasil diekspor: ${res.filePath}`, 'success');
      } else {
        if (typeof showToast === 'function') showToast(`Ekspor ${format.toUpperCase()} gagal: ${(res && res.error) || 'Unknown error'}`, 'error');
      }
    } catch (err) {
      if (typeof showToast === 'function') showToast(`Ekspor ${format.toUpperCase()} gagal: ${err.message || err}`, 'error');
    }
  };

  window.exportRegistryCsv = function (source = 'registry') {
    document.querySelectorAll('#registry-export-popover, #analytics-export-popover').forEach((p) => p.classList.remove('is-open'));
    document.querySelectorAll('#btn-registry-export, #btn-analytics-export').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    const { rows } = collectRegistryExportData();
    const prefix = source === 'analytics' ? 'Analytics_Rekap_PUTA_OBU_VI' : 'Data_Perizinan_PUTA_OBU_VI';
    const headers = ['Permit_ID', 'Operator', 'Location', 'Province', 'Year', 'Date_Start', 'Date_End', 'Max_Alt_Ft', 'Status', 'Has_Polygon', 'NOTAM_Ref', 'Pilots', 'PUTA_Registry'];
    const csvRows = rows.map((r) => [
      r.permit_id, r.operator_name, r.location, r.province, r.year, r.date_start, r.date_end,
      r.max_altitude_ft, r.status, r.has_polygon ? 'YES' : 'NO', r.notam_reference, r.pilots, r.puta_registry
    ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));

    // BOM + sep=, tells Excel on Indonesian/European locales to split columns cleanly
    const csv = '\uFEFFsep=,\r\n' + [headers.join(','), ...csvRows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const now = new Date();
    const dateTag = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    a.download = `${prefix}_${dateTag}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    if (typeof showToast === 'function') showToast('Berhasil mengunduh data CSV perizinan PUTA', 'success');
  };

  // Dedicated Analytics & Tren export (charts + KPIs + yearly & monthly tables)
  function collectAnalyticsExportData() {
    const all = getPermitsList();
    const selYr = document.getElementById('analytics-monthly-year')?.value || '2026';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const mTotal = Array(12).fill(0);
    const mPoly = Array(12).fill(0);

    all.forEach((p) => {
      if (selYr !== 'All' && String(p.year) !== String(selYr)) return;
      const dStr = p.date_start || '';
      const mIdx = Number(dStr.slice(5, 7)) - 1;
      if (mIdx >= 0 && mIdx < 12) {
        mTotal[mIdx]++;
        if (hasOfficialPolygon(p)) mPoly[mIdx]++;
      }
    });

    const monthly = months.map((label, i) => ({
      month: label,
      total: mTotal[i],
      with_polygon: mPoly[i],
      pct: mTotal[i] ? Math.round((mPoly[i] / mTotal[i]) * 100) : 0
    }));

    const years = ['2024', '2025', '2026'];
    const yearly = years.map((yr) => {
      const items = all.filter((p) => String(p.year) === yr);
      let act = 0, exp = 0, poly = 0, high = 0, pilots = 0;
      items.forEach((p) => {
        if (statusOf(p) === 'ACTIVE') act++; else exp++;
        if (hasOfficialPolygon(p)) poly++;
        if (p.max_altitude_ft != null && p.max_altitude_ft !== '' && Number(p.max_altitude_ft) > 400) high++;
        pilots += (p.pilot_name || []).length;
      });
      return {
        year: yr,
        total: items.length,
        active: act,
        expired: exp,
        with_polygon: poly,
        polygon_pct: items.length ? Math.round((poly / items.length) * 100) : 0,
        high_alt: high,
        pilots
      };
    });

    const uniqueOps = new Set(all.map((p) => (p.operator_name || '').toLowerCase())).size;
    const totalPilots = all.reduce((s, p) => s + ((p.pilot_name || []).length), 0);
    const avgRatio = all.length ? (totalPilots / all.length).toFixed(1) : '0.0';

    const monthlyCanvas = document.getElementById('chart-analytics-monthly');
    const yearlyCanvas = document.getElementById('chart-analytics-yearly');

    return {
      summary: {
        selected_year: selYr === 'All' ? '2024–2026' : `Tahun ${selYr}`,
        years_label: `${years.length} Tahun (2024–2026)`,
        total_permits: all.length,
        unique_operators: uniqueOps,
        avg_pilots: avgRatio,
        generated_at: new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
      },
      monthly,
      yearly,
      charts: {
        monthly_png: monthlyCanvas ? monthlyCanvas.toDataURL('image/png') : '',
        yearly_png: yearlyCanvas ? yearlyCanvas.toDataURL('image/png') : ''
      }
    };
  }

  window.exportAnalyticsFormat = async function (format) {
    document.querySelectorAll('#registry-export-popover, #analytics-export-popover').forEach((p) => p.classList.remove('is-open'));
    document.querySelectorAll('#btn-registry-export, #btn-analytics-export').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    if (!window.api || !window.api.exportAnalyticsReport) {
      if (typeof showToast === 'function') showToast('Restart Electron untuk mengaktifkan ekspor analytics ' + format.toUpperCase(), 'warning');
      return;
    }
    try {
      const payload = collectAnalyticsExportData();
      const res = await window.api.exportAnalyticsReport(format, payload);
      if (res && res.canceled) return;
      if (res && res.success) {
        if (typeof showToast === 'function') showToast(`Analytics diekspor: ${res.filePath}`, 'success');
      } else {
        if (typeof showToast === 'function') showToast(`Ekspor analytics gagal: ${(res && res.error) || 'Unknown error'}`, 'error');
      }
    } catch (err) {
      if (typeof showToast === 'function') showToast(`Ekspor analytics gagal: ${err.message || err}`, 'error');
    }
  };

  window.exportAnalyticsCsv = function () {
    document.querySelectorAll('#registry-export-popover, #analytics-export-popover').forEach((p) => p.classList.remove('is-open'));
    document.querySelectorAll('#btn-registry-export, #btn-analytics-export').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    const data = collectAnalyticsExportData();
    const lines = [
      'RINGKASAN TAHUNAN (2024-2026)',
      'Tahun,Total_Izin,Aktif,Selesai,Poligon_NOTAM,Persen_Poligon,Otorisasi_Gt_400ft,Total_Pilot',
      ...data.yearly.map((y) => [y.year, y.total, y.active, y.expired, y.with_polygon, `${y.polygon_pct}%`, y.high_alt, y.pilots].join(',')),
      '',
      `TREN BULANAN (${data.summary.selected_year})`,
      'Bulan,Total_Izin,Terverifikasi_Poligon_NOTAM,Persen',
      ...data.monthly.map((m) => [m.month, m.total, m.with_polygon, `${m.pct}%`].join(','))
    ];
    const csv = '\uFEFFsep=,\r\n' + lines.join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const now = new Date();
    const dateTag = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    a.download = `Analytics_Rekap_PUTA_OBU_VI_${dateTag}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    if (typeof showToast === 'function') showToast('Berhasil mengunduh rekapitulasi Analytics (CSV)', 'success');
  };

  // ── Infographic Page & 4 Visual Charts + PNG Export ────────────────────────
  function renderInfographicPage() {
    if (typeof Chart === 'undefined') return;
    const all = getPermitsList();
    const yr = document.getElementById('infographic-filter-year')?.value || '2026';
    const stFilter = document.getElementById('infographic-filter-status')?.value || 'All';
    const geoFilter = document.getElementById('infographic-filter-geo')?.value || 'All';

    const filtered = all.filter((p) => {
      if (yr !== 'All' && String(p.year) !== String(yr)) return false;
      if (stFilter !== 'All' && statusOf(p) !== stFilter) return false;
      if (geoFilter === 'POLYGON' && !hasOfficialPolygon(p)) return false;
      if (geoFilter === 'CIRCLE' && hasOfficialPolygon(p)) return false;
      return true;
    });

    const isDark = document.documentElement.classList.contains('dark');
    const wfCobalt = isDark ? '#5b82ff' : '#2554d9';
    const wfAmber = '#eab308';
    const wfInk = isDark ? '#f1f5f9' : '#0f172a';
    const wfMuted = isDark ? '#94a3b8' : '#475569';
    const wfError = isDark ? '#f87171' : '#dc2626';
    const tickColor = wfMuted;
    const gridColor = isDark ? '#334155' : '#cbd5e1';

    let actCount = 0, polyCount = 0;
    const pilots = new Set();
    const byRegion = {};
    const byOperator = {};
    const opLabels = {};
    let altStandard = 0, altMid = 0, altHigh = 0, altUnknown = 0;
    let srcNotam = 0, srcDnp = 0, srcCircle = 0;

    filtered.forEach((p) => {
      if (statusOf(p) === 'ACTIVE') actCount++;
      const hasPoly = hasOfficialPolygon(p);
      const hasNotam = !!(p.notam_file || p.notam_reference || (Array.isArray(p.notams) && p.notams.length > 0));
      if (hasPoly) polyCount++;

      if (hasNotam) srcNotam++;
      else if (hasPoly) srcDnp++;
      else srcCircle++;

      (p.pilot_name || []).forEach((n) => { if (n) pilots.add(n.trim().toLowerCase()); });

      const reg = classifyProvince(p.location);
      byRegion[reg] = (byRegion[reg] || 0) + 1;

      const rawOp = (p.operator_name || 'Unknown').trim();
      const opKey = rawOp.toLowerCase().replace(/^pt\.?\s+/, '').replace(/\s+/g, ' ');
      byOperator[opKey] = (byOperator[opKey] || 0) + 1;
      if (!opLabels[opKey] || rawOp.length > opLabels[opKey].length) {
        opLabels[opKey] = rawOp;
      }

      const rawAlt = p.max_altitude_ft;
      const alt = (rawAlt === null || rawAlt === undefined || rawAlt === '') ? null : Number(rawAlt);
      if (alt === null || isNaN(alt) || alt <= 0) altUnknown++;
      else if (alt <= 400) altStandard++;
      else if (alt <= 700) altMid++;
      else altHigh++;
    });

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('infographic-period-badge', yr === 'All' ? 'PERIODE 2024 – 2026' : `PERIODE TAHUN ${yr}`);
    setTxt('infographic-generated-date', `Dicetak: ${new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })}`);
    setTxt('info-stat-total', filtered.length);
    setTxt('info-stat-active', actCount);
    setTxt('info-stat-poly', polyCount);
    setTxt('info-stat-pilots', pilots.size);

    Object.values(infoCharts).forEach((c) => { try { c.destroy(); } catch (_) {} });
    infoCharts = {};

    // Chart 1: Region
    const regEntries = Object.entries(byRegion).sort((a, b) => b[1] - a[1]);
    const ctx1 = document.getElementById('chart-info-region');
    if (ctx1) {
      infoCharts.region = new Chart(ctx1, {
        type: 'bar',
        data: {
          labels: regEntries.map((e) => e[0] === 'Lintas Sumatera / Lainnya' ? 'Lintas / Lainnya' : e[0]),
          datasets: [{
            label: 'Jumlah Izin',
            data: regEntries.map((e) => e[1]),
            backgroundColor: [wfInk, wfCobalt, wfAmber, '#475569', '#1e40af', wfMuted],
            borderRadius: 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: tickColor, font: { size: 10 }, maxRotation: 0, autoSkip: false }, grid: { display: false } },
            y: { beginAtZero: true, ticks: { color: tickColor, precision: 0 }, grid: { color: gridColor } }
          }
        }
      });
    }

    // Chart 2: Top 6 Operators
    const opEntries = Object.entries(byOperator)
      .map(([k, v]) => [opLabels[k] || k, v])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    const ctx2 = document.getElementById('chart-info-operators');
    if (ctx2) {
      infoCharts.ops = new Chart(ctx2, {
        type: 'bar',
        data: {
          labels: opEntries.map((e) => e[0].length > 30 ? e[0].slice(0, 30) + '...' : e[0]),
          datasets: [{
            label: 'Dokumen Izin',
            data: opEntries.map((e) => e[1]),
            backgroundColor: wfCobalt,
            borderRadius: 0
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { beginAtZero: true, ticks: { color: tickColor, precision: 0 }, grid: { color: gridColor } },
            y: { ticks: { color: tickColor, font: { size: 10 } }, grid: { display: false } }
          }
        }
      });
    }

    // Chart 3: Altitude Ceiling
    const ctx3 = document.getElementById('chart-info-altitude');
    if (ctx3) {
      infoCharts.alt = new Chart(ctx3, {
        type: 'doughnut',
        data: {
          labels: ['≤ 400 ft (Standar CASR 107)', '401 – 700 ft (Menengah)', '> 700 ft (Otorisasi Tinggi)', 'No data / Tidak Tercantum'],
          datasets: [{
            data: [altStandard, altMid, altHigh, altUnknown],
            backgroundColor: [wfCobalt, wfAmber, wfError, wfMuted],
            borderWidth: 2,
            borderColor: isDark ? '#0f172a' : '#f1f5f9'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: tickColor, boxWidth: 12, font: { size: 10 } } } }
        }
      });
    }

    // Chart 4: Geometry Source
    const ctx4 = document.getElementById('chart-info-geometry');
    if (ctx4) {
      infoCharts.geo = new Chart(ctx4, {
        type: 'doughnut',
        data: {
          labels: ['NOTAM AirNav Terpublikasi', 'Poligon Lampiran DNP', 'Radius Estimasi Lokasi'],
          datasets: [{
            data: [srcNotam, srcDnp, srcCircle],
            backgroundColor: [wfCobalt, wfAmber, wfMuted],
            borderWidth: 2,
            borderColor: isDark ? '#0f172a' : '#f1f5f9'
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'bottom', labels: { color: tickColor, boxWidth: 12, font: { size: 10 } } } }
        }
      });
    }

    // Numbered Conclusions
    const concEl = document.getElementById('infographic-conclusions');
    if (concEl) {
      const topReg = regEntries[0] ? `${regEntries[0][0]} (${regEntries[0][1]} izin)` : 'Wilker OBU VI';
      const topOp = opEntries[0] ? `${opEntries[0][0]} (${opEntries[0][1]} izin)` : '-';
      concEl.innerHTML = `
        <li>Total persetujuan operasi PUTA yang tercatat pada filter ini berjumlah <strong>${filtered.length} dokumen</strong>, dengan <strong>${actCount} izin aktif</strong> beroperasi.</li>
        <li>Konsentrasi kegiatan pengawasan tertinggi berada di wilayah <strong>${escapeHtml(topReg)}</strong>, didominasi oleh operator <strong>${escapeHtml(topOp)}</strong>.</li>
        <li>Sebanyak <strong>${polyCount} izin (${filtered.length ? ((polyCount / filtered.length) * 100).toFixed(1) : 0}%)</strong> telah dilengkapi koordinat poligon definitif (Lampiran DNP / NOTAM AirNav), sedangkan <strong>${altMid + altHigh} izin</strong> memiliki plafon operasi khusus di atas 400 ft AGL.</li>
      `;
    }
  }

  window.exportKobuInfographicPng = async function () {
    const poster = document.getElementById('kobu-infographic-poster');
    if (!poster) return;
    if (typeof html2canvas === 'undefined') {
      if (typeof showToast === 'function') showToast('Ekspor gagal: html2canvas tidak tersedia (offline?).', 'error');
      return;
    }
    const isDark = document.documentElement.classList.contains('dark');
    const filename = `Infographic_PUTA_OBU_VI_${new Date().toISOString().slice(0, 10)}.png`;
    if (typeof showToast === 'function') showToast('Menyiapkan ekspor gambar resolusi tinggi...', 'info');
    try {
      const canvas = await html2canvas(poster, {
        scale: 2,
        useCORS: true,
        backgroundColor: isDark ? '#0f172a' : '#f8fafc',
        onclone: (clonedDoc) => {
          // html2canvas 1.4.1 cannot parse oklch(); swap Wayfind tokens to hex in the clone only.
          const root = clonedDoc.documentElement;
          const map = isDark
            ? {
                '--color-paper': '#0f172a',
                '--color-paper-2': '#1e293b',
                '--color-paper-3': '#0b1120',
                '--color-ink': '#f1f5f9',
                '--color-ink-2': '#cbd5e1',
                '--color-muted': '#94a3b8',
                '--color-rule': '#334155',
                '--color-ink-rule': '#64748b',
                '--color-accent': '#5b82ff',
                '--color-accent-2': '#eab308',
                '--color-accent-ink': '#ffffff',
                '--color-error': '#f87171',
                '--color-success': '#4ade80'
              }
            : {
                '--color-paper': '#f1f5f9',
                '--color-paper-2': '#e2e8f0',
                '--color-paper-3': '#ffffff',
                '--color-ink': '#0f172a',
                '--color-ink-2': '#334155',
                '--color-muted': '#475569',
                '--color-rule': '#cbd5e1',
                '--color-ink-rule': '#334155',
                '--color-accent': '#2554d9',
                '--color-accent-2': '#eab308',
                '--color-accent-ink': '#ffffff',
                '--color-error': '#dc2626',
                '--color-success': '#16a34a'
              };
          Object.entries(map).forEach(([k, v]) => root.style.setProperty(k, v));
          // Strip oklch() from inline styles if any remain
          clonedDoc.querySelectorAll('#kobu-infographic-poster [style*="oklch"]').forEach((el) => {
            el.setAttribute('style', el.getAttribute('style').replace(/oklch\([^)]+\)/g, isDark ? '#f1f5f9' : '#0f172a'));
          });
        }
      });
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (typeof showToast === 'function') showToast(`Tersimpan di folder Downloads: ${filename}`, 'success');
    } catch (e) {
      console.error('Infographic export error:', e);
      if (typeof showToast === 'function') showToast(`Ekspor PNG gagal: ${e.message || e}`, 'error');
    }
  };

  // ── Analytics & Tren Module (Monthly + Multi-Year Charts) ──────────────────
  function renderAnalyticsPage() {
    if (typeof Chart === 'undefined') return;
    const all = getPermitsList();
    const isDark = document.documentElement.classList.contains('dark');
    const wfCobalt = isDark ? '#5b82ff' : '#2554d9';
    const wfAmber = '#eab308';
    const wfInk = isDark ? '#f1f5f9' : '#0f172a';
    const wfMuted = isDark ? '#94a3b8' : '#475569';
    const wfError = isDark ? '#f87171' : '#dc2626';
    const tickColor = wfMuted;
    const gridColor = isDark ? '#334155' : '#cbd5e1';

    Object.values(analyticsCharts).forEach((c) => { try { c.destroy(); } catch (_) {} });
    analyticsCharts = {};

    // 1. Monthly Trend (Jan–Dec)
    const mYear = document.getElementById('analytics-monthly-year')?.value || '2026';
    const mPermits = Array(12).fill(0);
    const mPolys = Array(12).fill(0);
    all.forEach((p) => {
      if (mYear !== 'All' && String(p.year) !== String(mYear)) return;
      if (p.date_start) {
        const m = parseInt(p.date_start.split('-')[1], 10) - 1;
        if (m >= 0 && m < 12) {
          mPermits[m]++;
          if (hasOfficialPolygon(p)) mPolys[m]++;
        }
      }
    });

    const ctxM = document.getElementById('chart-analytics-monthly');
    if (ctxM) {
      analyticsCharts.monthly = new Chart(ctxM, {
        type: 'bar',
        data: {
          labels: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
          datasets: [
            { label: 'Total Izin Diterbitkan', data: mPermits, backgroundColor: wfInk, borderRadius: 0 },
            { label: 'Terverifikasi Poligon / NOTAM', data: mPolys, backgroundColor: wfCobalt, borderRadius: 0 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'top', labels: { color: tickColor, boxWidth: 12, font: { size: 11 } } } },
          scales: {
            x: { ticks: { color: tickColor }, grid: { display: false } },
            y: { beginAtZero: true, ticks: { color: tickColor, precision: 0 }, grid: { color: gridColor } }
          }
        }
      });
    }

    // 2. Yearly Comparison (2024, 2025, 2026)
    const years = ['2024', '2025', '2026'];
    const yStats = years.map((yr) => {
      const items = all.filter((p) => String(p.year) === yr);
      let act = 0, exp = 0, poly = 0, high = 0, pilots = 0;
      items.forEach((p) => {
        if (statusOf(p) === 'ACTIVE') act++; else exp++;
        if (hasOfficialPolygon(p)) poly++;
        if (p.max_altitude_ft != null && p.max_altitude_ft !== '' && Number(p.max_altitude_ft) > 400) high++;
        pilots += (p.pilot_name || []).length;
      });
      return { yr, total: items.length, act, exp, poly, high, pilots };
    });

    const uniqueOps = new Set(all.map((p) => (p.operator_name || '').toLowerCase())).size;
    const totalPilotsCount = all.reduce((s, p) => s + ((p.pilot_name || []).length), 0);
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('ana-kpi-years', `${years.length} Tahun (2024–2026)`);
    setTxt('ana-kpi-permits', `${all.length} Dokumen`);
    setTxt('ana-kpi-operators', `${uniqueOps} Instansi`);
    setTxt('ana-kpi-ratio', `${all.length ? (totalPilotsCount / all.length).toFixed(1) : '0'} Pilot / Izin`);

    const ctxY = document.getElementById('chart-analytics-yearly');
    if (ctxY) {
      const isLine = analyticsYearlyType === 'line';
      const isMixed = analyticsYearlyType === 'mixed';
      analyticsCharts.yearly = new Chart(ctxY, {
        type: isLine ? 'line' : 'bar',
        data: {
          labels: years.map((y) => `Tahun ${y}`),
          datasets: [
            {
              type: isLine ? 'line' : 'bar',
              label: 'Total Izin Operasi',
              data: yStats.map((s) => s.total),
              backgroundColor: wfInk,
              borderColor: wfInk,
              tension: 0.2,
              borderRadius: 0
            },
            {
              type: (isLine || isMixed) ? 'line' : 'bar',
              label: 'Poligon / NOTAM Resmi',
              data: yStats.map((s) => s.poly),
              backgroundColor: wfCobalt,
              borderColor: wfCobalt,
              borderWidth: 2,
              tension: 0.2,
              borderRadius: 0
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'top', labels: { color: tickColor, boxWidth: 12, font: { size: 11 } } } },
          scales: {
            x: { ticks: { color: tickColor }, grid: { display: false } },
            y: { beginAtZero: true, ticks: { color: tickColor, precision: 0 }, grid: { color: gridColor } }
          }
        }
      });
    }

    const yBody = document.getElementById('analytics-yearly-tbody');
    if (yBody) {
      yBody.innerHTML = yStats.map((s) => `
        <tr>
          <td class="font-bold text-slate-900">Tahun ${s.yr}</td>
          <td class="tabular-nums font-bold">${s.total} Dokumen</td>
          <td class="tabular-nums text-emerald-600 font-semibold">${s.act}</td>
          <td class="tabular-nums text-slate-500">${s.exp}</td>
          <td class="tabular-nums font-semibold">${s.poly} (${s.total ? Math.round((s.poly / s.total) * 100) : 0}%)</td>
          <td class="tabular-nums text-blue-600 font-semibold">${s.high}</td>
          <td class="tabular-nums">${s.pilots} Personel</td>
        </tr>
      `).join('');
    }
  }

  // ── Pengaturan (Settings) & Global Theme Sync ──────────────────────────────
  window.setKobuColorScheme = function (scheme) {
    const currentlyDark = document.documentElement.classList.contains('dark');
    const wantDark = scheme === 'dark';
    if (currentlyDark !== wantDark) {
      const gisToggle = document.getElementById('btn-toggle-dark-mode');
      if (gisToggle) {
        gisToggle.click(); // Delegates to renderer.js so map tiles also switch cleanly!
      } else {
        document.documentElement.classList.toggle('dark', wantDark);
        localStorage.setItem('puta_dark_mode', wantDark ? 'true' : 'false');
      }
    }
    syncThemeIconsAndCards();
    if (currentView === 'infographic') renderInfographicPage();
    if (currentView === 'analytics') renderAnalyticsPage();
  };

  function syncThemeIconsAndCards() {
    const isDark = document.documentElement.classList.contains('dark');
    const sun = document.getElementById('global-theme-sun');
    const moon = document.getElementById('global-theme-moon');
    if (sun) sun.classList.toggle('hidden', !isDark);
    if (moon) moon.classList.toggle('hidden', isDark);

    const bLight = document.getElementById('btn-scheme-light');
    const bDark = document.getElementById('btn-scheme-dark');
    if (bLight && bDark) {
      bLight.className = `p-4 rounded-xl text-left flex items-center justify-between cursor-pointer transition-all ${!isDark ? 'border-2 border-slate-900 bg-white' : 'border border-slate-200 bg-white'}`;
      bDark.className = `p-4 rounded-xl text-left flex items-center justify-between cursor-pointer transition-all ${isDark ? 'border-2 border-white bg-white' : 'border border-slate-200 bg-white'}`;
    }
  }

  function syncSettingsUI() {
    document.querySelectorAll('[data-mode-select]').forEach((card) => {
      const m = card.getAttribute('data-mode-select');
      const isAct = m === dashboardMode;
      card.classList.toggle('active', isAct);
      const chk = card.querySelector('.mode-check-indicator');
      const txt = card.querySelector('.mode-status-text');
      const pill = card.querySelector('.mode-active-pill');
      if (chk) {
        chk.textContent = isAct ? '✓' : '';
        chk.className = isAct
          ? 'mode-check-indicator w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center text-[11px] font-bold'
          : 'mode-check-indicator w-5 h-5 rounded-full border border-slate-300 flex items-center justify-center text-[11px] font-bold';
      }
      if (txt) {
        txt.textContent = isAct ? 'Sedang Digunakan' : 'Gunakan Mode Ini';
        txt.className = isAct ? 'mode-status-text font-bold text-slate-900' : 'mode-status-text font-medium text-slate-500';
      }
      if (pill) pill.classList.toggle('hidden', !isAct);
    });

    const eInput = document.getElementById('setting-expiry-days');
    const cInput = document.getElementById('setting-std-ceiling');
    const kInput = document.getElementById('setting-kkop-radius');
    if (eInput) eInput.value = opSettings.expiryDays;
    if (cInput) cInput.value = opSettings.stdCeiling;
    if (kInput) kInput.value = opSettings.kkopRadius;
    syncThemeIconsAndCards();
  }

  window.saveKobuOperationalSettings = function () {
    const eVal = Math.max(1, Math.min(365, Number(document.getElementById('setting-expiry-days')?.value || 14)));
    const cVal = Math.max(100, Math.min(2000, Number(document.getElementById('setting-std-ceiling')?.value || 400)));
    const kVal = Math.max(5, Math.min(55, Number(document.getElementById('setting-kkop-radius')?.value || 25)));
    opSettings = { expiryDays: eVal, stdCeiling: cVal, kkopRadius: kVal };
    localStorage.setItem('puta_op_settings', JSON.stringify(opSettings));
    refreshDashboardData();
    if (typeof showToast === 'function') {
      showToast('Parameter operasional berhasil disimpan dan diterapkan!', 'success');
    }
  };

  // ── Bootstrap Event Listeners ──────────────────────────────────────────────
  function initEnterpriseShell() {
    // 1. Sidebar Collapse Toggle (Single authoritative listener)
    const sidebar = document.getElementById('kobu-sidebar');
    const toggleBtn = document.getElementById('btn-toggle-sidebar');
    if (sidebar && toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        sidebar.classList.toggle('collapsed');
        const isCollapsed = sidebar.classList.contains('collapsed');
        toggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
        toggleBtn.setAttribute('aria-label', isCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar');
        toggleBtn.setAttribute('title', isCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar');
        setTimeout(() => {
          if (typeof map !== 'undefined' && map && map.invalidateSize) map.invalidateSize();
          if (overviewMiniMap) overviewMiniMap.invalidateSize();
        }, 220);
      });
    }

    // 2. Sidebar Accordions
    document.querySelectorAll('[data-kobu-accordion]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const subId = btn.getAttribute('data-kobu-accordion');
        const sub = document.getElementById(subId);
        const chev = btn.querySelector('svg:last-child');
        if (sub) sub.classList.toggle('hidden');
        if (chev) chev.classList.toggle('rotate-180');
      });
    });

    // Reusable Hold-to-Delete safety detent (mouse, touch, and keyboard)
    window.bindHoldToDelete = function (btn, onConfirm, holdMs = 1000) {
      if (!btn || btn.dataset.holdBound === '1') return;
      btn.dataset.holdBound = '1';
      btn.classList.add('kobu-hold-delete');
      btn.style.setProperty('--hold-ms', `${holdMs}ms`);
      let timer = null;

      const cancel = () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        btn.classList.remove('is-holding');
      };

      const start = (e) => {
        if (e.type === 'mousedown' && e.button !== 0) return;
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        if (e.type === 'keydown' && e.repeat) return;
        if (e.type === 'keydown') e.preventDefault();
        cancel();
        btn.classList.add('is-holding');
        timer = setTimeout(() => {
          cancel();
          if (typeof onConfirm === 'function') onConfirm();
        }, holdMs);
      };

      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', cancel);
      btn.addEventListener('pointerleave', cancel);
      btn.addEventListener('pointercancel', cancel);
      btn.addEventListener('keydown', start);
      btn.addEventListener('keyup', cancel);
      btn.addEventListener('blur', cancel);
    };

    // Gliding Tab Indicator helper
    const syncGlidingTabs = (container) => {
      if (!container) return;
      const pill = container.querySelector('.kobu-gliding-pill');
      const buttons = Array.from(container.querySelectorAll('button'));
      if (!pill || !buttons.length) return;
      const active = buttons.find((b) => b.classList.contains('bg-white') || b.getAttribute('aria-selected') === 'true') || buttons[0];
      pill.style.width = `${active.offsetWidth}px`;
      pill.style.transform = `translateX(${active.offsetLeft}px)`;
    };
    document.querySelectorAll('.kobu-gliding-tabs').forEach((wrap) => {
      syncGlidingTabs(wrap);
      wrap.addEventListener('click', (e) => {
        if (e.target.closest('button')) setTimeout(() => syncGlidingTabs(wrap), 20);
      });
      new MutationObserver(() => syncGlidingTabs(wrap)).observe(wrap, {
        attributes: true,
        subtree: true,
        attributeFilter: ['class', 'aria-selected']
      });
      if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(() => syncGlidingTabs(wrap)).observe(wrap);
      }
    });

    // Mobile/Narrow-window Sidebar Drawer
    const mobileSidebarBtn = document.getElementById('btn-mobile-sidebar-toggle');
    const sidebarBackdrop = document.getElementById('kobu-sidebar-backdrop');
    const closeMobileDrawer = () => {
      if (sidebar) sidebar.classList.remove('mobile-open');
      if (sidebarBackdrop) sidebarBackdrop.classList.add('hidden');
      if (mobileSidebarBtn) mobileSidebarBtn.setAttribute('aria-expanded', 'false');
    };
    if (mobileSidebarBtn) {
      mobileSidebarBtn.addEventListener('click', () => {
        const willOpen = sidebar && !sidebar.classList.contains('mobile-open');
        if (sidebar) sidebar.classList.toggle('mobile-open', willOpen);
        if (sidebarBackdrop) sidebarBackdrop.classList.toggle('hidden', !willOpen);
        mobileSidebarBtn.setAttribute('aria-expanded', String(!!willOpen));
      });
    }
    if (sidebarBackdrop) sidebarBackdrop.addEventListener('click', closeMobileDrawer);

    // 3. Sidebar Navigation Buttons
    document.querySelectorAll('[data-kobu-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nav = btn.getAttribute('data-kobu-nav');
        closeMobileDrawer();
        window.switchKobuView(nav);
      });
    });

    // Sync Discord-style native titleBarOverlay colors with Platform / Night theme
    const syncTitlebarTheme = () => {
      if (window.api && window.api.setTitlebarTheme) {
        window.api.setTitlebarTheme(document.documentElement.classList.contains('dark'));
      }
    };
    syncTitlebarTheme();
    new MutationObserver(syncTitlebarTheme).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class']
    });

    // Registry & Analytics Ekspor popover toggles (reuses .kobu-popover-menu)
    [
      ['btn-registry-export', 'registry-export-popover'],
      ['btn-analytics-export', 'analytics-export-popover']
    ].forEach(([btnId, popId]) => {
      const exportBtn = document.getElementById(btnId);
      const exportPop = document.getElementById(popId);
      if (!exportBtn || !exportPop) return;
      exportBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = exportPop.classList.toggle('is-open');
        exportBtn.setAttribute('aria-expanded', String(open));
      });
      document.addEventListener('click', (e) => {
        if (!exportPop.contains(e.target) && e.target !== exportBtn) {
          exportPop.classList.remove('is-open');
          exportBtn.setAttribute('aria-expanded', 'false');
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && exportPop.classList.contains('is-open')) {
          exportPop.classList.remove('is-open');
          exportBtn.setAttribute('aria-expanded', 'false');
          exportBtn.focus();
        }
      });
    });

    // 4. Sidebar Quick Filter, Search Unroll (Ctrl+K / Esc), & Global Search
    const searchWrap = document.getElementById('kobu-search-unroll-wrap');
    const searchUnrollBtn = document.getElementById('kobu-search-unroll-btn');
    const globalSearch = document.getElementById('kobu-global-search');
    const setSearchOpen = (open) => {
      if (!searchWrap) return;
      searchWrap.classList.toggle('is-open', open);
      if (searchUnrollBtn) searchUnrollBtn.setAttribute('aria-expanded', String(open));
      if (open && globalSearch) setTimeout(() => globalSearch.focus(), 40);
    };
    if (searchUnrollBtn) {
      searchUnrollBtn.addEventListener('click', () => {
        const isOpen = searchWrap && searchWrap.classList.contains('is-open');
        if (!isOpen) setSearchOpen(true);
        else if (globalSearch && globalSearch.value.trim()) {
          const regIn = document.getElementById('reg-search-input');
          if (regIn) regIn.value = globalSearch.value.trim();
          window.switchKobuView('registry');
        } else {
          setSearchOpen(false);
        }
      });
    }
    if (globalSearch) {
      globalSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const val = globalSearch.value.trim();
          const regIn = document.getElementById('reg-search-input');
          if (regIn) regIn.value = val;
          window.switchKobuView('registry');
        } else if (e.key === 'Escape') {
          globalSearch.value = '';
          setSearchOpen(false);
          searchUnrollBtn?.focus();
        }
      });
      globalSearch.addEventListener('blur', () => {
        if (!globalSearch.value.trim()) setSearchOpen(false);
      });
    }

    // GIS sidebar Search Unroll (reuses .kobu-search-unroll pattern)
    const gisSearchWrap = document.getElementById('gis-search-unroll-wrap');
    const gisSearchBtn = document.getElementById('gis-search-unroll-btn');
    const gisSearchIn = document.getElementById('search-input');
    const setGisSearchOpen = (open) => {
      if (!gisSearchWrap) return;
      gisSearchWrap.classList.toggle('is-open', open);
      if (gisSearchBtn) gisSearchBtn.setAttribute('aria-expanded', String(open));
      if (open && gisSearchIn) setTimeout(() => gisSearchIn.focus(), 40);
    };
    if (gisSearchBtn && gisSearchIn) {
      gisSearchBtn.addEventListener('click', () => {
        const isOpen = gisSearchWrap.classList.contains('is-open');
        if (!isOpen) setGisSearchOpen(true);
        else if (!gisSearchIn.value.trim()) setGisSearchOpen(false);
        else gisSearchIn.focus();
      });
      gisSearchIn.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          gisSearchIn.value = '';
          gisSearchIn.dispatchEvent(new Event('input', { bubbles: true }));
          setGisSearchOpen(false);
          gisSearchBtn.focus();
        }
      });
      gisSearchIn.addEventListener('blur', () => {
        if (!gisSearchIn.value.trim()) setGisSearchOpen(false);
      });
      gisSearchIn.addEventListener('focus', () => setGisSearchOpen(true));
    }

    // Menu from the Button: Display Mode Popover
    const modeMenuBtn = document.getElementById('btn-display-mode-menu');
    const modePopover = document.getElementById('kobu-display-mode-popover');
    const closeModePopover = () => {
      if (modePopover) modePopover.classList.remove('is-open');
      if (modeMenuBtn) modeMenuBtn.setAttribute('aria-expanded', 'false');
    };
    if (modeMenuBtn && modePopover) {
      modeMenuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !modePopover.classList.contains('is-open');
        modePopover.classList.toggle('is-open', willOpen);
        modeMenuBtn.setAttribute('aria-expanded', String(willOpen));
      });
      modePopover.querySelectorAll('[data-popover-mode]').forEach((item) => {
        item.addEventListener('click', () => {
          window.setKobuDashboardMode(item.getAttribute('data-popover-mode'));
          closeModePopover();
        });
      });
      document.addEventListener('click', (e) => {
        if (!modePopover.contains(e.target) && e.target !== modeMenuBtn) closeModePopover();
      });
    }

    // Update Button (delegated, triggers Button to Progress state)
    document.getElementById('btn-check-update')?.addEventListener('click', () => {
      if (typeof window.checkAppUpdates === 'function') window.checkAppUpdates(true);
    });

    const modSearch = document.getElementById('sidebar-module-search');
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.innerWidth < 1024) setSearchOpen(true);
        else if (modSearch) {
          if (sidebar && sidebar.classList.contains('collapsed')) sidebar.classList.remove('collapsed');
          modSearch.focus();
        }
      } else if (e.key === 'Escape') {
        closeModePopover();
        closeMobileDrawer();
        const closeInsp = document.getElementById('close-inspector') || document.getElementById('close-airport-inspector');
        if (closeInsp) closeInsp.click();
      }
    });
    if (modSearch) {
      modSearch.addEventListener('input', () => {
        const q = modSearch.value.trim().toLowerCase();
        document.querySelectorAll('#kobu-sidebar [data-kobu-nav]').forEach((btn) => {
          if (btn.id === 'sidebar-nav-admin') return;
          const match = !q || (btn.textContent || '').toLowerCase().includes(q);
          btn.classList.toggle('hidden', !match);
        });
      });
    }

    // 5. Global Theme Toggle Button (with subtle Toggle Squash)
    const globalThemeBtn = document.getElementById('btn-global-theme-toggle');
    if (globalThemeBtn) {
      globalThemeBtn.addEventListener('click', () => {
        globalThemeBtn.classList.add('is-squashed');
        setTimeout(() => globalThemeBtn.classList.remove('is-squashed'), 110);
        const isDark = document.documentElement.classList.contains('dark');
        window.setKobuColorScheme(isDark ? 'light' : 'dark');
      });
    }

    // Observe html.dark changes (if toggled from GIS map button)
    new MutationObserver(syncThemeIconsAndCards).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class']
    });

    // 6. Dashboard Year Filter, Registry Filters, Infographic Filters, Analytics Controls
    document.getElementById('dash-summary-year')?.addEventListener('change', refreshDashboardData);

    ['reg-search-input', 'reg-filter-status', 'reg-filter-geo', 'reg-filter-year', 'reg-page-size'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener(id === 'reg-search-input' ? 'input' : 'change', () => {
          regPage = 1;
          window.renderKobuRegistryTable();
        });
      }
    });
    document.getElementById('reg-btn-prev')?.addEventListener('click', () => {
      if (regPage > 1) { regPage--; window.renderKobuRegistryTable(); }
    });
    document.getElementById('reg-btn-next')?.addEventListener('click', () => {
      regPage++;
      window.renderKobuRegistryTable();
    });

    ['infographic-filter-year', 'infographic-filter-status', 'infographic-filter-geo'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', renderInfographicPage);
    });

    document.getElementById('analytics-monthly-year')?.addEventListener('change', renderAnalyticsPage);
    document.querySelectorAll('[data-analytics-chart-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        analyticsYearlyType = btn.getAttribute('data-analytics-chart-type') || 'bar';
        document.querySelectorAll('[data-analytics-chart-type]').forEach((b) => {
          const act = b === btn;
          b.className = act
            ? 'px-3 py-1 rounded-md bg-white text-slate-900 shadow-2xs cursor-pointer'
            : 'px-3 py-1 rounded-md text-slate-600 hover:text-slate-900 cursor-pointer';
        });
        renderAnalyticsPage();
      });
    });

    // Delegated click handler for permit action & navigation buttons (avoids inline onclick)
    document.addEventListener('click', (e) => {
      const goBtn = e.target.closest('[data-kobu-go]');
      if (goBtn) {
        window.switchKobuView(goBtn.getAttribute('data-kobu-go'), goBtn.getAttribute('data-kobu-filter') || undefined);
        return;
      }
      if (e.target.closest('[data-kobu-add-permit]')) {
        if (typeof window.openAddPermitFromAnywhere === 'function') window.openAddPermitFromAnywhere();
        return;
      }
      const inspectBtn = e.target.closest('[data-kobu-inspect-id]');
      if (inspectBtn) {
        window.inspectPermitOnGis(inspectBtn.getAttribute('data-kobu-inspect-id'));
        return;
      }
      const pdfBtn = e.target.closest('[data-kobu-pdf-id]');
      if (pdfBtn) {
        window.openKobuPermitPdf(pdfBtn.getAttribute('data-kobu-pdf-id'));
        return;
      }
      const swipeToggle = e.target.closest('[data-kobu-swipe-toggle]');
      if (swipeToggle) {
        const wrap = swipeToggle.closest('.wf-swipe-actions');
        if (wrap) {
          const willOpen = !wrap.classList.contains('is-swiped');
          document.querySelectorAll('.wf-swipe-actions.is-swiped').forEach((el) => {
            if (el !== wrap) el.classList.remove('is-swiped');
          });
          wrap.classList.toggle('is-swiped', willOpen);
        }
        return;
      }
      const delBtn = e.target.closest('[data-kobu-delete-id]');
      if (delBtn) {
        const permitId = delBtn.getAttribute('data-kobu-delete-id');
        const tr = delBtn.closest('tr');
        delBtn.disabled = true;
        if (tr) tr.classList.add('wf-row-collapsing');
        setTimeout(async () => {
          try {
            if (!window.api || !window.api.deletePermit) {
              if (typeof showToast === 'function') showToast('Restart Electron untuk mengaktifkan hapus izin.', 'warning');
              if (tr) tr.classList.remove('wf-row-collapsing');
              delBtn.disabled = false;
              return;
            }
            const res = await window.api.deletePermit(permitId);
            if (res && res.success) {
              // Keep in-memory arrays in sync with permits.json
              if (Array.isArray(window.permits)) {
                const idx = window.permits.findIndex((p) => String(p.permit_id) === String(permitId));
                if (idx >= 0) window.permits.splice(idx, 1);
              }
              if (typeof permits !== 'undefined' && Array.isArray(permits)) {
                const idx2 = permits.findIndex((p) => String(p.permit_id) === String(permitId));
                if (idx2 >= 0) permits.splice(idx2, 1);
              }
              if (res.syncError) {
                if (typeof showToast === 'function') showToast(`Dihapus lokal (${permitId}). Cloud warning: ${res.syncError}`, 'warning');
              } else {
                if (typeof showToast === 'function') showToast(`Izin ${permitId} dihapus (file PDF tetap tersimpan).`, 'success');
              }
              window.renderKobuRegistryTable();
              if (typeof updateKobuStats === 'function') updateKobuStats();
            } else {
              if (tr) tr.classList.remove('wf-row-collapsing');
              delBtn.disabled = false;
              if (typeof showToast === 'function') showToast(`Gagal menghapus: ${(res && res.error) || 'Unknown error'}`, 'error');
            }
          } catch (err) {
            if (tr) tr.classList.remove('wf-row-collapsing');
            delBtn.disabled = false;
            if (typeof showToast === 'function') showToast(`Gagal menghapus: ${err.message || err}`, 'error');
          }
        }, 230);
        return;
      }
      // Click outside closes any open swipe row
      if (!e.target.closest('.wf-swipe-actions')) {
        document.querySelectorAll('.wf-swipe-actions.is-swiped').forEach((el) => el.classList.remove('is-swiped'));
      }
    });

    // Touch / pointer swipe-left gesture on Registry action tray
    let swipeStartX = 0;
    let swipeTarget = null;
    document.addEventListener('pointerdown', (e) => {
      const front = e.target.closest('.wf-swipe-front');
      if (!front) return;
      swipeStartX = e.clientX;
      swipeTarget = front.closest('.wf-swipe-actions');
    });
    document.addEventListener('pointerup', (e) => {
      if (!swipeTarget) return;
      const dx = e.clientX - swipeStartX;
      if (dx < -28) {
        document.querySelectorAll('.wf-swipe-actions.is-swiped').forEach((el) => {
          if (el !== swipeTarget) el.classList.remove('is-swiped');
        });
        swipeTarget.classList.add('is-swiped');
      } else if (dx > 28) {
        swipeTarget.classList.remove('is-swiped');
      }
      swipeTarget = null;
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.wf-swipe-actions.is-swiped').forEach((el) => el.classList.remove('is-swiped'));
      }
    });

    // When "View Polygons on Map" is clicked inside KML Converter, switch smoothly to GIS view
    document.getElementById('btn-view-conv-map')?.addEventListener('click', () => {
      setTimeout(() => window.switchKobuView('gis'), 40);
    });

    // 7. Sync User Avatar & Admin Nav Visibility
    const adminCard = document.getElementById('portal-card-admin');
    const adminNav = document.getElementById('sidebar-nav-admin');
    const emailEl = document.getElementById('user-display-email');
    const avatarEl = document.getElementById('sidebar-user-avatar');

    const syncUser = () => {
      if (adminCard && adminNav) {
        adminNav.classList.toggle('hidden', adminCard.classList.contains('hidden'));
      }
      if (emailEl && avatarEl) {
        const val = (emailEl.textContent || '').trim();
        if (/^lukmanyudand/i.test(val)) {
          avatarEl.innerHTML = '<img src="assets/developer-portrait.jpg" alt="Lukman" class="w-full h-full object-cover object-top">';
        } else if (val && val !== '-') {
          avatarEl.textContent = val.slice(0, 2).toUpperCase();
        }
      }
      refreshDashboardData();
    };
    const userObs = new MutationObserver(syncUser);
    if (adminCard) userObs.observe(adminCard, { attributes: true, attributeFilter: ['class'] });
    if (emailEl) userObs.observe(emailEl, { childList: true, characterData: true, subtree: true });

    // Apply saved dashboard mode & poll briefly until permits finish loading from disk/Supabase
    applyDashboardModeLayout();
    syncThemeIconsAndCards();
    refreshDashboardData();
    setTimeout(initOrRefreshOverviewMap, 350);

    let pollTries = 0;
    const bootPoll = setInterval(() => {
      pollTries++;
      if (getPermitsList().length > 0 || pollTries > 25) {
        refreshDashboardData();
        initOrRefreshOverviewMap();
        if (getPermitsList().length > 0) clearInterval(bootPoll);
      }
    }, 400);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initEnterpriseShell);
  } else {
    initEnterpriseShell();
  }
})();
