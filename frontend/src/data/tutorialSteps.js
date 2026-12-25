/**
 * Katalog langkah "Tutorial Penggunaan" untuk seluruh 7 section aplikasi Notara.
 * Setiap langkah mendukung multiple target selectors (prioritas utama + fallback mobile/empty-state).
 */

export const TUTORIAL_SECTION_ORDER = [
  'home',
  'products',
  'transactions',
  'restock',
  'reports',
  'agent-history',
  'settings',
];

export const TUTORIAL_SECTIONS = {
  home: {
    id: 'home',
    label: 'Beranda',
    shortLabel: 'Beranda',
    route: '/',
    nextSectionId: 'products',
    steps: [
      {
        id: 'home-metrics',
        targets: ['[data-tour="home-metrics"]'],
        title: 'Ringkasan Harian Warung',
        description:
          'Pantau omzet hari ini, untung bersih, total kasbon aktif, dan jumlah stok menipis dalam sekali lihat. Ketuk kartu mana saja untuk langsung melihat detailnya.',
        placement: 'bottom',
        spotlightRadius: 16,
      },
      {
        id: 'home-command-card',
        targets: ['[data-tour="home-command-card"]'],
        title: 'Bicara dengan AI Notara',
        description:
          'Pusat asisten suara untuk mencatat jualan, cek stok, atau buat pesanan restock tanpa mengetik panjang. Tekan tombol oranye atau pilih salah satu perintah cepat di bawahnya.',
        aiTip: 'Coba ucapkan: "Catat Aqua 600ml laku 5"',
        placement: 'right',
        spotlightRadius: 18,
      },
      {
        id: 'home-wake-word',
        targets: ['[data-tour="home-wake-word"]'],
        title: 'Mode Siaga "Hi Notara"',
        description:
          'Aktifkan sakelar ini saat tangan sibuk melayani pembeli. Cukup ucapkan "Hi Notara" kapan saja untuk membuka asisten dan langsung memberi perintah tanpa menyentuh layar.',
        placement: 'right',
        spotlightRadius: 14,
      },
      {
        id: 'home-alerts',
        targets: ['[data-tour="home-alerts"]'],
        title: 'Peringatan Proaktif',
        description:
          'Notara otomatis mendeteksi barang yang hampir habis dan kasbon pelanggan lewat jatuh tempo. Anda bisa langsung tekan Urus Restock atau Tagih WA dengan bantuan AI.',
        placement: 'left',
        spotlightRadius: 16,
      },
      {
        id: 'home-recent-transactions',
        targets: ['[data-tour="home-recent-transactions"]'],
        title: 'Transaksi Terakhir',
        description:
          'Menampilkan 5 catatan penjualan terbaru hari ini. Jika ada salah jumlah, cukup tekan tombol Koreksi untuk memperbaikinya bersama Notara.',
        placement: 'top',
        spotlightRadius: 18,
      },
      {
        id: 'home-global-mic',
        targets: ['[data-tour="global-mic-mobile"]', '[data-tour="global-mic-desktop"]'],
        title: 'Tombol Mic AI di Setiap Halaman',
        description:
          'Tombol mikrofon oranye ini selalu hadir di seluruh menu. Tekan kapan saja untuk memerintah Notara — aksi sensitif seperti kirim WhatsApp atau hapus data selalu butuh persetujuan Anda.',
        placement: 'top',
        spotlightRadius: 36,
        spotlightPadding: 10,
      },
    ],
  },

  products: {
    id: 'products',
    label: 'Produk & Stok',
    shortLabel: 'Produk',
    route: '/produk',
    nextSectionId: 'transactions',
    steps: [
      {
        id: 'products-tabs',
        targets: ['[data-tour="products-tabs"]'],
        title: '3 Menu Pengelolaan Barang',
        description:
          'Beralih cepat antara Katalog Produk (harga & stok), Supplier (daftar kontak WhatsApp pemasok), dan Stok Opname (hitung stok fisik rak warung).',
        placement: 'bottom',
        spotlightRadius: 12,
      },
      {
        id: 'products-add-actions',
        targets: ['[data-tour="products-add-actions"]'],
        title: 'Tambah Produk Manual atau Pakai AI',
        description:
          'Gunakan Tambah Manual untuk mengisi formulir barang baru, atau tekan Via Suara agar AI Notara otomatis menyusun nama barang, harga modal, harga jual, dan stok awal.',
        aiTip: 'Coba ucapkan: "Tambah Indomie Goreng modal 2.800 jual 3.500 stok 40"',
        placement: 'bottom',
        spotlightRadius: 12,
      },
      {
        id: 'products-search-filter',
        targets: ['[data-tour="products-search-filter"]'],
        title: 'Cari & Saring Produk',
        description:
          'Cari barang memakai nama, varian, SKU, atau panggilan singkat warung. Gunakan chip Stok Menipis untuk melihat barang yang perlu segera dibeli ulang.',
        placement: 'bottom',
        spotlightRadius: 14,
      },
      {
        id: 'products-catalog-cards',
        targets: ['[data-tour="products-first-card"]', '[data-tour="products-list-area"]'],
        title: 'Kartu Produk, Edit & Hapus Aman',
        description:
          'Setiap kartu menampilkan harga jual, laba per satuan, sisa stok, dan supplier. Tekan Edit pada produk untuk mengubah harga atau batas stok aman, sedangkan Hapus selalu dilindungi PIN 6 digit.',
        placement: 'top',
        spotlightRadius: 16,
      },
      {
        id: 'products-supplier-opname',
        targets: ['[data-tour="products-tab-opname"]', '[data-tour="products-tabs"]'],
        title: 'Supplier & Stok Opname Suara',
        description:
          'Simpan nomor WA pemasok di tab Supplier agar AI bisa menyiapkan pesan restock otomatis. Saat mencocokkan stok fisik rak, pakai tab Stok Opname yang juga bisa dipandu suara.',
        placement: 'bottom',
        spotlightRadius: 12,
      },
    ],
  },

  transactions: {
    id: 'transactions',
    label: 'Transaksi & Kasbon',
    shortLabel: 'Transaksi',
    route: '/transaksi',
    nextSectionId: 'restock',
    steps: [
      {
        id: 'transactions-tabs',
        targets: ['[data-tour="transactions-tabs"]'],
        title: 'Riwayat Transaksi & Buku Kasbon',
        description:
          'Pantau seluruh nota penjualan di Riwayat Transaksi, atau pindah ke Buku Kasbon untuk melihat daftar utang pelanggan, status jatuh tempo, dan tombol penagihan WhatsApp.',
        placement: 'bottom',
        spotlightRadius: 12,
      },
      {
        id: 'transactions-summary',
        targets: ['[data-tour="transactions-summary"]'],
        title: 'Ringkasan Omzet & Kas Hari Ini',
        description:
          'Lihat perbandingan total omzet, uang kas yang benar-benar diterima, dan jumlah nota aktif hari ini secara otomatis setiap kali penjualan tercatat.',
        placement: 'bottom',
        spotlightRadius: 16,
      },
      {
        id: 'transactions-create-btn',
        targets: ['[data-tour="transactions-create-btn"]'],
        title: 'Catat Transaksi Tunai & Kasbon',
        description:
          'Tekan Catat Transaksi untuk mencatat pembelian tunai maupun kasbon secara manual. Anda juga bisa langsung menyebutkannya lewat tombol Mic Notara agar lebih cepat.',
        aiTip: 'Coba ucapkan: "Bu Siti kasbon beras 5kg dan minyak goreng 1 liter"',
        placement: 'bottom',
        spotlightRadius: 12,
      },
      {
        id: 'transactions-filters',
        targets: ['[data-tour="transactions-filters"]'],
        title: 'Filter Periode & Status Nota',
        description:
          'Cari nama barang atau pelanggan, lalu saring menurut rentang waktu (Hari Ini, 7 Hari, Bulan Ini) serta tipe Tunai, Kasbon, Pelunasan, atau Dibatalkan.',
        placement: 'bottom',
        spotlightRadius: 14,
      },
      {
        id: 'transactions-list',
        targets: ['[data-tour="transactions-first-card"]', '[data-tour="transactions-list-area"]'],
        title: 'Koreksi & Pembatalan Terlindungi',
        description:
          'Salah jumlah barang? Gunakan tombol Koreksi pada nota agar stok ikut menyesuaikan otomatis. Pembatalan transaksi selalu memerlukan konfirmasi PIN 6 digit.',
        placement: 'top',
        spotlightRadius: 16,
      },
    ],
  },

  restock: {
    id: 'restock',
    label: 'Restock & Pesanan',
    shortLabel: 'Restock',
    route: '/restock',
    nextSectionId: 'reports',
    steps: [
      {
        id: 'restock-metrics',
        targets: ['[data-tour="restock-metrics"]'],
        title: 'Ringkasan Status Restock',
        description:
          'Pantau langsung berapa barang yang menipis atau habis, jumlah draf PO siap kirim ke supplier, serta pesanan yang sedang menunggu kiriman tiba.',
        placement: 'bottom',
        spotlightRadius: 16,
      },
      {
        id: 'restock-direct-btn',
        targets: ['[data-tour="restock-direct-btn"]'],
        title: 'Barang Masuk Langsung',
        description:
          'Belanja dadakan ke agen tanpa membuat pesanan PO terlebih dahulu? Tekan tombol ini untuk langsung menambah stok rak sekaligus memperbarui harga modal.',
        placement: 'bottom',
        spotlightRadius: 12,
      },
      {
        id: 'restock-tabs',
        targets: ['[data-tour="restock-tabs"]'],
        title: 'Siap Dipesan & Daftar Pesanan',
        description:
          'Tab Siap Dipesan memuat rekomendasi belanja dan draf pesan WhatsApp per supplier, sedangkan Daftar Pesanan melacak kiriman hingga barang diterima di warung.',
        placement: 'bottom',
        spotlightRadius: 12,
      },
      {
        id: 'restock-drafts',
        targets: ['[data-tour="restock-drafts-area"]'],
        title: 'Draf Pesanan WhatsApp Otomatis',
        description:
          'Notara mengelompokkan barang menipis per supplier dan menyusun teks pesanan WA otomatis. Atur jumlah dus/pcs, ubah teks pesan bila perlu, lalu kirim dengan konfirmasi PIN 6 digit.',
        aiTip: 'Coba ucapkan: "Buat draf pesan Aqua 600ml 3 dus ke supplier"',
        placement: 'top',
        spotlightRadius: 16,
      },
      {
        id: 'restock-orders-tab',
        targets: ['[data-tour="restock-tab-orders"]', '[data-tour="restock-tabs"]'],
        title: 'Konfirmasi Terima Barang',
        description:
          'Saat barang kiriman supplier sampai, buka tab Daftar Pesanan dan tekan Terima Barang. Stok eceran di katalog serta harga modal rata-rata akan terhitung ulang otomatis.',
        placement: 'bottom',
        spotlightRadius: 12,
      },
    ],
  },

  reports: {
    id: 'reports',
    label: 'Laporan & Analitik',
    shortLabel: 'Laporan',
    route: '/laporan',
    nextSectionId: 'agent-history',
    steps: [
      {
        id: 'reports-ask-ai',
        targets: ['[data-tour="reports-ask-ai"]'],
        title: 'Tanya AI Notara soal Laporan',
        description:
          'Ingin ringkasan cepat tanpa membaca tabel satu per satu? Tekan tombol ini agar Notara membacakan performa omzet, barang terlaris, dan saran stok periode aktif.',
        aiTip: 'Coba ucapkan: "Berapa omzet dan produk terlaris 7 hari ini?"',
        placement: 'bottom',
        spotlightRadius: 12,
      },
      {
        id: 'reports-period',
        targets: ['[data-tour="reports-period-filter"]'],
        title: 'Pilih Rentang Waktu',
        description:
          'Bandingkan kinerja warung untuk Hari Ini, Kemarin, 7 Hari, atau 30 Hari terakhir dengan satu ketukan.',
        placement: 'bottom',
        spotlightRadius: 12,
      },
      {
        id: 'reports-metrics',
        targets: ['[data-tour="reports-metrics"]'],
        title: '4 Kartu Kinerja Warung',
        description:
          'Lihat Total Omzet beserta modal HPP, Estimasi Laba Bersih dan margin keuntungannya, Total Transaksi, serta Kasbon Terbayar.',
        placement: 'bottom',
        spotlightRadius: 16,
      },
      {
        id: 'reports-chart',
        targets: ['[data-tour="reports-chart"]'],
        title: 'Grafik Omzet & Produk Terlaris',
        description:
          'Grafik batang membandingkan omzet (gelap) dan estimasi laba (oranye). Gulir ke bawah untuk melihat daftar 5 Produk Terlaris dan barang yang kurang bergerak.',
        placement: 'top',
        spotlightRadius: 16,
      },
    ],
  },

  'agent-history': {
    id: 'agent-history',
    label: 'Riwayat Aktivitas Agen',
    shortLabel: 'Riwayat Agen',
    route: '/riwayat-agen',
    nextSectionId: 'settings',
    steps: [
      {
        id: 'audit-metrics',
        targets: ['[data-tour="audit-metrics"]'],
        title: 'Ringkasan Aktivitas AI',
        description:
          'Semua tindakan yang dibantu AI Notara tercatat rapi di halaman ini — mulai dari jumlah total aktivitas, berapa yang disetujui, hingga yang dibatalkan.',
        placement: 'bottom',
        spotlightRadius: 16,
      },
      {
        id: 'audit-filters',
        targets: ['[data-tour="audit-filters"]'],
        title: 'Cari & Saring Tingkat Risiko',
        description:
          'Cari berdasarkan nama barang, pelanggan, atau kode PO/TRX. Saring menurut periode dan tingkat risiko persetujuan (Rendah, Sedang, Tinggi).',
        placement: 'bottom',
        spotlightRadius: 14,
      },
      {
        id: 'audit-list',
        targets: ['[data-tour="audit-list-area"]'],
        title: 'Transparansi & Bukti Persetujuan',
        description:
          'Setiap entri menampilkan sumber perintah (suara/teks/proaktif), alasan AI, cara persetujuan (lisan "OK", klik langsung, atau PIN 6 digit), dan detail perubahan sebelum-sesudah.',
        placement: 'top',
        spotlightRadius: 16,
      },
      {
        id: 'audit-control',
        targets: ['[data-tour="global-mic-mobile"]', '[data-tour="global-mic-desktop"]'],
        title: 'Kendali Penuh Tetap di Anda',
        description:
          'Notara tidak pernah mengirim pesan WhatsApp atau menghapus data secara diam-diam. Setiap langkah penting selalu muncul sebagai kartu pratinjau untuk Anda setujui dulu.',
        placement: 'top',
        spotlightRadius: 36,
        spotlightPadding: 10,
      },
    ],
  },

  settings: {
    id: 'settings',
    label: 'Pengaturan Toko',
    shortLabel: 'Pengaturan',
    route: '/pengaturan',
    nextSectionId: null,
    steps: [
      {
        id: 'settings-main-group',
        targets: ['[data-tour="settings-group-main"]'],
        title: 'Pengaturan Utama Operasional',
        description:
          'Atur tampilan Terang/Gelap, Profil Warung (dipakai pada pesan WhatsApp), PIN Keamanan 6 Digit, integrasi WhatsApp Supplier, serta pilihan suara balasan & "Hi Notara".',
        placement: 'right',
        spotlightRadius: 16,
      },
      {
        id: 'settings-pin-item',
        targets: ['[data-tour="settings-item-pin"]', '[data-tour="settings-group-main"]'],
        title: 'Keamanan PIN 6 Digit',
        description:
          'Ubah PIN keamanan kapan saja di sini. PIN ini melindungi aksi penting seperti mengirim pesanan WA ke supplier, menghapus produk, dan membatalkan transaksi.',
        placement: 'bottom',
        spotlightRadius: 12,
      },
      {
        id: 'settings-tutorial-item',
        targets: ['[data-tour="settings-item-tutorial"]', '[data-tour="settings-group-account"]'],
        title: 'Putar Ulang Tutorial Kapan Saja',
        description:
          'Buka menu Panduan & Tutorial Penggunaan ini bila ingin menyalakan atau mematikan tutorial otomatis, atau memutar ulang panduan untuk halaman tertentu.',
        placement: 'left',
        spotlightRadius: 12,
      },
      {
        id: 'settings-global-help',
        targets: ['[data-tour="global-tutorial-mobile"]', '[data-tour="global-tutorial-desktop"]'],
        title: 'Tombol Bantuan Cepat di Navigasi',
        description:
          'Ikon tanda tanya (?) ini selalu tersedia untuk membuka ulang tutorial halaman yang sedang dibuka. Selamat berjualan bersama Notara!',
        placement: 'top',
        spotlightRadius: 14,
      },
    ],
  },
};

export function resolveSectionFromPath(pathname = '/') {
  const path = String(pathname || '/').trim();
  if (path === '/' || path === '') return 'home';
  if (path.startsWith('/produk')) return 'products';
  if (path.startsWith('/transaksi')) return 'transactions';
  if (path.startsWith('/restock')) return 'restock';
  if (path.startsWith('/laporan')) return 'reports';
  if (path.startsWith('/riwayat-agen')) return 'agent-history';
  if (path.startsWith('/pengaturan')) return 'settings';
  return null;
}

export function getTutorialSection(sectionId) {
  return TUTORIAL_SECTIONS[sectionId] || null;
}
