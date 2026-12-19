/**
 * Dasbor Okupansi Tempat Tidur Rumah Sakit - Logika Aplikasi Utama
 * Pure Vanilla JavaScript (Tanpa pustaka, tanpa framework)
 */

// State Aplikasi Global
const state = {
  rawData: [],       // Data mentah hasil parsing
  filteredData: [],  // Data setelah pencarian
  tableData: [],     // Data setelah pencarian + pengurutann
  currentPage: 1,
  pageSize: 10,
  sortBy: 'Tanggal',
  sortOrder: 'asc', // 'asc' | 'desc'
  theme: 'dark'
};

// Kamus pemetaan header (mendukung header CSV bahasa Indonesia dan Inggris/Pengguna)
const headerMap = {
  'timestamp': 'Tanggal',
  'tanggal': 'Tanggal',
  'admissions': 'Pasien_Masuk',
  'pasien_masuk': 'Pasien_Masuk',
  'discharges': 'Pasien_Keluar',
  'pasien_keluar': 'Pasien_Keluar',
  'total_tempat_tidur': 'Total_Tempat_Tidur',
  'tempat_tidur_terisi': 'Tempat_Tidur_Terisi',
  'bed_occupancy': 'Okupansi',
  'okupansi': 'Okupansi',
  'staff_count': 'Staf',
  'staf': 'Staf',
  'flu_cases': 'Kasus_Flu',
  'kasus_flu': 'Kasus_Flu'
};

// Instansi canvas untuk grafik agar digambar ulang saat ukuran layar berubah
let chartInstances = {};

// ==========================================================================
// INISIALISASI & EVENT LISTENER
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initClock();
  initDragAndDrop();
  initTabNavigation();
  initTableControls();

  // Tombol Muat Data Sampel
  document.getElementById('loadSampleBtn').addEventListener('click', loadSampleData);

  // Handler Resize untuk membuat grafik Canvas manual responsif
  window.addEventListener('resize', debounce(() => {
    if (state.rawData.length > 0) {
      renderAllCharts();
    }
  }, 250));
});

// Helper Debounce untuk event resize
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Tampilan Jam di Navbar
function initClock() {
  const clockEl = document.getElementById('clockDisplay');
  const updateClock = () => {
    const now = new Date();
    const options = {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    };
    clockEl.textContent = now.toLocaleDateString('id-ID', options);
  };
  updateClock();
  setInterval(updateClock, 1000);
}

// Handler Toggle Tema
function initTheme() {
  const themeToggle = document.getElementById('themeToggle');
  const savedTheme = localStorage.getItem('theme') || 'dark';

  setTheme(savedTheme);

  themeToggle.addEventListener('click', () => {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
  });
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('theme', theme);
  state.theme = theme;

  // Gambar ulang grafik jika data ada agar sesuai dengan warna tema
  if (state.rawData.length > 0) {
    renderAllCharts();
  }
}

// Notifikasi Toast
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  toast.innerHTML = `<span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slideIn 0.3s reverse forwards';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// Toggle Spinner Loading
function showLoading(show) {
  document.getElementById('loadingOverlay').style.display = show ? 'flex' : 'none';
}

// Tampilkan informasi unggah file di bawah area unggah
function showUploadFileInfo(fileName, rowCount) {
  const infoDiv = document.getElementById('uploadFileInfo');
  const nameEl = document.getElementById('uploadFileName');
  if (infoDiv && nameEl) {
    nameEl.textContent = `${fileName}  —  ${rowCount} baris data`;
    infoDiv.style.display = 'flex';
  }
}

// ==========================================================================
// HANDLER DRAG & DROP & UNGGAH FILE
// ==========================================================================
function initDragAndDrop() {
  const uploadArea = document.getElementById('uploadArea');
  const csvInput = document.getElementById('csvInput');

  uploadArea.addEventListener('click', () => csvInput.click());

  uploadArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadArea.classList.add('dragover');
  });

  uploadArea.addEventListener('dragleave', () => {
    uploadArea.classList.remove('dragover');
  });

  uploadArea.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadArea.classList.remove('dragover');

    if (e.dataTransfer.files.length > 0) {
      handleCsvFile(e.dataTransfer.files[0]);
    }
  });

  csvInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleCsvFile(e.target.files[0]);
    }
  });
}

// Parse tanggal: mendukung dd/mm/yyyy [hh:mm], yyyy-mm-dd [hh:mm], dan format bawaan Date.
// (new Date("13/01/2019") menghasilkan Invalid Date, sehingga pengurutan menjadi kacau.)
function parseDateTime(str) {
  const s = (str || '').toString().trim();
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0));
  m = s.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
  return new Date(s);
}

// Parse File CSV
function handleCsvFile(file) {
  if (!file.name.endsWith('.csv')) {
    showToast('File harus bertipe CSV!', 'error');
    return;
  }

  showLoading(true);
  const reader = new FileReader();
  reader.onload = function (e) {
    const text = e.target.result;
    parseCSV(text, file.name);
  };
  reader.onerror = function () {
    showLoading(false);
    showToast('Gagal membaca file CSV.', 'error');
  };
  reader.readAsText(file);
}

// Helper untuk mem-parse angka yang mendukung desimal titik dan koma
function parseNumber(val) {
  if (val === undefined || val === null) return 0;
  let clean = val.toString().replace(/,/g, '.').trim();
  const num = parseFloat(clean);
  return isNaN(num) ? 0 : num;
}

function parseCSV(text, fileName = 'Data CSV') {
  try {
    const lines = text.split(/\r?\n/);
    if (lines.length < 2) {
      throw new Error('CSV tidak memiliki baris data yang cukup.');
    }

    // Deteksi otomatis pembatas CSV (titik koma vs koma)
    let delimiter = ',';
    const firstLine = lines[0];
    const commas = (firstLine.match(/,/g) || []).length;
    const semicolons = (firstLine.match(/;/g) || []).length;
    if (semicolons > commas) {
      delimiter = ';';
    }

    // Parse Header
    const rawHeaders = parseCsvLine(firstLine, delimiter);
    const colIndices = {};

    // Petakan header ke nama field standar
    rawHeaders.forEach((header, idx) => {
      const cleanH = header.trim().toLowerCase().replace(/^["']|["']$/g, '');
      if (headerMap[cleanH]) {
        colIndices[headerMap[cleanH]] = idx;
      }
    });

    // Validasi Kolom Wajib
    const required = ['Tanggal', 'Pasien_Masuk', 'Pasien_Keluar'];
    required.forEach(field => {
      if (colIndices[field] === undefined) {
        throw new Error(`Kolom wajib tidak ditemukan: "${field}" (atau variannya)`);
      }
    });

    // Kita harus memiliki setidaknya indikator Okupansi ATAU jumlah tempat tidur untuk menghitung tingkat okupansi
    const hasOccupancyField = colIndices['Okupansi'] !== undefined;
    const hasBedsField = colIndices['Total_Tempat_Tidur'] !== undefined && colIndices['Tempat_Tidur_Terisi'] !== undefined;

    if (!hasOccupancyField && !hasBedsField) {
      throw new Error('CSV harus memuat kolom "bed_occupancy" (atau "okupansi") ATAU kolom kapasitas ("total_tempat_tidur" & "tempat_tidur_terisi")');
    }

    const parsedRows = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const cols = parseCsvLine(line, delimiter);
      if (cols.length < rawHeaders.length) continue;

      const row = {};

      // String Tanggal
      row.Tanggal = cols[colIndices['Tanggal']].trim();

      // Pasien Masuk & Keluar
      row.Pasien_Masuk = Math.round(parseNumber(cols[colIndices['Pasien_Masuk']]));
      row.Pasien_Keluar = Math.round(parseNumber(cols[colIndices['Pasien_Keluar']]));

      // Jumlah Staf (opsional)
      if (colIndices['Staf'] !== undefined) {
        row.Staf = Math.round(parseNumber(cols[colIndices['Staf']]));
      }

      // Kasus Flu (opsional)
      if (colIndices['Kasus_Flu'] !== undefined) {
        row.Kasus_Flu = Math.round(parseNumber(cols[colIndices['Kasus_Flu']]));
      }

      // Detail kapasitas tempat tidur (opsional)
      let totalTT = 0;
      let ttTerisi = 0;
      if (colIndices['Total_Tempat_Tidur'] !== undefined) {
        totalTT = Math.round(parseNumber(cols[colIndices['Total_Tempat_Tidur']]));
        row.Total_Tempat_Tidur = totalTT;
      }
      if (colIndices['Tempat_Tidur_Terisi'] !== undefined) {
        ttTerisi = Math.round(parseNumber(cols[colIndices['Tempat_Tidur_Terisi']]));
        row.Tempat_Tidur_Terisi = ttTerisi;
      }

      // Persentase okupansi
      let okupansi = 0;
      if (hasOccupancyField) {
        okupansi = parseNumber(cols[colIndices['Okupansi']]);
      } else if (totalTT > 0) {
        okupansi = (ttTerisi / totalTT) * 100;
      }
      // Preserve original occupancy value without rounding
      row.Okupansi = typeof okupansi === 'number' ? okupansi : parseFloat(okupansi);

      // Tentukan Kategori
      let kategori = 'Normal';
      if (row.Okupansi < 60) kategori = 'Rendah';
      else if (row.Okupansi > 85) kategori = 'Tinggi';
      row.Kategori = kategori;

      parsedRows.push(row);
    }

    if (parsedRows.length === 0) {
      throw new Error('Tidak ada data valid yang berhasil diproses dari CSV.');
    }

    // Urutkan baris secara kronologis
    parsedRows.sort((a, b) => parseDateTime(a.Tanggal) - parseDateTime(b.Tanggal));

    // Atur State
    state.rawData = parsedRows;
    state.filteredData = [...parsedRows];
    state.tableData = [...parsedRows];
    state.currentPage = 1;
    state.sortBy = 'Tanggal';
    state.sortOrder = 'asc';

    // Tampilkan Dasbor
    document.getElementById('dashboardContainer').style.display = 'block';

    // Tampilkan info file unggahan
    showUploadFileInfo(fileName, parsedRows.length);

    // Render header tabel dinamis
    renderTableHeader();

    // Proses Semua Data
    processDashboardData();
    showToast(`Berhasil memuat ${parsedRows.length} baris data.`, 'success');

    // Gulir
    document.getElementById('dashboardContainer').scrollIntoView({ behavior: 'smooth' });

  } catch (error) {
    showToast(error.message, 'error');
    console.error(error);
  } finally {
    showLoading(false);
  }
}

// Memisahkan kolom CSV dengan menghormati nilai yang dikutip dan pembatas khusus
function parseCsvLine(line, delimiter = ',') {
  const result = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === delimiter && !inQuotes) {
      result.push(current.replace(/^["']|["']$/g, '').trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.replace(/^["']|["']$/g, '').trim());
  return result;
}

// Membuat dan Memuat Data Sampel yang Realistis
function loadSampleData() {
  showLoading(true);
  setTimeout(() => {
    const rows = [];
    const today = new Date();
    for (let i = 29; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(today.getDate() - i);
      const dateString = date.toISOString().split('T')[0];

      const totalTT = 150;
      const dayOfWeek = date.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

      const baseOccRate = isWeekend ? 0.55 + Math.random() * 0.15 : 0.65 + Math.random() * 0.25;
      const ttTerisi = Math.round(totalTT * baseOccRate);

      const pasienMasuk = Math.round(15 + Math.random() * 20 + (isWeekend ? -10 : 5));
      const pasienKeluar = Math.round(12 + Math.random() * 20 + (isWeekend ? -8 : 3));

      const okupansi = parseFloat(((ttTerisi / totalTT) * 100).toFixed(2));
      let kategori = 'Normal';
      if (okupansi < 60) kategori = 'Rendah';
      else if (okupansi > 85) kategori = 'Tinggi';

      rows.push({
        Tanggal: dateString,
        Pasien_Masuk: pasienMasuk,
        Pasien_Keluar: pasienKeluar,
        Total_Tempat_Tidur: totalTT,
        Tempat_Tidur_Terisi: ttTerisi,
        Okupansi: okupansi,
        Kategori: kategori
      });
    }

    state.rawData = rows;
    state.filteredData = [...rows];
    state.tableData = [...rows];
    state.currentPage = 1;
    state.sortBy = 'Tanggal';
    state.sortOrder = 'asc';

    document.getElementById('dashboardContainer').style.display = 'block';

    // Tampilkan info file unggahan untuk data sampel
    showUploadFileInfo('Data Sampel (30 hari)', rows.length);

    renderTableHeader();
    processDashboardData();

    showToast('Data sampel berhasil dibuat dan dimuat!', 'success');
    showLoading(false);

    document.getElementById('dashboardContainer').scrollIntoView({ behavior: 'smooth' });
  }, 600);
}

// ==========================================================================
// NAVIGASI & KONTROL TAB
// ==========================================================================
function initTabNavigation() {
  const tabs = document.querySelectorAll('.tab-btn');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      const tabId = tab.getAttribute('data-tab');
      const contents = document.querySelectorAll('.tab-content');
      contents.forEach(content => {
        content.classList.remove('active');
        if (content.id === `tab-content-${tabId}`) {
          content.classList.add('active');
        }
      });

      if (tabId === 'charts' && state.rawData.length > 0) {
        renderAllCharts();
      }
    });
  });
}

// ==========================================================================
// PERHITUNGAN MATEMATIKA STATISTIK (MANUAL)
// ==========================================================================
function calcMean(arr) {
  if (arr.length === 0) return 0;
  return arr.reduce((sum, val) => sum + val, 0) / arr.length;
}

function calcMedian(arr) {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function calcMode(arr) {
  if (arr.length === 0) return 0;
  const freq = {};
  let maxFreq = 0;
  let modes = [];

  arr.forEach(val => {
    const key = parseFloat(val.toFixed(6));
    freq[key] = (freq[key] || 0) + 1;
    if (freq[key] > maxFreq) {
      maxFreq = freq[key];
    }
  });

  for (const val in freq) {
    if (freq[val] === maxFreq) {
      modes.push(Number(val));
    }
  }

  // Mengambil nilai modus yang pertama kali muncul dalam array (seperti rumus MODE / MODE.SNGL di Excel)
  let firstMode = modes[0];
  let firstIndex = arr.indexOf(firstMode);
  for (let i = 1; i < modes.length; i++) {
    const idx = arr.indexOf(modes[i]);
    if (idx < firstIndex) {
      firstIndex = idx;
      firstMode = modes[i];
    }
  }
  return firstMode;
}

function calcVariance(arr, mean) {
  if (arr.length <= 1) return 0;
  const avg = mean !== undefined ? mean : calcMean(arr);
  const sumSqDiff = arr.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0);
  return sumSqDiff / (arr.length - 1);
}

function calcStdDev(variance) {
  return Math.sqrt(variance);
}

// Varians populasi (pembagi n) - sesuai rumus pada Bab 12 (Statistika Deskriptif Kuantitatif)
function calcPopulationVariance(arr, mean) {
  if (arr.length === 0) return 0;
  const avg = mean !== undefined ? mean : calcMean(arr);
  return arr.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / arr.length;
}

// Range (jangkauan) = x_maks - x_min
function calcRange(arr) {
  if (arr.length === 0) return 0;
  return Math.max(...arr) - Math.min(...arr);
}

// Kuartil / Desil / Persentil untuk data yang belum dikelompokkan.
// Letak data = i(n+1)/k, dengan k = 4 (kuartil), 10 (desil), 100 (persentil).
// Jika letaknya pecahan, nilai diinterpolasi antara dua data terdekat.
// Parameter fraction = i/k (contoh: Q1 = 1/4, D4 = 4/10, P95 = 95/100).
function calcPositionValue(arr, fraction) {
  const n = arr.length;
  if (n === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const pos = fraction * (n + 1);
  if (pos <= 1) return sorted[0];
  if (pos >= n) return sorted[n - 1];
  const lower = Math.floor(pos);
  const frac = pos - lower;
  return sorted[lower - 1] + frac * (sorted[lower] - sorted[lower - 1]);
}

const calcQuartile = (arr, i) => calcPositionValue(arr, i / 4);
const calcDecile = (arr, i) => calcPositionValue(arr, i / 10);
const calcPercentile = (arr, i) => calcPositionValue(arr, i / 100);

// Skewness (kemiringan) berbasis momen: g1 = m3 / m2^1.5
function calcSkewness(arr, mean) {
  const n = arr.length;
  if (n < 3) return NaN;
  const avg = mean !== undefined ? mean : calcMean(arr);
  const m2 = arr.reduce((s, v) => s + Math.pow(v - avg, 2), 0) / n;
  const m3 = arr.reduce((s, v) => s + Math.pow(v - avg, 3), 0) / n;
  if (m2 === 0) return NaN;
  return m3 / Math.pow(m2, 1.5);
}

// Quartile skewness = (Q3 + Q1 - 2*Q2) / (Q3 - Q1)
function calcQuartileSkewness(arr) {
  const q1 = calcQuartile(arr, 1);
  const q2 = calcQuartile(arr, 2);
  const q3 = calcQuartile(arr, 3);
  if (q3 === q1) return NaN;
  return (q3 + q1 - 2 * q2) / (q3 - q1);
}

// Kurtosis (keruncingan) berbasis momen: g2 = m4 / m2^2  (distribusi normal = 3)
function calcKurtosis(arr, mean) {
  const n = arr.length;
  if (n < 4) return NaN;
  const avg = mean !== undefined ? mean : calcMean(arr);
  const m2 = arr.reduce((s, v) => s + Math.pow(v - avg, 2), 0) / n;
  const m4 = arr.reduce((s, v) => s + Math.pow(v - avg, 4), 0) / n;
  if (m2 === 0) return NaN;
  return m4 / Math.pow(m2, 2);
}

// Interpretasi bentuk distribusi. Toleransi 0,5 dipakai agar nilai yang
// sangat dekat dengan simetris / normal tidak langsung dilabeli miring / runcing.
function interpretSkewness(g1) {
  if (isNaN(g1)) return '-';
  if (Math.abs(g1) < 0.5) return 'Simetris';
  return g1 > 0 ? 'Miring positif (ekor kanan)' : 'Miring negatif (ekor kiri)';
}

function interpretKurtosis(g2) {
  if (isNaN(g2)) return '-';
  if (Math.abs(g2 - 3) < 0.5) return 'Mesokurtik';
  return g2 > 3 ? 'Leptokurtik (runcing)' : 'Platikurtik (landai)';
}

// Korelasi Pearson Manual
function calcPearsonCorrelation(x, y) {
  const n = x.length;
  if (n === 0 || n !== y.length) return 0;

  const meanX = calcMean(x);
  const meanY = calcMean(y);

  let num = 0;
  let denX = 0;
  let denY = 0;

  for (let i = 0; i < n; i++) {
    const diffX = x[i] - meanX;
    const diffY = y[i] - meanY;
    num += diffX * diffY;
    denX += diffX * diffX;
    denY += diffY * diffY;
  }

  if (denX === 0 || denY === 0) return 0;
  return num / Math.sqrt(denX * denY);
}

// Moving Average: secara adaptif menggunakan ukuran window 168 untuk data per jam atau 7 untuk data harian
function calcMovingAverage7Day(data) {
  const ma = [];
  const windowSize = data.length >= 168 ? 168 : 7;

  for (let i = 0; i < data.length; i++) {
    if (i < windowSize - 1) {
      const subset = data.slice(0, i + 1).map(d => d.Okupansi);
      ma.push(calcMean(subset));
    } else {
      const subset = data.slice(i - (windowSize - 1), i + 1).map(d => d.Okupansi);
      ma.push(calcMean(subset));
    }
  }
  return ma;
}

// ==========================================================================
// PROSESOR DATA INTI & INISIATOR RENDER
// ==========================================================================
function processDashboardData() {
  renderKPIs();
  renderStatisticsTab();
  renderOccupancyAnalysisTab();
  applyTableFilterAndSearch();
  renderAllCharts();
}

// Render Kartu Header (KPI)
function renderKPIs() {
  const totalDays = state.rawData.length;
  const okupansis = state.rawData.map(d => d.Okupansi);
  const avgOcc = calcMean(okupansis);
  const maxOcc = Math.max(...okupansis);

  const lowDays = state.rawData.filter(d => d.Kategori === 'Rendah').length;
  const normalDays = state.rawData.filter(d => d.Kategori === 'Normal').length;
  const highDays = state.rawData.filter(d => d.Kategori === 'Tinggi').length;

  document.getElementById('kpiTotalDaysVal').textContent = totalDays;
  // Display average and max occupancy with full precision
  document.getElementById('kpiAvgOccVal').textContent = `${avgOcc.toFixed(2).replace('.', ',')}%`;
  document.getElementById('kpiMaxOccVal').textContent = `${maxOcc.toFixed(2).replace('.', ',')}%`;
  document.getElementById('kpiLowDaysVal').textContent = lowDays;
  document.getElementById('kpiNormalDaysVal').textContent = normalDays;
  document.getElementById('kpiHighDaysVal').textContent = highDays;

  // Hapus kartu tambahan jika ada
  const existingStaff = document.getElementById('kpiStaff');
  if (existingStaff) existingStaff.remove();
  const existingFlu = document.getElementById('kpiFlu');
  if (existingFlu) existingFlu.remove();
}

// ==========================================================================
// PENALARAN OTOMATIS TAB STATISTIK
// Setiap fungsi mengembalikan daftar kalimat (array) yang disusun dari nilai statistik aktual.
// ==========================================================================
function occCategory(v) {
  if (v < 60) return 'Rendah';
  if (v > 85) return 'Tinggi';
  return 'Normal';
}

function buildStatReasoning(s, fmt) {
  const pct = (v) => `<strong>${fmt(v)}%</strong>`;
  const catOf = (v) => `<em>${occCategory(v)}</em>`;
  const n = s.n;

  if (n === 0) {
    const empty = ['Belum ada data untuk dianalisis.'];
    return { central: empty, dispersion: empty, quartiles: empty, deciles: empty, percentiles: empty, shape: empty };
  }

  const vals = s.vals;
  const sd = s.sdSample;
  const allSame = s.range === 0;
  const share = (pred) => (vals.filter(pred).length / n) * 100;
  const count = (pred) => vals.filter(pred).length;
  const nf = (v) => v.toLocaleString('id-ID');

  const nLow = count(v => v < 60);
  const nHigh = count(v => v > 85);
  const nNormal = n - nLow - nHigh;
  const shLow = (nLow / n) * 100;
  const shHigh = (nHigh / n) * 100;
  const shNormal = (nNormal / n) * 100;

  // ---------- 1. Pemusatan data ----------
  const central = [];
  if (s.mean > 85) {
    central.push(`Rata-rata okupansi ${pct(s.mean)} sudah melampaui batas tinggi 85% sebesar ${fmt(s.mean - 85)} poin (kategori ${catOf(s.mean)}).`);
  } else if (s.mean < 60) {
    central.push(`Rata-rata okupansi ${pct(s.mean)} berada ${fmt(60 - s.mean)} poin di bawah batas rendah 60% (kategori ${catOf(s.mean)}).`);
  } else {
    central.push(`Rata-rata okupansi ${pct(s.mean)} termasuk kategori ${catOf(s.mean)}, berjarak ${fmt(85 - s.mean)} poin dari batas tinggi 85% dan ${fmt(s.mean - 60)} poin dari batas rendah 60%.`);
  }
  central.push(`Komposisi data: Rendah ${fmt(shLow)}% (${nf(nLow)}), Normal ${fmt(shNormal)}% (${nf(nNormal)}), Tinggi ${fmt(shHigh)}% (${nf(nHigh)}).`);
  if (shHigh >= 20 && occCategory(s.mean) !== 'Tinggi') {
    central.push(`Meski rata-rata tergolong ${occCategory(s.mean)}, porsi kategori Tinggi cukup besar (${fmt(shHigh)}%), sehingga rata-rata dapat menyamarkan seringnya okupansi melewati 85%.`);
  } else if (shLow >= 20 && occCategory(s.mean) !== 'Rendah') {
    central.push(`Meski rata-rata tergolong ${occCategory(s.mean)}, porsi kategori Rendah cukup besar (${fmt(shLow)}%), sehingga rata-rata dapat menyamarkan seringnya tempat tidur kurang terpakai.`);
  } else {
    central.push('Porsi kategori di luar kelompok dominan relatif kecil, sehingga rata-rata cukup mencerminkan kondisi sebagian besar data.');
  }
  if (allSame) {
    central.push('Seluruh data bernilai sama, sehingga mean, median, dan modus identik.');
  } else {
    const diff = s.mean - s.median;
    const zDiff = Math.abs(diff) / sd;
    if (zDiff <= 0.1) {
      central.push(`Mean dan median hanya berselisih ${fmt(Math.abs(diff))} poin (${fmt(zDiff * 100)}% dari standar deviasi): data simetris dan tidak ada tarikan nilai ekstrem pada rata-rata.`);
    } else if (diff > 0) {
      central.push(`Mean (${fmt(s.mean)}%) lebih tinggi ${fmt(diff)} poin dari median (${fmt(s.median)}%): sejumlah okupansi sangat tinggi menarik rata-rata ke atas, jadi median lebih mewakili kondisi umum.`);
    } else {
      central.push(`Mean (${fmt(s.mean)}%) lebih rendah ${fmt(-diff)} poin dari median (${fmt(s.median)}%): sejumlah okupansi sangat rendah menarik rata-rata ke bawah, jadi median lebih mewakili kondisi umum.`);
    }
    if (s.modeCount <= 1) {
      central.push(`Modus (${fmt(s.mode)}%) hanya muncul 1 kali sehingga tidak informatif pada data desimal; andalkan mean dan median.`);
    } else {
      const mGap = Math.abs(s.mode - s.median);
      central.push(`Modus ${pct(s.mode)} muncul ${nf(s.modeCount)} kali (${occCategory(s.mode)}), berselisih ${fmt(mGap)} poin dari median; ${mGap > sd ? 'jaraknya lebih dari satu standar deviasi sehingga modus bukan wakil yang baik.' : 'jaraknya kecil dibanding standar deviasi sehingga ketiga ukuran pemusatan saling menguatkan.'}`);
    }
    if (occCategory(s.mean) !== occCategory(s.median)) {
      central.push('Mean dan median jatuh pada kategori berbeda, jadi simpulan jangan bertumpu pada satu ukuran saja.');
    }
  }

  // ---------- 2. Persebaran data ----------
  const dispersion = [];
  if (allSame) {
    dispersion.push('Tidak ada variasi: seluruh data bernilai sama (range, varians, dan standar deviasi = 0).');
  } else {
    const cv = s.mean !== 0 ? (sd / Math.abs(s.mean)) * 100 : NaN;
    let cvLabel = 'rendah (okupansi stabil)';
    if (cv >= 25) cvLabel = 'tinggi (okupansi sangat berfluktuasi)';
    else if (cv >= 10) cvLabel = 'sedang';
    dispersion.push(`Standar deviasi ${fmt(sd)} poin dengan koefisien variasi ${fmt(cv)}%: fluktuasi ${cvLabel}.`);
    const catMin = occCategory(s.min);
    const catMax = occCategory(s.max);
    dispersion.push(catMin === catMax
      ? `Okupansi bergerak dari ${pct(s.min)} sampai ${pct(s.max)} (range ${fmt(s.range)} poin), seluruhnya pada kategori ${catMin}.`
      : `Okupansi bergerak dari ${pct(s.min)} (${catMin}) sampai ${pct(s.max)} (${catMax}), range ${fmt(s.range)} poin, jadi melintasi beberapa kategori.`);
    const w1 = share(v => v >= s.mean - sd && v <= s.mean + sd);
    const w2 = share(v => v >= s.mean - 2 * sd && v <= s.mean + 2 * sd);
    dispersion.push(`Sebanyak ${fmt(w1)}% data berada dalam mean ± 1 SD (${fmt(s.mean - sd)}%–${fmt(s.mean + sd)}%) dan ${fmt(w2)}% dalam mean ± 2 SD (${fmt(s.mean - 2 * sd)}%–${fmt(s.mean + 2 * sd)}%).`);
    dispersion.push(Math.abs(w1 - 68.27) <= 5 && Math.abs(w2 - 95.45) <= 3
      ? 'Angka tersebut sesuai aturan empiris distribusi normal (≈68% dan ≈95%).'
      : 'Angka tersebut menyimpang dari aturan empiris distribusi normal (≈68% dan ≈95%), indikasi sebaran tidak normal atau berekor tebal.');
    if (s.mean + sd > 85) {
      dispersion.push(`Mean + 1 SD (${fmt(s.mean + sd)}%) sudah di atas batas 85%: kenaikan sebesar satu standar deviasi dari kondisi rata-rata cukup untuk masuk kategori Tinggi.`);
    } else if (s.mean - sd < 60) {
      dispersion.push(`Mean − 1 SD (${fmt(s.mean - sd)}%) sudah di bawah batas 60%: penurunan sebesar satu standar deviasi cukup untuk masuk kategori Rendah.`);
    } else {
      dispersion.push('Rentang mean ± 1 SD seluruhnya berada dalam batas normal 60%–85%.');
    }
    dispersion.push(n < 30
      ? 'Jumlah data kecil (n < 30), sehingga selisih varians sampel dan populasi cukup terasa; pakai pembagi n−1 bila data dianggap sampel.'
      : 'Jumlah data besar, sehingga varians sampel dan populasi praktis sama.');
  }

  // ---------- 3. Kuartil ----------
  const quartiles = [];
  const iqr = s.q3 - s.q1;
  quartiles.push(`Separuh data terletak antara Q1 ${pct(s.q1)} dan Q3 ${pct(s.q3)} (jangkauan antarkuartil ${fmt(iqr)} poin).`);
  if (s.q3 > 85) {
    quartiles.push(`Q3 melampaui 85%: lebih dari 25% data sudah masuk kategori Tinggi (aktualnya ${fmt(shHigh)}%).`);
  } else if (85 - s.q3 < 1) {
    quartiles.push(`Q3 hanya ${fmt(85 - s.q3)} poin di bawah batas 85%: seperempat data teratas hampir seluruhnya menempel di ambang kategori Tinggi (aktualnya ${fmt(shHigh)}% sudah Tinggi).`);
  } else {
    quartiles.push(`Q3 berada ${fmt(85 - s.q3)} poin di bawah batas 85%: kurang dari 25% data masuk kategori Tinggi (aktualnya ${fmt(shHigh)}%).`);
  }
  if (s.q1 < 60) {
    quartiles.push(`Q1 di bawah 60%: lebih dari 25% data berkategori Rendah (aktualnya ${fmt(shLow)}%).`);
  } else {
    quartiles.push(`Q1 berada ${fmt(s.q1 - 60)} poin di atas batas rendah 60%, sehingga seperempat data terendah pun masih aman dari kategori Rendah.`);
  }
  if (iqr > 0) {
    const lowerHalf = (s.median - s.q1);
    const upperHalf = (s.q3 - s.median);
    const lopsided = s.qSkew > 0.1 ? 'bagian atas lebih panjang (kecenderungan miring positif)'
      : s.qSkew < -0.1 ? 'bagian bawah lebih panjang (kecenderungan miring negatif)'
      : 'sebaran kuartil seimbang';
    quartiles.push(`Jarak Q1 ke median ${fmt(lowerHalf)} poin, median ke Q3 ${fmt(upperHalf)} poin: ${lopsided}.`);
    const lower = s.q1 - 1.5 * iqr;
    const upper = s.q3 + 1.5 * iqr;
    const outLow = count(v => v < lower);
    const outUp = count(v => v > upper);
    const outAll = outLow + outUp;
    if (outAll === 0) {
      quartiles.push('Tidak ada pencilan menurut batas Q1 − 1,5×IQR dan Q3 + 1,5×IQR.');
    } else {
      quartiles.push(`Ada ${nf(outAll)} pencilan (${fmt((outAll / n) * 100)}% data): ${nf(outUp)} di atas ${fmt(upper)}% dan ${nf(outLow)} di bawah ${fmt(lower)}%. ${(outAll / n) * 100 <= 1 ? 'Proporsinya kecil sehingga tidak mengganggu mean, tetapi' : 'Proporsinya cukup besar, sehingga'} periksa apakah itu kejadian khusus atau salah input.`);
    }
  }

  // ---------- 4. Desil ----------
  const deciles = [];
  deciles.push(`80% data tengah berada antara D1 ${pct(s.d1)} dan D9 ${pct(s.d9)} (selisih ${fmt(s.d9 - s.d1)} poin).`);
  const tailLow = s.d5 - s.d1;
  const tailUp = s.d9 - s.d5;
  deciles.push(`Jarak median (D5) ke D1 ${fmt(tailLow)} poin, ke D9 ${fmt(tailUp)} poin: ${Math.abs(tailUp - tailLow) <= 0.1 * (s.d9 - s.d1) ? 'ekor bawah dan atas seimbang.' : (tailUp > tailLow ? 'ekor atas lebih panjang daripada ekor bawah.' : 'ekor bawah lebih panjang daripada ekor atas.')}`);
  deciles.push(`10% data terendah bernilai ≤ ${fmt(s.d1)}% (${catOf(s.d1)}), 10% data tertinggi ≥ ${fmt(s.d9)}% (${catOf(s.d9)}).`);
  if (s.d9 > 85 && s.d1 < 60) {
    deciles.push('Kedua ujung keluar dari rentang normal: ada tekanan kapasitas sekaligus tempat tidur yang kurang terpakai.');
  } else if (s.d9 > 85) {
    deciles.push(`D9 melampaui 85%: setidaknya 10% data berada di kategori Tinggi (aktualnya ${fmt(shHigh)}%, ${nf(nHigh)} data), indikasi tekanan kapasitas yang sering terjadi.`);
  } else if (s.d1 < 60) {
    deciles.push(`D1 di bawah 60%: setidaknya 10% data berkategori Rendah (aktualnya ${fmt(shLow)}%), indikasi tempat tidur kurang termanfaatkan.`);
  } else {
    deciles.push('D1 dan D9 sama-sama berada dalam rentang normal 60%–85%, jadi sebagian besar data aman dari kedua ekstrem.');
  }

  // ---------- 5. Persentil ----------
  const percentiles = [];
  const rank85 = share(v => v <= 85);
  percentiles.push(`Batas 85% berada di sekitar persentil ke-${fmt(rank85, 1)}: ${fmt(100 - rank85)}% data berada di atasnya.`);
  if (nLow > 0) {
    percentiles.push(`Batas 60% berada di sekitar persentil ke-${fmt(share(v => v < 60), 1)}: ${fmt(shLow)}% data di bawahnya.`);
  } else {
    percentiles.push(`Tidak ada data di bawah 60% (minimum ${fmt(s.min)}%), sehingga ujung bawah aman.`);
  }
  percentiles.push(s.p95 > 85
    ? `P95 ${pct(s.p95)} melewati batas 85% sebesar ${fmt(s.p95 - 85)} poin: pada 5% data tertinggi okupansi sudah masuk kategori Tinggi.`
    : `P95 ${pct(s.p95)} masih ${fmt(85 - s.p95)} poin di bawah 85%: bahkan 5% data tertinggi belum masuk kategori Tinggi.`);
  const fenceUp = s.q3 + 1.5 * (s.q3 - s.q1);
  const maxVerdict = s.max > fenceUp
    ? `maksimum termasuk pencilan (di atas batas atas ${fmt(fenceUp)}%), jadi nilai puncak benar-benar menyimpang dari pola umum.`
    : `maksimum masih dalam batas wajar (tidak melewati batas pencilan ${fmt(fenceUp)}%).`;
  percentiles.push(n >= 100
    ? `P90 ${pct(s.p90)} naik ${fmt(s.p99 - s.p90)} poin ke P99 ${pct(s.p99)}, lalu ${fmt(s.max - s.p99)} poin lagi ke maksimum ${pct(s.max)}; ${maxVerdict}`
    : `Maksimum ${pct(s.max)} berjarak ${fmt(s.max - s.p90)} poin dari P90 (${fmt(s.p90)}%); ${maxVerdict}`);
  percentiles.push(`10% data terendah ≤ P10 ${pct(s.p10)}${s.p10 < 60 ? ', sudah di bawah batas 60%' : `, masih ${fmt(s.p10 - 60)} poin di atas batas 60%`}.`);

  // ---------- 6. Bentuk distribusi ----------
  const shape = [];
  if (isNaN(s.skew) || isNaN(s.kurt)) {
    shape.push('Bentuk distribusi belum dapat dihitung: data minimal 4 titik dan harus bervariasi.');
  } else {
    const a = Math.abs(s.skew);
    const strength = a < 0.1 ? 'hampir nol' : a < 0.5 ? 'ringan' : a < 1 ? 'sedang' : 'kuat';
    const sk = interpretSkewness(s.skew);
    if (a < 0.1) {
      shape.push(`Skewness ${fmt(s.skew, 3)} ${strength}: distribusi simetris, mean, median, dan modus berdekatan.`);
    } else if (s.skew > 0) {
      shape.push(`Skewness ${fmt(s.skew, 3)} (positif, ${strength}): ekor menjulur ke kanan, lebih banyak data pada okupansi rendah–sedang dan sebagian kecil sangat tinggi${a < 0.5 ? '; kemiringan masih dalam batas simetris.' : '; median lebih tepat sebagai wakil data.'}`);
    } else {
      shape.push(`Skewness ${fmt(s.skew, 3)} (negatif, ${strength}): ekor menjulur ke kiri, lebih banyak data pada okupansi tinggi dan sebagian kecil sangat rendah${a < 0.5 ? '; kemiringan masih dalam batas simetris.' : '; median lebih tepat sebagai wakil data.'}`);
    }
    const ku = interpretKurtosis(s.kurt);
    const dk = s.kurt - 3;
    if (ku === 'Mesokurtik') {
      shape.push(`Kurtosis ${fmt(s.kurt, 3)} hanya ${fmt(Math.abs(dk), 3)} dari acuan 3: keruncingan setara distribusi normal (mesokurtik).`);
    } else if (dk > 0) {
      shape.push(`Kurtosis ${fmt(s.kurt, 3)} (${fmt(dk, 3)} di atas 3, leptokurtik): data menumpuk di sekitar nilai tengah dengan ekor lebih tebal, jadi nilai ekstrem lebih mungkin muncul daripada pada distribusi normal.`);
    } else {
      shape.push(`Kurtosis ${fmt(s.kurt, 3)} (${fmt(-dk, 3)} di bawah 3, platikurtik): puncak lebih landai dari distribusi normal, data tersebar lebih merata dan kurang menumpuk di tengah.`);
    }
    if (sk === 'Simetris' && ku === 'Mesokurtik') {
      shape.push('Karena simetris dan mesokurtik, ringkasan mean ± standar deviasi layak dipakai. Untuk analisis inferensial yang mengandaikan normalitas, tetap verifikasi dengan uji normalitas formal (misalnya Kolmogorov–Smirnov atau Shapiro–Wilk).');
    } else if (sk !== 'Simetris') {
      shape.push('Karena distribusi miring, laporkan median beserta kuartil (Q1–Q3) sebagai ringkasan utama, bukan mean saja.');
    } else {
      shape.push('Distribusi simetris namun keruncingannya tidak normal, jadi waspadai nilai ekstrem dan hindari mengandalkan aturan mean ± SD semata.');
    }
  }

  return { central, dispersion, quartiles, deciles, percentiles, shape };
}

// ==========================================================================
// PANDUAN FUNGSI, RUMUS, DAN PERHITUNGAN
// Tiap kotak statistik mendapat: jawaban singkat, fungsi, rumus, dan substitusi angka data aktual.
// ==========================================================================
function buildStatGuide(s, fmt) {
  const n = s.n;
  const u = s.unit || '';
  const nf = (v) => v.toLocaleString('id-ID');
  const empty = { answer: 'Belum ada data untuk dianalisis.', fungsi: '', rumus: [], hitung: [] };
  if (n === 0) {
    return { central: empty, dispersion: empty, quartiles: empty, deciles: empty, percentiles: empty, shape: empty };
  }

  const vals = s.vals;
  const sorted = [...vals].sort((a, b) => a - b);
  const sd = s.sdSample;
  const sum = vals.reduce((a, b) => a + b, 0);

  // Uraian letak data i(n+1)/k beserta interpolasinya
  const posLine = (name, i, k) => {
    const pos = (i / k) * (n + 1);
    const head = `Letak ${name} = ${i}(${nf(n)} + 1) / ${k} = ${fmt(pos, 2)}`;
    if (pos <= 1) return `${head} → ${name} = data terkecil = ${fmt(sorted[0])}`;
    if (pos >= n) return `${head} → ${name} = data terbesar = ${fmt(sorted[n - 1])}`;
    const lo = Math.floor(pos);
    const frac = pos - lo;
    const xl = sorted[lo - 1];
    const xu = sorted[lo];
    const res = xl + frac * (xu - xl);
    if (frac === 0) return `${head} → ${name} = data ke-${nf(lo)} = ${fmt(res)}`;
    if (xl === xu) return `${head} → di antara data ke-${nf(lo)} dan ke-${nf(lo + 1)} yang sama-sama bernilai ${fmt(xl)}, sehingga ${name} = ${fmt(xl)}`;
    return `${head} → di antara data ke-${nf(lo)} (${fmt(xl)}) dan ke-${nf(lo + 1)} (${fmt(xu)}); ${name} = ${fmt(xl)} + ${fmt(frac, 2)} × (${fmt(xu)} − ${fmt(xl)}) = ${fmt(res)}`;
  };

  // ---------- 1. Pemusatan ----------
  let medianCalc;
  if (n % 2 === 1) {
    const k = (n + 1) / 2;
    medianCalc = `Median: n ganjil → data ke-(n+1)/2 = data ke-${nf(k)} = ${fmt(s.median)}`;
  } else {
    const k = n / 2;
    medianCalc = `Median: n genap → (data ke-${nf(k)} + data ke-${nf(k + 1)}) / 2 = (${fmt(sorted[k - 1])} + ${fmt(sorted[k])}) / 2 = ${fmt(s.median)}`;
  }
  const central = {
    answer: `Pusat data berada di sekitar ${fmt(s.mean)}${u} (mean), ${fmt(s.median)}${u} (median), dan ${fmt(s.mode)}${u} (modus); `
      + (Math.abs(s.mean - s.median) <= 0.1 * sd
        ? 'ketiganya berdekatan sehingga data simetris dan mean cukup mewakili.'
        : s.mean > s.median
          ? 'mean di atas median sehingga data condong ke nilai tinggi.'
          : 'mean di bawah median sehingga data condong ke nilai rendah.'),
    fungsi: 'Pengukuran pemusatan data menunjukkan nilai tengah tempat sebagian besar data berkumpul. Mean adalah rata-rata hitung, median adalah nilai tengah data terurut (tidak terpengaruh nilai ekstrem), dan modus adalah nilai yang paling sering muncul. Ketiganya dipakai bersamaan karena satu nilai tunggal belum tentu mewakili seluruh data.',
    rumus: [
      'Mean: x̄ = Σxᵢ / n  (populasi: μ = Σxᵢ / N)',
      'Median: n ganjil → data ke-(n+1)/2; n genap → rata-rata data ke-n/2 dan ke-(n/2+1), setelah data diurutkan',
      'Modus: nilai dengan frekuensi kemunculan tertinggi'
    ],
    hitung: [
      `Mean: Σx = ${fmt(sum)}; x̄ = ${fmt(sum)} / ${nf(n)} = ${fmt(s.mean)}`,
      medianCalc,
      `Modus: ${fmt(s.mode)} muncul ${nf(s.modeCount)} kali`
    ]
  };

  // ---------- 2. Persebaran ----------
  const ss = s.varPop * n; // Σ(x − x̄)²
  const cv = s.mean !== 0 ? (sd / Math.abs(s.mean)) * 100 : NaN;
  const cvLabel = cv >= 25 ? 'tinggi' : cv >= 10 ? 'sedang' : 'rendah';
  const dispersion = {
    answer: `Data menyebar dengan standar deviasi ${fmt(sd)} poin (CV ${fmt(cv)}%, fluktuasi ${cvLabel}) dan rentang ${fmt(s.min)}–${fmt(s.max)}${u} (range ${fmt(s.range)} poin).`,
    fungsi: 'Pengukuran persebaran menunjukkan seberapa jauh data tersebar dari nilai pusatnya. Semakin besar range, varians, dan standar deviasi, semakin bervariasi (tidak stabil) datanya. Koefisien variasi membandingkan simpangan dengan rata-rata sehingga bebas dari satuan.',
    rumus: [
      'Range = x_maks − x_min',
      'Varians populasi: σ² = Σ(xᵢ − μ)² / N',
      'Varians sampel: s² = Σ(xᵢ − x̄)² / (n − 1)',
      'Standar deviasi: s = √varians',
      'Koefisien variasi: CV = s / x̄ × 100%'
    ],
    hitung: [
      `Range = ${fmt(s.max)} − ${fmt(s.min)} = ${fmt(s.range)}`,
      `Σ(xᵢ − x̄)² = ${fmt(ss)}`,
      `σ² = ${fmt(ss)} / ${nf(n)} = ${fmt(s.varPop)};  σ = √${fmt(s.varPop)} = ${fmt(s.sdPop)}`,
      `s² = ${fmt(ss)} / ${nf(n - 1)} = ${fmt(s.varSample)};  s = √${fmt(s.varSample)} = ${fmt(sd)}`,
      `CV = ${fmt(sd)} / ${fmt(s.mean)} × 100% = ${fmt(cv)}%`
    ]
  };

  // ---------- 3. Kuartil ----------
  const iqr = s.q3 - s.q1;
  const lowerFence = s.q1 - 1.5 * iqr;
  const upperFence = s.q3 + 1.5 * iqr;
  const outliers = vals.filter(v => v < lowerFence || v > upperFence).length;
  const quartiles = {
    answer: `Separuh data berada di antara Q1 ${fmt(s.q1)}${u} dan Q3 ${fmt(s.q3)}${u} (IQR ${fmt(iqr)} poin), dengan median ${fmt(s.median)}${u}; terdapat ${nf(outliers)} pencilan.`,
    fungsi: 'Kuartil membagi data terurut menjadi empat bagian sama besar. Q1 membatasi 25% data terendah, Q2 adalah median, dan Q3 membatasi 25% data tertinggi. Jangkauan antarkuartil (IQR) menggambarkan sebaran 50% data tengah dan menjadi dasar mendeteksi pencilan.',
    rumus: [
      'Letak Qᵢ = data ke-[ i(n + 1) / 4 ],  i = 1, 2, 3',
      'Jika letak berupa pecahan: Qᵢ = xₖ + f × (xₖ₊₁ − xₖ), f = bagian pecahan letak',
      'IQR = Q3 − Q1',
      'Batas pencilan: Q1 − 1,5 × IQR dan Q3 + 1,5 × IQR'
    ],
    hitung: [
      posLine('Q1', 1, 4),
      posLine('Q3', 3, 4),
      `IQR = ${fmt(s.q3)} − ${fmt(s.q1)} = ${fmt(iqr)}`,
      `Batas pencilan: ${fmt(s.q1)} − 1,5 × ${fmt(iqr)} = ${fmt(lowerFence)} dan ${fmt(s.q3)} + 1,5 × ${fmt(iqr)} = ${fmt(upperFence)}`
    ]
  };

  // ---------- 4. Desil ----------
  const deciles = {
    answer: `80% data tengah berada di antara D1 ${fmt(s.d1)}${u} dan D9 ${fmt(s.d9)}${u}; 10% data tertinggi bernilai ≥ ${fmt(s.d9)}${u}, dan D5 sama dengan median.`,
    fungsi: 'Desil membagi data terurut menjadi sepuluh bagian sama besar sehingga lebih rinci daripada kuartil. D1 membatasi 10% data terendah, D9 membatasi 10% data tertinggi, dan D5 sama dengan median. Desil berguna untuk melihat sebaran pada kedua ujung data dan lebih tahan terhadap nilai ekstrem.',
    rumus: [
      'Letak Dᵢ = data ke-[ i(n + 1) / 10 ],  i = 1, 2, …, 9',
      'Jika letak berupa pecahan, lakukan interpolasi antara dua data terdekat'
    ],
    hitung: [
      posLine('D1', 1, 10),
      posLine('D9', 9, 10)
    ]
  };

  // ---------- 5. Persentil ----------
  const percentiles = {
    answer: `90% data ≤ P90 ${fmt(s.p90)}${u}, 95% data ≤ P95 ${fmt(s.p95)}${u}, dan 99% data ≤ P99 ${fmt(s.p99)}${u}; hanya 5% data yang melebihi P95.`,
    fungsi: 'Persentil membagi data terurut menjadi seratus bagian sama besar dan menunjukkan posisi relatif suatu nilai. P25 = Q1, P50 = median, dan P75 = Q3. Persentil tinggi (P90, P95, P99) dipakai untuk memeriksa ekor atas data, yaitu kondisi paling padat atau ekstrem.',
    rumus: [
      'Letak Pᵢ = data ke-[ i(n + 1) / 100 ],  i = 1, 2, …, 99',
      'Jika letak berupa pecahan, lakukan interpolasi antara dua data terdekat'
    ],
    hitung: [
      posLine('P90', 90, 100),
      posLine('P95', 95, 100)
    ]
  };

  // ---------- 6. Bentuk distribusi ----------
  const mean = s.mean;
  const m2 = vals.reduce((a, v) => a + Math.pow(v - mean, 2), 0) / n;
  const m3 = vals.reduce((a, v) => a + Math.pow(v - mean, 3), 0) / n;
  const m4 = vals.reduce((a, v) => a + Math.pow(v - mean, 4), 0) / n;
  const shapeOk = !isNaN(s.skew) && !isNaN(s.kurt);
  const shape = {
    answer: shapeOk
      ? `Skewness ${fmt(s.skew, 3)} (${interpretSkewness(s.skew).toLowerCase()}) dan kurtosis ${fmt(s.kurt, 3)} (${interpretKurtosis(s.kurt).toLowerCase()}).`
      : 'Bentuk distribusi belum dapat dihitung (data minimal 4 titik dan harus bervariasi).',
    fungsi: 'Skewness mengukur kemiringan (asimetri) distribusi, sedangkan kurtosis mengukur keruncingan puncak dibanding distribusi normal. Keduanya menunjukkan apakah mean layak dipakai sebagai wakil data dan apakah nilai ekstrem lebih sering muncul.',
    rumus: [
      'Skewness: g₁ = [ Σ(xᵢ − x̄)³ / n ] / [ Σ(xᵢ − x̄)² / n ]^(3/2)',
      'Kurtosis: g₂ = [ Σ(xᵢ − x̄)⁴ / n ] / [ Σ(xᵢ − x̄)² / n ]²',
      'g₁ ≈ 0 simetris; g₁ &gt; 0 miring positif (ekor kanan, mean &gt; median); g₁ &lt; 0 miring negatif (ekor kiri, mean &lt; median)',
      'g₂ = 3 mesokurtik (normal); g₂ &gt; 3 leptokurtik (runcing); g₂ &lt; 3 platikurtik (landai)',
      'Catatan: acuan kurtosis 3 mengikuti buku; SPSS memakai excess kurtosis (g₂ − 3) dengan acuan 0. Toleransi ±0,5 untuk label simetris/mesokurtik adalah pilihan aplikasi.'
    ],
    hitung: shapeOk ? [
      `m₂ = Σ(x − x̄)² / n = ${fmt(m2, 4)};  m₃ = ${fmt(m3, 4)};  m₄ = ${fmt(m4, 4)}`,
      `g₁ = ${fmt(m3, 4)} / (${fmt(m2, 4)})^(3/2) = ${fmt(s.skew, 3)} → ${interpretSkewness(s.skew)}`,
      `g₂ = ${fmt(m4, 4)} / (${fmt(m2, 4)})² = ${fmt(s.kurt, 3)} → ${interpretKurtosis(s.kurt)}`
    ] : []
  };

  return { central, dispersion, quartiles, deciles, percentiles, shape };
}

// ==========================================================================
// PENJELASAN LANJUTAN: pertanyaan umum + jawaban dari angka data aktual
// ==========================================================================
function buildStatQA(s, fmt) {
  const n = s.n;
  const u = s.unit || '';
  const nf = (v) => v.toLocaleString('id-ID');
  if (n === 0) {
    const e = [];
    return { central: e, dispersion: e, quartiles: e, deciles: e, percentiles: e, shape: e };
  }
  const vals = s.vals;
  const sd = s.sdSample;
  const cv = s.mean !== 0 ? (sd / Math.abs(s.mean)) * 100 : NaN;
  const iqr = s.q3 - s.q1;
  const lower = s.q1 - 1.5 * iqr;
  const upper = s.q3 + 1.5 * iqr;
  const outliers = vals.filter(v => v < lower || v > upper).length;
  const cnt = (fn) => vals.filter(fn).length;
  const pc = (c) => fmt((c / n) * 100);
  const nLow = cnt(v => v < 60), nHigh = cnt(v => v > 85);
  const nNormal = n - nLow - nHigh;
  const within1 = cnt(v => Math.abs(v - s.mean) <= sd);
  const within2 = cnt(v => Math.abs(v - s.mean) <= 2 * sd);
  const symmetric = Math.abs(s.mean - s.median) <= 0.1 * sd;
  const shapeOk = !isNaN(s.skew) && !isNaN(s.kurt);
  const sk = shapeOk ? interpretSkewness(s.skew) : '-';
  const ku = shapeOk ? interpretKurtosis(s.kurt) : '-';

  const central = [
    { q: 'Mengapa harus melihat mean, median, dan modus sekaligus?',
      a: `Satu ukuran belum tentu mewakili seluruh data. Di sini mean ${fmt(s.mean)}${u}, median ${fmt(s.median)}${u}, dan modus ${fmt(s.mode)}${u}; ` +
         (symmetric ? 'ketiganya berdekatan, sehingga data simetris dan mean cukup mewakili.' : 'ketiganya berbeda cukup jauh, sehingga mean saja bisa menyesatkan.') },
    { q: 'Mean atau median yang lebih tepat dipakai pada data ini?',
      a: symmetric
        ? `Keduanya hampir sama (selisih ${fmt(Math.abs(s.mean - s.median), 3)} poin), jadi mean boleh dipakai karena memakai seluruh data. Median tetap aman karena tidak terpengaruh pencilan (${nf(outliers)} pencilan pada data ini).`
        : `Median lebih tepat karena mean ${s.mean > s.median ? 'tertarik ke atas' : 'tertarik ke bawah'} oleh nilai ekstrem (selisih ${fmt(Math.abs(s.mean - s.median))} poin).` },
    { q: 'Apa arti rata-rata okupansi ini dibanding standar BOR?',
      a: `Rata-rata ${fmt(s.mean)}% ${s.mean < 60 ? 'di bawah 60% (kategori Rendah, tempat tidur kurang termanfaatkan)' : s.mean > 85 ? 'di atas 85% (kategori Tinggi, kapasitas tertekan)' : 'berada di rentang normal 60%–85%'}. ` +
         `Namun komposisi datanya: Rendah ${pc(nLow)}%, Normal ${pc(nNormal)}%, Tinggi ${pc(nHigh)}%, jadi rata-rata saja belum menggambarkan seberapa sering okupansi melewati 85%.` },
    { q: 'Mengapa modus kurang bermanfaat di sini?',
      a: s.modeCount <= 1
        ? `Modus (${fmt(s.mode)}) hanya muncul 1 kali; pada data desimal hampir tidak ada nilai yang berulang, jadi modus tidak informatif.`
        : `Modus ${fmt(s.mode)} muncul ${nf(s.modeCount)} kali dari ${nf(n)} data (${pc(s.modeCount)}%). Pada data desimal yang berulang hanya sedikit, modus kurang stabil sehingga dijadikan pelengkap, bukan ukuran utama.` }
  ];

  const dispersion = [
    { q: 'Apa arti standar deviasi dan bagaimana membacanya?',
      a: `Rata-rata data menyimpang ${fmt(sd)} poin dari mean. Sebanyak ${pc(within1)}% data ada dalam mean ± 1 SD (${fmt(s.mean - sd)}–${fmt(s.mean + sd)}) dan ${pc(within2)}% dalam mean ± 2 SD; pada distribusi normal nilai acuannya sekitar 68% dan 95%.` },
    { q: 'Mengapa varians sampel memakai n−1, sedangkan varians populasi memakai n?',
      a: `Pada sampel, mean dihitung dari data itu sendiri sehingga simpangan cenderung terlalu kecil; pembagi n−1 (koreksi Bessel) memperbaikinya. Bila data dianggap seluruh populasi, pakai n. Dengan n = ${nf(n)} selisihnya kecil: s = ${fmt(s.sdSample, 4)} dan σ = ${fmt(s.sdPop, 4)}.` },
    { q: 'Apakah data ini stabil atau berfluktuasi?',
      a: `Koefisien variasi ${fmt(cv)}% ${cv < 10 ? '(< 10%): fluktuasi rendah, okupansi relatif stabil.' : cv < 25 ? '(10%–25%): fluktuasi sedang.' : '(≥ 25%): fluktuasi tinggi, okupansi sangat tidak stabil.'}` },
    { q: 'Mengapa range saja tidak cukup?',
      a: `Range (${fmt(s.range)} poin) hanya memakai dua data, nilai minimum ${fmt(s.min)} dan maksimum ${fmt(s.max)}, sehingga sangat dipengaruhi pencilan. Varians dan standar deviasi memakai seluruh data.` }
  ];

  const quartiles = [
    { q: 'Apa beda kuartil dengan median?',
      a: `Median (Q2 = ${fmt(s.median)}) membagi data jadi dua bagian sama besar; kuartil membagi jadi empat. Q1 = ${fmt(s.q1)} berarti 25% data ≤ nilai itu, Q3 = ${fmt(s.q3)} berarti 75% data ≤ nilai itu.` },
    { q: 'Bagaimana mendeteksi pencilan dengan kuartil?',
      a: `Data di luar Q1 − 1,5×IQR dan Q3 + 1,5×IQR dianggap pencilan. Di sini batasnya ${fmt(lower)}–${fmt(upper)}${u}, dan ada ${nf(outliers)} pencilan (${pc(outliers)}% data).` },
    { q: 'Apa arti jangkauan antarkuartil (IQR)?',
      a: `IQR = Q3 − Q1 = ${fmt(iqr)} poin, yaitu lebar sebaran 50% data tengah. IQR tahan terhadap pencilan sehingga lebih andal daripada range.` },
    { q: 'Mengapa Q3 penting untuk batas 85%?',
      a: `Q3 = ${fmt(s.q3)}% ${s.q3 > 85 ? 'sudah melewati 85%, artinya lebih dari 25% data berkategori Tinggi.' : `masih di bawah 85% (selisih ${fmt(85 - s.q3)} poin), jadi kurang dari 25% data berkategori Tinggi; faktanya ${pc(nHigh)}% data > 85%.`}` }
  ];

  const deciles = [
    { q: 'Apa bedanya desil dengan kuartil?',
      a: `Kuartil membagi data menjadi 4 bagian, desil menjadi 10 bagian sehingga lebih rinci di ujung data. D1 = ${fmt(s.d1)}${u} (10% terendah) dan D9 = ${fmt(s.d9)}${u} (10% tertinggi); D5 sama dengan median.` },
    { q: 'Apa kesimpulan dari D1 dan D9?',
      a: s.d9 > 85
        ? `D9 = ${fmt(s.d9)}% > 85%, jadi sedikitnya 10% data sudah berkategori Tinggi (indikasi tekanan kapasitas).`
        : s.d1 < 60
          ? `D1 = ${fmt(s.d1)}% < 60%, jadi sedikitnya 10% data berkategori Rendah (kapasitas kurang termanfaatkan).`
          : `D1 = ${fmt(s.d1)}% dan D9 = ${fmt(s.d9)}% keduanya dalam rentang normal 60%–85%.` },
    { q: 'Mengapa desil berguna pada data yang punya nilai ekstrem?',
      a: `Desil menunjuk posisi data, bukan menghitung rata-rata, sehingga tidak terpengaruh nilai ekstrem. Contoh: maksimum ${fmt(s.max)}${u} jauh dari D9 ${fmt(s.d9)}${u}, namun D9 tidak ikut tertarik.` }
  ];

  const percentiles = [
    { q: 'Bagaimana membaca persentil?',
      a: `P95 = ${fmt(s.p95)}${u} berarti 95% data bernilai ≤ ${fmt(s.p95)} dan hanya 5% yang lebih tinggi. P90 = ${fmt(s.p90)}${u} dan P99 = ${fmt(s.p99)}${u}. P25, P50, P75 sama dengan Q1, median, Q3.` },
    { q: 'Apa gunanya P95 pada data okupansi?',
      a: `Untuk melihat kondisi paling padat. P95 = ${fmt(s.p95)}% ${s.p95 > 85 ? 'sudah melewati 85%: pada 5% kejadian terpadat, okupansi masuk kategori Tinggi.' : 'masih ≤ 85%: bahkan kondisi terpadat tetap di rentang normal.'}` },
    { q: 'Mengapa P99 dan maksimum berbeda?',
      a: `P99 = ${fmt(s.p99)}${u} sedangkan maksimum ${fmt(s.max)}${u}. Persentil mengabaikan 1% data teratas, sehingga lebih tahan terhadap satu nilai ekstrem.` }
  ];

  const shape = [
    { q: 'Apakah data ini berdistribusi normal?',
      a: shapeOk
        ? `Indikasinya ${sk === 'Simetris' && ku === 'Mesokurtik' ? 'mendekati normal' : 'tidak sepenuhnya normal'}: skewness ${fmt(s.skew, 3)} (${sk.toLowerCase()}) dan kurtosis ${fmt(s.kurt, 3)} (${ku.toLowerCase()}, acuan 3). Kesimpulan resmi tetap butuh uji normalitas (Kolmogorov–Smirnov atau Shapiro–Wilk).`
        : 'Belum dapat dinilai karena data kurang dari 4 titik atau tidak bervariasi.' },
    { q: 'Apa arti skewness dan bagaimana kaitannya dengan mean dan median?',
      a: shapeOk
        ? `Skewness mengukur kemiringan. ${s.skew > 0.5 ? 'Positif: ekor di kanan, mean > median.' : s.skew < -0.5 ? 'Negatif: ekor di kiri, mean < median.' : 'Mendekati nol: simetris, mean ≈ median ≈ modus.'} Pada data ini mean ${fmt(s.mean)} dan median ${fmt(s.median)}.`
        : 'Belum dapat dihitung.' },
    { q: 'Apa arti kurtosis dan mengapa acuannya 3?',
      a: shapeOk
        ? `Kurtosis mengukur keruncingan dibanding distribusi normal yang bernilai 3. Nilai ${fmt(s.kurt, 3)} ${ku === 'Mesokurtik' ? 'setara normal (mesokurtik)' : s.kurt > 3 ? 'lebih runcing dengan ekor tebal (leptokurtik)' : 'lebih landai (platikurtik)'}. Perangkat lunak seperti SPSS melaporkan excess kurtosis = ${fmt(s.kurt - 3, 3)} (acuan 0).`
        : 'Belum dapat dihitung.' },
    { q: 'Apa implikasinya bagi analisis lanjutan?',
      a: shapeOk && sk === 'Simetris' && ku === 'Mesokurtik'
        ? 'Distribusi mendekati normal sehingga uji parametrik umumnya layak dipakai, setelah uji normalitas formal.'
        : 'Distribusi menyimpang dari normal; pertimbangkan median, transformasi data, atau uji nonparametrik.' }
  ];

  return { central, dispersion, quartiles, deciles, percentiles, shape };
}

// Render Tab Perhitungan Statistik
function renderStatisticsTab() {
  const statsGrid = document.getElementById('statsGrid');

  const formatIndo = (num, decimals = 2) => {
    if (num === undefined || num === null || isNaN(num)) return '-';
    return num.toLocaleString('id-ID', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  };

  const row = (name, value) =>
    `<div class="stat-row"><span class="stat-name">${name}</span><span class="stat-value">${value}</span></div>`;

  const box = (title, rows, reasoning = [], guide = null, qa = []) => `
      <div class="stat-box">
        <h3 class="stat-box-title">${title}</h3>
        <div class="stat-list">${rows.join('')}</div>
        ${guide ? `
        <details class="stat-guide" open>
          <summary>Fungsi &amp; Rumus</summary>
          <p class="stat-guide-answer"><strong>Jawaban singkat:</strong> ${guide.answer}</p>
          ${guide.fungsi ? `<p class="stat-guide-fungsi"><strong>Fungsi:</strong> ${guide.fungsi}</p>` : ''}
          ${guide.rumus.length ? `<span class="stat-guide-sub">Rumus</span>
          <div class="stat-formula">${guide.rumus.map(t => `<div>${t}</div>`).join('')}</div>` : ''}
          ${guide.hitung.length ? `<span class="stat-guide-sub">Perhitungan pada data ini</span>
          <div class="stat-formula">${guide.hitung.map(t => `<div>${t}</div>`).join('')}</div>` : ''}
        </details>` : ''}
        ${qa.length ? `
        <details class="stat-qa">
          <summary>Penjelasan Lanjutan</summary>
          <ol>${qa.map(x => `<li><span class="stat-qa-q">${x.q}</span><span class="stat-qa-a">${x.a}</span></li>`).join('')}</ol>
        </details>` : ''}
        ${reasoning.length ? `
        <div class="stat-reasoning">
          <span class="stat-reasoning-title">Penalaran</span>
          <ul>${reasoning.map(t => `<li>${t}</li>`).join('')}</ul>
        </div>` : ''}
      </div>`;

  const extractAndCompute = (label, key, unit = '') => {
    const vals = state.rawData.map(d => d[key]);
    const n = vals.length;
    const mean = calcMean(vals);
    const median = calcMedian(vals);
    const mode = calcMode(vals);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const range = calcRange(vals);
    const varSample = calcVariance(vals, mean);          // pembagi n-1
    const varPop = calcPopulationVariance(vals, mean);   // pembagi n (rumus buku)
    const sdSample = calcStdDev(varSample);
    const sdPop = calcStdDev(varPop);
    const skew = calcSkewness(vals, mean);
    const qSkew = calcQuartileSkewness(vals);
    const kurt = calcKurtosis(vals, mean);
    const f = (v) => `${formatIndo(v, 2)}${unit}`;

    const modeCount = vals.filter(v => Math.abs(v - mode) < 1e-6).length;
    const R = buildStatReasoning({
      n, vals, mean, median, mode, modeCount,
      min: minVal, max: maxVal, range,
      sdSample, skew, qSkew, kurt,
      q1: calcQuartile(vals, 1), q3: calcQuartile(vals, 3),
      d1: calcDecile(vals, 1), d5: calcDecile(vals, 5), d9: calcDecile(vals, 9),
      p10: calcPercentile(vals, 10), p90: calcPercentile(vals, 90),
      p95: calcPercentile(vals, 95), p99: calcPercentile(vals, 99)
    }, formatIndo);

    const G = buildStatGuide({
      n, vals, unit, mean, median, mode, modeCount,
      min: minVal, max: maxVal, range,
      varSample, varPop, sdSample, sdPop, skew, kurt,
      q1: calcQuartile(vals, 1), q3: calcQuartile(vals, 3),
      d1: calcDecile(vals, 1), d9: calcDecile(vals, 9),
      p90: calcPercentile(vals, 90), p95: calcPercentile(vals, 95), p99: calcPercentile(vals, 99)
    }, formatIndo);

    const QA = buildStatQA({
      n, vals, unit, mean, median, mode, modeCount,
      min: minVal, max: maxVal, range,
      sdSample, sdPop, skew, kurt,
      q1: calcQuartile(vals, 1), q3: calcQuartile(vals, 3),
      d1: calcDecile(vals, 1), d9: calcDecile(vals, 9),
      p90: calcPercentile(vals, 90), p95: calcPercentile(vals, 95), p99: calcPercentile(vals, 99)
    }, formatIndo);

    // 1. Pengukuran Pemusatan Data
    const central = box(`${label} — Pemusatan Data`, [
      row('Jumlah Data (n)', formatIndo(n, 0)),
      row('Mean (Rata-rata)', f(mean)),
      row('Median (Nilai Tengah)', f(median)),
      row('Modus', f(mode))
    ], R.central, G.central, QA.central);

    // 2. Pengukuran Persebaran Data
    const dispersion = box(`${label} — Persebaran Data`, [
      row('Nilai Minimum', f(minVal)),
      row('Nilai Maksimum', f(maxVal)),
      row('Range (Jangkauan)', f(range)),
      row('Varians Sampel (÷ n−1)', formatIndo(varSample, 2)),
      row('Varians Populasi (÷ n)', formatIndo(varPop, 2)),
      row('Standar Deviasi Sampel', f(sdSample)),
      row('Standar Deviasi Populasi', f(sdPop))
    ], R.dispersion, G.dispersion, QA.dispersion);

    // 3. Kuartil
    const quartiles = box(`${label} — Kuartil`, [1, 2, 3].map(i =>
      row(`Q${i}${i === 2 ? ' (Median)' : ''}`, f(calcQuartile(vals, i)))
    ).concat([
      row('Jangkauan Antarkuartil (Q3 − Q1)', f(calcQuartile(vals, 3) - calcQuartile(vals, 1)))
    ]), R.quartiles, G.quartiles, QA.quartiles);

    // 4. Desil
    const deciles = box(`${label} — Desil`, [1, 2, 3, 4, 5, 6, 7, 8, 9].map(i =>
      row(`D${i}${i === 5 ? ' (Median)' : ''}`, f(calcDecile(vals, i)))
    ), R.deciles, G.deciles, QA.deciles);

    // 5. Persentil
    const percentiles = box(`${label} — Persentil`, [10, 25, 50, 75, 90, 95, 99].map(i =>
      row(`P${i}`, f(calcPercentile(vals, i)))
    ), R.percentiles, G.percentiles, QA.percentiles);

    // 6. Bentuk Distribusi (Skewness & Kurtosis)
    const shape = box(`${label} — Bentuk Distribusi`, [
      row('Skewness (Kemiringan)', formatIndo(skew, 3)),
      row('Interpretasi Skewness', interpretSkewness(skew)),
      row('Kurtosis (Keruncingan)', formatIndo(kurt, 3)),
      row('Interpretasi Kurtosis', interpretKurtosis(kurt))
    ], R.shape, G.shape, QA.shape);

    return central + dispersion + quartiles + deciles + percentiles + shape;
  };

  let html = '';
  html += extractAndCompute('Okupansi (%)', 'Okupansi', '%');
  statsGrid.innerHTML = html;

  // Korelasi Pearson (Hanya dijalankan jika elemen matriks korelasi ada di DOM)
  const corrMatrixEl = document.getElementById('correlationMatrix');
  if (corrMatrixEl) {
    const dates = state.rawData;
    const occVals = dates.map(d => d.Okupansi);
    const inVals = dates.map(d => d.Pasien_Masuk);
    const outVals = dates.map(d => d.Pasien_Keluar);

    const corrInOut = calcPearsonCorrelation(inVals, outVals);
    const corrInOcc = calcPearsonCorrelation(inVals, occVals);
    const corrOutOcc = calcPearsonCorrelation(outVals, occVals);

    const getCorrBadge = (r) => {
      const abs = Math.abs(r);
      let desc = 'Sangat Lemah';
      let color = 'var(--text-muted)';
      let bg = 'var(--bg-tertiary)';

      if (abs >= 0.7) {
        desc = 'Kuat';
        color = r > 0 ? 'var(--success)' : 'var(--danger)';
        bg = r > 0 ? 'var(--success-glow)' : 'var(--danger-glow)';
      } else if (abs >= 0.4) {
        desc = 'Sedang';
        color = 'var(--warning)';
        bg = 'var(--warning-glow)';
      }
      return `<span class="matrix-value" style="color: ${color}; background-color: ${bg}">${r.toFixed(3)} (${desc})</span>`;
    };

    let matrixHtml = `
      <div class="matrix-row">
        <span class="matrix-label">Pasien Masuk vs Pasien Keluar</span>
        ${getCorrBadge(corrInOut)}
      </div>
      <div class="matrix-row">
        <span class="matrix-label">Pasien Masuk vs Okupansi</span>
        ${getCorrBadge(corrInOcc)}
      </div>
      <div class="matrix-row">
        <span class="matrix-label">Pasien Keluar vs Okupansi</span>
        ${getCorrBadge(corrOutOcc)}
      </div>
    `;

    const hasStaff = state.rawData.length > 0 && state.rawData[0].Staf !== undefined;
    const hasFlu = state.rawData.length > 0 && state.rawData[0].Kasus_Flu !== undefined;

    if (hasStaff) {
      const staffVals = dates.map(d => d.Staf);
      const corrStaffOcc = calcPearsonCorrelation(staffVals, occVals);
      matrixHtml += `
        <div class="matrix-row">
          <span class="matrix-label">Jumlah Staf vs Okupansi</span>
          ${getCorrBadge(corrStaffOcc)}
        </div>
      `;
    }
    if (hasFlu) {
      const fluVals = dates.map(d => d.Kasus_Flu);
      const corrFluOcc = calcPearsonCorrelation(fluVals, occVals);
      matrixHtml += `
        <div class="matrix-row">
          <span class="matrix-label">Kasus Flu vs Okupansi</span>
          ${getCorrBadge(corrFluOcc)}
        </div>
      `;
    }

    corrMatrixEl.innerHTML = matrixHtml;
  }
}

// Render Tab Daftar Kategori (daftar Rendah, Normal, Tinggi)
function renderOccupancyAnalysisTab() {
  const lowList = document.getElementById('analysisList-low');
  const normalList = document.getElementById('analysisList-normal');
  const highList = document.getElementById('analysisList-high');

  const lowDays = state.rawData.filter(d => d.Kategori === 'Rendah');
  const normalDays = state.rawData.filter(d => d.Kategori === 'Normal');
  const highDays = state.rawData.filter(d => d.Kategori === 'Tinggi');

  document.getElementById('countLow').textContent = `${lowDays.length} titik`;
  document.getElementById('countNormal').textContent = `${normalDays.length} titik`;
  document.getElementById('countHigh').textContent = `${highDays.length} titik`;

  const generateListHtml = (list) => {
    if (list.length === 0) {
      return '<p style="color:var(--text-muted); font-size:0.875rem; text-align:center; padding:1.5rem 0;">Tidak ada data kategori ini.</p>';
    }
    const hasBeds = list[0].Total_Tempat_Tidur !== undefined;
    return list.map(item => {
      const bedDetail = hasBeds ? ` (${item.Tempat_Tidur_Terisi}/${item.Total_Tempat_Tidur} TT)` : '';
      return `
        <div class="analysis-item">
          <span class="analysis-item-date">${item.Tanggal}</span>
          <span class="analysis-item-val">${item.Okupansi}%${bedDetail}</span>
        </div>
      `;
    }).join('');
  };

  lowList.innerHTML = generateListHtml(lowDays);
  normalList.innerHTML = generateListHtml(normalDays);
  highList.innerHTML = generateListHtml(highDays);
}

// ==========================================================================
// LOGIKA TABEL DATA (HEADER DINAMIS, PENCARIAN, PENGURUTAN, PAGINASI, EKSPOR)
// ==========================================================================
function initTableControls() {
  const searchInput = document.getElementById('tableSearch');
  const pageSizeSelect = document.getElementById('pageSizeSelect');
  const btnPrevPage = document.getElementById('btnPrevPage');
  const btnNextPage = document.getElementById('btnNextPage');

  searchInput.addEventListener('input', () => {
    state.currentPage = 1;
    applyTableFilterAndSearch();
  });

  pageSizeSelect.addEventListener('change', (e) => {
    state.pageSize = parseInt(e.target.value);
    state.currentPage = 1;
    renderTable();
  });

  btnPrevPage.addEventListener('click', () => {
    if (state.currentPage > 1) {
      state.currentPage--;
      renderTable();
    }
  });

  btnNextPage.addEventListener('click', () => {
    const totalPages = Math.ceil(state.tableData.length / state.pageSize);
    if (state.currentPage < totalPages) {
      state.currentPage++;
      renderTable();
    }
  });

  document.getElementById('exportCsvBtn').addEventListener('click', exportTableToCSV);
}

function renderTableHeader() {
  const headerEl = document.getElementById('tableHeader');
  if (!headerEl) return;

  const hasStaff = state.rawData.length > 0 && state.rawData[0].Staf !== undefined;
  const hasFlu = state.rawData.length > 0 && state.rawData[0].Kasus_Flu !== undefined;
  const hasBeds = state.rawData.length > 0 && state.rawData[0].Total_Tempat_Tidur !== undefined;

  let html = `<tr>`;
  html += `<th class="sortable" data-col="Tanggal">Tanggal / Waktu <span class="sort-icon">${state.sortBy === 'Tanggal' ? (state.sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span></th>`;
  html += `<th class="sortable" data-col="Pasien_Masuk">Masuk <span class="sort-icon">${state.sortBy === 'Pasien_Masuk' ? (state.sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span></th>`;
  html += `<th class="sortable" data-col="Pasien_Keluar">Keluar <span class="sort-icon">${state.sortBy === 'Pasien_Keluar' ? (state.sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span></th>`;

  if (hasBeds) {
    html += `<th class="sortable" data-col="Total_Tempat_Tidur">Total TT <span class="sort-icon">${state.sortBy === 'Total_Tempat_Tidur' ? (state.sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span></th>`;
    html += `<th class="sortable" data-col="Tempat_Tidur_Terisi">TT Terisi <span class="sort-icon">${state.sortBy === 'Tempat_Tidur_Terisi' ? (state.sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span></th>`;
  }
  if (hasStaff) {
    html += `<th class="sortable" data-col="Staf">Staf <span class="sort-icon">${state.sortBy === 'Staf' ? (state.sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span></th>`;
  }
  if (hasFlu) {
    html += `<th class="sortable" data-col="Kasus_Flu">Kasus Flu <span class="sort-icon">${state.sortBy === 'Kasus_Flu' ? (state.sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span></th>`;
  }

  html += `<th class="sortable" data-col="Okupansi">Okupansi % <span class="sort-icon">${state.sortBy === 'Okupansi' ? (state.sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span></th>`;
  html += `<th>Kategori</th>`;
  html += `</tr>`;

  headerEl.innerHTML = html;

  // Pasang fungsi pengurutan (sorter)
  const headers = headerEl.querySelectorAll('th.sortable');
  headers.forEach(header => {
    header.addEventListener('click', () => {
      const colName = header.getAttribute('data-col');
      if (state.sortBy === colName) {
        state.sortOrder = state.sortOrder === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortBy = colName;
        state.sortOrder = 'asc';
      }
      applyTableSorting();
      renderTableHeader();
      renderTable();
    });
  });
}

function applyTableFilterAndSearch() {
  const query = document.getElementById('tableSearch').value.toLowerCase().trim();

  if (!query) {
    state.filteredData = [...state.rawData];
  } else {
    const cleanNumQuery = query.replace(/%/g, '').replace(/,/g, '.').trim();

    state.filteredData = state.rawData.filter(row => {
      const occRaw = row.Okupansi.toString().toLowerCase();
      const occFixed = row.Okupansi.toFixed(2).toLowerCase();
      const occDisplayDot = `${occFixed}%`;
      const occDisplayComma = `${occFixed.replace('.', ',')}%`;

      const matchesOccupancy =
        (cleanNumQuery !== '' && (occRaw.includes(cleanNumQuery) || occFixed.includes(cleanNumQuery))) ||
        occDisplayDot.includes(query) ||
        occDisplayComma.includes(query);

      const matchesSearch =
        row.Tanggal.toLowerCase().includes(query) ||
        row.Pasien_Masuk.toString().includes(query) ||
        row.Pasien_Keluar.toString().includes(query) ||
        (row.Total_Tempat_Tidur !== undefined && row.Total_Tempat_Tidur.toString().includes(query)) ||
        (row.Tempat_Tidur_Terisi !== undefined && row.Tempat_Tidur_Terisi.toString().includes(query)) ||
        matchesOccupancy ||
        row.Kategori.toLowerCase().includes(query) ||
        (row.Staf !== undefined && row.Staf.toString().includes(query)) ||
        (row.Kasus_Flu !== undefined && row.Kasus_Flu.toString().includes(query));
      return matchesSearch;
    });
  }

  applyTableSorting();
  renderTable();
}

function applyTableSorting() {
  const col = state.sortBy;
  const isAsc = state.sortOrder === 'asc';

  state.tableData = [...state.filteredData].sort((a, b) => {
    let valA = a[col];
    let valB = b[col];

    if (valA === undefined) valA = 0;
    if (valB === undefined) valB = 0;

    if (col === 'Tanggal') {
      valA = parseDateTime(valA);
      valB = parseDateTime(valB);
    }

    if (valA < valB) return isAsc ? -1 : 1;
    if (valA > valB) return isAsc ? 1 : -1;
    return 0;
  });
}

function renderTable() {
  const tableBody = document.getElementById('tableBody');
  tableBody.innerHTML = '';

  const start = (state.currentPage - 1) * state.pageSize;
  const end = Math.min(start + state.pageSize, state.tableData.length);
  const pageItems = state.tableData.slice(start, end);

  const hasStaff = state.rawData.length > 0 && state.rawData[0].Staf !== undefined;
  const hasFlu = state.rawData.length > 0 && state.rawData[0].Kasus_Flu !== undefined;
  const hasBeds = state.rawData.length > 0 && state.rawData[0].Total_Tempat_Tidur !== undefined;

  if (pageItems.length === 0) {
    let colSpan = 5;
    if (hasBeds) colSpan += 2;
    if (hasStaff) colSpan++;
    if (hasFlu) colSpan++;

    tableBody.innerHTML = `<tr><td colspan="${colSpan}" style="text-align:center; padding:2rem; color:var(--text-muted)">Data tidak ditemukan.</td></tr>`;
    updatePaginationControls(0);
    return;
  }

  pageItems.forEach(row => {
    let pillClass = 'pill-normal';
    if (row.Kategori === 'Rendah') pillClass = 'pill-low';
    if (row.Kategori === 'Tinggi') pillClass = 'pill-high';

    const tr = document.createElement('tr');

    let html = `<td><strong>${row.Tanggal}</strong></td>`;
    html += `<td>${row.Pasien_Masuk}</td>`;
    html += `<td>${row.Pasien_Keluar}</td>`;

    if (hasBeds) {
      html += `<td>${row.Total_Tempat_Tidur}</td>`;
      html += `<td>${row.Tempat_Tidur_Terisi}</td>`;
    }
    if (hasStaff) {
      html += `<td>${row.Staf}</td>`;
    }
    if (hasFlu) {
      html += `<td>${row.Kasus_Flu}</td>`;
    }

    html += `<td><strong>${row.Okupansi.toFixed(2)}%</strong></td>`;
    html += `<td><span class="category-pill ${pillClass}">${row.Kategori}</span></td>`;

    tr.innerHTML = html;
    tableBody.appendChild(tr);
  });

  updatePaginationControls(state.tableData.length);
}

function updatePaginationControls(totalItems) {
  const totalPages = Math.ceil(totalItems / state.pageSize) || 1;
  const btnPrevPage = document.getElementById('btnPrevPage');
  const btnNextPage = document.getElementById('btnNextPage');
  const pageNumbers = document.getElementById('pageNumbers');
  const pageInfo = document.getElementById('pageInfo');

  btnPrevPage.disabled = state.currentPage === 1;
  btnNextPage.disabled = state.currentPage === totalPages;

  const start = (state.currentPage - 1) * state.pageSize + 1;
  const end = Math.min(state.currentPage * state.pageSize, totalItems);

  pageInfo.textContent = totalItems > 0 ? `Menampilkan ${start}-${end} dari ${totalItems} baris` : '0 baris';
  pageNumbers.innerHTML = '';

  const maxButtons = 5;
  let startBtn = Math.max(1, state.currentPage - Math.floor(maxButtons / 2));
  let endBtn = Math.min(totalPages, startBtn + maxButtons - 1);

  if (endBtn - startBtn + 1 < maxButtons) {
    startBtn = Math.max(1, endBtn - maxButtons + 1);
  }

  for (let i = startBtn; i <= endBtn; i++) {
    const btn = document.createElement('button');
    btn.className = `page-num ${i === state.currentPage ? 'active' : ''}`;
    btn.textContent = i;
    btn.addEventListener('click', () => {
      state.currentPage = i;
      renderTable();
    });
    pageNumbers.appendChild(btn);
  }
}

// Unduh tabel sebagai CSV
function exportTableToCSV() {
  if (state.filteredData.length === 0) {
    showToast('Tidak ada data untuk diexport!', 'error');
    return;
  }

  const hasStaff = state.rawData.length > 0 && state.rawData[0].Staf !== undefined;
  const hasFlu = state.rawData.length > 0 && state.rawData[0].Kasus_Flu !== undefined;
  const hasBeds = state.rawData.length > 0 && state.rawData[0].Total_Tempat_Tidur !== undefined;

  const headers = ['Tanggal', 'Pasien_Masuk', 'Pasien_Keluar'];
  if (hasBeds) {
    headers.push('Total_Tempat_Tidur', 'Tempat_Tidur_Terisi');
  }
  if (hasStaff) {
    headers.push('Staf');
  }
  if (hasFlu) {
    headers.push('Kasus_Flu');
  }
  headers.push('Okupansi', 'Kategori');

  let csvContent = headers.join(',') + '\r\n';

  state.filteredData.forEach(row => {
    const lineVals = [row.Tanggal, row.Pasien_Masuk, row.Pasien_Keluar];
    if (hasBeds) {
      lineVals.push(row.Total_Tempat_Tidur, row.Tempat_Tidur_Terisi);
    }
    if (hasStaff) {
      lineVals.push(row.Staf);
    }
    if (hasFlu) {
      lineVals.push(row.Kasus_Flu);
    }
    lineVals.push(row.Okupansi, row.Kategori);

    csvContent += lineVals.join(',') + '\r\n';
  });

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `hospital_occupancy_export_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast('Berhasil mendownload data CSV!', 'success');
}

// ==========================================================================
// GRAFIK CANVAS YANG DIGAMBAR MANUAL SECARA PROFESIONAL
// ==========================================================================
function renderAllCharts() {
  const data = state.rawData;
  if (data.length === 0) return;

  chartInstances = {};

  // Render grafik utama yang tersisa (Grafik Lingkaran Kategori Okupansi)
  drawPieChart(data);

  // Sembunyikan grafik tambahan jika ada di halaman
  let extraCard = document.getElementById('extraChartCard');
  if (extraCard) {
    extraCard.style.display = 'none';
  }

  setupExportButtons();
}

function getThemeColors() {
  const isDark = state.theme === 'dark';
  return {
    text: isDark ? '#f3f4f6' : '#0f172a',
    muted: isDark ? '#6b7280' : '#94a3b8',
    grid: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
    primary: isDark ? '#3b82f6' : '#2563eb',
    primaryGlow: isDark ? 'rgba(59, 130, 246, 0.15)' : 'rgba(37, 99, 235, 0.1)',
    purple: isDark ? '#8b5cf6' : '#7c3aed',
    teal: isDark ? '#14b8a6' : '#0d9488',
    success: isDark ? '#10b981' : '#16a34a',
    warning: isDark ? '#f59e0b' : '#d97706',
    danger: isDark ? '#ef4444' : '#dc2626',
    tooltipBg: isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.95)'
  };
}

// Atur Kualitas DPI Canvas
function setupCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;

  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  return { ctx, width: rect.width, height: rect.height };
}

// Helper untuk memformat label sumbu tanggal/waktu grafik
function formatChartLabel(tanggal) {
  if (tanggal.includes(' ')) {
    const parts = tanggal.split(' ');
    const date = parts[0].slice(5); // MM-DD
    const hour = parts[1].slice(0, 5); // HH:MM
    return `${date} ${hour}`;
  }
  return tanggal.slice(5); // MM-DD
}

// 1. Grafik Garis: Tren Okupansi + Moving Average
function drawLineChart(data) {
  const canvas = document.getElementById('lineChart');
  if (!canvas) return;

  const { ctx, width, height } = setupCanvas(canvas);
  const colors = getThemeColors();

  const ma7 = calcMovingAverage7Day(data);
  const occs = data.map(d => d.Okupansi);

  const padTop = 35;
  const padBottom = 40;
  const padLeft = 45;
  const padRight = 20;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const minY = 0;
  const maxY = 100;

  // Kisi-kisi sumbu Y
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  ctx.fillStyle = colors.muted;
  ctx.font = '10px Inter';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const gridSteps = 5;
  for (let i = 0; i <= gridSteps; i++) {
    const yVal = minY + (maxY - minY) * (i / gridSteps);
    const y = padTop + plotH - (plotH * (i / gridSteps));

    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();

    ctx.fillText(`${yVal}%`, padLeft - 8, y);
  }

  // Label sumbu X
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const labelStep = Math.ceil(data.length / 6) || 1;

  for (let i = 0; i < data.length; i++) {
    if (i % labelStep === 0 || i === data.length - 1) {
      const x = padLeft + (plotW * (i / (data.length - 1 || 1)));
      const label = formatChartLabel(data[i].Tanggal);
      ctx.fillText(label, x, padTop + plotH + 8);
    }
  }

  const getCoords = (index, value) => {
    const x = padLeft + (plotW * (index / (data.length - 1 || 1)));
    const y = padTop + plotH - (plotH * ((value - minY) / (maxY - minY)));
    return { x, y };
  };

  // Area gradien
  ctx.beginPath();
  let firstPt = getCoords(0, occs[0]);
  ctx.moveTo(firstPt.x, firstPt.y);
  for (let i = 1; i < occs.length; i++) {
    let pt = getCoords(i, occs[i]);
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.lineTo(padLeft + plotW, padTop + plotH);
  ctx.lineTo(padLeft, padTop + plotH);
  ctx.closePath();

  const fillGrad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
  fillGrad.addColorStop(0, colors.primaryGlow);
  fillGrad.addColorStop(1, 'rgba(37, 99, 235, 0.0)');
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Goresan garis
  ctx.beginPath();
  ctx.moveTo(firstPt.x, firstPt.y);
  for (let i = 1; i < occs.length; i++) {
    let pt = getCoords(i, occs[i]);
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = colors.primary;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Garis MA
  ctx.beginPath();
  let firstMa = getCoords(0, ma7[0]);
  ctx.moveTo(firstMa.x, firstMa.y);
  for (let i = 1; i < ma7.length; i++) {
    let pt = getCoords(i, ma7[i]);
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = colors.purple;
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Legenda
  ctx.font = '10px Inter';
  ctx.textAlign = 'left';

  ctx.fillStyle = colors.primary;
  ctx.fillRect(padLeft + 10, padTop - 20, 12, 6);
  ctx.fillStyle = colors.text;
  ctx.fillText('Okupansi (%)', padLeft + 26, padTop - 16);

  ctx.fillStyle = colors.purple;
  ctx.fillRect(padLeft + 120, padTop - 20, 12, 6);
  ctx.fillStyle = colors.text;
  const isHourly = data.length >= 168;
  ctx.fillText(isHourly ? 'MA 7 Hari (168 jam)' : 'MA 7 Hari', padLeft + 136, padTop - 16);

  // Titik-titik pada puncak tinggi
  for (let i = 0; i < occs.length; i++) {
    if (occs[i] > 85) {
      let pt = getCoords(i, occs[i]);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, 2 * Math.PI);
      ctx.fillStyle = colors.danger;
      ctx.fill();
    }
  }
}

// 2. Grafik Batang: Pasien Masuk vs Pasien Keluar
function drawBarChart(data) {
  const canvas = document.getElementById('barChart');
  if (!canvas) return;

  const { ctx, width, height } = setupCanvas(canvas);
  const colors = getThemeColors();

  const admissions = data.map(d => d.Pasien_Masuk);
  const discharges = data.map(d => d.Pasien_Keluar);

  const padTop = 35;
  const padBottom = 40;
  const padLeft = 45;
  const padRight = 20;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(...admissions, ...discharges, 10);
  const maxY = Math.ceil(maxVal * 1.15);
  const minY = 0;

  // Garis Kisi-kisi & Label Y
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  ctx.fillStyle = colors.muted;
  ctx.font = '10px Inter';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const gridSteps = 4;
  for (let i = 0; i <= gridSteps; i++) {
    const yVal = Math.round(minY + (maxY - minY) * (i / gridSteps));
    const y = padTop + plotH - (plotH * (i / gridSteps));

    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();

    ctx.fillText(yVal.toString(), padLeft - 8, y);
  }

  // Label X
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const labelStep = Math.ceil(data.length / 5) || 1;

  for (let i = 0; i < data.length; i++) {
    if (i % labelStep === 0 || i === data.length - 1) {
      const x = padLeft + (plotW * (i / (data.length - 1 || 1)));
      const datePart = formatChartLabel(data[i].Tanggal);
      ctx.fillText(datePart, x, padTop + plotH + 8);
    }
  }

  // Batang
  const numGroups = data.length;
  const groupW = plotW / numGroups;
  const barW = Math.max(groupW * 0.3, 1.5);

  for (let i = 0; i < numGroups; i++) {
    const groupCenterX = padLeft + (groupW * i) + (groupW / 2);

    // Pasien Masuk
    const valAd = admissions[i];
    const barHAd = plotH * (valAd / maxY);
    const xAd = groupCenterX - barW - 0.5;
    const yAd = padTop + plotH - barHAd;

    ctx.fillStyle = colors.success;
    ctx.fillRect(xAd, yAd, barW, barHAd);

    // Pasien Keluar
    const valDis = discharges[i];
    const barHDis = plotH * (valDis / maxY);
    const xDis = groupCenterX + 0.5;
    const yDis = padTop + plotH - barHDis;

    ctx.fillStyle = colors.warning;
    ctx.fillRect(xDis, yDis, barW, barHDis);
  }

  // Legenda
  ctx.font = '10px Inter';
  ctx.textAlign = 'left';

  ctx.fillStyle = colors.success;
  ctx.fillRect(padLeft + 10, padTop - 20, 12, 8);
  ctx.fillStyle = colors.text;
  ctx.fillText('Pasien Masuk', padLeft + 26, padTop - 14);

  ctx.fillStyle = colors.warning;
  ctx.fillRect(padLeft + 110, padTop - 20, 12, 8);
  ctx.fillStyle = colors.text;
  ctx.fillText('Pasien Keluar', padLeft + 126, padTop - 14);
}

// 3. Grafik Lingkaran: Distribusi Kategori Okupansi
function drawPieChart(data) {
  const canvas = document.getElementById('pieChart');
  const legendContainer = document.getElementById('pieLegend');
  if (!canvas || !legendContainer) return;

  const { ctx, width, height } = setupCanvas(canvas);
  const colors = getThemeColors();

  const lowCount = data.filter(d => d.Kategori === 'Rendah').length;
  const normalCount = data.filter(d => d.Kategori === 'Normal').length;
  const highCount = data.filter(d => d.Kategori === 'Tinggi').length;
  const total = data.length;

  const segments = [
    { label: 'Rendah (<60%)', count: lowCount, color: colors.success },
    { label: 'Normal (60%-85%)', count: normalCount, color: colors.warning },
    { label: 'Tinggi (>85%)', count: highCount, color: colors.danger }
  ];

  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) * 0.38;

  let startAngle = -Math.PI / 2;

  segments.forEach(segment => {
    if (segment.count === 0) return;

    const sliceAngle = (segment.count / total) * (2 * Math.PI);

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, startAngle, startAngle + sliceAngle);
    ctx.closePath();

    ctx.fillStyle = segment.color;
    ctx.fill();

    ctx.strokeStyle = state.theme === 'dark' ? '#0b0f19' : '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    const share = segment.count / total;
    if (share > 0.08) {
      const midAngle = startAngle + (sliceAngle / 2);
      const textRadius = radius * 0.65;
      const tx = cx + Math.cos(midAngle) * textRadius;
      const ty = cy + Math.sin(midAngle) * textRadius;

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px Inter';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${(share * 100).toFixed(2)}%`, tx, ty);
    }

    startAngle += sliceAngle;
  });

  // Lubang tengah
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.45, 0, 2 * Math.PI);
  ctx.fillStyle = state.theme === 'dark' ? '#111827' : '#ffffff';
  ctx.fill();

  // Legenda
  legendContainer.innerHTML = segments.map(seg => {
    const pct = total > 0 ? ((seg.count / total) * 100).toFixed(2) : 0;
    return `
      <div class="legend-item">
        <div class="legend-info">
          <span class="legend-color" style="background-color: ${seg.color}"></span>
          <span><strong>${seg.label}</strong></span>
        </div>
        <span class="legend-value">${seg.count} data (${pct}%)</span>
      </div>
    `;
  }).join('');
}

// 4. Histogram: Distribusi frekuensi okupansi
function drawHistogramChart(data) {
  const canvas = document.getElementById('histogramChart');
  if (!canvas) return;

  const { ctx, width, height } = setupCanvas(canvas);
  const colors = getThemeColors();

  const occs = data.map(d => d.Okupansi);

  const bins = [
    { label: '0-20%', count: 0 },
    { label: '20-40%', count: 0 },
    { label: '40-60%', count: 0 },
    { label: '60-80%', count: 0 },
    { label: '80-100%', count: 0 }
  ];

  occs.forEach(val => {
    if (val >= 0 && val <= 20) bins[0].count++;
    else if (val > 20 && val <= 40) bins[1].count++;
    else if (val > 40 && val <= 60) bins[2].count++;
    else if (val > 60 && val <= 80) bins[3].count++;
    else if (val > 80 && val <= 100) bins[4].count++;
  });

  const padTop = 30;
  const padBottom = 40;
  const padLeft = 45;
  const padRight = 20;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const counts = bins.map(b => b.count);
  const maxCount = Math.max(...counts, 2);
  const maxY = Math.ceil(maxCount * 1.1);

  // Kisi-kisi sumbu Y
  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  ctx.fillStyle = colors.muted;
  ctx.font = '10px Inter';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const yVal = Math.round((maxY / steps) * i);
    const y = padTop + plotH - (plotH * (i / steps));

    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();

    ctx.fillText(yVal.toString(), padLeft - 8, y);
  }

  const numBars = bins.length;
  const barWidth = (plotW / numBars) * 0.85;
  const stepW = plotW / numBars;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  for (let i = 0; i < numBars; i++) {
    const bin = bins[i];
    const x = padLeft + (stepW * i) + (stepW - barWidth) / 2;
    const barH = plotH * (bin.count / maxY);
    const y = padTop + plotH - barH;

    let barColor = colors.primary;
    if (i <= 2) barColor = colors.teal;
    if (i === 3) barColor = colors.warning;
    if (i === 4) barColor = colors.danger;

    ctx.fillStyle = barColor;
    ctx.fillRect(x, y, barWidth, barH);

    if (bin.count > 0) {
      ctx.fillStyle = colors.text;
      ctx.font = 'bold 9px Inter';
      ctx.fillText(bin.count.toString(), x + barWidth / 2, y - 10);
    }

    ctx.fillStyle = colors.muted;
    ctx.font = '9px Inter';
    ctx.fillText(bin.label, x + barWidth / 2, padTop + plotH + 8);
  }

  ctx.save();
  ctx.translate(12, padTop + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = colors.muted;
  ctx.font = '10px Inter';
  ctx.fillText('Frekuensi (Hari/Titik)', 0, 0);
  ctx.restore();
}

// 5. Grafik Tambahan: Tren Jumlah Staf dan Kasus Flu (Dua Sumbu Y)
function drawExtraChart(data) {
  const canvas = document.getElementById('extraChart');
  if (!canvas) return;

  const { ctx, width, height } = setupCanvas(canvas);
  const colors = getThemeColors();

  const staff = data.map(d => d.Staf || 0);
  const flu = data.map(d => d.Kasus_Flu || 0);

  const padTop = 35;
  const padBottom = 40;
  const padLeft = 45;
  const padRight = 45;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxStaff = Math.max(...staff, 10);
  const maxFlu = Math.max(...flu, 5);

  const maxYStaff = Math.ceil(maxStaff * 1.15);
  const maxYFlu = Math.ceil(maxFlu * 1.15);

  ctx.strokeStyle = colors.grid;
  ctx.lineWidth = 1;
  ctx.fillStyle = colors.muted;
  ctx.font = '10px Inter';

  // Kisi Sumbu Kiri (Staf)
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const gridSteps = 4;
  for (let i = 0; i <= gridSteps; i++) {
    const yValStaff = Math.round((maxYStaff / gridSteps) * i);
    const y = padTop + plotH - (plotH * (i / gridSteps));

    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();

    ctx.fillText(yValStaff.toString(), padLeft - 8, y);
  }

  // Sumbu Rujukan Kanan (Kasus Flu)
  ctx.textAlign = 'left';
  for (let i = 0; i <= gridSteps; i++) {
    const yValFlu = Math.round((maxYFlu / gridSteps) * i);
    const y = padTop + plotH - (plotH * (i / gridSteps));
    ctx.fillText(yValFlu.toString(), padLeft + plotW + 8, y);
  }

  // Label X
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const labelStep = Math.ceil(data.length / 5) || 1;

  for (let i = 0; i < data.length; i++) {
    if (i % labelStep === 0 || i === data.length - 1) {
      const x = padLeft + (plotW * (i / (data.length - 1 || 1)));
      const datePart = formatChartLabel(data[i].Tanggal);
      ctx.fillText(datePart, x, padTop + plotH + 8);
    }
  }

  const getCoordsStaff = (index, val) => {
    const x = padLeft + (plotW * (index / (data.length - 1 || 1)));
    const y = padTop + plotH - (plotH * (val / maxYStaff));
    return { x, y };
  };

  const getCoordsFlu = (index, val) => {
    const x = padLeft + (plotW * (index / (data.length - 1 || 1)));
    const y = padTop + plotH - (plotH * (val / maxYFlu));
    return { x, y };
  };

  // Gambar Garis Staf
  ctx.beginPath();
  let firstStaff = getCoordsStaff(0, staff[0]);
  ctx.moveTo(firstStaff.x, firstStaff.y);
  for (let i = 1; i < staff.length; i++) {
    let pt = getCoordsStaff(i, staff[i]);
    ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = colors.teal;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Gambar batang Flu
  const numGroups = data.length;
  const groupW = plotW / numGroups;
  const barW = Math.max(groupW * 0.4, 2);

  for (let i = 0; i < numGroups; i++) {
    const pt = getCoordsFlu(i, flu[i]);
    const x = pt.x - barW / 2;
    const y = pt.y;
    const barH = padTop + plotH - y;

    const fillGrad = ctx.createLinearGradient(0, y, 0, padTop + plotH);
    fillGrad.addColorStop(0, 'rgba(139, 92, 246, 0.6)');
    fillGrad.addColorStop(1, 'rgba(139, 92, 246, 0.1)');

    ctx.fillStyle = fillGrad;
    ctx.fillRect(x, y, barW, barH);

    ctx.strokeStyle = colors.purple;
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, barW, barH);
  }

  // Legenda
  ctx.font = '10px Inter';
  ctx.textAlign = 'left';

  ctx.fillStyle = colors.teal;
  ctx.fillRect(padLeft + 10, padTop - 20, 12, 6);
  ctx.fillStyle = colors.text;
  ctx.fillText('Staf Medis (Kiri)', padLeft + 26, padTop - 16);

  ctx.fillStyle = colors.purple;
  ctx.fillRect(padLeft + 130, padTop - 20, 12, 6);
  ctx.fillStyle = colors.text;
  ctx.fillText('Kasus Flu (Kanan)', padLeft + 146, padTop - 16);
}

// Unduh grafik canvas sebagai PNG
function setupExportButtons() {
  const wireBtn = (btnId, canvasId, filename) => {
    const btn = document.getElementById(btnId);
    if (!btn) return;

    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);

    newBtn.addEventListener('click', () => {
      const canvas = document.getElementById(canvasId);
      if (!canvas) return;

      const link = document.createElement('a');
      link.download = `${filename}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      showToast(`Grafik berhasil diexport ke PNG!`, 'success');
    });
  };

  wireBtn('exportLineChart', 'lineChart', 'tren_okupansi_harian');
  wireBtn('exportBarChart', 'barChart', 'pasien_masuk_keluar');
  wireBtn('exportPieChart', 'pieChart', 'kategori_okupansi_pie');
  wireBtn('exportHistogram', 'histogramChart', 'histogram_distribusi_okupansi');
  wireBtn('exportExtraChart', 'extraChart', 'tren_staf_dan_flu');
}
