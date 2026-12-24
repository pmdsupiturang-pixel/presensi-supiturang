export interface SeedPosition {
  key: string;
  label: string;
  groupLabel: string;
  legalBasis: string;
  catalogMapped: boolean;
  sortOrder: number;
}

export interface SeedTupoksi {
  positionKey: string;
  code: string;
  title: string;
  legalReference: string;
  sourceNote: string;
  activities: { title: string; defaultUnit: string }[];
}

export interface SeedPerangkat {
  fullName: string;
  positionKey: string;
  positionLabel: string;
  nrpFormatted: string;
}

export const DEFAULT_BRAND_LOGO = '/assets/aistudio/Lambang_Kabupaten_Lumajang_f6bc338d.png';
export const DEFAULT_BRAND_BANNER = '/src/assets/images/pronojiwo_lumajang_hero_1798122319141.jpg';

export const SEED_POSITIONS: SeedPosition[] = [
  {
    key: 'kepala_desa',
    label: 'Kepala Desa',
    groupLabel: 'Pimpinan Pemerintah Desa',
    legalBasis: 'Perbup Lumajang No. 35/2016 (acuan Permendagri No. 84/2015 Pasal 6)',
    catalogMapped: true,
    sortOrder: 1,
  },
  {
    key: 'sekretaris_desa',
    label: 'Sekretaris Desa',
    groupLabel: 'Sekretariat Desa',
    legalBasis: 'Perbup Lumajang No. 35/2016 (acuan Permendagri No. 84/2015 Pasal 7)',
    catalogMapped: true,
    sortOrder: 2,
  },
  {
    key: 'kaur_umum',
    label: 'Kaur Umum',
    groupLabel: 'Sekretariat Desa',
    legalBasis: 'Perbup Lumajang No. 35/2016 (acuan Permendagri No. 84/2015 Pasal 8)',
    catalogMapped: true,
    sortOrder: 3,
  },
  {
    key: 'kaur_keuangan',
    label: 'Kaur Keuangan',
    groupLabel: 'Sekretariat Desa',
    legalBasis: 'Perbup Lumajang No. 35/2016 (acuan Permendagri No. 84/2015 Pasal 8)',
    catalogMapped: true,
    sortOrder: 4,
  },
  {
    key: 'kaur_perencanaan',
    label: 'Kaur Perencanaan',
    groupLabel: 'Sekretariat Desa',
    legalBasis: 'Perbup Lumajang No. 35/2016 (acuan Permendagri No. 84/2015 Pasal 8)',
    catalogMapped: true,
    sortOrder: 5,
  },
  {
    key: 'kasi_pemerintahan',
    label: 'Kasi Pemerintahan',
    groupLabel: 'Pelaksana Teknis',
    legalBasis: 'Perbup Lumajang No. 35/2016 (acuan Permendagri No. 84/2015 Pasal 9)',
    catalogMapped: true,
    sortOrder: 6,
  },
  {
    key: 'kasi_kesejahteraan',
    label: 'Kasi Kesejahteraan',
    groupLabel: 'Pelaksana Teknis',
    legalBasis: 'Perbup Lumajang No. 35/2016 (acuan Permendagri No. 84/2015 Pasal 9)',
    catalogMapped: true,
    sortOrder: 7,
  },
  {
    key: 'kasi_pelayanan',
    label: 'Kasi Pelayanan',
    groupLabel: 'Pelaksana Teknis',
    legalBasis: 'Perbup Lumajang No. 35/2016 (acuan Permendagri No. 84/2015 Pasal 9)',
    catalogMapped: true,
    sortOrder: 8,
  },
  {
    key: 'kepala_dusun',
    label: 'Kepala Dusun',
    groupLabel: 'Pelaksana Kewilayahan',
    legalBasis: 'Perbup Lumajang No. 35/2016 (acuan Permendagri No. 84/2015 Pasal 10)',
    catalogMapped: true,
    sortOrder: 9,
  },
  {
    key: 'staf_desa',
    label: 'Staf Desa',
    groupLabel: 'Unsur Pendukung / Staf',
    legalBasis: 'Perlu penetapan/pemetaan Admin sesuai Perbup Lumajang No. 35/2016 & Perdes SOTK',
    catalogMapped: false,
    sortOrder: 10,
  },
];

const SOURCE_PROVENANCE =
  'Ringkasan awal merujuk acuan nasional Permendagri No. 84/2015 Pasal 6–10 yang melandasi Perbup Lumajang No. 35 Tahun 2016 dan Perda Lumajang No. 7/2016. Bukan salinan verbatim — mohon Admin memverifikasi penomoran pasal/ayat/huruf sesuai naskah asli Perbup Lumajang No. 35/2016.';

export const SEED_TUPOKSI: SeedTupoksi[] = [
  // Kepala Desa
  {
    positionKey: 'kepala_desa',
    code: 'KD-01',
    title: 'Penyelenggaraan Pemerintahan Desa',
    legalReference: 'Acuan Pasal 6 ayat (2) huruf a (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Koordinasi tata praja dan rapat pemerintahan desa', defaultUnit: 'Rapat' },
      { title: 'Penetapan rancangan Peraturan Desa / Keputusan Kepala Desa', defaultUnit: 'Dokumen' },
      { title: 'Pembinaan ketenteraman, ketertiban, dan perlindungan masyarakat', defaultUnit: 'Kegiatan' },
      { title: 'Penataan administrasi kependudukan, pertanahan, dan wilayah', defaultUnit: 'Kegiatan' },
    ],
  },
  {
    positionKey: 'kepala_desa',
    code: 'KD-02',
    title: 'Pelaksanaan Pembangunan Desa',
    legalReference: 'Acuan Pasal 6 ayat (2) huruf b (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Pengawasan pembangunan sarana dan prasarana perdesaan', defaultUnit: 'Lokasi' },
      { title: 'Koordinasi program pembangunan bidang pendidikan dan kesehatan', defaultUnit: 'Kegiatan' },
    ],
  },
  {
    positionKey: 'kepala_desa',
    code: 'KD-03',
    title: 'Pembinaan Kemasyarakatan & Pemberdayaan',
    legalReference: 'Acuan Pasal 6 ayat (2) huruf c–d (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Pembinaan partisipasi, sosial budaya, dan keagamaan masyarakat', defaultUnit: 'Kegiatan' },
      { title: 'Sosialisasi pemberdayaan ekonomi, pemuda, dan lingkungan hidup', defaultUnit: 'Kegiatan' },
      { title: 'Koordinasi kemitraan dengan BPD dan lembaga kemasyarakatan desa', defaultUnit: 'Pertemuan' },
    ],
  },

  // Sekretaris Desa
  {
    positionKey: 'sekretaris_desa',
    code: 'SD-01',
    title: 'Urusan Ketatausahaan Sekretariat',
    legalReference: 'Acuan Pasal 7 ayat (3) huruf a (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Pengelolaan tata naskah dan verifikasi surat-menyurat desa', defaultUnit: 'Naskah' },
      { title: 'Pengarsipan dokumen resmi dan ekspedisi surat keluar/masuk', defaultUnit: 'Berkas' },
    ],
  },
  {
    positionKey: 'sekretaris_desa',
    code: 'SD-02',
    title: 'Urusan Umum & Koordinasi Administrasi',
    legalReference: 'Acuan Pasal 7 ayat (3) huruf b (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Penataan administrasi perangkat desa dan presensi kerja', defaultUnit: 'Dokumen' },
      { title: 'Penyiapan rapat koordinasi dan notulensi pemerintah desa', defaultUnit: 'Rapat' },
      { title: 'Pengawasan pengadministrasian aset dan inventaris desa', defaultUnit: 'Kegiatan' },
    ],
  },
  {
    positionKey: 'sekretaris_desa',
    code: 'SD-03',
    title: 'Verifikasi Keuangan & Koordinasi Perencanaan',
    legalReference: 'Acuan Pasal 7 ayat (3) huruf c–d (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Verifikasi administrasi keuangan dan laporan pendapatan/belanja', defaultUnit: 'Berkas' },
      { title: 'Koordinasi penyusunan RPJMDes, RKPDes, dan APBDes', defaultUnit: 'Dokumen' },
      { title: 'Monitoring evaluasi dan penyusunan laporan penyelenggaraan pemerintahan', defaultUnit: 'Laporan' },
    ],
  },

  // Kaur Umum
  {
    positionKey: 'kaur_umum',
    code: 'KU-01',
    title: 'Tata Usaha, Arsip & Ekspedisi',
    legalReference: 'Acuan Pasal 8 ayat (3) huruf a (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Registrasi agenda surat masuk dan surat keluar desa', defaultUnit: 'Surat' },
      { title: 'Penataan kearsipan dan ekspedisi naskah dinas', defaultUnit: 'Berkas' },
    ],
  },
  {
    positionKey: 'kaur_umum',
    code: 'KU-02',
    title: 'Perlengkapan, Aset & Rumah Tangga Kantor',
    legalReference: 'Acuan Pasal 8 ayat (3) huruf a (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Penginventarisasian aset dan barang milik desa', defaultUnit: 'Unit/Item' },
      { title: 'Penyediaan prasarana kantor dan persiapan ruang rapat', defaultUnit: 'Kegiatan' },
      { title: 'Penataan administrasi perjalanan dinas dan pelayanan umum kantor', defaultUnit: 'Dokumen' },
    ],
  },

  // Kaur Keuangan
  {
    positionKey: 'kaur_keuangan',
    code: 'KK-01',
    title: 'Penatausahaan Keuangan Desa',
    legalReference: 'Acuan Pasal 8 ayat (3) huruf b (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Pencatatan penerimaan dan pengeluaran kas desa (BKU)', defaultUnit: 'Transaksi' },
      { title: 'Pengurusan administrasi pendapatan dan belanja desa', defaultUnit: 'Berkas' },
    ],
  },
  {
    positionKey: 'kaur_keuangan',
    code: 'KK-02',
    title: 'Penyusunan RAK & Pertanggungjawaban',
    legalReference: 'Acuan Pasal 8 ayat (3) huruf b (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Penyusunan Rencana Anggaran Kas (RAK) Desa', defaultUnit: 'Dokumen' },
      { title: 'Penyiapan bukti dan laporan pertanggungjawaban keuangan desa', defaultUnit: 'Laporan' },
    ],
  },

  // Kaur Perencanaan
  {
    positionKey: 'kaur_perencanaan',
    code: 'KP-01',
    title: 'Penyusunan Dokumen Perencanaan Desa',
    legalReference: 'Acuan Pasal 8 ayat (3) huruf c (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Pengumpulan dan inventarisasi data pembangunan desa', defaultUnit: 'Data/Survei' },
      { title: 'Penyusunan draf RKPDes, RPJMDes, dan bahan APBDes', defaultUnit: 'Dokumen' },
    ],
  },
  {
    positionKey: 'kaur_perencanaan',
    code: 'KP-02',
    title: 'Monitoring & Pelaporan Program Pembangunan',
    legalReference: 'Acuan Pasal 8 ayat (3) huruf c (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Monitoring progres pelaksanaan kegiatan fisik/non-fisik', defaultUnit: 'Lokasi' },
      { title: 'Penyusunan laporan evaluasi pelaksanaan kegiatan pembangunan', defaultUnit: 'Laporan' },
    ],
  },

  // Kasi Pemerintahan
  {
    positionKey: 'kasi_pemerintahan',
    code: 'SPM-01',
    title: 'Tata Praja & Produk Hukum Desa',
    legalReference: 'Acuan Pasal 9 ayat (3) huruf a (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Penyusunan bahan rancangan regulasi dan produk hukum desa', defaultUnit: 'Dokumen' },
      { title: 'Pengelolaan administrasi tata praja dan kerja sama pemerintahan', defaultUnit: 'Kegiatan' },
    ],
  },
  {
    positionKey: 'kasi_pemerintahan',
    code: 'SPM-02',
    title: 'Kependudukan, Pertanahan & Trantibum',
    legalReference: 'Acuan Pasal 9 ayat (3) huruf a (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Pemutakhiran data kependudukan dan buku induk warga', defaultUnit: 'Berkas' },
      { title: 'Fasilitasi administrasi pertanahan dan batas wilayah desa', defaultUnit: 'Kegiatan' },
      { title: 'Pembinaan ketenteraman, ketertiban, dan upaya linmas', defaultUnit: 'Kegiatan' },
    ],
  },

  // Kasi Kesejahteraan
  {
    positionKey: 'kasi_kesejahteraan',
    code: 'SKS-01',
    title: 'Pembangunan Sarana & Layanan Dasar',
    legalReference: 'Acuan Pasal 9 ayat (3) huruf b (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Pendampingan pelaksanaan pembangunan sarana prasarana perdesaan', defaultUnit: 'Lokasi' },
      { title: 'Koordinasi program bidang pendidikan, kesehatan, dan sanitasi', defaultUnit: 'Kegiatan' },
    ],
  },
  {
    positionKey: 'kasi_kesejahteraan',
    code: 'SKS-02',
    title: 'Pemberdayaan Ekonomi & Sosial Warga',
    legalReference: 'Acuan Pasal 9 ayat (3) huruf b (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Sosialisasi dan pendampingan kegiatan ekonomi warga / penanggulangan kemiskinan', defaultUnit: 'Kegiatan' },
      { title: 'Koordinasi pengelolaan sumber daya alam dan lingkungan desa', defaultUnit: 'Kegiatan' },
    ],
  },

  // Kasi Pelayanan
  {
    positionKey: 'kasi_pelayanan',
    code: 'SPL-01',
    title: 'Pelayanan Administrasi & Sosial Masyarakat',
    legalReference: 'Acuan Pasal 9 ayat (3) huruf c (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Pelayanan surat pengantar dan administrasi masyarakat', defaultUnit: 'Layanan' },
      { title: 'Koordinasi kegiatan pelayanan sosial budaya dan keagamaan', defaultUnit: 'Kegiatan' },
    ],
  },
  {
    positionKey: 'kasi_pelayanan',
    code: 'SPL-02',
    title: 'Penyuluhan & Peningkatan Partisipasi',
    legalReference: 'Acuan Pasal 9 ayat (3) huruf c (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Penyuluhan dan motivasi pemenuhan hak serta kewajiban warga', defaultUnit: 'Kegiatan' },
      { title: 'Fasilitasi partisipasi ketenagakerjaan dan kegiatan kemasyarakatan', defaultUnit: 'Kegiatan' },
    ],
  },

  // Kepala Dusun
  {
    positionKey: 'kepala_dusun',
    code: 'KDS-01',
    title: 'Trantibum, Perlindungan & Kependudukan Dusun',
    legalReference: 'Acuan Pasal 10 ayat (3) huruf a (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Pemantauan ketenteraman, ketertiban, dan keamanan lingkungan dusun', defaultUnit: 'Kegiatan' },
      { title: 'Pendataan mobilitas kependudukan dan pelaporan warga dusun', defaultUnit: 'Laporan' },
      { title: 'Koordinasi kesiapsiagaan dan perlindungan masyarakat wilayah dusun', defaultUnit: 'Kegiatan' },
    ],
  },
  {
    positionKey: 'kepala_dusun',
    code: 'KDS-02',
    title: 'Pengawasan Pembangunan & Swadaya Dusun',
    legalReference: 'Acuan Pasal 10 ayat (3) huruf b–d (Permendagri 84/2015 · verifikasi Perbup 35/2016)',
    sourceNote: SOURCE_PROVENANCE,
    activities: [
      { title: 'Pengawasan kegiatan pembangunan fisik/non-fisik di wilayah dusun', defaultUnit: 'Lokasi' },
      { title: 'Penggerakan gotong royong dan kesadaran lingkungan masyarakat dusun', defaultUnit: 'Kegiatan' },
      { title: 'Fasilitasi penyampaian aspirasi dan pemberdayaan warga dusun', defaultUnit: 'Pertemuan' },
    ],
  },
];

// Initial 13 village officials provided by the user.
// Passwords are generated at seed time by removing spaces from NRP and hashing with scrypt.
export const SEED_PERANGKAT: SeedPerangkat[] = [
  { fullName: 'NURUL YAKIN PRIBADI', positionKey: 'kepala_desa', positionLabel: 'KEPALA DESA', nrpFormatted: '19910228 02 2006' },
  { fullName: 'AHMAD MURIYANTO', positionKey: 'sekretaris_desa', positionLabel: 'SEKRETARIS', nrpFormatted: '19930815 02 2006 01' },
  { fullName: 'MISCIP', positionKey: 'kasi_pemerintahan', positionLabel: 'KASIPEM', nrpFormatted: '19721212 02 2006 21' },
  { fullName: 'MOH. MUNIP', positionKey: 'kepala_dusun', positionLabel: 'KASUN', nrpFormatted: '19850814 02 2006 33' },
  { fullName: 'MUHAMMAD RONDI', positionKey: 'kasi_kesejahteraan', positionLabel: 'KASI KESRA', nrpFormatted: '19830307 02 2006 22' },
  { fullName: 'MUHAMMAD SOIM', positionKey: 'kaur_umum', positionLabel: 'KAUR UMUM', nrpFormatted: '19940428 02 2006 11' },
  { fullName: 'ROFIK', positionKey: 'kaur_keuangan', positionLabel: 'KAUR KEUANGAN', nrpFormatted: '19930722 02 2006 12' },
  { fullName: 'SAKHRUL', positionKey: 'kepala_dusun', positionLabel: 'KASUN', nrpFormatted: '19771021 02 2006 31' },
  { fullName: 'SOFYAN HADI', positionKey: 'kepala_dusun', positionLabel: 'KASUN', nrpFormatted: '19891003 02 2006 32' },
  { fullName: 'SRIALIN', positionKey: 'kasi_pelayanan', positionLabel: 'KASI PELAYANAN', nrpFormatted: '19800606 02 2006 23' },
  { fullName: 'SURAT DUDDIN', positionKey: 'kaur_perencanaan', positionLabel: 'KAUR PERENCANAAN', nrpFormatted: '19750423 02 2006 13' },
  { fullName: 'WANARSIH', positionKey: 'staf_desa', positionLabel: 'STAF DESA', nrpFormatted: '19930815 02 2006 11' },
  { fullName: 'MELIA ARISANTI', positionKey: 'staf_desa', positionLabel: 'STAF DESA', nrpFormatted: '19930815 02 2006 10' },
];
