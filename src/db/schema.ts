import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const mediaBlobs = pgTable('media_blobs', {
  id: text('id').primaryKey(), // UUID
  mimeType: text('mime_type').notNull(),
  byteSize: integer('byte_size').notNull(),
  dataBase64: text('data_base64').notNull(),
  ownerUserId: integer('owner_user_id'),
  visibility: text('visibility').notNull().default('private_owner_or_admin'), // 'public_brand' | 'private_owner_or_admin'
  caption: text('caption'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const jobPositions = pgTable('job_positions', {
  key: text('key').primaryKey(), // e.g., 'kepala_desa', 'sekretaris_desa'
  label: text('label').notNull(),
  groupLabel: text('group_label').notNull(), // e.g., 'Pimpinan', 'Sekretariat Desa'
  legalBasis: text('legal_basis').notNull(),
  catalogMapped: boolean('catalog_mapped').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(), // Full name (normalized case-insensitive lookup) or Admin email
  email: text('email').unique(),
  fullName: text('full_name').notNull(),
  nrp: text('nrp'), // Sensitive: only exposed to owner or admin
  positionKey: text('position_key')
    .references(() => jobPositions.key)
    .notNull(),
  positionLabel: text('position_label').notNull(),
  role: text('role').notNull().default('perangkat'), // 'admin' | 'perangkat'
  passwordHash: text('password_hash').notNull(),
  mustChangePassword: boolean('must_change_password').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  avatarMediaId: text('avatar_media_id').references(() => mediaBlobs.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const sessions = pgTable('sessions', {
  id: serial('id').primaryKey(),
  tokenHash: text('token_hash').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tupoksiCatalog = pgTable('tupoksi_catalog', {
  id: serial('id').primaryKey(),
  positionKey: text('position_key')
    .references(() => jobPositions.key, { onDelete: 'cascade' })
    .notNull(),
  code: text('code').notNull(),
  title: text('title').notNull(),
  legalReference: text('legal_reference').notNull(), // e.g., Pasal/Ayat/Huruf reference
  sourceNote: text('source_note').notNull(), // Honest provenance note
  verificationStatus: text('verification_status').notNull().default('draft_ringkasan'), // 'draft_ringkasan' | 'terverifikasi'
  sortOrder: integer('sort_order').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const tupoksiActivities = pgTable('tupoksi_activities', {
  id: serial('id').primaryKey(),
  tupoksiId: integer('tupoksi_id')
    .references(() => tupoksiCatalog.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  defaultUnit: text('default_unit').notNull().default('Kegiatan'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const attendances = pgTable(
  'attendances',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    workDate: text('work_date').notNull(), // YYYY-MM-DD (Asia/Jakarta)
    checkInAt: timestamp('check_in_at'),
    checkInLat: doublePrecision('check_in_lat'),
    checkInLng: doublePrecision('check_in_lng'),
    checkInAccuracy: doublePrecision('check_in_accuracy'),
    checkInMediaId: text('check_in_media_id').references(() => mediaBlobs.id, { onDelete: 'set null' }),
    checkOutAt: timestamp('check_out_at'),
    checkOutLat: doublePrecision('check_out_lat'),
    checkOutLng: doublePrecision('check_out_lng'),
    checkOutAccuracy: doublePrecision('check_out_accuracy'),
    checkOutMediaId: text('check_out_media_id').references(() => mediaBlobs.id, { onDelete: 'set null' }),
    status: text('status'), // 'H' | 'S' | 'I' | 'A' | 'C' | null
    notes: text('notes'),
    updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('attendances_user_date_idx').on(table.userId, table.workDate)],
);

export const performanceReports = pgTable('performance_reports', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reportDate: text('report_date').notNull(), // YYYY-MM-DD (Asia/Jakarta)
  section: text('section').notNull(), // 'A' | 'B'
  tupoksiId: integer('tupoksi_id').references(() => tupoksiCatalog.id, { onDelete: 'set null' }),
  activityId: integer('activity_id').references(() => tupoksiActivities.id, { onDelete: 'set null' }),
  assignmentSource: text('assignment_source'), // Section B: Kepala Desa instruction
  title: text('title').notNull(),
  details: text('details').notNull(),
  quantity: integer('quantity').notNull().default(1),
  locationText: text('location_text'),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  photoMediaId: text('photo_media_id').references(() => mediaBlobs.id, { onDelete: 'set null' }),
  rating: text('rating'), // 'Sangat Baik' | 'Baik' | 'Cukup' | 'Kurang' | null
  ratingNote: text('rating_note'),
  ratedBy: integer('rated_by').references(() => users.id, { onDelete: 'set null' }),
  ratedAt: timestamp('rated_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const monthlyAttendanceMeta = pgTable(
  'monthly_attendance_meta',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    period: text('period').notNull(), // YYYY-MM
    workingDays: integer('working_days'), // Nullable: shown as "Belum diisi" when null
    leaveCount: integer('leave_count'), // Izin/Cuti, nullable
    alphaCount: integer('alpha_count'), // Tanpa alasan, nullable
    notes: text('notes'),
    updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('monthly_meta_user_period_idx').on(table.userId, table.period)],
);

export const appSettings = pgTable('app_settings', {
  id: integer('id').primaryKey(), // Always 1
  appTitle: text('app_title').notNull(),
  villageName: text('village_name').notNull(),
  districtName: text('district_name').notNull(),
  regencyName: text('regency_name').notNull(),
  identityLine: text('identity_line').notNull(),
  addressText: text('address_text').notNull().default('Jl. Ampera No. 87 Dusun Gumukmas. Telp.(033).Fax.(0334).'),
  headName: text('head_name').notNull().default('NURUL YAKIN PRIBADI'),
  headTitle: text('head_title').notNull().default('KEPALA DESA SUPITURANG'),
  logoUrl: text('logo_url'),
  logoMediaId: text('logo_media_id').references(() => mediaBlobs.id, { onDelete: 'set null' }),
  bannerUrl: text('banner_url'),
  bannerMediaId: text('banner_media_id').references(() => mediaBlobs.id, { onDelete: 'set null' }),
  timezone: text('timezone').notNull().default('Asia/Jakarta'),
  checkInStart: text('check_in_start').notNull().default('06:00'),
  checkInEnd: text('check_in_end').notNull().default('08:00'),
  checkOutStart: text('check_out_start').notNull().default('14:00'),
  checkOutEnd: text('check_out_end').notNull().default('24:00'),
  printSettingsJson: text('print_settings_json'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id'),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
