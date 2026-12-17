export type UserRole = 'staff' | 'head' | 'approver' | 'admin';

export type LeaveStatus =
  | 'draft'
  | 'pending_head'
  | 'head_approved'
  | 'pending_approver'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'revision_requested';

export type DayPeriod = 'full' | 'morning' | 'afternoon';

export const ROLE_META: Record<UserRole, { label: string; description: string }> = {
  staff: {
    label: 'เจ้าหน้าที่',
    description: 'ยื่นใบลา ตรวจสอบสิทธิคงเหลือ และติดตามสถานะใบลาของตนเอง',
  },
  head: {
    label: 'หัวหน้ากลุ่มงาน',
    description: 'ตรวจสอบสิทธิ ตรวจสอบกำลังคนในงานย่อย และให้ความเห็นขั้นที่ 1',
  },
  approver: {
    label: 'ผู้มีอำนาจอนุมัติ',
    description: 'พิจารณาอนุมัติ ไม่อนุมัติ หรือส่งกลับแก้ไขขั้นที่ 2',
  },
  admin: {
    label: 'ผู้ดูแลระบบ',
    description: 'จัดการทะเบียนบุคลากร กลุ่มงาน สิทธิการลา และรายงานทั้งหมด',
  },
};

export const LEAVE_STATUS_META: Record<
  LeaveStatus,
  { label: string; tone: 'neutral' | 'warning' | 'info' | 'success' | 'danger' }
> = {
  draft: { label: 'ร่างใบลา', tone: 'neutral' },
  pending_head: { label: 'รอหัวหน้ากลุ่มงานตรวจสอบ', tone: 'warning' },
  head_approved: { label: 'หัวหน้ากลุ่มงานรับรองแล้ว', tone: 'info' },
  pending_approver: { label: 'รอผู้มีอำนาจอนุมัติ', tone: 'info' },
  approved: { label: 'อนุมัติแล้ว', tone: 'success' },
  rejected: { label: 'ไม่อนุมัติ', tone: 'danger' },
  cancelled: { label: 'ยกเลิกคำขอ', tone: 'neutral' },
  revision_requested: { label: 'ขอแก้ไขข้อมูล', tone: 'warning' },
};

export const DAY_PERIOD_LABELS: Record<DayPeriod, string> = {
  full: 'เต็มวัน',
  morning: 'ครึ่งวันเช้า',
  afternoon: 'ครึ่งวันบ่าย',
};

export function getThaiFiscalYear(dateStr: string): number {
  const [yStr, mStr] = dateStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return 2570;
  return y + 543 + (m >= 10 ? 1 : 0);
}

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function formatThaiDate(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const parts = dateStr.slice(0, 10).split('-');
  if (parts.length !== 3) return dateStr;
  const year = Number(parts[0]) + 543;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (Number.isNaN(year) || monthIdx < 0 || monthIdx > 11 || Number.isNaN(day)) return dateStr;
  return `${day} ${THAI_MONTHS_SHORT[monthIdx]} ${year}`;
}

export function formatThaiDateTime(isoStr?: string | Date | null): string {
  if (!isoStr) return '-';
  const d = typeof isoStr === 'string' ? new Date(isoStr) : isoStr;
  if (Number.isNaN(d.getTime())) return String(isoStr);
  const y = d.getFullYear() + 543;
  const m = THAI_MONTHS_SHORT[d.getMonth()];
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${m} ${y} ${hh}:${mm} น.`;
}

export interface LeaveDaysCalculationResult {
  totalDays: number;
  countedDates: string[];
  skippedWeekendCount: number;
  skippedHolidayCount: number;
}

export function calculateLeaveDays(params: {
  startDate: string;
  endDate: string;
  startPeriod: DayPeriod;
  endPeriod: DayPeriod;
  countWeekends: boolean;
  holidayDates: Set<string> | string[];
}): LeaveDaysCalculationResult {
  const { startDate, endDate, startPeriod, endPeriod, countWeekends } = params;
  const holidaySet =
    params.holidayDates instanceof Set ? params.holidayDates : new Set(params.holidayDates);

  if (!startDate || !endDate || endDate < startDate) {
    return { totalDays: 0, countedDates: [], skippedWeekendCount: 0, skippedHolidayCount: 0 };
  }

  const countedDates: string[] = [];
  let skippedWeekendCount = 0;
  let skippedHolidayCount = 0;

  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const current = new Date(Date.UTC(sy, sm - 1, sd));
  const end = new Date(Date.UTC(ey, em - 1, ed));

  while (current <= end) {
    const iso = current.toISOString().slice(0, 10);
    const dayOfWeek = current.getUTCDay(); // 0=Sun, 6=Sat
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
    const isHoliday = holidaySet.has(iso);

    if (!countWeekends && isWeekend) {
      skippedWeekendCount += 1;
    } else if (!countWeekends && isHoliday) {
      skippedHolidayCount += 1;
    } else {
      countedDates.push(iso);
    }
    current.setUTCDate(current.getUTCDate() + 1);
  }

  if (countedDates.length === 0) {
    return { totalDays: 0, countedDates: [], skippedWeekendCount, skippedHolidayCount };
  }

  let totalDays = countedDates.length;

  if (startDate === endDate) {
    if (startPeriod !== 'full' || endPeriod !== 'full') {
      totalDays = 0.5;
    }
  } else {
    if (countedDates.includes(startDate) && startPeriod === 'afternoon') {
      totalDays -= 0.5;
    }
    if (countedDates.includes(endDate) && endPeriod === 'morning') {
      totalDays -= 0.5;
    }
  }

  return {
    totalDays: Math.max(0, totalDays),
    countedDates,
    skippedWeekendCount,
    skippedHolidayCount,
  };
}

export function computeServiceMonths(startDate: string, referenceDate: string): number {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ry, rm, rd] = referenceDate.split('-').map(Number);
  if (!sy || !ry) return 0;
  let months = (ry - sy) * 12 + (rm - sm);
  if (rd < sd) months -= 1;
  return Math.max(0, months);
}
