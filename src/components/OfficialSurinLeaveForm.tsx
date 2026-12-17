import { getThaiFiscalYear } from '../shared/leaveCalculations.ts';
import type { BootstrapData, LeaveRequest } from '../types/leave.ts';

interface OfficialSurinLeaveFormProps {
  data: BootstrapData;
  request: LeaveRequest;
}

const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

function formatThaiParts(iso: string | null | undefined): {
  day: string;
  month: string;
  yearBe: string;
  full: string;
  shortSlash: string;
} {
  if (!iso) {
    return {
      day: '..........',
      month: '..................',
      yearBe: '..........',
      full: '........................................',
      shortSlash: '........../........../..........',
    };
  }
  const clean = iso.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) {
    return {
      day: '..........',
      month: '..................',
      yearBe: '..........',
      full: '........................................',
      shortSlash: '........../........../..........',
    };
  }
  const monthName = THAI_MONTHS_FULL[m - 1] || '';
  const yearBe = String(y + 543);
  return {
    day: String(d),
    month: monthName,
    yearBe,
    full: `${d} ${monthName} ${yearBe}`,
    shortSlash: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${yearBe}`,
  };
}

function CheckboxMark({ checked, label }: { checked: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <span className="inline-flex items-center justify-center w-3.5 h-3.5 border border-slate-900 text-[10px] font-bold leading-none">
        {checked ? '✓' : ''}
      </span>
      <span>{label}</span>
    </span>
  );
}

function CircleMark({ checked, label }: { checked: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="inline-flex items-center justify-center text-[12px] font-semibold">
        ({checked ? '✓' : ' '})
      </span>
      <span>{label}</span>
    </span>
  );
}

export function OfficialSurinLeaveForm({ data, request }: OfficialSurinLeaveFormProps) {
  const emp = data.employees.find((e) => e.id === request.employeeId);
  const empType = emp
    ? data.employmentTypes.find((et) => et.id === emp.employmentTypeId)
    : undefined;
  const dept = emp ? data.departments.find((d) => d.id === emp.departmentId) : undefined;
  const pos = emp ? data.positions.find((p) => p.id === emp.positionId) : undefined;
  const lt = data.leaveTypes.find((l) => l.id === request.leaveTypeId);
  const rep = request.replacementEmployeeId
    ? data.employees.find((e) => e.id === request.replacementEmployeeId)
    : undefined;

  const isVacation = lt?.code === 'VACATION';
  const empName = emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : '....................................';
  const repName = rep ? `${rep.prefix}${rep.firstName} ${rep.lastName}` : '..................................................';
  const posTitle = pos?.titleTh || '....................................';
  const deptName = dept?.nameTh || 'กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์';

  const writtenDate = formatThaiParts(request.submittedAt || request.createdAt);
  const startDateParts = formatThaiParts(request.startDate);
  const endDateParts = formatThaiParts(request.endDate);

  const fiscalYear = getThaiFiscalYear(request.startDate);

  // Approval steps
  const approvals = data.leaveApprovals.filter((a) => a.leaveRequestId === request.id);
  const step1 = approvals.find((a) => a.stepLevel === 1);
  const step2 = approvals.find((a) => a.stepLevel === 2);

  const step1Date = step1 ? formatThaiParts(step1.actedAt) : null;
  const step2Date = step2 ? formatThaiParts(step2.actedAt) : null;

  const etCode = empType?.code;

  // Compute leave statistics in fiscal year
  const ltIdByCode = (code: string) => data.leaveTypes.find((l) => l.code === code)?.id;
  const sickLtId = ltIdByCode('SICK');
  const personalLtId = ltIdByCode('PERSONAL');
  const maternityLtId = ltIdByCode('MATERNITY');
  const vacationLtId = ltIdByCode('VACATION');

  const priorApprovedSameFy = data.leaveRequests.filter(
    (r) =>
      r.employeeId === request.employeeId &&
      r.id !== request.id &&
      r.status === 'approved' &&
      getThaiFiscalYear(r.startDate) === fiscalYear &&
      r.startDate <= request.startDate,
  );

  // Vacation numbers (FM-HUM-014)
  const vacBalance = data.leaveBalances.find(
    (b) =>
      b.employeeId === request.employeeId &&
      b.leaveTypeId === (vacationLtId ?? request.leaveTypeId) &&
      b.fiscalYear === fiscalYear,
  );
  const vacCarried = vacBalance?.carriedDays ?? 0;
  const vacEntitled = vacBalance ? vacBalance.entitledDays + vacBalance.adjustedDays : 10;
  const vacTotalEntitlement = vacCarried + vacEntitled;
  const vacUsedBefore = priorApprovedSameFy
    .filter((r) => r.leaveTypeId === (vacationLtId ?? request.leaveTypeId))
    .reduce((sum, r) => sum + r.totalDays, 0);
  const vacThisTime = request.totalDays;
  const vacCumulative = vacUsedBefore + vacThisTime;
  const vacRemaining = Math.max(0, vacTotalEntitlement - vacCumulative);

  // Sick / Personal / Maternity stats & last leave (FM-HUM-013)
  const sumPriorDays = (targetLtId?: number) =>
    targetLtId
      ? priorApprovedSameFy
          .filter((r) => r.leaveTypeId === targetLtId)
          .reduce((sum, r) => sum + r.totalDays, 0)
      : 0;

  const sickPrior = sumPriorDays(sickLtId);
  const personalPrior = sumPriorDays(personalLtId);
  const maternityPrior = sumPriorDays(maternityLtId);

  const isSick = lt?.code === 'SICK';
  const isPersonal = lt?.code === 'PERSONAL';
  const isMaternity = lt?.code === 'MATERNITY';

  const sickNow = isSick ? request.totalDays : 0;
  const personalNow = isPersonal ? request.totalDays : 0;
  const maternityNow = isMaternity ? request.totalDays : 0;

  const lastPriorOtherLeave = data.leaveRequests
    .filter(
      (r) =>
        r.employeeId === request.employeeId &&
        r.id !== request.id &&
        (r.status === 'approved' || r.status === 'pending_approver' || r.status === 'pending_head') &&
        r.startDate <= request.startDate &&
        (r.leaveTypeId === sickLtId ||
          r.leaveTypeId === personalLtId ||
          r.leaveTypeId === maternityLtId),
    )
    .sort((a, b) => b.startDate.localeCompare(a.startDate))[0];

  const lastLeaveStart = lastPriorOtherLeave ? formatThaiParts(lastPriorOtherLeave.startDate).full : '..........................';
  const lastLeaveEnd = lastPriorOtherLeave ? formatThaiParts(lastPriorOtherLeave.endDate).full : '..........................';
  const lastLeaveDays = lastPriorOtherLeave ? String(lastPriorOtherLeave.totalDays) : '............';

  if (isVacation) {
    // =========================================================================
    // FM-HUM-014 Rev.0_09/04/2015 — แบบใบลาพักผ่อน (โรงพยาบาลสุรินทร์)
    // =========================================================================
    return (
      <div className="bg-white text-slate-950 p-6 sm:p-8 border border-slate-300 rounded-lg text-[13px] leading-[1.75] font-sans">
        <div className="text-center text-base font-bold mb-3">แบบใบลาพักผ่อน</div>

        {/* Written At & Date */}
        <div className="flex flex-col items-end text-[13px] mb-3 space-y-0.5">
          <div>
            เขียนที่ <span className="border-b border-dotted border-slate-700 px-3 inline-block min-w-[170px] text-center">โรงพยาบาลสุรินทร์</span>
          </div>
          <div>
            วันที่ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[40px] text-center">{writtenDate.day}</span>
            เดือน <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[85px] text-center">{writtenDate.month}</span>
            พ.ศ. <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[55px] text-center">{writtenDate.yearBe}</span>
          </div>
        </div>

        {/* Subject & Recipient */}
        <div className="space-y-0.5 mb-3">
          <div>
            <span className="font-semibold">เรื่อง</span>{' '}
            <span className="ml-4">ขอลาพักผ่อน</span>
          </div>
          <div>
            <span className="font-semibold">เรียน</span>{' '}
            <span className="ml-4">
              {data.systemSettings['approver_position'] || 'ผู้อำนวยการโรงพยาบาลสุรินทร์'}
            </span>
          </div>
        </div>

        {/* Main Form Body */}
        <div className="space-y-1.5">
          <div className="pl-10 flex flex-wrap gap-x-3 gap-y-1">
            <span>
              ข้าพเจ้า <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[190px] font-medium">{empName}</span>
            </span>
            <span>
              ตำแหน่ง <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[180px]">{posTitle}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 pt-0.5 text-[12px]">
            <CheckboxMark checked={etCode === 'EMP01'} label="ข้าราชการ" />
            <CheckboxMark checked={etCode === 'EMP06'} label="ลูกจ้างประจำ" />
            <CheckboxMark checked={etCode === 'EMP05'} label="พนักงานราชการ" />
            <CheckboxMark checked={etCode === 'EMP02'} label="พนักงานกระทรวงสาธารณสุข" />
            <CheckboxMark checked={etCode === 'EMP03'} label="ลูกจ้างชั่วคราว" />
            {etCode === 'EMP04' && <CheckboxMark checked={true} label="จ้างเหมาบริการ" />}
          </div>

          <div className="flex flex-wrap gap-x-3">
            <span className="flex-1 min-w-[240px]">
              หน่วยงาน <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[220px]">{deptName}</span>
            </span>
            <span>
              สังกัด <span className="border-b border-dotted border-slate-700 px-3 inline-block min-w-[140px] text-center">โรงพยาบาลสุรินทร์</span>
            </span>
          </div>

          <div>
            มีวันลาพักผ่อนสะสม{' '}
            <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[45px] text-center font-mono-num font-semibold">
              {vacCarried}
            </span>{' '}
            วันทำการ มีสิทธิลาพักผ่อนประจำปีนี้อีก{' '}
            <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[45px] text-center font-mono-num font-semibold">
              {vacEntitled}
            </span>{' '}
            วันทำการ รวมเป็น{' '}
            <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[50px] text-center font-mono-num font-semibold">
              {vacTotalEntitlement}
            </span>{' '}
            วันทำการ
          </div>

          <div>
            ขอลาพักผ่อน ตั้งแต่วันที่{' '}
            <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[130px] text-center font-medium">
              {startDateParts.full}
            </span>{' '}
            ถึงวันที่{' '}
            <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[130px] text-center font-medium">
              {endDateParts.full}
            </span>
          </div>

          <div>
            มีกำหนด{' '}
            <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[45px] text-center font-mono-num font-semibold">
              {request.totalDays}
            </span>{' '}
            วัน ในระหว่างลาจะติดต่อข้าพเจ้าได้ที่{' '}
            <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[220px]">
              {request.contactInfo || '-'}
            </span>
          </div>

          <div className="pt-2 pl-10">
            ในระหว่างที่ข้าพเจ้าลาพักผ่อนมอบหมายให้{' '}
            <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[200px]">
              {repName}
            </span>{' '}
            ปฏิบัติหน้าที่แทน
          </div>

          <div className="pl-10 pb-2">
            <div>
              ลงชื่อ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[170px] text-center">{rep ? repName : ''}</span> ผู้รับมอบหมาย
            </div>
            <div className="pl-8">
              (<span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[170px] text-center">{rep ? repName : ''}</span>)
            </div>
          </div>

          {/* Applicant Signature */}
          <div className="flex justify-end pt-1 pb-3">
            <div className="text-center min-w-[230px] space-y-0.5">
              <div>ขอแสดงความนับถือ</div>
              <div className="pt-2">
                ลงชื่อ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[165px]">{empName}</span>
              </div>
              <div>
                (<span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[165px]">{empName}</span>)
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 2-Column Section: Balance Table + Verifier (Left) | Supervisor + Command (Right) */}
        <div className="grid grid-cols-12 gap-6 pt-2 items-start">
          {/* Left 6 cols: Statistics Table + Verifier */}
          <div className="col-span-6 space-y-4">
            <table className="w-full border-collapse border border-slate-900 text-center text-[11px]">
              <thead>
                <tr>
                  <th className="border border-slate-900 p-1.5 font-semibold">
                    ลามาแล้ว<br />(วันทำการ)
                  </th>
                  <th className="border border-slate-900 p-1.5 font-semibold">
                    ลาครั้งนี้<br />(วันทำการ)
                  </th>
                  <th className="border border-slate-900 p-1.5 font-semibold">
                    รวมเป็น<br />(วันทำการ)
                  </th>
                  <th className="border border-slate-900 p-1.5 font-semibold">
                    คงเหลือ<br />(วันทำการ)
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="h-8 font-mono-num font-semibold text-xs">
                  <td className="border border-slate-900 p-1">{vacUsedBefore}</td>
                  <td className="border border-slate-900 p-1">{vacThisTime}</td>
                  <td className="border border-slate-900 p-1">{vacCumulative}</td>
                  <td className="border border-slate-900 p-1">{vacRemaining}</td>
                </tr>
              </tbody>
            </table>

            <div className="space-y-1 text-[12px] pt-2">
              <div>
                ลงชื่อ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[140px] text-center">{step1 ? step1.approverName : ''}</span> ผู้ตรวจสอบ
              </div>
              <div>
                ตำแหน่ง <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[170px]">{step1 ? step1.approverPosition : ''}</span>
              </div>
              <div>
                วันที่ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[160px] text-center font-mono-num">{step1Date ? step1Date.shortSlash : ''}</span>
              </div>
            </div>
          </div>

          {/* Right 6 cols: Supervisor Comment & Final Command */}
          <div className="col-span-6 space-y-3 text-[12px]">
            <div className="space-y-1">
              <div className="font-semibold text-center">ความเห็นผู้บังคับบัญชา</div>
              <div className="border-b border-dotted border-slate-700 min-h-[22px] text-center px-1">
                {step1 ? step1.comment || (step1.action === 'approved' ? 'เห็นควรอนุญาต' : step1.action) : ''}
              </div>
              <div className="border-b border-dotted border-slate-700 min-h-[20px]" />
              <div className="pt-1">
                ลงชื่อ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[180px] text-center">{step1 ? step1.approverName : ''}</span>
              </div>
              <div>
                ตำแหน่ง <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[175px]">{step1 ? step1.approverPosition : ''}</span>
              </div>
              <div>
                วันที่ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[165px] text-center font-mono-num">{step1Date ? step1Date.shortSlash : '........../........../..........'}</span>
              </div>
            </div>

            <div className="space-y-1 pt-2">
              <div className="flex items-center gap-4">
                <span className="font-semibold">คำสั่ง</span>
                <CircleMark checked={request.status === 'approved'} label="อนุญาต" />
                <CircleMark checked={request.status === 'rejected'} label="ไม่อนุญาต" />
              </div>
              <div className="border-b border-dotted border-slate-700 min-h-[20px] px-2 text-center">
                {step2?.comment || ''}
              </div>
              <div className="pt-1">
                ลงชื่อ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[180px] text-center">{step2 ? step2.approverName : ''}</span>
              </div>
              <div>
                ตำแหน่ง <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[175px]">{step2 ? step2.approverPosition : ''}</span>
              </div>
              <div className="text-right text-[11px] font-mono-num text-slate-600 pt-2">
                FM-HUM-014 Rev.0_09/04/2015
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // FM-HUM-013 Rev.1_09/04/2015 — แบบใบลาป่วย ลาคลอดบุตร และลากิจส่วนตัว
  // ===========================================================================
  const otherReasonLine =
    !isSick && !isPersonal && !isMaternity ? ` (${lt?.nameTh}: ${request.reason})` : '';

  return (
    <div className="bg-white text-slate-950 p-6 sm:p-8 border border-slate-300 rounded-lg text-[13px] leading-[1.7] font-sans">
      <div className="text-center text-base font-bold mb-2">
        แบบใบลาป่วย ลาคลอดบุตร และลากิจส่วนตัว
      </div>

      {/* Written At & Date */}
      <div className="flex flex-col items-end text-[13px] mb-2 space-y-0.5">
        <div>
          เขียนที่ <span className="border-b border-dotted border-slate-700 px-3 inline-block min-w-[170px] text-center">โรงพยาบาลสุรินทร์</span>
        </div>
        <div>
          วันที่ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[40px] text-center">{writtenDate.day}</span>
          เดือน <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[85px] text-center">{writtenDate.month}</span>
          พ.ศ. <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[55px] text-center">{writtenDate.yearBe}</span>
        </div>
      </div>

      {/* Subject & Recipient */}
      <div className="space-y-0.5 mb-2">
        <div>
          <span className="font-semibold">เรื่อง</span>{' '}
          <span className="ml-4 border-b border-dotted border-slate-700 px-2 inline-block min-w-[190px]">
            ขออนุญาต{lt?.nameTh || 'ลา'}
          </span>
        </div>
        <div>
          <span className="font-semibold">เรียน</span>{' '}
          <span className="ml-4">
            {data.systemSettings['approver_position'] || 'ผู้อำนวยการโรงพยาบาลสุรินทร์'}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="space-y-1.5">
        <div className="pl-10 flex flex-wrap gap-x-3 gap-y-1">
          <span>
            ข้าพเจ้า <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[190px] font-medium">{empName}</span>
          </span>
          <span>
            ตำแหน่ง <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[180px]">{posTitle}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 pt-0.5 text-[12px]">
          <CheckboxMark checked={etCode === 'EMP01'} label="ข้าราชการ" />
          <CheckboxMark checked={etCode === 'EMP06'} label="ลูกจ้างประจำ" />
          <CheckboxMark checked={etCode === 'EMP05'} label="พนักงานราชการ" />
          <CheckboxMark checked={etCode === 'EMP02'} label="พนักงานกระทรวงสาธารณสุข" />
          <CheckboxMark checked={etCode === 'EMP03'} label="ลูกจ้างชั่วคราว" />
          {etCode === 'EMP04' && <CheckboxMark checked={true} label="จ้างเหมาบริการ" />}
        </div>

        <div className="flex flex-wrap gap-x-3">
          <span className="flex-1 min-w-[240px]">
            หน่วยงาน <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[220px]">{deptName}</span>
          </span>
          <span>
            สังกัด <span className="border-b border-dotted border-slate-700 px-3 inline-block min-w-[140px] text-center">โรงพยาบาลสุรินทร์</span>
          </span>
        </div>

        {/* Sick / Personal / Maternity selection */}
        <div className="space-y-0.5 pt-1">
          <div className="pl-10">
            <CircleMark checked={isSick} label="ป่วย" />
            {isSick && (
              <span className="ml-3 text-xs text-slate-800 border-b border-dotted border-slate-700 px-2">
                เนื่องจาก {request.reason}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-baseline gap-2">
            <span>ขอลา</span>
            <span className="pl-2">
              <CircleMark checked={isPersonal} label="กิจส่วนตัว" />
            </span>
            <span className="flex-1">
              เนื่องจาก{' '}
              <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[280px]">
                {isPersonal ? request.reason : otherReasonLine}
              </span>
            </span>
          </div>
          <div className="pl-10">
            <CircleMark checked={isMaternity} label="คลอดบุตร" />
            {isMaternity && (
              <span className="ml-3 text-xs text-slate-800 border-b border-dotted border-slate-700 px-2">
                {request.reason}
              </span>
            )}
          </div>
        </div>

        <div>
          ตั้งแต่วันที่{' '}
          <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[130px] text-center font-medium">
            {startDateParts.full}
          </span>{' '}
          ถึงวันที่{' '}
          <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[130px] text-center font-medium">
            {endDateParts.full}
          </span>{' '}
          มีกำหนด{' '}
          <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[40px] text-center font-mono-num font-semibold">
            {request.totalDays}
          </span>{' '}
          วัน
        </div>

        <div>
          ข้าพเจ้าได้ลา{' '}
          <CircleMark checked={lastPriorOtherLeave?.leaveTypeId === sickLtId} label="ป่วย" />{' '}
          <CircleMark checked={lastPriorOtherLeave?.leaveTypeId === personalLtId} label="กิจส่วนตัว" />{' '}
          <CircleMark checked={lastPriorOtherLeave?.leaveTypeId === maternityLtId} label="คลอดบุตร" />{' '}
          ครั้งสุดท้ายตั้งแต่วันที่{' '}
          <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[115px] text-center">
            {lastLeaveStart}
          </span>
        </div>

        <div>
          ถึงวันที่{' '}
          <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[115px] text-center">
            {lastLeaveEnd}
          </span>{' '}
          มีกำหนด{' '}
          <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[40px] text-center font-mono-num">
            {lastLeaveDays}
          </span>{' '}
          วัน ในระหว่างลาจะติดต่อข้าพเจ้าได้ที่{' '}
          <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[160px]">
            {request.contactInfo || '-'}
          </span>
        </div>

        <div className="pt-1.5 pl-10">
          ในระหว่างที่ข้าพเจ้าลาได้มอบหมายหน้าที่ให้{' '}
          <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[210px]">
            {repName}
          </span>{' '}
          ปฏิบัติหน้าที่แทน
        </div>

        <div className="pl-10">
          <div>
            ลงชื่อ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[165px] text-center">{rep ? repName : ''}</span> ผู้รับมอบ
          </div>
          <div className="pl-8">
            (<span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[165px] text-center">{rep ? repName : ''}</span>)
          </div>
        </div>

        {/* Applicant Signature */}
        <div className="flex justify-end pt-1 pb-2">
          <div className="text-center min-w-[230px] space-y-0.5">
            <div>ขอแสดงความนับถือ</div>
            <div className="pt-2">
              ลงชื่อ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[165px]">{empName}</span>
            </div>
            <div>
              (<span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[165px]">{empName}</span>)
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Section */}
      <div className="grid grid-cols-12 gap-6 pt-1 items-start">
        {/* Left 6 cols: Statistics Table + Verifier */}
        <div className="col-span-6 space-y-3">
          <div className="text-center text-xs font-semibold">
            สถิติการลาในปีงบประมาณนี้ ({fiscalYear})
          </div>
          <table className="w-full border-collapse border border-slate-900 text-center text-[11px]">
            <thead>
              <tr>
                <th className="border border-slate-900 p-1 font-semibold">ประเภทลา</th>
                <th className="border border-slate-900 p-1 font-semibold">
                  ลามาแล้ว<br />(วันทำการ)
                </th>
                <th className="border border-slate-900 p-1 font-semibold">
                  ลาครั้งนี้<br />(วันทำการ)
                </th>
                <th className="border border-slate-900 p-1 font-semibold">
                  รวมเป็น<br />(วันทำการ)
                </th>
              </tr>
            </thead>
            <tbody className="font-mono-num">
              <tr>
                <td className="border border-slate-900 p-1 font-sans">ป่วย</td>
                <td className="border border-slate-900 p-1">{sickPrior}</td>
                <td className="border border-slate-900 p-1">{sickNow || '-'}</td>
                <td className="border border-slate-900 p-1 font-semibold">{sickPrior + sickNow}</td>
              </tr>
              <tr>
                <td className="border border-slate-900 p-1 font-sans">กิจส่วนตัว</td>
                <td className="border border-slate-900 p-1">{personalPrior}</td>
                <td className="border border-slate-900 p-1">{personalNow || '-'}</td>
                <td className="border border-slate-900 p-1 font-semibold">{personalPrior + personalNow}</td>
              </tr>
              <tr>
                <td className="border border-slate-900 p-1 font-sans">คลอดบุตร</td>
                <td className="border border-slate-900 p-1">{maternityPrior}</td>
                <td className="border border-slate-900 p-1">{maternityNow || '-'}</td>
                <td className="border border-slate-900 p-1 font-semibold">{maternityPrior + maternityNow}</td>
              </tr>
            </tbody>
          </table>

          <div className="space-y-1 text-[12px] pt-2">
            <div>
              ลงชื่อ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[140px] text-center">{step1 ? step1.approverName : ''}</span> ผู้ตรวจสอบ
            </div>
            <div>
              ตำแหน่ง <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[170px]">{step1 ? step1.approverPosition : ''}</span>
            </div>
            <div>
              วันที่ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[160px] text-center font-mono-num">{step1Date ? step1Date.shortSlash : ''}</span>
            </div>
          </div>
        </div>

        {/* Right 6 cols: Supervisor Comment & Final Command */}
        <div className="col-span-6 space-y-3 text-[12px]">
          <div className="space-y-1">
            <div className="font-semibold text-center">ความเห็นผู้บังคับบัญชา</div>
            <div className="border-b border-dotted border-slate-700 min-h-[22px] text-center px-1">
              {step1 ? step1.comment || (step1.action === 'approved' ? 'เห็นควรอนุญาต' : step1.action) : ''}
            </div>
            <div className="border-b border-dotted border-slate-700 min-h-[20px]" />
            <div className="pt-1">
              ลงชื่อ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[180px] text-center">{step1 ? step1.approverName : ''}</span>
            </div>
            <div>
              ตำแหน่ง <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[175px]">{step1 ? step1.approverPosition : ''}</span>
            </div>
            <div>
              วันที่ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[165px] text-center font-mono-num">{step1Date ? step1Date.shortSlash : ''}</span>
            </div>
          </div>

          <div className="space-y-1 pt-1">
            <div className="flex items-center gap-4">
              <span className="font-semibold">คำสั่ง</span>
              <CircleMark checked={request.status === 'approved'} label="อนุญาต" />
              <CircleMark checked={request.status === 'rejected'} label="ไม่อนุญาต" />
            </div>
            <div className="pt-1">
              ลงชื่อ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[180px] text-center">{step2 ? step2.approverName : ''}</span>
            </div>
            <div>
              ตำแหน่ง <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[175px]">{step2 ? step2.approverPosition : ''}</span>
            </div>
            <div>
              วันที่ <span className="border-b border-dotted border-slate-700 px-2 inline-block min-w-[165px] text-center font-mono-num">{step2Date ? step2Date.shortSlash : ''}</span>
            </div>
            <div className="text-right text-[11px] font-mono-num text-slate-600 pt-2">
              FM-HUM-013 Rev.1_09/04/2015
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
