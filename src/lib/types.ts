export type UserRole = 'admin' | 'perangkat';
export type AttendanceStatus = 'H' | 'DL' | 'S' | 'I' | 'A' | 'C';
export type RatingCategory = 'Sangat Baik' | 'Baik' | 'Cukup' | 'Kurang';

export type PaperPreset = 'F4' | 'A4' | 'Letter' | 'Legal' | 'custom';
export type PrintOrientation = 'portrait' | 'landscape';
export type PrintFontFamily = 'sans' | 'serif' | 'modern';
export type KopBorderStyle = 'double' | 'single' | 'none';
export type LogoColorMode = 'color' | 'grayscale';

export interface PrintSettings {
  paperPreset: PaperPreset;
  paperWidthCm: number;
  paperHeightCm: number;
  orientation: PrintOrientation;
  marginTopCm: number;
  marginBottomCm: number;
  marginLeftCm: number;
  marginRightCm: number;

  showKop: boolean;
  kopLine1: string;
  kopLine2: string;
  kopLine3: string;
  kopAddress: string;
  kopEmail: string;
  kopPostal: string;
  showLogo: boolean;
  logoColorMode: LogoColorMode;
  kopBorderStyle: KopBorderStyle;
  kopBold: boolean;
  kopFontSizeLine1: number;
  kopFontSizeLine2: number;
  kopFontSizeLine3: number;
  kopFontSizeAddress: number;

  fontFamily: PrintFontFamily;
  titleFontSize: number;
  bodyFontSize: number;
  signatureFontSize: number;

  showSignatures: boolean;
  signaturePlace: string;
  signatureLeftLabel: string;
  signatureLeftTitle: string;
  signatureLeftName: string;
  signatureRightTitleDaily: string;
  signatureRightNameDaily: string;
  signatureSpaceMm: number;
}

export interface AppSettings {
  id: number;
  appTitle: string;
  villageName: string;
  districtName: string;
  regencyName: string;
  identityLine: string;
  addressText: string;
  headName: string;
  headTitle: string;
  logoUrl: string | null;
  bannerUrl: string | null;
  timezone: string;
  checkInStart?: string;
  checkInEnd?: string;
  checkOutStart?: string;
  checkOutEnd?: string;
  printSettings?: PrintSettings;
}

export interface AttendanceSchedule {
  checkInStart: string;
  checkInEnd: string;
  checkOutStart: string;
  checkOutEnd: string;
}

export interface UserProfile {
  id: number;
  username: string;
  email: string | null;
  fullName: string;
  nrp: string | null;
  positionKey: string;
  positionLabel: string;
  role: UserRole;
  mustChangePassword: boolean;
  isActive: boolean;
  avatarMediaId: string | null;
}

export interface JobPosition {
  key: string;
  label: string;
  groupLabel: string;
  legalBasis: string;
  catalogMapped: boolean;
  sortOrder: number;
}

export interface TupoksiActivity {
  id: number;
  tupoksiId: number;
  title: string;
  defaultUnit: string;
  sortOrder: number;
}

export interface TupoksiItem {
  id: number;
  positionKey: string;
  code: string;
  title: string;
  legalReference: string;
  sourceNote: string;
  verificationStatus: 'draft_ringkasan' | 'terverifikasi';
  sortOrder: number;
  activities: TupoksiActivity[];
}

export interface AdminAttendanceRow {
  no: number;
  userId: number;
  nrp: string;
  fullName: string;
  positionLabel: string;
  isActive: boolean;
  avatarMediaId: string | null;
  workDate: string;
  checkInAt: string | null;
  checkInTime: string;
  checkInLat: number | null;
  checkInLng: number | null;
  checkInAccuracy: number | null;
  checkInMediaId: string | null;
  checkOutAt: string | null;
  checkOutTime: string;
  checkOutLat: number | null;
  checkOutLng: number | null;
  checkOutAccuracy: number | null;
  checkOutMediaId: string | null;
  status: AttendanceStatus | null;
  notes: string;
}

export interface PersonalAttendanceRecord {
  id: number;
  workDate: string;
  checkInAt: string | null;
  checkInTime: string;
  checkInLat: number | null;
  checkInLng: number | null;
  checkInMediaId: string | null;
  checkOutAt: string | null;
  checkOutTime: string;
  checkOutLat: number | null;
  checkOutLng: number | null;
  checkOutMediaId: string | null;
  status: AttendanceStatus | null;
  notes: string | null;
}

export interface PerformanceReport {
  id: number;
  userId: number;
  userName: string;
  userPositionLabel: string;
  userNrp: string | null;
  reportDate: string;
  section: 'A' | 'B';
  tupoksiId: number | null;
  tupoksiCode: string | null;
  tupoksiTitle: string | null;
  legalReference: string | null;
  activityId: number | null;
  activityTitle: string | null;
  assignmentSource: string | null;
  title: string;
  details: string;
  quantity: number;
  locationText: string | null;
  lat: number | null;
  lng: number | null;
  photoMediaId: string | null;
  rating: RatingCategory | null;
  ratingNote: string | null;
  ratedAt: string | null;
  createdAt: string;
}

export interface GroupedEvaluationRow {
  groupKey: string;
  tupoksiCode: string | null;
  tupoksiTitle: string;
  legalReference: string | null;
  activityTitle: string;
  totalQuantity: number;
  reportCount: number;
  ratedCount: number;
  unratedCount: number;
  averageScore: number | null;
  averageLabel: string;
  sourceReports: {
    id: number;
    reportDate: string;
    title: string;
    details: string;
    quantity: number;
    rating: string | null;
    ratingNote: string | null;
  }[];
}

export interface MonthlyEvaluationData {
  subject: {
    id: number;
    fullName: string;
    nrp: string | null;
    positionKey: string;
    positionLabel: string;
  };
  period: string;
  sectionA: GroupedEvaluationRow[];
  sectionB: GroupedEvaluationRow[];
  ratingSummary: {
    totalReports: number;
    ratedCount: number;
    unratedCount: number;
    totalScore: number;
    averageScore: number | null;
    averageCategory: string;
    formulaExplanation: string;
  };
  sectionC: {
    workingDays: number | null;
    workingDaysDisplay: string;
    presentCount: number;
    leaveCount: number | null;
    leaveCountDisplay: string;
    alphaCount: number | null;
    alphaCountDisplay: string;
    recordedBreakdown: {
      hadir: number;
      dinasLuar?: number;
      sakit: number;
      izin: number;
      cuti: number;
      alpha: number;
    };
    percentage: number | null;
    percentageDisplay: string;
    formulaExplanation: string;
  };
  metaNotes: string;
  photos: {
    reportId: number;
    reportDate: string;
    section: 'A' | 'B';
    title: string;
    details: string;
    locationText: string | null;
    photoMediaId: string;
  }[];
}

export interface AuditLogItem {
  id: number;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string | null;
  summary: string;
  createdAt: string;
}
