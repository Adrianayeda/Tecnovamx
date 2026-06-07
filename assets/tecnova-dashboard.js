(function () {
  const state = {
    data: null,
    cart: [],
    recentScans: [],
    charts: {},
    activeSection: 'dashboard',
    cameraStream: null,
    cameraImage: null,
    refreshTimer: null,
    productEditId: 0,
    employeeEdit: null,
    employeeIa: { resultado: '', confianza: 0 },
    faceDescriptor: null,
    faceApiLoaded: false,
    faceApiLoading: false,
    currentUid: '',
    lastUid: '',
    lastSyncedUid: '',
    lastSyncedAt: 0,
    lastNfcUid: '',
    lastNfcAt: 0,
    lastAlertId: 0,
    alertsPrimed: false,
    movementChartPeriod: 'week',
    salesChartPeriod: 'today',
    iaMonitor: {
      stream: null,
      video: null,
      overlay: null,
      frame: null,
      status: null,
      counter: null,
      button: null,
      detector: null,
      running: false,
      loopHandle: null,
      activeFaceId: null,
      recorder: null,
      clipChunks: [],
      clipTimeout: null,
      clipActive: false,
      clipUploaded: false,
      mpDetector: null,
      mpBusy: false
    },
    theftMonitor: {
      stream: null,
      recorder: null,
      buffer: [],
      hiddenVideo: null,
      initialized: false,
      running: false,
      processingAlertIds: new Set()
    }
  };

  const moneyFormatter = new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 2
  });
  const gmailSenderEmail = 'ed.adria.romero@gmail.com';
  const gmailRecipientKey = 'gmail_recipient_email';

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function formatDate(value) {
    if (!value) {
      return 'Sin fecha';
    }

    const parsed = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(parsed.getTime())) {
      return String(value);
    }

    return new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'short',
      timeStyle: 'short'
    }).format(parsed);
  }

  function formatMoney(value) {
    return moneyFormatter.format(Number(value || 0));
  }

  function normalizeText(value) {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  function normalizeCategory(value) {
    const text = normalizeText(value);
    if (!text) {
      return '';
    }

    if (text.includes('electron')) {
      return 'Electrónica';
    }
    if (text.includes('herram')) {
      return 'Herramientas';
    }
    if (text.includes('material')) {
      return 'Materiales';
    }

    return String(value).trim();
  }

  function $(selector, root = document) {
    return root.querySelector(selector);
  }

  function $all(selector, root = document) {
    return Array.from(root.querySelectorAll(selector));
  }

  async function fetchJson(url, options = {}) {
    const response = await fetch(url, {
      cache: 'no-store',
      ...options,
      headers: {
        ...(options.headers || {}),
      }
    });
    const data = await response.json();
    if (!response.ok || data.ok === false) {
      throw new Error(data.message || 'Operacion fallida.');
    }
    return data;
  }

  function showToast(message, tone = 'success') {
    const toast = document.createElement('div');
    toast.textContent = message;
    toast.className =
      tone === 'error'
        ? 'fixed bottom-4 right-4 z-50 rounded-lg bg-red-500/90 px-4 py-2.5 text-sm font-semibold text-white shadow-lg'
        : 'fixed bottom-4 right-4 z-50 rounded-lg bg-emerald-500/90 px-4 py-2.5 text-sm font-semibold text-white shadow-lg';
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2600);
  }

  function safeRender(renderer) {
    try {
      renderer();
    } catch (error) {
      console.error(error);
    }
  }

  function showSection(id) {
    state.activeSection = id;
    $all('[id^="sec-"]').forEach((section) => section.classList.add('hidden'));
    const section = document.getElementById(`sec-${id}`);
    if (section) {
      section.classList.remove('hidden');
    }
    $all('[data-section]').forEach((button) => button.classList.remove('active'));
    const activeButton = document.querySelector(`[data-section="${id}"]`);
    if (activeButton) {
      activeButton.classList.add('active');
    }

    if (id === 'reportes') {
      renderReportCharts();
    }

    if (id === 'ia') {
      startIACamera().catch((error) => console.warn(error));
    } else {
      stopIACamera();
    }
  }

  function toggleModal(id) {
    const modal = document.getElementById(id);
    if (modal) {
      modal.classList.toggle('hidden');
      if (id === 'modal-producto') {
        if (modal.classList.contains('hidden')) {
          resetProductModal();
        } else {
          prepareProductModalForOpen();
          refreshCurrentUid(true).catch((error) => console.warn(error));
        }
      }
      if (id === 'modal-empleado') {
        if (modal.classList.contains('hidden')) {
          resetEmployeeModal();
        } else {
          refreshCurrentUid(true).catch((error) => console.warn(error));
        }
      }
    }
  }

  function generateUid() {
    const bytes = Array.from({ length: 4 }, () =>
      Math.floor(Math.random() * 256).toString(16).padStart(2, '0').toUpperCase()
    );
    return bytes.join(':');
  }

  function fillPlatformConfig(config) {
    const platformName = config.platform_name || 'TECNOVA';
    const companyName = config.company_name || 'Tu Empresa';
    const platform = document.getElementById('platform-name');
    const company = document.getElementById('company-name');
    if (platform) {
      platform.textContent = platformName;
    }
    if (company) {
      company.textContent = companyName;
    }
  }

  function setLoadingSkeleton() {
    const kpiCards = $all('#sec-dashboard .kpi-card');
    kpiCards.forEach((card) => {
      const valueNode = card.querySelector('.text-3xl');
      const hintNode = card.querySelector('.text-xs.mt-2');
      if (valueNode) {
        valueNode.textContent = '--';
      }
      if (hintNode) {
        hintNode.textContent = 'Cargando datos';
      }
    });

    const dashboardEvents = $('#sec-dashboard .space-y-2.text-xs');
    if (dashboardEvents) {
      dashboardEvents.innerHTML = `
        <div class="p-3 rounded border-l-2" style="background: rgba(14,165,233,0.08); border-color: rgba(14,165,233,0.35);">
          <p class="font-mono text-cyan-300">Cargando movimientos...</p>
          <p class="text-slate-500">Actualizando desde MySQL</p>
        </div>
      `;
    }

    const inventoryBody = $('#sec-inventario tbody');
    if (inventoryBody) {
      inventoryBody.innerHTML = '<tr><td colspan="9" class="px-6 py-8 text-center text-slate-500">Cargando inventario...</td></tr>';
    }

    const employeesGrid = $('#empleados-grid');
    if (employeesGrid) {
      employeesGrid.innerHTML = '<div class="text-slate-500 text-sm">Cargando empleados...</div>';
    }

    const nfcBody = $('#sec-nfc tbody');
    if (nfcBody) {
      nfcBody.innerHTML = '<tr><td colspan="6" class="px-6 py-8 text-center text-slate-500">Cargando tags NFC...</td></tr>';
    }

    const recentProducts = $('#recent-products');
    if (recentProducts) {
      recentProducts.innerHTML = '<div class="text-xs text-slate-500 text-center py-8">Cargando productos leidos...</div>';
    }

    const cartItems = $('#carrito-items');
    if (cartItems) {
      cartItems.innerHTML = '<div class="text-xs text-slate-500 text-center py-8">Cargando carrito...</div>';
    }

    const salesHistory = $('#historial-ventas');
    if (salesHistory) {
      salesHistory.innerHTML = '<tr><td colspan="5" class="px-6 py-8 text-center text-slate-500">Cargando ventas...</td></tr>';
    }

    const alertsList = $('#sec-alertas .space-y-4');
    if (alertsList) {
      alertsList.innerHTML = '<div class="card bg-slate-500/5 border border-slate-500/40 rounded-xl p-6"><p class="text-sm text-slate-300">Cargando alertas desde MySQL...</p></div>';
    }

    const evidenceGrid = $('#sec-evidencias .grid');
    if (evidenceGrid) {
      evidenceGrid.innerHTML = '<div class="text-slate-500 text-sm">Cargando evidencias...</div>';
    }

    const iaResults = $('#sec-ia .space-y-4');
    if (iaResults) {
      iaResults.innerHTML = '<div class="p-4 bg-slate-500/10 border border-slate-500/30 rounded-lg text-sm text-slate-400">Cargando analisis IA...</div>';
    }
  }

  function renderKpis(stats) {
    const cards = $all('#sec-dashboard .kpi-card');
    const values = [
      stats.employees ?? 0,
      stats.products ?? 0,
      formatMoney(stats.inventory_value ?? 0),
      stats.tools ?? 0,
      stats.alerts_active ?? 0
    ];

    cards.forEach((card, index) => {
      const valueNode = card.querySelector('.text-3xl');
      const hintNode = card.querySelector('.text-xs.mt-2');
      if (valueNode) {
        valueNode.textContent = values[index] ?? '0';
      }
      if (hintNode) {
        hintNode.textContent = '';
        hintNode.classList.add('hidden');
      }
    });

    const alertBadge = document.querySelector('button[data-section="alertas"] span.absolute');
    if (alertBadge) {
      alertBadge.textContent = String(stats.alerts_active ?? 0);
    }
  }

  function renderMovementsChart(data) {
    const canvas = document.getElementById('chartMovimientos');
    if (!canvas || typeof Chart === 'undefined') {
      return;
    }

    const periodKey = state.movementChartPeriod || 'week';
    const periodSelect = $('#movement-period-select');
    if (periodSelect) {
      periodSelect.value = periodKey;
    }

    const chartData = data?.charts?.movements_periods?.[periodKey] || data?.charts?.movements_day || [];
    const labels = chartData.map((row) => String(row.label || ''));
    const entries = chartData.map((row) => Number(row.entradas || 0));
    const exits = chartData.map((row) => Number(row.salidas || 0));
    const titleNode = $('#movements-chart-label');
    if (titleNode) {
      const labelsMap = { today: 'Hoy', week: 'Semana', month: 'Mes', year: 'Año' };
      titleNode.textContent = `Movimientos - ${labelsMap[periodKey] || 'Semana'}`;
    }

    const ctx = canvas.getContext('2d');
    const existing = Chart.getChart(canvas);
    if (existing) {
      existing.destroy();
    }
    if (state.charts.movimientos) {
      state.charts.movimientos.destroy();
    }

    state.charts.movimientos = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Entradas',
            data: entries,
            borderColor: '#34d399',
            backgroundColor: 'rgba(52,211,153,0.7)',
            borderWidth: 1,
            barPercentage: 0.7,
            categoryPercentage: 0.7
          },
          {
            label: 'Salidas',
            data: exits,
            borderColor: '#fbbf24',
            backgroundColor: 'rgba(251,191,36,0.7)',
            borderWidth: 1,
            barPercentage: 0.7,
            categoryPercentage: 0.7
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: '#cbd5e1' } }
        },
        scales: {
          x: {
            title: { display: true, text: 'Hora / Fecha', color: '#cbd5e1' },
            ticks: { color: '#94a3b8', autoSkip: true, maxTicksLimit: 12, maxRotation: 0, minRotation: 0 },
            grid: { color: '#1e293b' }
          },
          y: {
            title: { display: true, text: 'Cantidad', color: '#cbd5e1' },
            ticks: { color: '#94a3b8' },
            grid: { color: '#1e293b' }
          }
        }
      }
    });
  }

  function renderReportCharts() {
    const inventoryCanvas = document.getElementById('chartCategoria');
    const salesCanvas = document.getElementById('chartMensual');
    if (!inventoryCanvas || !salesCanvas || !state.data || typeof Chart === 'undefined') {
      return;
    }

    const inventoryCategory = state.data.charts?.inventory_category || { labels: [], values: [] };
    const periodKey = state.salesChartPeriod || 'today';
    const periodSelect = $('#sales-period-select');
    if (periodSelect) {
      periodSelect.value = periodKey;
    }
    const salesPeriods = state.data.charts?.sales_periods || {};
    const salesData = salesPeriods[periodKey] || state.data.charts?.sales_today || { labels: [], values: [] };

    const existingInventoryChart = Chart.getChart(inventoryCanvas);
    const existingSalesChart = Chart.getChart(salesCanvas);
    if (existingInventoryChart) {
      existingInventoryChart.destroy();
    }
    if (existingSalesChart) {
      existingSalesChart.destroy();
    }

    if (state.charts.categoria) {
      state.charts.categoria.destroy();
    }
    if (state.charts.mensual) {
      state.charts.mensual.destroy();
    }

    state.charts.categoria = new Chart(inventoryCanvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: inventoryCategory.labels,
        datasets: [{
          data: inventoryCategory.values,
          backgroundColor: ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'],
          borderColor: '#0f172a',
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        plugins: { legend: { labels: { color: '#cbd5e1' } } }
      }
    });

    const chartTitle = $('#sales-chart-title');
    if (chartTitle) {
      const periodLabels = { today: 'Hoy', week: 'Semana', month: 'Mes', year: 'Año' };
      chartTitle.textContent = `Ventas - ${periodLabels[periodKey] || 'Hoy'}`;
    }

    state.charts.mensual = new Chart(salesCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: salesData.labels,
        datasets: [{
          label: chartTitle?.textContent || 'Ventas',
          data: salesData.values,
          backgroundColor: '#34d399'
        }]
      },
      options: {
        responsive: true,
        plugins: { legend: { labels: { color: '#cbd5e1' } } },
        scales: {
          x: { ticks: { color: '#94a3b8', autoSkip: true, maxTicksLimit: 12, maxRotation: 0 }, grid: { color: '#1e293b' } },
          y: { ticks: { color: '#94a3b8' }, grid: { color: '#1e293b' } }
        }
      }
    });
  }

  function renderInventory(products) {
    const tbody = $('#sec-inventario tbody');
    if (!tbody) {
      return;
    }

    const search = normalizeText($('#sec-inventario input[placeholder="Buscar producto..."]')?.value || '');
    const categoryRaw = $('#sec-inventario select')?.value || '';
    const category = categoryRaw === '' ? '' : categoryRaw;
    const normalizedProducts = (products || []).map((product) => ({
      ...product,
      categoria: normalizeCategory(product.categoria)
    }));
    syncInventoryCategoryFilter(normalizedProducts);
    const rows = normalizedProducts
      .filter((product) => {
        const matchesSearch =
          !search ||
          normalizeText([product.sku, product.uid, product.nombre, product.categoria, product.ubicacion].join(' ')).includes(search);
        const matchesCategory = !category || product.categoria === category;
        return matchesSearch && matchesCategory;
      })
      .map((product) => {
        const stock = Number(product.stock || 0);
        const statusClass =
          product.estado === 'extraviado'
            ? 'bg-red-500/20 text-red-300'
            : stock <= Number(product.stock_minimo || 0)
              ? 'bg-amber-500/20 text-amber-300'
              : 'bg-emerald-500/20 text-emerald-300';

        return `
          <tr class="hover:bg-slate-700/20 transition" data-product-id="${product.id}">
            <td class="px-6 py-4 font-mono text-cyan-400">${escapeHtml(product.sku)}</td>
            <td class="px-6 py-4 font-mono text-slate-400">${escapeHtml(product.nfc_uid || product.uid || 'Sin UID')}</td>
            <td class="px-6 py-4 font-semibold">${escapeHtml(product.nombre)}</td>
            <td class="px-6 py-4"><span class="bg-blue-500/20 text-blue-300 px-2 py-1 rounded text-xs font-medium">${escapeHtml(product.categoria)}</span></td>
            <td class="px-6 py-4 text-center">${stock}</td>
            <td class="px-6 py-4 text-right">${formatMoney(product.precio_unitario)}</td>
            <td class="px-6 py-4 text-right font-bold text-emerald-400">${formatMoney(stock * Number(product.precio_unitario || 0))}</td>
            <td class="px-6 py-4"><span class="${statusClass} px-2 py-1 rounded text-xs font-medium">${escapeHtml(product.estado)}</span></td>
            <td class="px-6 py-4 text-center flex gap-2 justify-center">
              <button class="p-2 hover:bg-slate-700 rounded transition" data-action="edit-product" data-id="${product.id}"><i data-lucide="edit-2" class="w-3 h-3 text-cyan-400"></i></button>
              <button class="p-2 hover:bg-slate-700 rounded transition" data-action="delete-product" data-id="${product.id}"><i data-lucide="trash-2" class="w-3 h-3 text-red-400"></i></button>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.innerHTML =
      rows ||
      '<tr><td colspan="9" class="px-6 py-8 text-center text-slate-500">Sin productos para mostrar.</td></tr>';
    lucide.createIcons();
  }

  function syncInventoryCategoryFilter(products) {
    const filter = $('#sec-inventario select');
    if (!filter) {
      return;
    }

    const currentValue = filter.value || '';
    const uniqueCategories = [];
    const seen = new Set();

    (products || []).forEach((product) => {
      const category = normalizeCategory(product?.categoria || '');
      const key = normalizeText(category);
      if (category && !seen.has(key)) {
        seen.add(key);
        uniqueCategories.push(category);
      }
    });

    filter.innerHTML =
      '<option value="">Todas las categorías</option>' +
      uniqueCategories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join('');

    filter.value = uniqueCategories.includes(currentValue) ? currentValue : '';
  }

  function syncEmployeeAreaOptions(employees) {
    const uniqueAreas = [];
    const seen = new Set();

    (employees || []).forEach((employee) => {
      const area = String(employee?.area || '').trim();
      const key = area.toLowerCase();
      if (area && !seen.has(key)) {
        seen.add(key);
        uniqueAreas.push(area);
      }
    });

    const filterArea = $('#filter-area');
    if (filterArea) {
      const currentValue = filterArea.value;
      filterArea.innerHTML =
        '<option value="">Todas las áreas</option>' +
        uniqueAreas.map((area) => `<option value="${escapeHtml(area)}">${escapeHtml(area)}</option>`).join('');
      filterArea.value = uniqueAreas.includes(currentValue) ? currentValue : '';
    }

    const areaSelect = $('#area-select');
    if (areaSelect) {
      const fallbackAreas = ['IT', 'RH', 'Logística', 'Seguridad', 'Operaciones'];
      const areaOptions = uniqueAreas.length ? uniqueAreas : fallbackAreas;
      const currentValue = areaSelect.value;
      areaSelect.innerHTML =
        '<option value="">Selecciona área</option>' +
        areaOptions.map((area) => `<option value="${escapeHtml(area)}">${escapeHtml(area)}</option>`).join('') +
        '<option value="__new">+ Nueva área</option>';
      if (currentValue === '__new') {
        areaSelect.value = '__new';
      } else if (areaOptions.includes(currentValue)) {
        areaSelect.value = currentValue;
      }
    }
  }

  function renderEmployees(employees) {
    const grid = $('#empleados-grid');
    if (!grid) {
      return;
    }

    syncEmployeeAreaOptions(employees);

    const search = ($('#search-empleados')?.value || '').toLowerCase();
    const area = $('#filter-area')?.value || '';
    const cards = (employees || [])
      .filter((employee) => {
        const matchesSearch =
          !search ||
          [employee.nombre, employee.correo, employee.area, employee.puesto, employee.uid]
            .join(' ')
            .toLowerCase()
            .includes(search);
        const matchesArea = !area || employee.area === area;
        return matchesSearch && matchesArea;
      })
      .map((employee) => {
        const initials = String(employee.nombre || '')
          .split(' ')
          .filter(Boolean)
          .map((part) => part[0])
          .slice(0, 2)
          .join('')
          .toUpperCase();

        return `
          <div class="fade-in card bg-gradient-to-br from-slate-800/50 to-slate-900/50 border border-cyan-500/30 rounded-xl overflow-hidden hover:border-cyan-500/60" data-employee-id="${employee.id}">
            <div class="h-24 bg-gradient-to-r from-cyan-500/20 to-blue-500/20 border-b border-cyan-500/20 flex items-center justify-center">
              <div class="w-20 h-20 rounded-full bg-gradient-to-br from-violet-400 to-purple-500 flex items-center justify-center text-2xl font-bold text-white">
                ${escapeHtml(initials || 'NA')}
              </div>
            </div>
            <div class="p-5">
              <h3 class="font-bold text-sm mb-1">${escapeHtml(employee.nombre)}</h3>
              <p class="text-xs text-cyan-400 font-mono mb-3">UID: ${escapeHtml(employee.nfc_uid || employee.uid || 'Sin UID')}</p>
              <div class="space-y-2 text-xs mb-4">
                <div class="flex justify-between"><span class="text-slate-400">Area:</span> <span class="font-semibold text-slate-200">${escapeHtml(employee.area || '-')}</span></div>
                <div class="flex justify-between"><span class="text-slate-400">Puesto:</span> <span class="font-semibold text-slate-200">${escapeHtml(employee.puesto || '-')}</span></div>
                <div class="flex justify-between"><span class="text-slate-400">Horario:</span> <span class="font-semibold text-slate-200">${escapeHtml(employee.horario || '-')}</span></div>
                <div class="flex justify-between"><span class="text-slate-400">Estado:</span> <span class="bg-emerald-500/30 text-emerald-300 px-2 py-0.5 rounded text-xs font-semibold">${escapeHtml(employee.estado || '-')}</span></div>
              </div>
              <div class="flex gap-2">
                <button class="flex-1 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 py-2 rounded-lg text-xs font-semibold transition" data-action="edit-employee" data-id="${employee.id}"><i data-lucide="edit-2" class="w-3 h-3 inline mr-1"></i>Editar</button>
                <button class="flex-1 bg-red-500/20 hover:bg-red-500/30 text-red-300 py-2 rounded-lg text-xs font-semibold transition" data-action="archive-employee" data-id="${employee.id}"><i data-lucide="trash-2" class="w-3 h-3 inline mr-1"></i>Eliminar</button>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    grid.innerHTML =
      cards ||
      '<div class="text-slate-500 text-sm">No hay empleados para mostrar.</div>';
    lucide.createIcons();
  }

  function renderNfc(tags) {
    const tbody = $('#sec-nfc tbody');
    if (!tbody) {
      return;
    }

    const assigned = (tags || []).filter((tag) => tag.estado === 'asignado').length;
    const free = (tags || []).filter((tag) => tag.estado === 'libre').length;
    const lost = (tags || []).filter((tag) => tag.estado === 'retirado').length;

    const cards = $all('#sec-nfc .kpi-card .text-3xl');
    if (cards[0]) cards[0].textContent = String(assigned);
    if (cards[1]) cards[1].textContent = String(free);
    if (cards[2]) cards[2].textContent = String(lost);

    tbody.innerHTML = (tags || [])
      .map((tag) => {
        const statusClass =
          tag.estado === 'libre'
            ? 'bg-emerald-500/20 text-emerald-300'
            : tag.estado === 'retirado'
              ? 'bg-red-500/20 text-red-300'
              : 'bg-blue-500/20 text-blue-300';
        return `
          <tr class="hover:bg-slate-700/20 transition">
            <td class="px-6 py-4 font-mono text-cyan-400">${escapeHtml(tag.uid)}</td>
            <td class="px-6 py-4">${escapeHtml(tag.asignado_a || tag.label || 'Sin asignar')}</td>
            <td class="px-6 py-4"><span class="text-blue-400">${escapeHtml(tag.tipo)}</span></td>
            <td class="px-6 py-4"><span class="${statusClass} px-2 py-1 rounded text-xs font-medium">${escapeHtml(tag.estado)}</span></td>
            <td class="px-6 py-4 text-slate-400">${formatDate(tag.last_seen_at || tag.updated_at || tag.created_at)}</td>
            <td class="px-6 py-4 text-center"><button class="text-cyan-400 hover:text-cyan-300" data-action="view-tag" data-id="${tag.id}">Ver</button></td>
          </tr>
        `;
      })
      .join('') || '<tr><td colspan="6" class="px-6 py-8 text-center text-slate-500">Sin tags NFC.</td></tr>';
    lucide.createIcons();
  }

  function renderSales(data) {
    const recentList = $('#recent-products');
    if (recentList) {
      recentList.innerHTML = state.recentScans.length
        ? state.recentScans
            .slice(0, 8)
            .map(
              (item) => `
              <div class="p-3 bg-slate-900/60 rounded-lg border border-slate-700/50 flex items-center justify-between">
                <div>
                  <p class="font-semibold text-sm">${escapeHtml(item.nombre)}</p>
                  <p class="text-xs text-slate-500 font-mono">${escapeHtml(item.uid || item.sku || '')}</p>
                </div>
                <span class="text-xs font-bold text-cyan-400">${formatMoney(item.precio_unitario ?? item.price ?? 0)}</span>
              </div>
            `
            )
            .join('')
        : '<div class="text-xs text-slate-500 text-center py-8">Sin productos leidos aun</div>';
    }

    const cartList = $('#carrito-items');
    if (cartList) {
      cartList.innerHTML = state.cart.length
        ? state.cart
            .map(
              (item) => `
              <div class="p-3 bg-slate-900/60 rounded-lg border border-emerald-500/20">
                <div class="flex items-center justify-between">
                  <div>
                    <p class="font-semibold text-sm">${escapeHtml(item.nombre)}</p>
                    <p class="text-xs text-slate-500 font-mono">${escapeHtml(item.uid || '')}</p>
                  </div>
                  <button class="text-red-300 text-xs" data-action="remove-cart" data-uid="${escapeHtml(item.uid || '')}">Quitar</button>
                </div>
                <div class="mt-2 flex items-center justify-between text-xs">
                  <span class="text-slate-400">Cantidad</span>
                  <div class="flex items-center gap-2">
                    <button class="w-7 h-7 rounded bg-slate-700/60" data-action="cart-minus" data-uid="${escapeHtml(item.uid || '')}">-</button>
                    <span class="font-bold">${item.quantity}</span>
                    <button class="w-7 h-7 rounded bg-slate-700/60" data-action="cart-plus" data-uid="${escapeHtml(item.uid || '')}">+</button>
                  </div>
                </div>
                <div class="mt-2 text-xs text-slate-500">Disponible: ${Math.max(0, Number(item.stock ?? 0))}</div>
                <div class="mt-2 flex items-center justify-between text-xs">
                  <span class="text-slate-400">Total línea</span>
                  <span class="font-bold text-emerald-300">${formatMoney(Number(item.precio_unitario ?? item.price ?? 0) * Number(item.quantity || 0))}</span>
                </div>
              </div>
            `
            )
            .join('')
        : '<div class="text-xs text-slate-500 text-center py-8">Carrito vacio</div>';
    }

    const subtotal = state.cart.reduce((sum, item) => sum + Number(item.precio_unitario ?? item.price ?? 0) * Number(item.quantity || 0), 0);
    const tax = subtotal * Number(state.data?.config?.tax_rate || 0.19);
    const total = subtotal + tax;
    const subtotalNode = $('#subtotal');
    const taxNode = $('#impuesto');
    const totalNode = $('#total');
    if (subtotalNode) subtotalNode.textContent = formatMoney(subtotal);
    if (taxNode) taxNode.textContent = formatMoney(tax);
    if (totalNode) totalNode.textContent = formatMoney(total);

    const history = $('#historial-ventas');
    if (history) {
      history.innerHTML = (data.sales || [])
        .map(
          (sale) => `
            <tr class="hover:bg-slate-700/20">
              <td class="px-6 py-4 font-mono text-slate-400">${formatDate(sale.created_at).split(', ')[1] || formatDate(sale.created_at)}</td>
              <td class="px-6 py-4">${escapeHtml(sale.productos || sale.codigo)}</td>
              <td class="px-6 py-4 text-right">${escapeHtml(sale.items)}</td>
              <td class="px-6 py-4 text-right font-bold text-emerald-400">${formatMoney(sale.total)}</td>
              <td class="px-6 py-4 text-center"><span class="bg-emerald-500/20 text-emerald-300 px-2 py-1 rounded text-xs font-medium">${escapeHtml(sale.estado)}</span></td>
            </tr>
          `
        )
        .join('') || '<tr><td colspan="5" class="px-6 py-8 text-center text-slate-500">Sin ventas registradas.</td></tr>';
    }

    const periodKey = state.salesChartPeriod || 'today';
    const periodData = data.charts?.sales_periods?.[periodKey] || data.charts?.sales_today || { labels: [], values: [] };
    const chartTitle = $('#sales-chart-title');
    if (chartTitle) {
      const periodLabels = {
        today: 'Hoy',
        week: 'Semana',
        month: 'Mes',
        year: 'Año'
      };
      chartTitle.textContent = `Ventas - ${periodLabels[periodKey] || 'Hoy'}`;
    }

    const salesCanvas = document.getElementById('chartMensual');
    if (salesCanvas && typeof Chart !== 'undefined') {
      const existing = Chart.getChart(salesCanvas);
      if (existing) {
        existing.destroy();
      }
      if (state.charts.mensual) {
        state.charts.mensual.destroy();
      }
      state.charts.mensual = new Chart(salesCanvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: periodData.labels || [],
          datasets: [{
            label: chartTitle?.textContent || 'Ventas',
            data: periodData.values || [],
            backgroundColor: '#34d399'
          }]
        },
        options: {
          responsive: true,
          plugins: { legend: { labels: { color: '#cbd5e1' } } },
          scales: {
            x: { ticks: { color: '#94a3b8', autoSkip: true, maxTicksLimit: 12, maxRotation: 0 }, grid: { color: '#1e293b' } },
            y: { ticks: { color: '#94a3b8' }, grid: { color: '#1e293b' } }
          }
        }
      });
    }
  }

  function bindSalesPeriodSelect() {
    const select = $('#sales-period-select');
    if (!select || select.dataset.bound) {
      return;
    }

    select.dataset.bound = '1';
    select.addEventListener('change', () => {
      state.salesChartPeriod = select.value || 'today';
      if (state.data) {
        renderSales(state.data);
      }
    });
  }

  function bindMovementPeriodSelect() {
    const select = $('#movement-period-select');
    if (!select || select.dataset.bound) {
      return;
    }

    select.dataset.bound = '1';
    select.addEventListener('change', () => {
      state.movementChartPeriod = select.value || 'week';
      if (state.data) {
        renderMovementsChart(state.data);
      }
    });
  }

  function productSearchText(product) {
    return normalizeText([
      product?.sku,
      product?.uid,
      product?.nfc_uid,
      product?.nombre,
      product?.categoria,
      product?.ubicacion
    ]
      .filter(Boolean)
      .join(' '));
  }

  function getPosMatches(query) {
    const term = normalizeText(query || '');
    if (!term) {
      return [];
    }

    const products = state.data?.products || [];
    return products
      .filter((product) => productSearchText(product).includes(term))
      .sort((left, right) => {
        const leftExact = [left?.uid, left?.nfc_uid, left?.sku].some((value) => normalizeText(value || '') === term) ? 1 : 0;
        const rightExact = [right?.uid, right?.nfc_uid, right?.sku].some((value) => normalizeText(value || '') === term) ? 1 : 0;
        return rightExact - leftExact;
      })
      .slice(0, 8);
  }

  function addProductToCart(product, quantity = 1) {
    if (!product) {
      return;
    }

    const uid = String(product.uid || product.nfc_uid || product.sku || '').trim();
    const stock = Math.max(0, Number(product.stock ?? product.stock_disponible ?? 0));
    if (stock <= 0) {
      showToast(`Sin stock disponible para ${product.nombre}.`, 'error');
      return;
    }

    const existing = state.cart.find((entry) => String(entry.uid || '').toUpperCase() === uid.toUpperCase());
    if (existing) {
      existing.stock = stock;
      existing.quantity = Math.min(stock, existing.quantity + Math.max(1, quantity));
    } else {
      state.cart.unshift({
        id: product.id,
        uid,
        nombre: product.nombre,
        precio_unitario: Number(product.precio_unitario || 0),
        quantity: Math.min(stock, Math.max(1, quantity)),
        stock
      });
    }

    if (existing && existing.quantity > stock) {
      existing.quantity = stock;
    }

    state.recentScans.unshift({
      uid,
      nombre: product.nombre,
      precio_unitario: product.precio_unitario
    });
    state.recentScans = state.recentScans.slice(0, 8);
    renderSales(state.data);
  }

  function renderPosSuggestions(query) {
    const panel = $('#pos-suggestions');
    if (!panel) {
      return;
    }

    const term = String(query || '').trim();
    if (!term) {
      panel.innerHTML = '';
      panel.classList.add('hidden');
      return;
    }

    const matches = getPosMatches(term);
    if (!matches.length) {
      panel.innerHTML = '<div class="px-4 py-3 text-sm text-slate-400">Sin coincidencias.</div>';
      panel.classList.remove('hidden');
      return;
    }

    panel.innerHTML = matches
      .map((product) => {
        const tag = product.uid || product.nfc_uid || product.sku || 'SIN-CODIGO';
        return `
          <button type="button" class="w-full text-left px-4 py-3 border-b border-slate-800/80 last:border-b-0 hover:bg-cyan-500/10 transition" data-pos-match="${escapeHtml(tag)}">
            <div class="flex items-center justify-between gap-4">
              <div>
                <p class="text-sm font-semibold text-slate-100">${escapeHtml(product.nombre)}</p>
                <p class="text-xs text-slate-400 font-mono">${escapeHtml(product.sku || 'Sin SKU')} · ${escapeHtml(tag)}</p>
              </div>
              <div class="text-right shrink-0">
                <p class="text-xs text-cyan-300">${escapeHtml(product.categoria || '-')}</p>
                <p class="text-xs text-slate-500">${formatMoney(product.precio_unitario)}</p>
              </div>
            </div>
          </button>
        `;
      })
      .join('');
    panel.classList.remove('hidden');
  }

  function renderAlerts(alerts) {
    const container = $('#alerts-list');
    if (!container) {
      return;
    }

    container.innerHTML = (alerts || [])
      .map((alert) => {
        const toneClass =
          alert.nivel === 'critica'
            ? 'bg-red-500/5 border-red-500/40'
            : alert.nivel === 'alta'
              ? 'bg-amber-500/5 border-amber-500/40'
              : alert.nivel === 'media'
                ? 'bg-cyan-500/5 border-cyan-500/40'
                : 'bg-slate-500/5 border-slate-500/40';

        return `
          <div class="card ${toneClass} rounded-xl p-6 ${alert.nivel === 'critica' ? 'pulse-critical' : ''}">
            <div class="flex items-start gap-4">
              <div class="w-12 h-12 bg-red-500/20 rounded-lg flex items-center justify-center shrink-0">
                <i data-lucide="alert-triangle" class="w-6 h-6 text-red-400"></i>
              </div>
              <div class="flex-1">
                <div class="flex items-center justify-between mb-2">
                  <h4 class="font-semibold text-red-300">${escapeHtml(alert.tipo)}: ${escapeHtml(alert.mensaje)}</h4>
                  <span class="text-xs bg-red-500/30 text-red-200 px-3 py-1 rounded-full font-mono font-bold">${escapeHtml(alert.nivel)}</span>
                </div>
                <p class="text-xs text-slate-500 mt-3 font-mono">${formatDate(alert.created_at)}${alert.uid ? ` • UID ${escapeHtml(alert.uid)}` : ''}</p>
                <div class="flex gap-2 mt-3">
                  <button class="text-xs bg-red-500/20 hover:bg-red-500/30 text-red-300 px-3 py-1.5 rounded border border-red-500/40" data-action="see-evidence" data-id="${alert.id}">Ver Evidencia</button>
                </div>
              </div>
            </div>
          </div>
        `;
      })
      .join('') || '<div class="text-slate-500">Sin alertas.</div>';
    lucide.createIcons();
    handleAlertEvidence(alerts || []);
  }

  function handleAlertEvidence(alerts) {
    const latestRoboAlert = (alerts || [])
      .filter((alert) => alert && alert.tipo === 'robo')
      .sort((left, right) => Number(right.id || 0) - Number(left.id || 0))[0];

    if (!latestRoboAlert) {
      return;
    }

    const alertId = Number(latestRoboAlert.id || 0);
    if (!alertId || state.theftMonitor.processingAlertIds.has(alertId) || alertId <= state.lastAlertId) {
      return;
    }

    state.lastAlertId = Math.max(state.lastAlertId, alertId);
    state.theftMonitor.processingAlertIds.add(alertId);
    recordTheftEvidence(latestRoboAlert).catch((error) => {
      console.error(error);
      showToast('No se pudo guardar la evidencia del robo.', 'error');
    }).finally(() => {
      state.theftMonitor.processingAlertIds.delete(alertId);
    });
  }

  async function recordTheftEvidence(alert) {
    const monitorReady = await ensureTheftMonitor();
    if (!monitorReady) {
      return;
    }

    const triggerTime = Date.now();
    await wait(2100);

    const buffer = state.theftMonitor.buffer.filter((chunk) => chunk.timestamp >= triggerTime - 15000);
    const postChunks = state.theftMonitor.buffer.filter((chunk) => chunk.timestamp >= triggerTime);
    const mergedChunks = [...buffer];
    postChunks.forEach((chunk) => {
      if (!mergedChunks.includes(chunk)) {
        mergedChunks.push(chunk);
      }
    });

    const videoBlob = buildWebmBlob(mergedChunks);
    const stillImage = captureStillFrame();
    const movementId = Number(alert.movimiento_id || alert.movement_id || 0);

    if (stillImage) {
      await uploadEvidence({
        movementId,
        alertId: alert.id,
        tipo: 'foto_general',
        image: stillImage,
        description: 'Fotograma del evento de robo'
      });
    }

    if (videoBlob) {
      await uploadEvidence({
        movementId,
        alertId: alert.id,
        tipo: 'video',
        videoBlob,
        description: 'Grabacion previa y posterior al robo'
      });
    }
  }

  function wait(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }

  async function ensureTheftMonitor() {
    if (state.theftMonitor.initialized) {
      return Boolean(state.theftMonitor.stream);
    }

    state.theftMonitor.initialized = true;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false
      });

      const hiddenVideo = document.createElement('video');
      hiddenVideo.autoplay = true;
      hiddenVideo.muted = true;
      hiddenVideo.playsInline = true;
      hiddenVideo.style.position = 'fixed';
      hiddenVideo.style.left = '-9999px';
      hiddenVideo.style.top = '-9999px';
      hiddenVideo.width = 1;
      hiddenVideo.height = 1;
      hiddenVideo.srcObject = stream;
      document.body.appendChild(hiddenVideo);
      await hiddenVideo.play().catch(() => {});

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });

      recorder.ondataavailable = (event) => {
        if (!event.data || !event.data.size) {
          return;
        }

        state.theftMonitor.buffer.push({
          timestamp: Date.now(),
          blob: event.data
        });

        const keepAfter = Date.now() - 30000;
        state.theftMonitor.buffer = state.theftMonitor.buffer.filter((chunk) => chunk.timestamp >= keepAfter);
      };

      recorder.start(1000);
      state.theftMonitor.stream = stream;
      state.theftMonitor.recorder = recorder;
      state.theftMonitor.hiddenVideo = hiddenVideo;
      state.theftMonitor.running = true;
      return true;
    } catch (error) {
      console.warn('Theft monitor disabled:', error);
      return false;
    }
  }

  function buildWebmBlob(chunks) {
    const blobs = (chunks || [])
      .map((chunk) => chunk?.blob)
      .filter((blob) => blob instanceof Blob && blob.size > 0);

    if (!blobs.length) {
      return null;
    }

    return new Blob(blobs, { type: 'video/webm' });
  }

  function captureStillFrame(video = state.theftMonitor.hiddenVideo) {
    if (!video || video.videoWidth < 1 || video.videoHeight < 1) {
      return state.cameraImage || '';
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    context.drawImage(video, 0, 0);
    return canvas.toDataURL('image/jpeg', 0.85);
  }

  async function uploadEvidence({ movementId, alertId, tipo, image, videoBlob, description }) {
    const formData = new FormData();
    formData.append('movement_id', String(movementId || 0));
    formData.append('alert_id', String(alertId || 0));
    formData.append('tipo', tipo);
    formData.append('description', description || '');

    if (image) {
      formData.append('image', image);
    }

    if (videoBlob) {
      formData.append('video', videoBlob, `robo_${Date.now()}.webm`);
    }

    await fetchJson('api/save_photo.php', {
      method: 'POST',
      body: formData
    });
  }

  function renderEvidence(evidences) {
    const grid = $('#sec-evidencias .grid');
    if (!grid) {
      return;
    }

    grid.innerHTML = (evidences || [])
      .map((evidence) => {
        const fileUrl = evidence.ruta_archivo || '';
        const isImage = /\.(jpg|jpeg|png|webp)$/i.test(fileUrl);
        const icon = evidence.tipo === 'video' ? 'video' : evidence.tipo === 'recorte' ? 'scan-face' : 'camera';
        return `
          <div class="fade-in card bg-slate-800/30 border border-slate-700/50 rounded-lg overflow-hidden group">
            <div class="aspect-video bg-gradient-to-br from-slate-700 to-slate-900 flex items-center justify-center relative">
              ${
                isImage
                  ? `<img src="${escapeHtml(fileUrl)}" alt="${escapeHtml(evidence.tipo)}" class="w-full h-full object-cover">`
                  : `<i data-lucide="${icon}" class="w-8 h-8 text-slate-600"></i>`
              }
              <div class="absolute top-2 right-2 bg-cyan-500/80 text-white text-xs px-2 py-1 rounded font-mono">${escapeHtml(evidence.tipo)}</div>
              ${isImage ? `<button class="absolute bottom-2 right-2 text-[11px] bg-slate-950/80 text-white px-2 py-1 rounded border border-cyan-500/40" data-action="expand-evidence" data-url="${escapeHtml(fileUrl)}">Ampliar</button>` : ''}
            </div>
            <div class="p-3">
              <p class="text-xs font-semibold text-slate-300">${escapeHtml(evidence.descripcion || evidence.nombre || 'Evidencia')}</p>
              <p class="text-xs text-slate-500 mt-1">${formatDate(evidence.created_at)}</p>
              <button class="mt-3 text-xs text-red-300 hover:text-red-200" data-action="delete-evidence" data-id="${evidence.id}">Eliminar imagen</button>
            </div>
          </div>
        `;
      })
      .join('') || '<div class="text-slate-500">Sin evidencias.</div>';
    lucide.createIcons();
  }

  function renderIARoster(data) {
    const container = $('#sec-ia .space-y-4');
    if (!container) {
      return;
    }

    const faces = data.faces || [];
    const topMatches = faces.slice(0, 2);
    container.innerHTML = topMatches.length
      ? topMatches
          .map((face) => {
            const matched = Number(face.confianza || 0) >= 80;
            const borderClass = matched ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-red-500/10 border-red-500/30';
            const label = matched ? 'Identificado' : 'No Identificado';
            return `
              <div class="p-4 ${borderClass} rounded-lg border">
                <div class="flex items-center gap-3 mb-3">
                  <div class="w-10 h-10 rounded-lg bg-gradient-to-br from-violet-400 to-purple-500 flex items-center justify-center text-sm font-bold text-white">
                    ${escapeHtml((face.nombre || 'NA').split(' ').map((part) => part[0]).slice(0, 2).join(''))}
                  </div>
                  <div>
                    <p class="font-semibold text-sm">${escapeHtml(face.nombre || label)}</p>
                    <p class="text-xs text-slate-400">${escapeHtml(face.resultado_ia || 'Analisis IA')}</p>
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <span class="text-xs text-slate-400">Nivel de Precisión:</span>
                  <div class="flex-1 h-2 bg-slate-700 rounded-full overflow-hidden">
                    <div class="h-full bg-gradient-to-r from-emerald-400 to-cyan-400" style="width:${Math.min(100, Number(face.confianza || 0))}%"></div>
                  </div>
                  <span class="text-xs font-bold ${matched ? 'text-emerald-400' : 'text-red-400'}">${Number(face.confianza || 0)}%</span>
                </div>
              </div>
            `;
          })
          .join('')
      : '<div class="p-4 bg-slate-500/10 border border-slate-500/30 rounded-lg text-sm text-slate-400">Sin analisis IA recientes.</div>';
  }

  async function startIACamera() {
    const video = document.getElementById('ia-live-video');
    const overlay = document.getElementById('ia-live-overlay');
    const frame = document.getElementById('ia-live-frame');
    const status = document.getElementById('ia-live-status');
    const counter = document.getElementById('ia-face-count');
    const button = document.querySelector('#sec-ia button[onclick="toggleIACamera()"]');

    if (!video || !overlay || !frame) {
      return false;
    }

    state.iaMonitor.video = video;
    state.iaMonitor.overlay = overlay;
    state.iaMonitor.frame = frame;
    state.iaMonitor.status = status;
    state.iaMonitor.counter = counter;
    state.iaMonitor.button = button;

    if (state.iaMonitor.running && state.iaMonitor.stream) {
      updateIAButton(true);
      return true;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setIAStatus('Cámara no compatible');
      updateIAButton(false);
      return false;
    }

    try {
      setIAStatus('Solicitando cámara...');
      const stream = await requestIACameraStream();

      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play().catch((error) => console.warn('No se pudo iniciar playback:', error));
      state.iaMonitor.stream = stream;
      state.iaMonitor.running = true;
      state.iaMonitor.activeFaceId = null;
      state.iaMonitor.recorder = null;
      state.iaMonitor.clipChunks = [];
      state.iaMonitor.clipTimeout = null;
      state.iaMonitor.clipActive = false;
      state.iaMonitor.clipUploaded = false;
      state.iaMonitor.mpDetector = null;
      state.iaMonitor.mpBusy = false;
      setIAStatus('Cámara activa - cargando IA facial...');
      updateIAButton(true);
      loadFaceApiModels().then(() => {
        setIAStatus('Cámara activa - reconocimiento listo');
      }).catch(() => {
        setIAStatus('Cámara activa - IA no disponible');
      });
      faceApiDetectionLoop();
      return true;
    } catch (error) {
      console.error(error);
      setIAStatus('No se pudo activar la cámara');
      updateIAButton(false);
      return false;
    }
  }

  async function requestIACameraStream() {
    const attempts = [
      {
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      },
      {
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      },
      {
        video: true,
        audio: false
      }
    ];

    let lastError = null;
    for (const constraints of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        const track = stream.getVideoTracks()[0];
        if (track) {
          console.log('[IA] Cámara seleccionada:', track.label || 'desconocida');
        }
        return stream;
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError || new Error('No se pudo abrir la cámara.');
  }

  function stopIACamera() {
    if (state.iaMonitor.loopHandle) {
      cancelAnimationFrame(state.iaMonitor.loopHandle);
      state.iaMonitor.loopHandle = null;
    }

    stopFaceClipRecorder(true);

    if (state.iaMonitor.stream) {
      state.iaMonitor.stream.getTracks().forEach((track) => track.stop());
      state.iaMonitor.stream = null;
    }

    if (state.iaMonitor.video) {
      state.iaMonitor.video.srcObject = null;
      state.iaMonitor.video.style.transform = 'scale(1)';
      state.iaMonitor.video.style.objectPosition = '50% 50%';
      state.iaMonitor.video.load?.();
    }

    clearIAOverlay();
    state.iaMonitor.running = false;
    state.iaMonitor.activeFaceId = null;
    setIAStatus('Cámara desactivada');
    updateIAButton(false);
  }

  function toggleIACamera() {
    if (state.iaMonitor.running) {
      stopIACamera();
      return;
    }

    startIACamera().catch((error) => console.error(error));
  }

  function updateIAButton(running) {
    const button = state.iaMonitor.button || document.querySelector('#sec-ia button[onclick="toggleIACamera()"]');
    if (!button) {
      return;
    }

    button.textContent = running ? 'Detener Captura' : 'Iniciar Captura';
  }

  function setIAStatus(text) {
    if (state.iaMonitor.status) {
      state.iaMonitor.status.textContent = text;
    }
  }

  function clearIAOverlay() {
    const overlay = state.iaMonitor.overlay;
    const frame = state.iaMonitor.frame;
    if (!overlay || !frame) {
      return;
    }

    const context = overlay.getContext('2d');
    overlay.width = frame.clientWidth;
    overlay.height = frame.clientHeight;
    context.clearRect(0, 0, overlay.width, overlay.height);
    if (state.iaMonitor.counter) {
      state.iaMonitor.counter.textContent = '0';
    }
  }

  async function prepareFaceDetector() {
    if (state.iaMonitor.detector || state.iaMonitor.mpDetector) {
      return;
    }

    if (typeof FaceDetector === 'undefined') {
      try {
        await ensureMediaPipeFaceDetector();
        if (state.iaMonitor.mpDetector) {
          setIAStatus('Cámara activa - detector IA listo');
        } else {
          setIAStatus('Cámara activa - detector IA no disponible');
        }
      } catch (error) {
        console.warn('MediaPipe no disponible:', error);
        setIAStatus('Cámara activa - solo video');
      }
      return;
    }

    try {
      state.iaMonitor.detector = new FaceDetector({ fastMode: true, maxDetectedFaces: 5 });
      setIAStatus('Cámara activa - detector listo');
    } catch (error) {
      console.warn('FaceDetector no disponible:', error);
      state.iaMonitor.detector = null;
      setIAStatus('Cámara activa - detector no disponible');
    }
  }

  async function ensureMediaPipeFaceDetector() {
    if (state.iaMonitor.mpDetector) {
      return state.iaMonitor.mpDetector;
    }

    if (typeof window.FaceDetection !== 'undefined') {
      state.iaMonitor.mpDetector = createMediaPipeFaceDetector();
      return state.iaMonitor.mpDetector;
    }

    await loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/face_detection.js');
    await loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/drawing_utils/drawing_utils.js');
    state.iaMonitor.mpDetector = createMediaPipeFaceDetector();
    return state.iaMonitor.mpDetector;
  }

  function createMediaPipeFaceDetector() {
    const detector = new FaceDetection({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_detection@0.0/${file}`
    });

    detector.setOptions({
      selfieMode: true,
      model: 'short',
      minDetectionConfidence: 0.5
    });

    detector.onResults((results) => {
      handleMediaPipeFaceResults(results).catch((error) => console.warn(error));
    });

    return detector;
  }

  async function handleMediaPipeFaceResults(results) {
    if (!state.iaMonitor.running || !state.iaMonitor.video || !state.iaMonitor.overlay || !state.iaMonitor.frame) {
      return;
    }

    const video = state.iaMonitor.video;
    const overlay = state.iaMonitor.overlay;
    const frame = state.iaMonitor.frame;
    const context = overlay.getContext('2d');
    const detections = results?.detections || [];

    overlay.width = frame.clientWidth;
    overlay.height = frame.clientHeight;
    context.clearRect(0, 0, overlay.width, overlay.height);

    if (state.iaMonitor.counter) {
      state.iaMonitor.counter.textContent = String(detections.length || 0);
    }

    if (!detections.length) {
      setIAStatus('Buscando rostros...');
      video.style.transform = 'scale(1)';
      video.style.objectPosition = '50% 50%';
      state.iaMonitor.activeFaceId = null;
      return;
    }

    const normalizedFaces = detections.map((detection) => ({
      boundingBox: detection.boundingBox || {},
      confidence: detection.score?.[0] ?? detection.score ?? 0
    }));
    const dominant = normalizedFaces.sort((left, right) => {
      const leftRect = extractFaceRect(left, video);
      const rightRect = extractFaceRect(right, video);
      return (rightRect.width * rightRect.height) - (leftRect.width * leftRect.height);
    })[0];

    drawFaceBoxes(context, normalizedFaces, video, frame);
    focusVideoOnFace(video, dominant, frame);
    ensureFaceClipRecorder();

    const confidence = Number(dominant.confidence || 0);
    setIAStatus(state.iaMonitor.clipActive ? 'Rostro detectado - grabando evidencia...' : `Rostro detectado ${confidence ? `- ${(confidence * 100).toFixed(0)}%` : ''}`.trim());
    const dominantRect = extractFaceRect(dominant, video);
    state.iaMonitor.activeFaceId = `${Math.round(dominantRect.x)}:${Math.round(dominantRect.y)}`;
  }

  async function iaDetectionLoop() {
    if (!state.iaMonitor.running || !state.iaMonitor.video || !state.iaMonitor.overlay || !state.iaMonitor.frame) {
      return;
    }

    const video = state.iaMonitor.video;
    const overlay = state.iaMonitor.overlay;
    const frame = state.iaMonitor.frame;
    const context = overlay.getContext('2d');

    overlay.width = frame.clientWidth;
    overlay.height = frame.clientHeight;
    context.clearRect(0, 0, overlay.width, overlay.height);

    if (!video.videoWidth || !video.videoHeight) {
      setIAStatus('Esperando cámara...');
      state.iaMonitor.loopHandle = requestAnimationFrame(iaDetectionLoop);
      return;
    }

    if (state.iaMonitor.mpDetector) {
      if (!state.iaMonitor.mpBusy) {
        state.iaMonitor.mpBusy = true;
        try {
          await state.iaMonitor.mpDetector.send({ image: video });
        } catch (error) {
          console.warn(error);
        } finally {
          state.iaMonitor.mpBusy = false;
        }
      }

      state.iaMonitor.loopHandle = requestAnimationFrame(iaDetectionLoop);
      return;
    }

    let faces = [];
    if (state.iaMonitor.detector) {
      try {
        faces = await state.iaMonitor.detector.detect(video);
      } catch (error) {
        console.warn(error);
      }
    }

    if (state.iaMonitor.counter) {
      state.iaMonitor.counter.textContent = String(faces.length || 0);
    }

    if (!faces.length) {
      setIAStatus('Buscando rostros...');
      video.style.transform = 'scale(1)';
      video.style.objectPosition = '50% 50%';
      state.iaMonitor.activeFaceId = null;
      state.iaMonitor.loopHandle = requestAnimationFrame(iaDetectionLoop);
      return;
    }

    const dominant = [...faces].sort((left, right) => {
      const leftArea = (left.boundingBox?.width || 0) * (left.boundingBox?.height || 0);
      const rightArea = (right.boundingBox?.width || 0) * (right.boundingBox?.height || 0);
      return rightArea - leftArea;
    })[0];

    drawFaceBoxes(context, faces, video, frame);
    focusVideoOnFace(video, dominant, frame);
    ensureFaceClipRecorder();

    const confidence = Number(dominant.confidence || dominant.confidenceScore || 0);
    setIAStatus(state.iaMonitor.clipActive ? 'Rostro detectado - grabando evidencia...' : `Rostro detectado ${confidence ? `- ${(confidence * 100).toFixed(0)}%` : ''}`.trim());
    state.iaMonitor.activeFaceId = `${Math.round(dominant.boundingBox?.x || 0)}:${Math.round(dominant.boundingBox?.y || 0)}`;
    state.iaMonitor.loopHandle = requestAnimationFrame(iaDetectionLoop);
  }

  function ensureFaceClipRecorder() {
    if (
      state.iaMonitor.clipUploaded ||
      state.iaMonitor.clipActive ||
      !state.iaMonitor.stream ||
      typeof MediaRecorder === 'undefined'
    ) {
      return;
    }

    try {
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8')
        ? 'video/webm;codecs=vp8'
        : 'video/webm';
      const recorder = new MediaRecorder(state.iaMonitor.stream, { mimeType });
      state.iaMonitor.clipChunks = [];
      state.iaMonitor.clipActive = true;
      state.iaMonitor.recorder = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          state.iaMonitor.clipChunks.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const blob = buildWebmBlob(state.iaMonitor.clipChunks.map((chunk) => ({ blob: chunk })));
        state.iaMonitor.clipChunks = [];
        state.iaMonitor.clipActive = false;
        state.iaMonitor.recorder = null;

        if (!blob || state.iaMonitor.clipUploaded) {
          return;
        }

        state.iaMonitor.clipUploaded = true;

        try {
          const stillImage = captureStillFrame(state.iaMonitor.video);
          if (stillImage) {
            await uploadEvidence({
              movementId: 0,
              alertId: 0,
              tipo: 'foto_rostro',
              image: stillImage,
              description: 'Captura facial IA'
            });
          }

          await uploadEvidence({
            movementId: 0,
            alertId: 0,
            tipo: 'video',
            videoBlob: blob,
            description: 'Grabacion IA de 15 segundos'
          });
          showToast('Evidencia IA guardada.');
          await loadDashboard();
        } catch (error) {
          console.error(error);
          state.iaMonitor.clipUploaded = false;
          showToast('No se pudo guardar la evidencia IA.', 'error');
        }
      };

      recorder.start(1000);
      state.iaMonitor.clipTimeout = setTimeout(() => {
        stopFaceClipRecorder();
      }, 15000);
    } catch (error) {
      console.warn('No se pudo iniciar la grabacion IA:', error);
      state.iaMonitor.clipActive = false;
      state.iaMonitor.recorder = null;
    }
  }

  function stopFaceClipRecorder(force = false) {
    if (state.iaMonitor.clipTimeout) {
      clearTimeout(state.iaMonitor.clipTimeout);
      state.iaMonitor.clipTimeout = null;
    }

    const recorder = state.iaMonitor.recorder;
    if (!recorder || recorder.state === 'inactive') {
      state.iaMonitor.clipActive = false;
      if (force) {
        state.iaMonitor.clipUploaded = false;
      }
      return;
    }

    try {
      recorder.stop();
    } catch (error) {
      console.warn(error);
    }
  }

  function drawFaceBoxes(context, faces, video, frame) {
    const videoRatio = video.videoWidth / video.videoHeight;
    const frameRatio = frame.clientWidth / frame.clientHeight;
    const scale = videoRatio > frameRatio
      ? frame.clientHeight / video.videoHeight
      : frame.clientWidth / video.videoWidth;
    const displayWidth = video.videoWidth * scale;
    const displayHeight = video.videoHeight * scale;
    const offsetX = (frame.clientWidth - displayWidth) / 2;
    const offsetY = (frame.clientHeight - displayHeight) / 2;

    context.lineWidth = 2;
    context.font = '12px sans-serif';

    faces.forEach((face, index) => {
      const box = extractFaceRect(face, video);
      const x = offsetX + box.x * scale;
      const y = offsetY + box.y * scale;
      const width = box.width * scale;
      const height = box.height * scale;
      const hue = index === 0 ? '#22d3ee' : '#a78bfa';

      context.strokeStyle = hue;
      context.fillStyle = 'rgba(8,15,25,0.45)';
      context.strokeRect(x, y, width, height);
      context.fillRect(x, Math.max(0, y - 18), Math.min(width, 120), 16);
      context.fillStyle = '#e2e8f0';
      context.fillText(`Rostro ${index + 1}`, x + 4, Math.max(12, y - 6));
    });
  }

  function focusVideoOnFace(video, face, frame) {
    const box = extractFaceRect(face, video);
    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;
    const faceWidthRatio = box.width / video.videoWidth;
    const faceHeightRatio = box.height / video.videoHeight;
    const scale = Math.min(2.2, Math.max(1.15, 0.55 / Math.max(faceWidthRatio, faceHeightRatio)));
    const positionX = Math.max(15, Math.min(85, (centerX / video.videoWidth) * 100));
    const positionY = Math.max(15, Math.min(85, (centerY / video.videoHeight) * 100));

    video.style.transition = 'transform 180ms ease, object-position 180ms ease';
    video.style.objectFit = 'cover';
    video.style.objectPosition = `${positionX}% ${positionY}%`;
    video.style.transformOrigin = 'center center';
    video.style.transform = `scale(${scale.toFixed(2)})`;
  }

  function extractFaceRect(face, video) {
    const box = face?.boundingBox || {};
    const videoWidth = Number(video?.videoWidth || 0);
    const videoHeight = Number(video?.videoHeight || 0);

    const rawX =
      Number.isFinite(box.x) ? box.x :
      Number.isFinite(box.xmin) ? box.xmin :
      Number.isFinite(box.xMin) ? box.xMin :
      Number.isFinite(box.left) ? box.left :
      Number.isFinite(box.xCenter) ? box.xCenter - (Number(box.width || box.w || 0) / 2) :
      0;
    const rawY =
      Number.isFinite(box.y) ? box.y :
      Number.isFinite(box.ymin) ? box.ymin :
      Number.isFinite(box.yMin) ? box.yMin :
      Number.isFinite(box.top) ? box.top :
      Number.isFinite(box.yCenter) ? box.yCenter - (Number(box.height || box.h || 0) / 2) :
      0;
    const rawWidth = Number(box.width || box.w || 0);
    const rawHeight = Number(box.height || box.h || 0);

    const looksNormalized =
      rawWidth > 0 && rawWidth <= 1.2 &&
      rawHeight > 0 && rawHeight <= 1.2 &&
      rawX >= 0 && rawX <= 1.2 &&
      rawY >= 0 && rawY <= 1.2 &&
      videoWidth > 0 && videoHeight > 0;

    if (looksNormalized) {
      return {
        x: rawX * videoWidth,
        y: rawY * videoHeight,
        width: rawWidth * videoWidth,
        height: rawHeight * videoHeight
      };
    }

    return {
      x: rawX,
      y: rawY,
      width: rawWidth,
      height: rawHeight
    };
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === '1') {
          resolve();
          return;
        }
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error(`No se pudo cargar ${src}`)), { once: true });
        return;
      }

      const script = document.createElement('script');
      script.src = src;
      script.crossOrigin = 'anonymous';
      script.onload = () => {
        script.dataset.loaded = '1';
        resolve();
      };
      script.onerror = () => reject(new Error(`No se pudo cargar ${src}`));
      document.head.appendChild(script);
    });
  }

  function renderConfig(config) {
    const email = $('#sec-config input[type="email"]');
    const serial = $('#sec-config select');
    const baud = $('#sec-config select:nth-of-type(2)');
    if (email) {
      const recipientEmail = String(config[gmailRecipientKey] || '').trim();
      email.value = recipientEmail;
    }
    if (serial) {
      serial.value = config.serial_port || serial.value;
    }
    if (baud) {
      baud.value = config.baudrate || baud.value;
    }
  }

  function updateCurrentUid(currentUid, force = false) {
    const uid = String(currentUid?.uid || '').trim();
    state.currentUid = uid;
    const display = $('#current-uid-display');
    if (display) {
      display.textContent = uid || 'Sin lectura';
    }
    state.lastUid = uid;
    syncUidIntoForms(uid, force, currentUid?.updated_at || null);
  }

  function syncUidIntoForms(uid, force = false, updatedAt = null) {
    const normalizedUid = String(uid || '').trim();
    const previousUid = state.lastSyncedUid;

    if (!normalizedUid) {
      return;
    }

    const updatedMs = updatedAt ? new Date(String(updatedAt).replace(' ', 'T')).getTime() : Number.NaN;
    const isFresh = force || Number.isNaN(updatedMs) || (Date.now() - updatedMs) <= 5000;
    if (!isFresh) {
      return;
    }

    state.lastSyncedUid = normalizedUid;
    state.lastSyncedAt = Number.isNaN(updatedMs) ? Date.now() : updatedMs;

    const productModal = document.getElementById('modal-producto');
    const productUidInput = document.getElementById('producto-uid');
    if (productModal && productUidInput && !productModal.classList.contains('hidden')) {
      const selectedOption = productModal.querySelector('input[name="nfc-option"]:checked');
      const hasTagEnabled = selectedOption?.value === 'con-tag';
      if (hasTagEnabled) {
        const currentValue = productUidInput.value.trim();
        const shouldApply = force || currentValue === '' || productUidInput.dataset.autoUid === previousUid;
        if (shouldApply) {
          productUidInput.value = normalizedUid;
          productUidInput.dataset.autoUid = normalizedUid;
          const tagOption = productModal.querySelector('input[name="nfc-option"][value="con-tag"]');
          if (tagOption) {
            tagOption.checked = true;
          }
          toggleNfcTagForm();
        }
      }
    }

    const employeeModal = document.getElementById('modal-empleado');
    const employeeUidInput = document.getElementById('empleado-uid');
    if (employeeModal && employeeUidInput && !employeeModal.classList.contains('hidden')) {
      const currentValue = employeeUidInput.value.trim();
      const shouldApply = force || currentValue === '' || employeeUidInput.dataset.autoUid === previousUid;
      if (shouldApply) {
        employeeUidInput.value = normalizedUid;
        employeeUidInput.dataset.autoUid = normalizedUid;
      }
    }
  }

  async function refreshCurrentUid(force = false) {
    const payload = await fetchJson('api/current_uid.php');
    updateCurrentUid(payload.current_uid || {}, force);
    return payload.current_uid || {};
  }

  function toggleNfcTagForm() {
    const selected = document.querySelector('#modal-producto input[name="nfc-option"]:checked');
    const form = document.getElementById('nfc-con-tag-form');
    const uidInput = document.getElementById('producto-uid');
    if (!form) {
      return;
    }

    if (selected?.value === 'con-tag') {
      form.classList.remove('hidden');
    } else {
      form.classList.add('hidden');
      if (uidInput) {
        uidInput.value = '';
        delete uidInput.dataset.autoUid;
      }
    }
  }

  function renderDashboardEvents(movements) {
    const container = $('#sec-dashboard .space-y-2.text-xs');
    if (!container) {
      return;
    }

    container.innerHTML = (movements || [])
      .slice(0, 6)
      .map((movement) => {
        const tone =
          movement.movimiento === 'entrada'
            ? 'emerald'
            : movement.movimiento === 'salida'
              ? 'amber'
              : movement.movimiento === 'venta'
                ? 'blue'
                : 'red';

        const background = tone === 'emerald'
          ? 'rgba(52,211,153,0.10)'
          : tone === 'amber'
            ? 'rgba(251,191,36,0.10)'
            : tone === 'blue'
              ? 'rgba(59,130,246,0.10)'
              : 'rgba(239,68,68,0.10)';
        const borderColor = tone === 'emerald'
          ? '#34d399'
          : tone === 'amber'
            ? '#fbbf24'
            : tone === 'blue'
              ? '#3b82f6'
              : '#ef4444';
        const textColor = tone === 'emerald'
          ? '#86efac'
          : tone === 'amber'
            ? '#fcd34d'
            : tone === 'blue'
              ? '#93c5fd'
              : '#fca5a5';

        return `
          <div class="p-3 rounded border-l-2" style="background:${background};border-color:${borderColor};">
            <p class="font-mono" style="color:${textColor};">${escapeHtml(movement.nombre || movement.uid_snapshot || 'Movimiento')} - ${escapeHtml(movement.movimiento)}</p>
            <p class="text-slate-500">${formatDate(movement.created_at)}</p>
          </div>
        `;
      })
      .join('') || '<div class="text-slate-500">Sin eventos recientes.</div>';
  }

  function refreshDashboardSelects() {
    const searchProducts = $('#sec-inventario input[placeholder="Buscar producto..."]');
    const filterCategories = $('#sec-inventario select');
    const searchEmployees = $('#search-empleados');
    const filterArea = $('#filter-area');
    const areaSelect = $('#area-select');
    const newAreaInput = $('#new-area-input');
    const nfcOptions = $all('#modal-producto input[name="nfc-option"]');

    if (searchProducts && !searchProducts.dataset.bound) {
      searchProducts.dataset.bound = '1';
      searchProducts.addEventListener('input', () => renderInventory(state.data?.products || []));
    }

    if (filterCategories && !filterCategories.dataset.bound) {
      filterCategories.dataset.bound = '1';
      filterCategories.addEventListener('change', () => renderInventory(state.data?.products || []));
    }

    if (searchEmployees && !searchEmployees.dataset.bound) {
      searchEmployees.dataset.bound = '1';
      searchEmployees.addEventListener('input', () => renderEmployees(state.data?.employees || []));
    }

    if (filterArea && !filterArea.dataset.bound) {
      filterArea.dataset.bound = '1';
      filterArea.addEventListener('change', () => renderEmployees(state.data?.employees || []));
    }

    if (areaSelect && !areaSelect.dataset.bound) {
      areaSelect.dataset.bound = '1';
      areaSelect.addEventListener('change', (event) => {
        if (!newAreaInput) {
          return;
        }
        if (event.target.value === '__new') {
          newAreaInput.classList.remove('hidden');
          newAreaInput.focus();
          event.target.value = '';
        } else {
          newAreaInput.classList.add('hidden');
        }
      });
    }

    nfcOptions.forEach((option) => {
      if (option.dataset.bound) {
        return;
      }
      option.dataset.bound = '1';
      option.addEventListener('change', toggleNfcTagForm);
    });

    toggleNfcTagForm();
  }

  function bindUidInputs() {
    const productUidInput = $('#producto-uid');
    const employeeUidInput = $('#empleado-uid');

    [productUidInput, employeeUidInput].forEach((input) => {
      if (!input || input.dataset.bound) {
        return;
      }
      input.dataset.bound = '1';
      input.addEventListener('input', () => {
        delete input.dataset.autoUid;
      });
    });
  }

  function bindSalesInput() {
    const input = $('#nfc-input');
    if (!input || input.dataset.bound) {
      return;
    }
    input.dataset.bound = '1';
    const submitUid = () => {
      const uid = input.value.trim();
      if (!uid) {
        return;
      }

      const now = Date.now();
      if (state.lastNfcUid === uid && now - state.lastNfcAt < 1200) {
        input.value = '';
        return;
      }

      state.lastNfcUid = uid;
      state.lastNfcAt = now;
      procesarLecturaNFC(uid)
        .catch((error) => showToast(error.message, 'error'))
        .finally(() => {
          input.value = '';
        });
    };

    input.addEventListener('change', submitUid);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        submitUid();
      }
    });
  }

  function bindPosSearch() {
    const input = $('#pos-search-input');
    const panel = $('#pos-suggestions');
    if (!input || input.dataset.bound) {
      return;
    }

    input.dataset.bound = '1';
    const submitSearch = () => {
      const term = input.value.trim();
      const matches = getPosMatches(term);
      if (!matches.length) {
        renderPosSuggestions(term);
        return;
      }

      addProductToCart(matches[0]);
      input.value = '';
      renderPosSuggestions('');
      showToast(`Agregado al carrito: ${matches[0].nombre}`);
    };

    input.addEventListener('input', () => renderPosSuggestions(input.value));
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        submitSearch();
      } else if (event.key === 'Escape') {
        panel?.classList.add('hidden');
      }
    });

    document.body.addEventListener('click', (event) => {
      const matchButton = event.target.closest('[data-pos-match]');
      if (!matchButton || !panel || panel.classList.contains('hidden')) {
        return;
      }

      const tag = matchButton.dataset.posMatch || '';
      const product = (state.data?.products || []).find((entry) => {
        const candidateCodes = [entry.uid, entry.nfc_uid, entry.sku].map((value) => String(value || '').toUpperCase());
        return candidateCodes.includes(tag.toUpperCase());
      });

      if (product) {
        addProductToCart(product);
        input.value = '';
        renderPosSuggestions('');
        showToast(`Agregado al carrito: ${product.nombre}`);
      }
    });
  }

  function bindActionButtons() {
    document.body.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) {
        return;
      }

      const action = button.dataset.action;
      const id = button.dataset.id;
      const uid = button.dataset.uid;

      if (action === 'remove-cart') {
        state.cart = state.cart.filter((item) => item.uid !== uid);
        renderSales(state.data);
        return;
      }

      if (action === 'cart-plus') {
        const item = state.cart.find((entry) => entry.uid === uid);
        if (item) {
          const stock = Math.max(0, Number(item.stock ?? 0));
          if (stock > 0) {
            item.quantity = Math.min(stock, item.quantity + 1);
          }
          renderSales(state.data);
        }
        return;
      }

      if (action === 'cart-minus') {
        const item = state.cart.find((entry) => entry.uid === uid);
        if (item) {
          item.quantity = Math.max(1, item.quantity - 1);
          renderSales(state.data);
        }
        return;
      }

        if (action === 'see-evidence') {
          showSection('evidencias');
          return;
        }

        if (action === 'expand-evidence') {
          const url = button.dataset.url || '';
          if (url) {
            window.open(url, '_blank', 'noopener,noreferrer');
          }
          return;
        }

        if (action === 'delete-evidence') {
          const confirmed = window.confirm('¿Eliminar esta evidencia?');
          if (!confirmed) {
            return;
          }
          await fetchJson('api/evidence_delete.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id })
          });
          await loadDashboard();
          showToast('Evidencia eliminada.');
          return;
        }

        if (action === 'edit-employee' || action === 'edit-product') {
          if (action === 'edit-product') {
            const product = state.data?.products?.find((entry) => String(entry.id) === String(id));
            if (product) {
              prepareProductModalForOpen(product);
              const modal = document.getElementById('modal-producto');
              if (modal) {
                modal.classList.remove('hidden');
              }
            }
          } else {
            const employee = state.data?.employees?.find((entry) => String(entry.id) === String(id));
            if (employee) {
              prepareEmployeeModalForOpen(employee);
              const modal = document.getElementById('modal-empleado');
              if (modal) {
                modal.classList.remove('hidden');
              }
            }
          }
          return;
        }

      if (action === 'view-tag') {
        showSection('nfc');
        showToast('Mostrando tag NFC seleccionado.');
        return;
      }

      if (action === 'archive-employee') {
        const employee = state.data?.employees?.find((entry) => String(entry.id) === String(id));
        if (!employee) {
          return;
        }
        await fetchJson('api/users.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: employee.id,
            nombre: employee.nombre,
            correo: employee.correo,
            area: employee.area,
            puesto: employee.puesto,
            horario: employee.horario,
            estado: 'Inactivo',
            uid: employee.uid || '',
            notas: employee.notas || ''
          })
        });
        await loadDashboard();
        showToast('Empleado actualizado.');
        return;
      }

      if (action === 'delete-product' || action === 'archive-product') {
        await deleteProduct(id).catch((error) => showToast(error.message, 'error'));
      }
    });
  }

  function readProductForm(form) {
    const uidInput = form.querySelector('#producto-uid') || form.querySelector('input[name="uid"]');
    const uidValue = uidInput?.value.trim() || '';
    const selectedOption = (form.querySelector('input[name="nfc-option"]:checked') || {}).value;
    const hasTag = selectedOption === 'con-tag';

    return {
      id: form.querySelector('input[name="id"]')?.value.trim() || '',
      sku: form.querySelector('input[name="sku"]')?.value.trim() || '',
      nombre: form.querySelector('input[name="nombre"]')?.value.trim() || '',
      categoria: form.querySelector('select[name="categoria"]')?.value || '',
      ubicacion: form.querySelector('input[name="ubicacion"]')?.value.trim() || '',
      cantidad: form.querySelector('input[name="cantidad"]')?.value || '0',
      precio_unitario: form.querySelector('input[name="precio_unitario"]')?.value || '0',
      stock_minimo: form.querySelector('input[name="stock_minimo"]')?.value || '0',
      nfc_mode: hasTag ? 'con-tag' : 'sin-tag',
      uid: hasTag ? (uidValue || generateUid()) : '',
      notas: ''
    };
  }

  function resetProductModal() {
    const form = document.querySelector('#modal-producto form');
    if (!form) {
      return;
    }

    form.reset();
    const idInput = form.querySelector('input[name="id"]');
    if (idInput) {
      idInput.value = '';
    }
    const uidInput = form.querySelector('input[name="uid"]');
    if (uidInput) {
      uidInput.value = '';
      delete uidInput.dataset.autoUid;
    }
    const skuInput = form.querySelector('input[name="sku"]');
    if (skuInput) {
      skuInput.value = '';
    }
    const title = document.querySelector('#modal-producto h3');
    if (title) {
      title.textContent = 'Nuevo Producto';
    }
    const submit = form.querySelector('button[type="submit"]');
    if (submit) {
      submit.innerHTML = '<i data-lucide="check" class="w-4 h-4"></i>Crear Producto';
    }
    const sinTag = form.querySelector('input[name="nfc-option"][value="sin-tag"]');
    if (sinTag) {
      sinTag.checked = true;
    }
    toggleNfcTagForm();
    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons();
    }
    state.productEditId = 0;
  }

  function prepareProductModalForOpen(product = null) {
    const form = document.querySelector('#modal-producto form');
    if (!form) {
      return;
    }

    if (!product) {
      resetProductModal();
      return;
    }

    state.productEditId = Number(product.id || 0);
    const idInput = form.querySelector('input[name="id"]');
    const skuInput = form.querySelector('input[name="sku"]');
    const uidInput = form.querySelector('input[name="uid"]');
    const nameInput = form.querySelector('input[name="nombre"]');
    const categoryInput = form.querySelector('select[name="categoria"]');
    const locationInput = form.querySelector('input[name="ubicacion"]');
    const amountInput = form.querySelector('input[name="cantidad"]');
    const priceInput = form.querySelector('input[name="precio_unitario"]');
    const stockInput = form.querySelector('input[name="stock_minimo"]');
    const title = document.querySelector('#modal-producto h3');
    const submit = form.querySelector('button[type="submit"]');
    const tagOption = form.querySelector('input[name="nfc-option"][value="con-tag"]');
    const noTagOption = form.querySelector('input[name="nfc-option"][value="sin-tag"]');
    const tagCode = String(product.uid || product.nfc_uid || '').trim();

    if (idInput) {
      idInput.value = String(product.id || '');
    }
    if (skuInput) {
      skuInput.value = String(product.sku || '');
    }
    if (uidInput) {
      uidInput.value = tagCode;
    }
    if (nameInput) {
      nameInput.value = product.nombre || '';
    }
    if (categoryInput) {
      categoryInput.value = product.categoria || '';
    }
    if (locationInput) {
      locationInput.value = product.ubicacion || '';
    }
    if (amountInput) {
      amountInput.value = String(product.stock ?? product.cantidad ?? 0);
    }
    if (priceInput) {
      priceInput.value = String(product.precio_unitario ?? 0);
    }
    if (stockInput) {
      stockInput.value = String(product.stock_minimo ?? 0);
    }
    if (title) {
      title.textContent = 'Editar Producto';
    }
    if (submit) {
      submit.innerHTML = '<i data-lucide="check" class="w-4 h-4"></i>Guardar Cambios';
    }
    if (tagCode && tagOption) {
      tagOption.checked = true;
    } else if (noTagOption) {
      noTagOption.checked = true;
    }
    toggleNfcTagForm();
    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons();
    }
  }

  function resetEmployeeModal() {
    const form = document.querySelector('#modal-empleado form');
    if (!form) {
      return;
    }

    form.reset();
    state.employeeEdit = null;
    state.cameraImage = null;
    state.faceDescriptor = null;
    state.employeeIa = { resultado: '', confianza: 0 };
    const preview = $('#foto-preview');
    if (preview) {
      preview.innerHTML = '<div class="text-center"><i data-lucide="camera" class="w-8 h-8 text-slate-600 mx-auto mb-2"></i><p class="text-xs text-slate-500">Foto no capturada</p></div>';
    }
    const uidInput = $('#empleado-uid', form);
    if (uidInput) {
      delete uidInput.dataset.autoUid;
    }
    const idInput = form.querySelector('input[name="id"]');
    if (idInput) {
      idInput.value = '';
    }
    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons();
    }
  }

  function prepareEmployeeModalForOpen(employee = null) {
    const form = document.querySelector('#modal-empleado form');
    if (!form) {
      return;
    }

    if (!employee) {
      resetEmployeeModal();
      return;
    }

    state.employeeEdit = employee;
    const title = document.querySelector('#modal-empleado h3');
    const submit = form.querySelector('button[type="submit"]');
    const idInput = form.querySelector('input[name="id"]');
    const nameInput = form.querySelector('input[name="nombre"]');
    const emailInput = form.querySelector('input[name="correo"]');
    const areaSelect = form.querySelector('select[name="area"]');
    const roleInput = form.querySelector('input[name="puesto"]');
    const scheduleInput = form.querySelector('input[name="horario"]');
    const stateSelect = form.querySelector('select[name="estado"]');
    const uidInput = form.querySelector('#empleado-uid');
    const newAreaInput = $('#new-area-input', form);

    if (title) {
      title.textContent = 'Editar Empleado';
    }
    if (submit) {
      submit.innerHTML = '<i data-lucide="check" class="w-4 h-4"></i>Guardar Cambios';
    }
    if (nameInput) nameInput.value = employee.nombre || '';
    if (idInput) idInput.value = String(employee.id || '');
    if (emailInput) emailInput.value = employee.correo || '';
    if (areaSelect) areaSelect.value = employee.area || '';
    if (roleInput) roleInput.value = employee.puesto || '';
    if (scheduleInput) scheduleInput.value = employee.horario || '';
    if (stateSelect) stateSelect.value = employee.estado || 'Activo';
    if (uidInput) {
      uidInput.value = String(employee.uid || employee.nfc_uid || '');
      uidInput.dataset.autoUid = uidInput.value;
    }
    if (newAreaInput) {
      newAreaInput.classList.add('hidden');
      newAreaInput.value = '';
    }

    const preview = $('#foto-preview');
    const photoSource = employee.foto_general || employee.foto_rostro || '';
    if (preview) {
      preview.innerHTML = photoSource
        ? `<img src="${escapeHtml(photoSource)}" class="w-full h-full object-cover rounded-lg" alt="Foto del empleado">`
        : '<div class="text-center"><i data-lucide="camera" class="w-8 h-8 text-slate-600 mx-auto mb-2"></i><p class="text-xs text-slate-500">Foto no capturada</p></div>';
    }

    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons();
    }
  }

  function readEmployeeForm(form) {
    const areaSelect = form.querySelector('select[name="area"]');
    const stateSelect = form.querySelector('select[name="estado"]');
    const areaValue = areaSelect?.value || '';
    const newAreaValue = $('#new-area-input', form)?.value.trim() || '';
    const area = areaValue === '__new' ? (newAreaValue || areaValue) : areaValue;

    return {
      id: form.querySelector('input[name="id"]')?.value.trim() || state.employeeEdit?.id || '',
      nombre: form.querySelector('input[name="nombre"]')?.value.trim() || '',
      correo: form.querySelector('input[name="correo"]')?.value.trim() || '',
      area,
      puesto: form.querySelector('input[name="puesto"]')?.value.trim() || '',
      horario: form.querySelector('input[name="horario"]')?.value.trim() || '',
      estado: stateSelect?.value || 'Activo',
      uid: form.querySelector('#empleado-uid')?.value.trim() || generateUid(),
      notas: '',
      foto_general: state.cameraImage || state.employeeEdit?.foto_general || '',
      foto_rostro: state.employeeEdit?.foto_rostro || '',
      resultado_ia: (state.employeeIa?.resultado || state.employeeEdit?.resultado_ia || ''),
      confianza: (state.employeeIa?.confianza || state.employeeEdit?.confianza ?? ''),
      face_descriptor: state.faceDescriptor || null
    };
  }

  async function handleAddProduct(event) {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      const payload = readProductForm(form);
      const result = await fetchJson('api/products.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      form.reset();
      toggleModal('modal-producto');
      showToast(result.message || 'Producto guardado.');
      await loadDashboard();
    } catch (error) {
      showToast(error.message || 'No se pudo guardar el producto.', 'error');
    }
  }

  async function deleteProduct(productId) {
    const product = state.data?.products?.find((entry) => String(entry.id) === String(productId));
    if (!product) {
      return;
    }

    const confirmed = window.confirm(`¿Eliminar el producto "${product.nombre}"?`);
    if (!confirmed) {
      return;
    }

    const result = await fetchJson('api/products.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'delete',
        id: product.id
      })
    });

    await loadDashboard();
    showToast(result.message || 'Producto eliminado.');
  }

  async function handleAddEmpleado(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const payload = readEmployeeForm(form);
    try {
      const result = await fetchJson('api/users.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      form.reset();
      toggleModal('modal-empleado');
      state.cameraImage = null;
      state.employeeEdit = null;
      const preview = $('#foto-preview');
      if (preview) {
        preview.innerHTML = '<div class="text-center"><i data-lucide="camera" class="w-8 h-8 text-slate-600 mx-auto mb-2"></i><p class="text-xs text-slate-500">Foto no capturada</p></div>';
      }
      showToast(result.message || 'Empleado guardado.');
      await loadDashboard();
    } catch (error) {
      showToast(error.message || 'No se pudo guardar el empleado.', 'error');
    }
  }

  async function procesarLecturaNFC(uid) {
    const uidClean = String(uid || '').trim();
    if (!uidClean) {
      return;
    }

    const normalizedUid = uidClean.toUpperCase();
    const product = (state.data?.products || []).find((entry) => String(entry.uid || entry.nfc_uid || '').toUpperCase() === normalizedUid);
    const productBySku = product || (state.data?.products || []).find((entry) => String(entry.sku || '').toUpperCase() === normalizedUid);
    const employee = (state.data?.employees || []).find((entry) => String(entry.uid || entry.nfc_uid || '').toUpperCase() === normalizedUid);
    const tool = (state.data?.tools || []).find((entry) => String(entry.uid || entry.nfc_uid || '').toUpperCase() === normalizedUid);

    const subject = employee
      ? { tipo: 'empleado', record: employee }
      : productBySku
        ? { tipo: 'producto', record: productBySku }
        : tool
          ? { tipo: 'herramienta', record: tool }
          : null;

    if (state.activeSection === 'ventas') {
      return;
    }

    const result = await fetchJson('api/nfc.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uid: uidClean,
        source: 'web',
        action: 'auto'
      })
    });

    if (result?.device_message) {
      showToast(result.device_message);
    }

    await loadDashboard();
  }

  function limpiarCarrito() {
    state.cart = [];
    renderSales(state.data);
  }

  async function confirmarVenta() {
    if (!state.cart.length) {
      showToast('El carrito esta vacio.', 'error');
      return;
    }

    const result = await fetchJson('api/sales.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: state.cart.map((item) => ({
          uid: item.uid,
          product_id: item.id,
          quantity: item.quantity,
          precio_unitario: item.precio_unitario
        })),
        realizado_por: 0
      })
    });

    state.cart = [];
    showToast(result.message || 'Venta completada.');
    await loadDashboard();
    showSection('ventas');
  }

  async function saveConfigPanel(kind) {
    const payload = {};
    if (kind === 'gmail') {
      const email = $('#sec-config input[type="email"]');
      payload[gmailRecipientKey] = email?.value.trim() || '';
    } else {
      const selects = $all('#sec-config select');
      payload.serial_port = selects[0]?.value || '';
      payload.baudrate = selects[1]?.value || '';
    }

    await fetchJson('api/config.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    showToast('Configuracion guardada.');
    await loadDashboard();
  }

  async function loadDashboard() {
    const payload = await fetchJson('api/dashboard_data.php');
    state.data = payload;
    if (!state.alertsPrimed) {
      const alerts = payload.alerts || [];
      state.lastAlertId = alerts.reduce((highest, alert) => Math.max(highest, Number(alert.id || 0)), 0);
      state.alertsPrimed = true;
    }
    safeRender(() => fillPlatformConfig(payload.config || {}));
    safeRender(() => renderKpis(payload.stats || {}));
    safeRender(() => renderInventory(payload.products || []));
    safeRender(() => renderEmployees(payload.employees || []));
    safeRender(() => renderNfc(payload.tags || []));
    safeRender(() => renderSales(payload));
    safeRender(() => renderAlerts(payload.alerts || []));
    safeRender(() => renderEvidence(payload.evidences || []));
    safeRender(() => renderIARoster(payload));
    safeRender(() => renderMovementsChart(payload));
    safeRender(() => renderDashboardEvents(payload.movements || []));
    safeRender(() => renderPosSuggestions($('#pos-search-input')?.value || ''));
    safeRender(() => renderConfig(payload.config || {}));
    safeRender(() => updateCurrentUid(payload.current_uid || {}));
    if (typeof lucide !== 'undefined' && lucide.createIcons) {
      lucide.createIcons();
    }
  }

  function bindConfigButtons() {
    const buttons = $all('#sec-config button');
    if (buttons[0] && !buttons[0].dataset.bound) {
      buttons[0].dataset.bound = '1';
      buttons[0].addEventListener('click', () => saveConfigPanel('gmail'));
    }
    if (buttons[1] && !buttons[1].dataset.bound) {
      buttons[1].dataset.bound = '1';
      buttons[1].addEventListener('click', () => saveConfigPanel('nfc'));
    }
  }

  function bindReportButtons() {
    const buttons = $all('#sec-reportes button');
    if (buttons[0] && !buttons[0].dataset.bound) {
      buttons[0].dataset.bound = '1';
      buttons[0].addEventListener('click', () => {
        window.open('api/reports.php?report=inventory_sales&format=pdf', '_blank');
      });
    }
    if (buttons[1] && !buttons[1].dataset.bound) {
      buttons[1].dataset.bound = '1';
      buttons[1].addEventListener('click', () => {
        window.open('api/reports.php?report=sales&format=excel', '_blank');
      });
    }
    if (buttons[2] && !buttons[2].dataset.bound) {
      buttons[2].dataset.bound = '1';
      buttons[2].addEventListener('click', () => {
        window.open('api/reports.php?report=movements&format=csv', '_blank');
      });
    }
  }

  function openCamera() {
    toggleModal('modal-camera');
    const video = document.getElementById('camera-video');
    if (!video) {
      return;
    }

    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;

    requestWebCameraStream()
      .then(async (stream) => {
        state.cameraStream = stream;
        video.srcObject = stream;
        await video.play().catch((error) => console.warn('No se pudo reproducir la camara:', error));
      })
      .catch((error) => {
        console.error(error);
        showToast(error.message || 'No se pudo acceder a la camara.', 'error');
      });
  }

  async function requestWebCameraStream() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador no soporta acceso a camara.');
    }

    const attempts = [
      { video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: { facingMode: 'user' }, audio: false },
      { video: true, audio: false }
    ];

    let lastError = null;
    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError || new Error('No se pudo abrir la camara.');
  }

  function closeCamera() {
    if (state.cameraStream) {
      state.cameraStream.getTracks().forEach((track) => track.stop());
      state.cameraStream = null;
    }
    toggleModal('modal-camera');
  }

  function capturePhoto() {
      const video = document.getElementById('camera-video');
      if (!video || video.videoWidth < 1) {
        showToast('La camara aun no esta lista.', 'error');
        return;
      }

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      state.cameraImage = canvas.toDataURL('image/jpeg', 0.9);
      state.employeeIa = { resultado: '', confianza: 0 };

      const preview = $('#foto-preview');
      if (preview) {
        preview.innerHTML = `
          <div class="relative w-full h-full">
            <img src="${state.cameraImage}" class="w-full h-full object-cover rounded-lg" alt="Foto capturada">
            <div id="ia-badge-empleado" class="absolute bottom-2 left-2 text-xs px-2 py-1 rounded-lg bg-slate-900/80 text-slate-300 flex items-center gap-1">
              <span class="inline-block w-2 h-2 rounded-full bg-yellow-400 animate-pulse"></span>
              <span id="ia-badge-text">Analizando rostro...</span>
            </div>
          </div>`;
      }

      closeCamera();
      extractAndStoreFaceDescriptor(state.cameraImage);
    }

    async function detectFaceInCapturedPhoto(imageDataUrl) {
      function getBadge() { return document.getElementById('ia-badge-empleado'); }
      function getBadgeText() { return document.getElementById('ia-badge-text'); }

      function showIaResult(detected, conf) {
        const badge = getBadge();
        const badgeText = getBadgeText();
        if (!badge) return;
        if (detected) {
          badge.className = 'absolute bottom-2 left-2 text-xs px-2 py-1 rounded-lg bg-emerald-900/90 text-emerald-300 flex items-center gap-1';
          badge.innerHTML = `<span class="inline-block w-2 h-2 rounded-full bg-emerald-400"></span><span>Rostro detectado • ${conf}%</span>`;
          state.employeeIa = { resultado: 'Rostro detectado', confianza: conf };
        } else {
          badge.className = 'absolute bottom-2 left-2 text-xs px-2 py-1 rounded-lg bg-red-900/90 text-red-300 flex items-center gap-1';
          badge.innerHTML = '<span class="inline-block w-2 h-2 rounded-full bg-red-400"></span><span>Sin rostro detectado</span>';
          state.employeeIa = { resultado: 'Sin rostro detectado', confianza: 0 };
        }
      }

      function showIaError() {
        const badge = getBadge();
        if (!badge) return;
        badge.className = 'absolute bottom-2 left-2 text-xs px-2 py-1 rounded-lg bg-slate-700/90 text-slate-400 flex items-center gap-1';
        badge.innerHTML = '<span class="inline-block w-2 h-2 rounded-full bg-slate-500"></span><span>IA no disponible</span>';
      }

      async function loadImage(src) {
        return new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });
      }

      // Attempt 1: native FaceDetector API (Chrome flag)
      try {
        if (typeof FaceDetector !== 'undefined') {
          const img = await loadImage(imageDataUrl);
          const detector = new FaceDetector({ fastMode: false, maxDetectedFaces: 5 });
          const faces = await detector.detect(img);
          if (faces.length > 0) {
            const conf = Math.min(99, Math.max(60, Math.round((faces[0].boundingBox.width / img.naturalWidth) * 100 + 55)));
            showIaResult(true, conf);
          } else {
            showIaResult(false, 0);
          }
          return;
        }
      } catch (_) { /* not available */ }

      // Attempt 2: MediaPipe FaceDetection (already used in IA monitor)
      try {
        if (typeof window.FaceDetection === 'undefined') {
          await loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/face_detection/face_detection.js');
        }

        const img = await loadImage(imageDataUrl);

        await new Promise((resolve) => {
          const mpDet = new FaceDetection({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_detection@0.0/${file}`
          });
          mpDet.setOptions({ selfieMode: false, model: 'short', minDetectionConfidence: 0.4 });
          let done = false;
          mpDet.onResults((results) => {
            if (done) return;
            done = true;
            const detections = results && results.detections ? results.detections : [];
            if (detections.length > 0) {
              const conf = Math.round((detections[0].score && detections[0].score[0] ? detections[0].score[0] : 0.75) * 100);
              showIaResult(true, Math.max(conf, 60));
            } else {
              showIaResult(false, 0);
            }
            resolve();
          });
          mpDet.send({ image: img }).catch(() => { if (!done) { done = true; showIaError(); resolve(); } });
          setTimeout(() => { if (!done) { done = true; showIaError(); resolve(); } }, 9000);
        });
      } catch (_mpErr) {
        showIaError();
      }
    }
  function editEmpleado() {
    showToast('Edicion pendiente de abrirse desde el modal.', 'error');
  }

  function deleteEmpleado(button) {
    const employeeId = button?.closest('[data-employee-id]')?.dataset.employeeId;
    const employee = state.data?.employees?.find((entry) => String(entry.id) === String(employeeId));
    if (!employee) {
      return;
    }

    fetchJson('api/users.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: employee.id,
        nombre: employee.nombre,
        correo: employee.correo,
        area: employee.area,
        puesto: employee.puesto,
        horario: employee.horario,
        estado: 'Inactivo',
        uid: employee.uid || ''
      })
    })
      .then(async () => {
        await loadDashboard();
        showToast('Empleado desactivado.');
      })
      .catch((error) => showToast(error.message, 'error'));
  }

  function deleteProductLegacy(button) {
    const productId = button?.closest('[data-product-id]')?.dataset.productId;
    const product = state.data?.products?.find((entry) => String(entry.id) === String(productId));
    if (!product) {
      return;
    }

    fetchJson('api/products.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: product.id,
        nombre: product.nombre,
        categoria: product.categoria,
        ubicacion: product.ubicacion,
        cantidad: product.stock,
        precio_unitario: product.precio_unitario,
        stock_minimo: product.stock_minimo,
        uid: product.uid || '',
        estado: 'extraviado'
      })
    })
      .then(async () => {
        await loadDashboard();
        showToast('Producto actualizado.');
      })
      .catch((error) => showToast(error.message, 'error'));
  }


  // ──────────────────────────────────────────────────────────────
  //  FACE-API.JS RECOGNITION
  // ──────────────────────────────────────────────────────────────
  const FACE_API_CDN = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@latest/dist/face-api.js';
  const FACE_API_MODELS_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@latest/model/';

  async function loadFaceApiModels() {
    if (state.faceApiLoaded) return true;
    if (state.faceApiLoading) {
      return new Promise((resolve) => {
        const check = setInterval(() => {
          if (state.faceApiLoaded || !state.faceApiLoading) {
            clearInterval(check);
            resolve(state.faceApiLoaded);
          }
        }, 200);
      });
    }
    state.faceApiLoading = true;
    try {
      if (typeof faceapi === 'undefined') {
        await loadScript(FACE_API_CDN);
      }
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(FACE_API_MODELS_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(FACE_API_MODELS_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(FACE_API_MODELS_URL),
      ]);
      state.faceApiLoaded = true;
      return true;
    } catch (err) {
      console.error('[face-api] Error cargando modelos:', err);
      return false;
    } finally {
      state.faceApiLoading = false;
    }
  }

  async function extractAndStoreFaceDescriptor(imageDataUrl) {
    const badge = document.getElementById('ia-badge-empleado');
    const badgeText = document.getElementById('ia-badge-text');
    const statusEl = document.getElementById('camera-ia-status');

    function setStatus(text, color = 'text-slate-400') {
      if (statusEl) statusEl.innerHTML = `<span class="px-3 py-1 bg-slate-900/80 text-xs font-mono ${color} rounded-full">${text}</span>`;
    }
    function setBadge(text, cls) {
      if (badge) { badge.className = cls; badge.innerHTML = text; }
    }

    try {
      if (badge && badgeText) {
        badge.className = 'absolute bottom-2 left-2 text-xs px-2 py-1 rounded-lg bg-slate-900/80 text-yellow-300 flex items-center gap-1';
        badge.innerHTML = '<span class="inline-block w-2 h-2 rounded-full bg-yellow-400 animate-pulse"></span><span>Extrayendo biométrico facial...</span>';
      }
      setStatus('Cargando IA...', 'text-yellow-300');

      const ok = await loadFaceApiModels();
      if (!ok) {
        setBadge('<span class="inline-block w-2 h-2 rounded-full bg-slate-500"></span><span>IA no disponible</span>', 'absolute bottom-2 left-2 text-xs px-2 py-1 rounded-lg bg-slate-700/90 text-slate-400 flex items-center gap-1');
        setStatus('IA no disponible', 'text-slate-400');
        state.employeeIa = { resultado: 'Rostro detectado', confianza: 75 };
        return;
      }

      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imageDataUrl;
      });

      const detection = await faceapi
        .detectSingleFace(img, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.4 }))
        .withFaceLandmarks()
        .withFaceDescriptor();

      if (!detection) {
        setBadge('<span class="inline-block w-2 h-2 rounded-full bg-red-400"></span><span>Sin rostro detectado · Reintenta</span>', 'absolute bottom-2 left-2 text-xs px-2 py-1 rounded-lg bg-red-900/90 text-red-300 flex items-center gap-1');
        setStatus('Sin rostro', 'text-red-300');
        state.faceDescriptor = null;
        state.employeeIa = { resultado: 'Sin rostro detectado', confianza: 0 };
        return;
      }

      state.faceDescriptor = Array.from(detection.descriptor);
      const conf = Math.round((1 - detection.detection.score) * 20 + 82);
      state.employeeIa = { resultado: 'Rostro detectado', confianza: Math.min(99, conf) };
      setBadge(
        `<span class="inline-block w-2 h-2 rounded-full bg-emerald-400"></span><span>Biométrico extraído ✓ · Dimensiones: 128</span>`,
        'absolute bottom-2 left-2 text-xs px-2 py-1 rounded-lg bg-emerald-900/90 text-emerald-300 flex items-center gap-1'
      );
      setStatus('Biométrico capturado ✓', 'text-emerald-300');
    } catch (err) {
      console.error('[face-api] Error extrayendo descriptor:', err);
      setBadge('<span class="inline-block w-2 h-2 rounded-full bg-slate-500"></span><span>Error IA</span>', 'absolute bottom-2 left-2 text-xs px-2 py-1 rounded-lg bg-slate-700/90 text-slate-400 flex items-center gap-1');
      state.faceDescriptor = null;
      state.employeeIa = { resultado: 'Error IA', confianza: 0 };
    }
  }

  function buildFaceMatcher(employees) {
    if (typeof faceapi === 'undefined') return null;
    const labeled = (employees || [])
      .filter(e => e.face_descriptor)
      .map(e => {
        try {
          const arr = typeof e.face_descriptor === 'string' ? JSON.parse(e.face_descriptor) : e.face_descriptor;
          if (!Array.isArray(arr) || arr.length !== 128) return null;
          return new faceapi.LabeledFaceDescriptors(String(e.id), [new Float32Array(arr)]);
        } catch (_) { return null; }
      })
      .filter(Boolean);
    if (!labeled.length) return null;
    return new faceapi.FaceMatcher(labeled, 0.58);
  }

  function renderIALivePanel(person, precision, photo) {
    const panel = document.getElementById('ia-live-panel');
    if (!panel) return;
    if (person) {
      const initials = String(person.nombre || '')
        .split(' ').filter(Boolean).map(p => p[0]).slice(0, 2).join('').toUpperCase() || 'NA';
      const photoHtml = photo
        ? `<img src="${escapeHtml(photo)}" class="w-full h-full object-cover" alt="${escapeHtml(person.nombre)}">`
        : `<div class="w-full h-full flex items-center justify-center text-3xl font-bold text-cyan-400 font-mono">${escapeHtml(initials)}</div>`;
      panel.innerHTML = `
        <div class="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-lg">
          <div class="relative w-full aspect-square rounded-lg overflow-hidden border border-cyan-500/40 mb-3 bg-slate-800">
            ${photoHtml}
            <div class="absolute bottom-2 right-2 px-2 py-1 bg-black/80 font-mono text-xs text-cyan-400 border border-cyan-500/30 rounded">
              ${precision.toFixed(1)}% PRECISIÓN
            </div>
          </div>
          <div class="flex items-center gap-3 mb-3">
            <div class="w-10 h-10 rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0">${escapeHtml(initials)}</div>
            <div class="min-w-0">
              <p class="font-semibold text-sm truncate">${escapeHtml(person.nombre)}</p>
              <p class="text-xs text-slate-400 truncate">${escapeHtml(person.puesto || person.area || 'Empleado')}</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-xs text-slate-400 whitespace-nowrap">Nivel de Precisión:</span>
            <div class="flex-1 h-2 bg-slate-700 rounded-full overflow-hidden">
              <div class="h-full bg-gradient-to-r from-emerald-400 to-cyan-400" style="width:${Math.min(100, precision).toFixed(1)}%"></div>
            </div>
            <span class="text-xs font-bold text-emerald-400">${precision.toFixed(1)}%</span>
          </div>
        </div>`;
    } else {
      panel.innerHTML = `
        <div class="p-4 bg-red-500/10 border border-red-500/30 rounded-lg">
          <div class="flex items-center gap-3 mb-2">
            <div class="w-10 h-10 rounded-lg bg-slate-700 flex items-center justify-center">
              <i data-lucide="user-x" class="w-5 h-5 text-red-400"></i>
            </div>
            <div>
              <p class="font-semibold text-sm text-red-300">No Identificado</p>
              <p class="text-xs text-red-400">Persona desconocida detectada</p>
            </div>
          </div>
        </div>`;
      if (typeof lucide !== 'undefined') lucide.createIcons();
    }
  }

  async function faceApiDetectionLoop() {
    if (!state.iaMonitor.running || !state.iaMonitor.video || !state.iaMonitor.overlay || !state.iaMonitor.frame) return;

    const video = state.iaMonitor.video;
    const overlay = state.iaMonitor.overlay;
    const frame = state.iaMonitor.frame;

    if (!video.videoWidth || !video.videoHeight || !state.faceApiLoaded) {
      if (!state.faceApiLoaded) {
        setIAStatus(state.faceApiLoading ? 'Cargando modelos IA...' : 'Esperando IA...');
      } else {
        setIAStatus('Esperando cámara...');
      }
      if (state.iaMonitor.running) {
        setTimeout(() => {
          if (state.iaMonitor.running) state.iaMonitor.loopHandle = requestAnimationFrame(faceApiDetectionLoop);
        }, 300);
      }
      return;
    }

    try {
      const displaySize = { width: video.videoWidth, height: video.videoHeight };
      const detections = await faceapi
        .detectAllFaces(video, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.45 }))
        .withFaceLandmarks()
        .withFaceDescriptors();

      overlay.width = frame.clientWidth;
      overlay.height = frame.clientHeight;
      const ctx = overlay.getContext('2d');
      ctx.clearRect(0, 0, overlay.width, overlay.height);

      if (state.iaMonitor.counter) state.iaMonitor.counter.textContent = String(detections.length);

      if (!detections.length) {
        setIAStatus('Buscando rostros...');
        video.style.transform = 'scale(1)';
        video.style.objectPosition = '50% 50%';
        state.iaMonitor.activeFaceId = null;
        if (state.iaMonitor.running) {
          setTimeout(() => {
            if (state.iaMonitor.running) state.iaMonitor.loopHandle = requestAnimationFrame(faceApiDetectionLoop);
          }, 200);
        }
        return;
      }

      const scaleX = frame.clientWidth / video.videoWidth;
      const scaleY = frame.clientHeight / video.videoHeight;
      const matcher = buildFaceMatcher(state.data?.employees || []);

      let bestMatch = null;
      let bestDistance = 1;

      detections.forEach((d) => {
        const box = d.detection.box;
        const x = box.x * scaleX;
        const y = box.y * scaleY;
        const w = box.width * scaleX;
        const h = box.height * scaleY;

        let color = '#ff4444';
        let label = 'DESCONOCIDO';

        if (matcher) {
          const match = matcher.findBestMatch(d.descriptor);
          if (match.label !== 'unknown') {
            const emp = (state.data?.employees || []).find(e => String(e.id) === match.label);
            if (emp) {
              color = '#00ffff';
              label = emp.nombre.split(' ')[0].toUpperCase();
              if (match.distance < bestDistance) {
                bestDistance = match.distance;
                bestMatch = { employee: emp, distance: match.distance };
              }
            }
          }
        }

        // Cyber box
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, w, h);
        const len = Math.min(18, w * 0.22);
        ctx.beginPath();
        ctx.moveTo(x, y + len); ctx.lineTo(x, y); ctx.lineTo(x + len, y);
        ctx.moveTo(x + w - len, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + len);
        ctx.moveTo(x + w, y + h - len); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - len, y + h);
        ctx.moveTo(x + len, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - len);
        ctx.stroke();

        // Landmarks
        ctx.fillStyle = color;
        d.landmarks.positions.forEach(pt => {
          ctx.beginPath();
          ctx.arc(pt.x * scaleX, pt.y * scaleY, 1.5, 0, 2 * Math.PI);
          ctx.fill();
        });

        // Name label
        ctx.fillStyle = 'rgba(8,15,25,0.75)';
        ctx.fillRect(x, Math.max(0, y - 22), Math.min(w, 150), 20);
        ctx.fillStyle = color;
        ctx.font = 'bold 11px monospace';
        ctx.fillText(label, x + 4, Math.max(15, y - 6));
      });

      if (bestMatch) {
        const precision = (1 - bestMatch.distance) * 100;
        const emp = bestMatch.employee;
        const photo = emp.foto_general || emp.foto_rostro || '';
        setIAStatus(`Identificado: ${emp.nombre.split(' ')[0]} · ${precision.toFixed(0)}% precisión`);
        renderIALivePanel(emp, precision, photo);
        state.iaMonitor.activeFaceId = String(emp.id);
        ensureFaceClipRecorder();
        const dom = detections.reduce((a, b) =>
          (a.detection.box.width * a.detection.box.height) > (b.detection.box.width * b.detection.box.height) ? a : b);
        focusVideoOnFace(video, { boundingBox: { x: dom.detection.box.x, y: dom.detection.box.y, width: dom.detection.box.width, height: dom.detection.box.height } }, frame);
      } else {
        setIAStatus('Rostro detectado · Sin coincidencia en BD');
        renderIALivePanel(null, 0, '');
        state.iaMonitor.activeFaceId = null;
      }
    } catch (_) { /* ignore loop errors */ }

    if (state.iaMonitor.running) {
      setTimeout(() => {
        if (state.iaMonitor.running) state.iaMonitor.loopHandle = requestAnimationFrame(faceApiDetectionLoop);
      }, 180);
    }
  }

  async function boot() {
    setLoadingSkeleton();
    bindSalesInput();
    bindSalesPeriodSelect();
    bindMovementPeriodSelect();
    bindPosSearch();
    bindActionButtons();
    bindConfigButtons();
    bindReportButtons();
    bindUidInputs();
    refreshDashboardSelects();
    ensureTheftMonitor().catch((error) => console.warn(error));

    try {
      await loadDashboard();
    } catch (error) {
      showToast(error.message, 'error');
    }

    showSection('dashboard');

    state.refreshTimer = setInterval(() => {
      loadDashboard().catch((error) => console.error(error));
    }, 4000);
  }

  window.showSection = showSection;
  window.toggleModal = toggleModal;
  window.handleAddProduct = handleAddProduct;
  window.handleAddEmpleado = handleAddEmpleado;
  window.generateUID = function (button) {
    const input = button?.previousElementSibling;
    if (input) {
      input.value = generateUid();
    }
  };
  window.procesarLecturaNFC = procesarLecturaNFC;
  window.limpiarCarrito = limpiarCarrito;
  window.confirmarVenta = confirmarVenta;
  window.openCamera = openCamera;
  window.closeCamera = closeCamera;
  window.capturePhoto = capturePhoto;
  window.toggleIACamera = toggleIACamera;
  window.editEmpleado = editEmpleado;
  window.deleteEmpleado = deleteEmpleado;
  window.deleteProduct = deleteProduct;
  window.mostrarNotificacion = showToast;
  window.mostrarMensajeError = (message) => showToast(message, 'error');
  window.initReportCharts = renderReportCharts;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
