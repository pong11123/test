import {
  calculateLeaveDays,
  getThaiFiscalYear,
  type DayPeriod,
  type LeaveStatus,
  type UserRole,
} from '../shared/leaveCalculations.ts';
import type {
  BootstrapData,
  Employee,
  LeaveAttachmentMeta,
  LeaveBalance,
  LeavePolicy,
  LeaveRequest,
  ManpowerCheckResult,
} from '../types/leave.ts';

interface StoredAttachment extends LeaveAttachmentMeta {
  fileData: string;
}

interface StaticStore extends BootstrapData {
  attachmentsData: StoredAttachment[];
  nextId: number;
}

const STORAGE_KEY = 'surin_leave_static_db_v1';

function createInitialStaticStore(): StaticStore {
  const nowIso = new Date('2026-12-14T09:00:00Z').toISOString();
  let nextId = 1;
  const uid = () => nextId++;

  const employmentTypes = [
    {
      id: 1,
      code: 'EMP01',
      nameTh: 'ข้าราชการ',
      nameEn: 'Civil Servant',
      regulationSummary: 'ระเบียบสำนักนายกรัฐมนตรีว่าด้วยการลาของข้าราชการ พ.ศ. 2555 และฉบับแก้ไข',
      isActive: true,
      sortOrder: 1,
    },
    {
      id: 2,
      code: 'EMP02',
      nameTh: 'พนักงานกระทรวงสาธารณสุข (พกส.)',
      nameEn: 'MOPH Employee',
      regulationSummary: 'ประกาศสิทธิประโยชน์พนักงานกระทรวงสาธารณสุข (ฉบับที่มีผลบังคับใช้ปัจจุบัน)',
      isActive: true,
      sortOrder: 2,
    },
    {
      id: 3,
      code: 'EMP03',
      nameTh: 'ลูกจ้างชั่วคราว',
      nameEn: 'Temporary Employee',
      regulationSummary: 'หลักเกณฑ์ลูกจ้างชั่วคราวเงินบำรุงและเงื่อนไขการจ้างกระทรวงสาธารณสุข',
      isActive: true,
      sortOrder: 3,
    },
    {
      id: 4,
      code: 'EMP04',
      nameTh: 'จ้างเหมาบริการ',
      nameEn: 'Service Contractor',
      regulationSummary: 'ข้อกำหนดตามสัญญาจ้างและขอบเขตงาน (TOR) โรงพยาบาลสุรินทร์ (ไม่ใช้สิทธิข้าราชการอัตโนมัติ)',
      isActive: true,
      sortOrder: 4,
    },
    {
      id: 5,
      code: 'EMP05',
      nameTh: 'พนักงานราชการ',
      nameEn: 'Government Employee',
      regulationSummary: 'ประกาศคณะกรรมการบริหารพนักงานราชการ เรื่อง สิทธิประโยชน์ของพนักงานราชการ',
      isActive: true,
      sortOrder: 5,
    },
    {
      id: 6,
      code: 'EMP06',
      nameTh: 'ลูกจ้างประจำ',
      nameEn: 'Permanent Employee',
      regulationSummary: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำของส่วนราชการและหลักเกณฑ์ที่เกี่ยวข้อง',
      isActive: true,
      sortOrder: 6,
    },
  ];
  const empTypeMap = new Map(employmentTypes.map((e) => [e.code, e.id]));

  const departments = [
    {
      id: 1,
      code: 'DEPT-ELEC',
      nameTh: 'งานระบบไฟฟ้าและเครื่องกำเนิดไฟฟ้า',
      description: 'ดูแลหม้อแปลงไฟฟ้าแรงสูง ตู้ MDB และเครื่องกำเนิดไฟฟ้าสำรองฉุกเฉิน 24 ชม.',
      minStaffRequired: 2,
      isActive: true,
    },
    {
      id: 2,
      code: 'DEPT-HVAC',
      nameTh: 'งานระบบปรับอากาศและเครื่องกล',
      description: 'ดูแลระบบ Chiller ห้องผ่าตัด ห้องความดันลบ และระบบปรับอากาศอาคารผู้ป่วย',
      minStaffRequired: 2,
      isActive: true,
    },
    {
      id: 3,
      code: 'DEPT-PLUMB',
      nameTh: 'งานระบบประปาและสุขาภิบาล',
      description: 'ดูแลระบบผลิตน้ำประปา น้ำ RO ระบบบำบัดน้ำเสีย และสุขภัณฑ์โรงพยาบาล',
      minStaffRequired: 1,
      isActive: true,
    },
    {
      id: 4,
      code: 'DEPT-GAS',
      nameTh: 'งานก๊าซทางการแพทย์',
      description: 'ดูแลระบบออกซิเจนเหลว สุญญากาศ ลมอัดทางการแพทย์ และท่อส่งก๊าซหอผู้ป่วยวิกฤต',
      minStaffRequired: 2,
      isActive: true,
    },
    {
      id: 5,
      code: 'DEPT-MED',
      nameTh: 'งานเครื่องมือและอุปกรณ์ทางการแพทย์',
      description: 'สอบเทียบ บำรุงรักษาเชิงป้องกัน (PM) และซ่อมแซมเครื่องมือแพทย์เร่งด่วน',
      minStaffRequired: 2,
      isActive: true,
    },
    {
      id: 6,
      code: 'DEPT-BLDG',
      nameTh: 'งานอาคารสถานที่และซ่อมบำรุง',
      description: 'งานโยธา โครงสร้างอาคาร หลังคา ประตูอัตโนมัติ และระบบความปลอดภัยอาคาร',
      minStaffRequired: 2,
      isActive: true,
    },
    {
      id: 7,
      code: 'DEPT-ADMIN',
      nameTh: 'งานธุรการและบริหารทั่วไป',
      description: 'งานสารบรรณ พัสดุ จัดซื้อจัดจ้าง ทะเบียนครุภัณฑ์ และประสานงานบุคลากร',
      minStaffRequired: 1,
      isActive: true,
    },
  ];
  const deptMap = new Map(departments.map((d) => [d.code, d.id]));

  const positions = [
    { id: 1, titleTh: 'วิศวกรไฟฟ้าชำนาญการ', levelName: 'ชำนาญการ', isActive: true },
    { id: 2, titleTh: 'วิศวกรเครื่องกลปฏิบัติการ', levelName: 'ปฏิบัติการ', isActive: true },
    { id: 3, titleTh: 'วิศวกรชีวการแพทย์', levelName: 'ปฏิบัติการ', isActive: true },
    { id: 4, titleTh: 'นายช่างเทคนิคชำนาญงาน', levelName: 'ชำนาญงาน', isActive: true },
    { id: 5, titleTh: 'นายช่างเทคนิค', levelName: 'ปฏิบัติงาน', isActive: true },
    { id: 6, titleTh: 'นายช่างเครื่องมือแพทย์', levelName: 'ปฏิบัติงาน', isActive: true },
    { id: 7, titleTh: 'พนักงานซ่อมบำรุง', levelName: 'บริการ', isActive: true },
    { id: 8, titleTh: 'เจ้าพนักงานธุรการ', levelName: 'ปฏิบัติงาน', isActive: true },
    { id: 9, titleTh: 'พนักงานบริการด้านวิศวกรรม', levelName: 'จ้างเหมาบริการ', isActive: true },
  ];
  const posMap = new Map(positions.map((p) => [p.titleTh, p.id]));

  const leaveTypes = [
    { id: 1, code: 'SICK', nameTh: 'ลาป่วย', colorHex: '#0284C7', countWeekends: false, deductsBalance: true, isActive: true, sortOrder: 1 },
    { id: 2, code: 'PERSONAL', nameTh: 'ลากิจส่วนตัว', colorHex: '#D97706', countWeekends: false, deductsBalance: true, isActive: true, sortOrder: 2 },
    { id: 3, code: 'VACATION', nameTh: 'ลาพักผ่อน', colorHex: '#0D9488', countWeekends: false, deductsBalance: true, isActive: true, sortOrder: 3 },
    { id: 4, code: 'MATERNITY', nameTh: 'ลาคลอดบุตร', colorHex: '#DB2777', countWeekends: true, deductsBalance: true, isActive: true, sortOrder: 4 },
    { id: 5, code: 'PATERNITY', nameTh: 'ลาช่วยเหลือภริยาที่คลอดบุตร', colorHex: '#7C3AED', countWeekends: false, deductsBalance: true, isActive: true, sortOrder: 5 },
    { id: 6, code: 'ORDINATION', nameTh: 'ลาอุปสมบท / ประกอบพิธีฮัจย์', colorHex: '#B45309', countWeekends: true, deductsBalance: true, isActive: true, sortOrder: 6 },
    { id: 7, code: 'STUDY', nameTh: 'ลาศึกษา / ฝึกอบรม', colorHex: '#2563EB', countWeekends: false, deductsBalance: false, isActive: true, sortOrder: 7 },
    { id: 8, code: 'OTHER', nameTh: 'ลาประเภทอื่น', colorHex: '#475569', countWeekends: false, deductsBalance: false, isActive: true, sortOrder: 8 },
  ];
  const ltMap = new Map(leaveTypes.map((l) => [l.code, l.id]));

  const rawPolicies = [
    { emp: 'EMP01', lt: 'SICK', annual: 60, paid: 60, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: true, docNote: 'ลาป่วยตั้งแต่ 3 วันขึ้นไปต้องแนบใบรับรองแพทย์', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 ข้อ 18' },
    { emp: 'EMP01', lt: 'PERSONAL', annual: 45, paid: 45, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: false, docNote: 'ไม่บังคับ (ระบุเหตุผลชัดเจน)', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 ข้อ 21' },
    { emp: 'EMP01', lt: 'VACATION', annual: 10, paid: 10, carry: 20, minM: 6, paidStatus: 'paid' as const, doc: false, docNote: 'ไม่บังคับ (อายุงาน 10 ปีขึ้นไปสะสมได้สูงสุด 30 วัน)', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 ข้อ 23-24' },
    { emp: 'EMP01', lt: 'MATERNITY', annual: 90, paid: 90, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: true, docNote: 'แนบใบรับรองแพทย์หรือสูติบัตร', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 ข้อ 19' },
    { emp: 'EMP01', lt: 'PATERNITY', annual: 15, paid: 15, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: true, docNote: 'แนบสำเนาสูติบัตร/ทะเบียนสมรส', ref: 'ระเบียบฯ การลาข้าราชการ (ฉบับแก้ไข) ข้อ 20/1' },
    { emp: 'EMP01', lt: 'ORDINATION', annual: 120, paid: 120, carry: 0, minM: 12, paidStatus: 'paid' as const, doc: true, docNote: 'แนบหนังสือรับรองอุปสมบท/พิธีฮัจย์', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 ข้อ 27' },
    { emp: 'EMP01', lt: 'STUDY', annual: 30, paid: 30, carry: 0, minM: 12, paidStatus: 'conditional' as const, doc: true, docNote: 'แนบหนังสืออนุมัติ/กำหนดการอบรม', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 หมวด 3' },
    { emp: 'EMP02', lt: 'SICK', annual: 60, paid: 60, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: true, docNote: 'ลาป่วยตั้งแต่ 3 วันขึ้นไปแนบใบรับรองแพทย์', ref: 'ประกาศสิทธิประโยชน์ พกส. ฉบับปรับปรุงปัจจุบัน' },
    { emp: 'EMP02', lt: 'PERSONAL', annual: 45, paid: 45, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: false, docNote: 'ไม่บังคับ (ปีแรกไม่เกิน 15 วัน)', ref: 'ประกาศสิทธิประโยชน์ พกส.' },
    { emp: 'EMP02', lt: 'VACATION', annual: 10, paid: 10, carry: 5, minM: 6, paidStatus: 'paid' as const, doc: false, docNote: 'ไม่บังคับ (สะสมรวมปีปัจจุบันได้ไม่เกิน 15 วัน)', ref: 'ประกาศสิทธิประโยชน์ พกส.' },
    { emp: 'EMP02', lt: 'MATERNITY', annual: 90, paid: 45, carry: 0, minM: 0, paidStatus: 'conditional' as const, doc: true, docNote: 'แนบใบรับรองแพทย์ (รับค่าจ้าง 45 วัน + ประกันสังคม)', ref: 'ประกาศสิทธิประโยชน์ พกส.' },
    { emp: 'EMP02', lt: 'ORDINATION', annual: 120, paid: 120, carry: 0, minM: 12, paidStatus: 'paid' as const, doc: true, docNote: 'แนบหนังสือรับรองวัด/สำนักจุฬาราชมนตรี', ref: 'ประกาศสิทธิประโยชน์ พกส.' },
    { emp: 'EMP02', lt: 'STUDY', annual: 30, paid: 30, carry: 0, minM: 6, paidStatus: 'conditional' as const, doc: true, docNote: 'แนบหนังสือเชิญ/อนุมัติอบรม', ref: 'ประกาศสิทธิประโยชน์ พกส.' },
    { emp: 'EMP03', lt: 'SICK', annual: 15, paid: 15, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: true, docNote: 'ลาป่วยตั้งแต่ 3 วันขึ้นไปแนบใบรับรองแพทย์', ref: 'หลักเกณฑ์ลูกจ้างชั่วคราวเงินบำรุง สธ.' },
    { emp: 'EMP03', lt: 'PERSONAL', annual: 10, paid: 10, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: false, docNote: 'ไม่บังคับ', ref: 'หลักเกณฑ์ลูกจ้างชั่วคราวเงินบำรุง สธ.' },
    { emp: 'EMP03', lt: 'VACATION', annual: 10, paid: 10, carry: 0, minM: 6, paidStatus: 'paid' as const, doc: false, docNote: 'ต้องปฏิบัติงานครบ 6 เดือน (ไม่สะสมข้ามปี)', ref: 'หลักเกณฑ์ลูกจ้างชั่วคราวเงินบำรุง สธ.' },
    { emp: 'EMP03', lt: 'MATERNITY', annual: 90, paid: 45, carry: 0, minM: 0, paidStatus: 'conditional' as const, doc: true, docNote: 'แนบใบรับรองแพทย์ (รับค่าจ้างตามเกณฑ์ประกันสังคม)', ref: 'หลักเกณฑ์ลูกจ้างชั่วคราวเงินบำรุง สธ.' },
    { emp: 'EMP04', lt: 'SICK', annual: 0, paid: 0, carry: 0, minM: 0, paidStatus: 'unpaid' as const, doc: true, docNote: 'ต้องแจ้งหัวหน้างาน/แนบใบรับรองแพทย์และจัดหาผู้ปฏิบัติงานแทนตาม TOR', ref: 'สัญญาจ้างเหมาบริการ รพ.สุรินทร์ (ไม่รับค่าจ้างวันไม่ปฏิบัติงาน)' },
    { emp: 'EMP04', lt: 'PERSONAL', annual: 0, paid: 0, carry: 0, minM: 0, paidStatus: 'unpaid' as const, doc: false, docNote: 'หักค่าจ้างตามวันหยุดปฏิบัติงานหรือจัดผู้แทนตามสัญญา', ref: 'สัญญาจ้างเหมาบริการ รพ.สุรินทร์' },
    { emp: 'EMP04', lt: 'VACATION', annual: 0, paid: 0, carry: 0, minM: 0, paidStatus: 'unpaid' as const, doc: false, docNote: 'ไม่มีสิทธิลาพักผ่อนตามสัญญาจ้างเหมาบริการ', ref: 'สัญญาจ้างเหมาบริการ รพ.สุรินทร์' },
    { emp: 'EMP04', lt: 'OTHER', annual: 5, paid: 0, carry: 0, minM: 0, paidStatus: 'unpaid' as const, doc: true, docNote: 'บันทึกขอหยุดปฏิบัติงานตามเงื่อนไขสัญญาจ้าง', ref: 'สัญญาจ้างเหมาบริการ รพ.สุรินทร์' },
    { emp: 'EMP05', lt: 'SICK', annual: 60, paid: 60, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: true, docNote: 'ลาป่วยตั้งแต่ 3 วันขึ้นไปแนบใบรับรองแพทย์', ref: 'ประกาศคณะกรรมการบริหารพนักงานราชการ' },
    { emp: 'EMP05', lt: 'PERSONAL', annual: 10, paid: 10, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: false, docNote: 'ไม่บังคับ (ไม่เกิน 10 วันทำการต่อปี)', ref: 'ประกาศคณะกรรมการบริหารพนักงานราชการ' },
    { emp: 'EMP05', lt: 'VACATION', annual: 10, paid: 10, carry: 5, minM: 6, paidStatus: 'paid' as const, doc: false, docNote: 'ไม่บังคับ (สะสมรวมปีปัจจุบันไม่เกิน 15 วัน)', ref: 'ประกาศคณะกรรมการบริหารพนักงานราชการ' },
    { emp: 'EMP05', lt: 'MATERNITY', annual: 90, paid: 45, carry: 0, minM: 0, paidStatus: 'conditional' as const, doc: true, docNote: 'แนบใบรับรองแพทย์', ref: 'ประกาศคณะกรรมการบริหารพนักงานราชการ' },
    { emp: 'EMP06', lt: 'SICK', annual: 60, paid: 60, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: true, docNote: 'ลาป่วยตั้งแต่ 3 วันขึ้นไปแนบใบรับรองแพทย์', ref: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำ' },
    { emp: 'EMP06', lt: 'PERSONAL', annual: 45, paid: 45, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: false, docNote: 'ไม่บังคับ', ref: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำ' },
    { emp: 'EMP06', lt: 'VACATION', annual: 10, paid: 10, carry: 20, minM: 6, paidStatus: 'paid' as const, doc: false, docNote: 'ไม่บังคับ (สะสมได้ตามอายุงาน)', ref: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำ' },
    { emp: 'EMP06', lt: 'MATERNITY', annual: 90, paid: 90, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: true, docNote: 'แนบใบรับรองแพทย์', ref: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำ' },
    { emp: 'EMP06', lt: 'PATERNITY', annual: 15, paid: 15, carry: 0, minM: 0, paidStatus: 'paid' as const, doc: true, docNote: 'แนบสำเนาสูติบัตร', ref: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำ' },
  ];

  const leavePolicies: LeavePolicy[] = rawPolicies.map((p, idx) => ({
    id: idx + 1,
    employmentTypeId: empTypeMap.get(p.emp)!,
    leaveTypeId: ltMap.get(p.lt)!,
    annualQuota: p.annual,
    paidLeaveQuota: p.paid,
    carryForwardLimit: p.carry,
    minServiceMonths: p.minM,
    paidStatus: p.paidStatus,
    requireDocument: p.doc,
    documentRuleNote: p.docNote,
    effectiveFrom: '2025-10-01',
    effectiveTo: null,
    policyReference: p.ref,
    isActive: true,
    updatedBy: 'ระบบตั้งต้น รพ.สุรินทร์',
  }));

  const staffSeed = [
    { code: '48', prefix: 'นาย', fn: 'อัธยา', ln: 'วงศาประเทศ', email: 'atthaya.48@surinhosp.go.th', phone: '081-234-0048', et: 'EMP01', dept: 'DEPT-ELEC', pos: 'วิศวกรไฟฟ้าชำนาญการ', start: '2011-04-01', end: null },
    { code: '82', prefix: 'นาย', fn: 'เชิดชัย', ln: 'ตรองจิต', email: 'cherdchai.82@surinhosp.go.th', phone: '081-234-0082', et: 'EMP06', dept: 'DEPT-BLDG', pos: 'นายช่างเทคนิคชำนาญงาน', start: '2012-06-01', end: null },
    { code: '113', prefix: 'นาย', fn: 'ณัฐวุฒิ', ln: 'วันสุข', email: 'nattawut.113@surinhosp.go.th', phone: '081-234-0113', et: 'EMP01', dept: 'DEPT-HVAC', pos: 'วิศวกรเครื่องกลปฏิบัติการ', start: '2014-03-01', end: null },
    { code: '157', prefix: 'นาย', fn: 'สามัคคี', ln: 'วันสุข', email: 'samakkee.157@surinhosp.go.th', phone: '081-234-0157', et: 'EMP06', dept: 'DEPT-PLUMB', pos: 'นายช่างเทคนิคชำนาญงาน', start: '2014-10-01', end: null },
    { code: '527', prefix: 'นาย', fn: 'พลรัตน์', ln: 'ไชยรัตน์', email: 'phonrat.527@surinhosp.go.th', phone: '081-234-0527', et: 'EMP02', dept: 'DEPT-ELEC', pos: 'นายช่างเทคนิค', start: '2017-05-01', end: null },
    { code: '530', prefix: 'น.ส.', fn: 'วิพา', ln: 'แสนกล้า', email: 'wipa.530@surinhosp.go.th', phone: '081-234-0530', et: 'EMP02', dept: 'DEPT-ADMIN', pos: 'เจ้าพนักงานธุรการ', start: '2017-07-01', end: null },
    { code: '532', prefix: 'นาย', fn: 'พงษ์ทอง', ln: 'กริชกระโทก', email: 'pongthong.532@surinhosp.go.th', phone: '081-234-0532', et: 'EMP02', dept: 'DEPT-GAS', pos: 'นายช่างเทคนิค', start: '2017-08-01', end: null },
    { code: '533', prefix: 'นาย', fn: 'กฤตนัย', ln: 'ขันทอง', email: 'krittanai.533@surinhosp.go.th', phone: '081-234-0533', et: 'EMP01', dept: 'DEPT-MED', pos: 'วิศวกรชีวการแพทย์', start: '2018-01-15', end: null },
    { code: '540', prefix: 'นาย', fn: 'ธนดล', ln: 'ดาศรี', email: 'thanadon.540@surinhosp.go.th', phone: '081-234-0540', et: 'EMP02', dept: 'DEPT-GAS', pos: 'นายช่างเทคนิค', start: '2018-04-01', end: null },
    { code: '541', prefix: 'นาย', fn: 'ปิยบุตร', ln: 'สะสิริ', email: 'piyabut.541@surinhosp.go.th', phone: '081-234-0541', et: 'EMP02', dept: 'DEPT-HVAC', pos: 'นายช่างเทคนิค', start: '2018-05-01', end: null },
    { code: '543', prefix: 'นาย', fn: 'ชัยพร', ln: 'ตรองจิตด์', email: 'chaiyaporn.543@surinhosp.go.th', phone: '081-234-0543', et: 'EMP05', dept: 'DEPT-BLDG', pos: 'นายช่างเทคนิค', start: '2018-09-01', end: '2027-09-30' },
    { code: '547', prefix: 'นาย', fn: 'สุทัศน์', ln: 'แยบดี', email: 'suthat.547@surinhosp.go.th', phone: '081-234-0547', et: 'EMP06', dept: 'DEPT-ELEC', pos: 'นายช่างเทคนิคชำนาญงาน', start: '2015-10-01', end: null },
    { code: '548', prefix: 'นาย', fn: 'ยุทธการ', ln: 'สงวนดี', email: 'yutthakan.548@surinhosp.go.th', phone: '081-234-0548', et: 'EMP02', dept: 'DEPT-MED', pos: 'นายช่างเครื่องมือแพทย์', start: '2019-02-01', end: null },
    { code: '586', prefix: 'นาย', fn: 'จตุพล', ln: 'สะสิริ', email: 'jatuphon.586@surinhosp.go.th', phone: '081-234-0586', et: 'EMP03', dept: 'DEPT-PLUMB', pos: 'พนักงานซ่อมบำรุง', start: '2020-03-01', end: '2027-09-30' },
    { code: '590', prefix: 'ว่าที่ร้อยตรี ', fn: 'ชัยวัฒน์', ln: 'ชมดี', email: 'chaiwat.590@surinhosp.go.th', phone: '081-234-0590', et: 'EMP01', dept: 'DEPT-ELEC', pos: 'วิศวกรไฟฟ้าชำนาญการ', start: '2019-10-01', end: null },
    { code: '591', prefix: 'นาย', fn: 'ฉัตรชัย', ln: 'บูรณะ', email: 'chatchai.591@surinhosp.go.th', phone: '081-234-0591', et: 'EMP02', dept: 'DEPT-HVAC', pos: 'นายช่างเทคนิค', start: '2020-06-01', end: null },
    { code: '592', prefix: 'นาย', fn: 'ภานุวัฒน์', ln: 'วันสุข', email: 'panuwat.592@surinhosp.go.th', phone: '081-234-0592', et: 'EMP03', dept: 'DEPT-GAS', pos: 'พนักงานซ่อมบำรุง', start: '2021-01-15', end: '2027-09-30' },
    { code: '601', prefix: 'นาย', fn: 'เกียรติศักดิ์', ln: 'การกลจักร', email: 'kiattisak.601@surinhosp.go.th', phone: '081-234-0601', et: 'EMP02', dept: 'DEPT-MED', pos: 'นายช่างเครื่องมือแพทย์', start: '2020-10-01', end: null },
    { code: '604', prefix: 'นาย', fn: 'อุดมศักดิ์', ln: 'บุญทัน', email: 'udomsak.604@surinhosp.go.th', phone: '081-234-0604', et: 'EMP05', dept: 'DEPT-BLDG', pos: 'นายช่างเทคนิค', start: '2021-05-01', end: '2027-09-30' },
    { code: '605', prefix: 'นาย', fn: 'ปกรณ์กิต', ln: 'พิศวงศ์เทวัญ', email: 'pakornkit.605@surinhosp.go.th', phone: '081-234-0605', et: 'EMP02', dept: 'DEPT-ELEC', pos: 'นายช่างเทคนิค', start: '2021-08-01', end: null },
    { code: '606', prefix: 'นาย', fn: 'ประการ', ln: 'อยู่ลำนาน', email: 'prakarn.606@surinhosp.go.th', phone: '081-234-0606', et: 'EMP03', dept: 'DEPT-HVAC', pos: 'พนักงานซ่อมบำรุง', start: '2022-02-01', end: '2027-09-30' },
    { code: '607', prefix: 'นาย', fn: 'ณัชชนม์', ln: 'ทองปลิว', email: 'natchanon.607@surinhosp.go.th', phone: '081-234-0607', et: 'EMP02', dept: 'DEPT-MED', pos: 'นายช่างเครื่องมือแพทย์', start: '2022-04-01', end: null },
    { code: '619', prefix: 'นาย', fn: 'ปิยะณัฐ', ln: 'ทรงพระ', email: 'piyanat.619@surinhosp.go.th', phone: '081-234-0619', et: 'EMP05', dept: 'DEPT-GAS', pos: 'นายช่างเทคนิค', start: '2022-07-01', end: '2027-09-30' },
    { code: '1082', prefix: 'นาย', fn: 'จักรวัตร', ln: 'เจียมจริยธรรม', email: 'jakkawat.1082@surinhosp.go.th', phone: '081-234-1082', et: 'EMP01', dept: 'DEPT-MED', pos: 'วิศวกรชีวการแพทย์', start: '2020-11-01', end: null },
    { code: '1236', prefix: 'นาย', fn: 'เรืองสิทธิ์', ln: 'เจริญไพรัช', email: 'ruangsit.1236@surinhosp.go.th', phone: '081-234-1236', et: 'EMP02', dept: 'DEPT-ELEC', pos: 'นายช่างเทคนิค', start: '2021-09-01', end: null },
    { code: '1338', prefix: 'นาย', fn: 'พันเอก', ln: 'นครชัย', email: 'phanaek.1338@surinhosp.go.th', phone: '081-234-1338', et: 'EMP03', dept: 'DEPT-BLDG', pos: 'พนักงานซ่อมบำรุง', start: '2022-10-01', end: '2027-09-30' },
    { code: '1365', prefix: 'นาย', fn: 'อัครพล', ln: 'ห่อทรัพย์', email: 'akkaraphon.1365@surinhosp.go.th', phone: '081-234-1365', et: 'EMP02', dept: 'DEPT-HVAC', pos: 'นายช่างเทคนิค', start: '2023-01-15', end: null },
    { code: '1421', prefix: 'นาย', fn: 'นฤพนธ์', ln: 'ปีนถา', email: 'naruphon.1421@surinhosp.go.th', phone: '081-234-1421', et: 'EMP04', dept: 'DEPT-PLUMB', pos: 'พนักงานบริการด้านวิศวกรรม', start: '2025-10-01', end: '2027-09-30' },
    { code: '1435', prefix: 'นาย', fn: 'วีรชัย', ln: 'เห็นสุข', email: 'weerachai.1435@surinhosp.go.th', phone: '081-234-1435', et: 'EMP04', dept: 'DEPT-BLDG', pos: 'พนักงานบริการด้านวิศวกรรม', start: '2025-10-01', end: '2027-09-30' },
    { code: '1459', prefix: 'นางสาว', fn: 'ศุภัชญา', ln: 'ระย้างาม', email: 'suphatchaya.1459@surinhosp.go.th', phone: '081-234-1459', et: 'EMP02', dept: 'DEPT-ADMIN', pos: 'เจ้าพนักงานธุรการ', start: '2023-06-01', end: null },
    { code: '1426', prefix: 'นาย', fn: 'สัญชัย', ln: 'ครอบแก้ว', email: 'sanchai.1426@surinhosp.go.th', phone: '081-234-1426', et: 'EMP03', dept: 'DEPT-ELEC', pos: 'พนักงานซ่อมบำรุง', start: '2023-08-01', end: '2027-09-30' },
    { code: '1568', prefix: 'นาย', fn: 'ถิรธนา', ln: 'วิเศษอุตร์', email: 'thirathana.1568@surinhosp.go.th', phone: '081-234-1568', et: 'EMP05', dept: 'DEPT-MED', pos: 'นายช่างเครื่องมือแพทย์', start: '2024-02-01', end: '2027-09-30' },
    { code: '626', prefix: 'นาย', fn: 'อภิชัย', ln: 'เกิดเหลี่ยม', email: 'apichai.626@surinhosp.go.th', phone: '081-234-0626', et: 'EMP02', dept: 'DEPT-PLUMB', pos: 'นายช่างเทคนิค', start: '2022-05-01', end: null },
    { code: '627', prefix: 'นาย', fn: 'อดิศักดิ์', ln: 'บุญยง', email: 'adisak.627@surinhosp.go.th', phone: '081-234-0627', et: 'EMP03', dept: 'DEPT-BLDG', pos: 'พนักงานซ่อมบำรุง', start: '2022-09-01', end: '2027-09-30' },
    { code: '634', prefix: 'นาย', fn: 'ยุทธพงษ์', ln: 'อยู่ดี', email: 'yutthapong.634@surinhosp.go.th', phone: '081-234-0634', et: 'EMP02', dept: 'DEPT-HVAC', pos: 'นายช่างเทคนิค', start: '2023-03-01', end: null },
    { code: '628', prefix: 'นาย', fn: 'จีรวัฒน์', ln: 'คิดสุข', email: 'jeerawat.628@surinhosp.go.th', phone: '081-234-0628', et: 'EMP04', dept: 'DEPT-ELEC', pos: 'พนักงานบริการด้านวิศวกรรม', start: '2025-10-01', end: '2027-09-30' },
    { code: '1731', prefix: 'นาย', fn: 'ศราวุธ', ln: 'สันทัด', email: 'sarawut.1731@surinhosp.go.th', phone: '081-234-1731', et: 'EMP04', dept: 'DEPT-GAS', pos: 'พนักงานบริการด้านวิศวกรรม', start: '2026-01-01', end: '2027-09-30' },
    { code: '1737', prefix: 'นาง', fn: 'ผุสดี', ln: 'พระจันทร์', email: 'phussadee.1737@surinhosp.go.th', phone: '081-234-1737', et: 'EMP02', dept: 'DEPT-ADMIN', pos: 'เจ้าพนักงานธุรการ', start: '2024-05-01', end: null },
    { code: '1749', prefix: 'นาย', fn: 'นิติพงษ์', ln: 'กองทุน', email: 'nitipong.1749@surinhosp.go.th', phone: '081-234-1749', et: 'EMP04', dept: 'DEPT-HVAC', pos: 'พนักงานบริการด้านวิศวกรรม', start: '2026-02-01', end: '2027-09-30' },
    { code: '1452', prefix: 'นาย', fn: 'ณัฐวัฒน์', ln: 'แสนกล้า', email: 'nattawat.1452@surinhosp.go.th', phone: '081-234-1452', et: 'EMP03', dept: 'DEPT-MED', pos: 'นายช่างเครื่องมือแพทย์', start: '2024-08-01', end: '2027-09-30' },
  ];

  const employees: Employee[] = staffSeed.map((s, idx) => ({
    id: idx + 1,
    employeeCode: s.code,
    prefix: s.prefix,
    firstName: s.fn,
    lastName: s.ln,
    email: s.email,
    phone: s.phone,
    employmentTypeId: empTypeMap.get(s.et)!,
    departmentId: deptMap.get(s.dept)!,
    positionId: posMap.get(s.pos)!,
    startDate: s.start,
    contractEndDate: s.end,
    employmentStatus: 'active',
    photoUrl: '',
  }));
  const empCodeMap = new Map(employees.map((e) => [e.employeeCode, e]));

  const workCalendar = [
    { id: 1, holidayDate: '2026-10-13', nameTh: 'วันนวมินทรมหาราช', holidayType: 'public', fiscalYear: 2570 },
    { id: 2, holidayDate: '2026-10-23', nameTh: 'วันปิยมหาราช', holidayType: 'public', fiscalYear: 2570 },
    { id: 3, holidayDate: '2026-12-05', nameTh: 'วันคล้ายวันพระบรมราชสมภพ ร.9 / วันพ่อแห่งชาติ', holidayType: 'public', fiscalYear: 2570 },
    { id: 4, holidayDate: '2026-12-07', nameTh: 'วันหยุดชดเชยวันพ่อแห่งชาติ', holidayType: 'public', fiscalYear: 2570 },
    { id: 5, holidayDate: '2026-12-10', nameTh: 'วันรัฐธรรมนูญ', holidayType: 'public', fiscalYear: 2570 },
    { id: 6, holidayDate: '2026-12-31', nameTh: 'วันสิ้นปี', holidayType: 'public', fiscalYear: 2570 },
    { id: 7, holidayDate: '2027-01-01', nameTh: 'วันขึ้นปีใหม่', holidayType: 'public', fiscalYear: 2570 },
    { id: 8, holidayDate: '2027-02-22', nameTh: 'วันมาฆบูชา', holidayType: 'public', fiscalYear: 2570 },
    { id: 9, holidayDate: '2027-04-06', nameTh: 'วันจักรี', holidayType: 'public', fiscalYear: 2570 },
    { id: 10, holidayDate: '2027-04-13', nameTh: 'วันสงกรานต์', holidayType: 'public', fiscalYear: 2570 },
    { id: 11, holidayDate: '2027-04-14', nameTh: 'วันสงกรานต์', holidayType: 'public', fiscalYear: 2570 },
    { id: 12, holidayDate: '2027-04-15', nameTh: 'วันสงกรานต์', holidayType: 'public', fiscalYear: 2570 },
    { id: 13, holidayDate: '2027-05-04', nameTh: 'วันฉัตรมงคล', holidayType: 'public', fiscalYear: 2570 },
    { id: 14, holidayDate: '2027-06-03', nameTh: 'วันเฉลิมพระชนมพรรษาพระราชินี', holidayType: 'public', fiscalYear: 2570 },
    { id: 15, holidayDate: '2027-07-28', nameTh: 'วันเฉลิมพระชนมพรรษา ร.10', holidayType: 'public', fiscalYear: 2570 },
    { id: 16, holidayDate: '2027-08-12', nameTh: 'วันแม่แห่งชาติ', holidayType: 'public', fiscalYear: 2570 },
  ];

  const leaveBalances: LeaveBalance[] = [];
  let balId = 1;
  for (const emp of employees) {
    const matching = leavePolicies.filter((p) => p.employmentTypeId === emp.employmentTypeId);
    for (const pol of matching) {
      const isVacation = pol.leaveTypeId === ltMap.get('VACATION');
      leaveBalances.push({
        id: balId++,
        employeeId: emp.id,
        leaveTypeId: pol.leaveTypeId,
        fiscalYear: 2570,
        entitledDays: pol.annualQuota,
        carriedDays: isVacation ? Math.min(pol.carryForwardLimit, 4) : 0,
        usedDays: 0,
        pendingDays: 0,
        adjustedDays: 0,
        adjustmentReason: '',
      });
    }
  }

  const findPolicy = (empCode: string, ltCode: string) => {
    const e = empCodeMap.get(empCode)!;
    const ltId = ltMap.get(ltCode)!;
    return leavePolicies.find(
      (p) => p.employmentTypeId === e.employmentTypeId && p.leaveTypeId === ltId,
    )?.id ?? null;
  };

  const reqSeed: Array<{
    requestNo: string;
    empCode: string;
    ltCode: string;
    startDate: string;
    endDate: string;
    startPeriod: DayPeriod;
    endPeriod: DayPeriod;
    totalDays: number;
    reason: string;
    contactInfo: string;
    repCode: string;
    status: LeaveStatus;
  }> = [
    { requestNo: 'SRH-LV-2570-001', empCode: '541', ltCode: 'VACATION', startDate: '2026-12-16', endDate: '2026-12-17', startPeriod: 'full', endPeriod: 'full', totalDays: 2, reason: 'เดินทางไปทำธุระครอบครัวต่างจังหวัด', contactInfo: '081-234-0541', repCode: '113', status: 'approved' },
    { requestNo: 'SRH-LV-2570-002', empCode: '532', ltCode: 'SICK', startDate: '2026-12-15', endDate: '2026-12-16', startPeriod: 'full', endPeriod: 'full', totalDays: 2, reason: 'มีไข้สูงและพบแพทย์ที่คลินิกนอกเวลา รพ.สุรินทร์', contactInfo: '081-234-0532', repCode: '540', status: 'approved' },
    { requestNo: 'SRH-LV-2570-003', empCode: '592', ltCode: 'PERSONAL', startDate: '2026-12-16', endDate: '2026-12-18', startPeriod: 'full', endPeriod: 'full', totalDays: 3, reason: 'ติดต่อราชการอำเภอและต่อใบอนุญาตขับขี่', contactInfo: '081-234-0592', repCode: '619', status: 'pending_head' },
    { requestNo: 'SRH-LV-2570-004', empCode: '533', ltCode: 'STUDY', startDate: '2026-12-21', endDate: '2026-12-23', startPeriod: 'full', endPeriod: 'full', totalDays: 3, reason: 'เข้าร่วมอบรมเชิงปฏิบัติการมาตรฐานเครื่องมือแพทย์ ICU เขตสุขภาพที่ 9', contactInfo: '081-234-0533', repCode: '1082', status: 'pending_approver' },
    { requestNo: 'SRH-LV-2570-005', empCode: '527', ltCode: 'VACATION', startDate: '2026-12-24', endDate: '2026-12-24', startPeriod: 'afternoon', endPeriod: 'afternoon', totalDays: 0.5, reason: 'ขอลาพักผ่อนครึ่งวันบ่ายเพื่อทำธุระส่วนตัว', contactInfo: '081-234-0527', repCode: '547', status: 'pending_head' },
    { requestNo: 'SRH-LV-2570-006', empCode: '530', ltCode: 'VACATION', startDate: '2026-12-03', endDate: '2026-12-04', startPeriod: 'full', endPeriod: 'full', totalDays: 2, reason: 'ลาพักผ่อนประจำปี', contactInfo: '081-234-0530', repCode: '1459', status: 'approved' },
    { requestNo: 'SRH-LV-2570-007', empCode: '601', ltCode: 'SICK', startDate: '2026-12-08', endDate: '2026-12-11', startPeriod: 'full', endPeriod: 'full', totalDays: 3, reason: 'อาการปวดหลังเฉียบพลัน แพทย์แนะนำให้พักรักษาตัว', contactInfo: '081-234-0601', repCode: '548', status: 'revision_requested' },
  ];

  const leaveRequests: LeaveRequest[] = reqSeed.map((r, idx) => ({
    id: idx + 1,
    requestNo: r.requestNo,
    employeeId: empCodeMap.get(r.empCode)!.id,
    leaveTypeId: ltMap.get(r.ltCode)!,
    policyId: findPolicy(r.empCode, r.ltCode),
    startDate: r.startDate,
    endDate: r.endDate,
    startPeriod: r.startPeriod,
    endPeriod: r.endPeriod,
    totalDays: r.totalDays,
    reason: r.reason,
    contactInfo: r.contactInfo,
    replacementEmployeeId: empCodeMap.get(r.repCode)!.id,
    attachmentPath: '',
    status: r.status,
    submittedAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  for (const r of reqSeed) {
    const empId = empCodeMap.get(r.empCode)!.id;
    const ltId = ltMap.get(r.ltCode)!;
    const bal = leaveBalances.find((b) => b.employeeId === empId && b.leaveTypeId === ltId);
    if (bal) {
      if (r.status === 'approved') bal.usedDays += r.totalDays;
      else if (r.status === 'pending_head' || r.status === 'pending_approver') bal.pendingDays += r.totalDays;
    }
  }

  const leaveApprovals = [
    {
      id: 1,
      leaveRequestId: 1,
      stepLevel: 1,
      approverUserId: null,
      approverName: 'นายอัธยา วงศาประเทศ',
      approverPosition: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์',
      action: 'approved',
      comment: 'ตรวจสอบกำลังคนงานปรับอากาศแล้ว คงเหลือปฏิบัติงานผ่านเกณฑ์',
      manpowerSnapshot: JSON.stringify({ total: 6, overlapping: 0, remaining: 5, minRequired: 2 }),
      actedAt: nowIso,
    },
    {
      id: 2,
      leaveRequestId: 1,
      stepLevel: 2,
      approverUserId: null,
      approverName: 'ผู้อำนวยการโรงพยาบาลสุรินทร์',
      approverPosition: 'ผู้มีอำนาจอนุมัติ',
      action: 'approved',
      comment: 'อนุมัติตามเสนอ',
      manpowerSnapshot: JSON.stringify({ total: 6, overlapping: 0, remaining: 5, minRequired: 2 }),
      actedAt: nowIso,
    },
    {
      id: 3,
      leaveRequestId: 4,
      stepLevel: 1,
      approverUserId: null,
      approverName: 'นายอัธยา วงศาประเทศ',
      approverPosition: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์',
      action: 'approved',
      comment: 'เห็นควรอนุมัติ เป็นการอบรมพัฒนาทักษะเครื่องมือแพทย์ มีผู้ปฏิบัติงานแทนเรียบร้อย',
      manpowerSnapshot: JSON.stringify({ total: 6, overlapping: 0, remaining: 5, minRequired: 2 }),
      actedAt: nowIso,
    },
    {
      id: 4,
      leaveRequestId: 7,
      stepLevel: 1,
      approverUserId: null,
      approverName: 'นายอัธยา วงศาประเทศ',
      approverPosition: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์',
      action: 'revision_requested',
      comment: 'กรุณาแนบไฟล์ใบรับรองแพทย์เพิ่มเติมเนื่องจากลาป่วยครบ 3 วันทำการ',
      manpowerSnapshot: JSON.stringify({ total: 6, overlapping: 0, remaining: 5, minRequired: 2 }),
      actedAt: nowIso,
    },
  ];

  const notifications = [
    {
      id: 1,
      targetRole: 'head',
      targetEmployeeId: null,
      title: 'แจ้งเตือนคำขอลาซ้อน (งานก๊าซทางการแพทย์)',
      message: 'นายภานุวัฒน์ วันสุข (รหัส 592) ยื่นลากิจ 16-18 ธ.ค. 2569 ซ้อนกับวันลาป่วยของนายพงษ์ทอง กริชกระโทก (รหัส 532)',
      isRead: false,
      relatedRequestId: 3,
      createdAt: nowIso,
    },
    {
      id: 2,
      targetRole: 'approver',
      targetEmployeeId: null,
      title: 'คำขอลาผ่านการรับรองขั้นที่ 1 รอลงนามอนุมัติ',
      message: 'นายกฤตนัย ขันทอง (รหัส 533 · ลาศึกษา/ฝึกอบรม 3 วัน) ผ่านการพิจารณาจากหัวหน้ากลุ่มงานแล้ว',
      isRead: false,
      relatedRequestId: 4,
      createdAt: nowIso,
    },
  ];

  const auditLogs = [
    {
      id: 1,
      actorUserId: null,
      actorEmail: 'system@surinhosp.go.th',
      action: 'INITIALIZE_SYSTEM',
      entityType: 'system',
      entityId: '2570',
      details: 'นำเข้ารายชื่อบุคลากรจริง 40 ราย กลุ่มงานย่อย 7 งาน และระเบียบการลาปีงบประมาณ 2570',
      createdAt: nowIso,
    },
  ];

  nextId = 1000;

  return {
    currentUser: {
      id: 1,
      uid: 'local-surin-user',
      email: 'surin-eng@surinhosp.go.th',
      displayName: 'เจ้าหน้าที่กลุ่มงานวิศวกรรมฯ',
      role: 'admin',
      employeeId: 1,
    },
    employmentTypes,
    departments,
    positions,
    employees,
    leaveTypes,
    leavePolicies,
    leaveBalances,
    leaveRequests: [...leaveRequests].sort((a, b) => b.id - a.id),
    leaveApprovals,
    leaveAttachments: [],
    workCalendar,
    notifications,
    systemSettings: {
      head_name: 'นายอัธยา วงศาประเทศ',
      head_position: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์',
      approver_name: 'ผู้อำนวยการโรงพยาบาลสุรินทร์',
      approver_position: 'ผู้อำนวยการโรงพยาบาลสุรินทร์ (ผู้มีอำนาจอนุมัติ)',
      fiscal_year: '2570',
    },
    auditLogs,
    attachmentsData: [],
    nextId: uid(),
  };
}

function loadStore(): StaticStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as StaticStore;
    }
  } catch {
    // ignore corrupted storage
  }
  const initial = createInitialStaticStore();
  saveStore(initial);
  return initial;
}

function saveStore(store: StaticStore) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors gracefully
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function computeManpower(
  store: StaticStore,
  params: { employeeId: number; startDate: string; endDate: string; excludeRequestId?: number },
): ManpowerCheckResult {
  const emp = store.employees.find((e) => e.id === params.employeeId);
  if (!emp) throw new Error('ไม่พบข้อมูลบุคลากร');
  const dept = store.departments.find((d) => d.id === emp.departmentId);
  const deptEmployees = store.employees.filter(
    (e) => e.departmentId === emp.departmentId && e.employmentStatus === 'active',
  );
  const activeStatuses = ['pending_head', 'head_approved', 'pending_approver', 'approved'];
  const overlappingSameDept = store.leaveRequests.filter((r) => {
    if (params.excludeRequestId && r.id === params.excludeRequestId) return false;
    if (!activeStatuses.includes(r.status)) return false;
    if (!deptEmployees.some((de) => de.id === r.employeeId)) return false;
    return r.startDate <= params.endDate && r.endDate >= params.startDate;
  });

  const selfOverlap = overlappingSameDept.filter((r) => r.employeeId === params.employeeId);
  const colleagueOverlapIds = new Set(
    overlappingSameDept.filter((r) => r.employeeId !== params.employeeId).map((r) => r.employeeId),
  );
  const overlappingColleagues = deptEmployees.filter((de) => colleagueOverlapIds.has(de.id));
  const totalDeptStaff = deptEmployees.length;
  const remainingStaff = Math.max(0, totalDeptStaff - 1 - overlappingColleagues.length);
  const minRequired = dept?.minStaffRequired ?? 1;

  return {
    departmentName: dept?.nameTh ?? '-',
    totalDeptStaff,
    overlappingCount: overlappingColleagues.length,
    remainingStaff,
    minRequired,
    isBelowMinimum: remainingStaff < minRequired,
    hasSelfOverlap: selfOverlap.length > 0,
    overlappingColleagues: overlappingColleagues.map((c) => ({
      id: c.id,
      fullName: `${c.prefix}${c.firstName} ${c.lastName}`,
      employeeCode: c.employeeCode,
    })),
  };
}

export async function handleStaticApi(input: string, init: RequestInit = {}): Promise<Response> {
  const store = loadStore();
  const method = (init.method || 'GET').toUpperCase();
  const urlPath = input.split('?')[0];
  const body =
    typeof init.body === 'string' && init.body.trim().length > 0
      ? (JSON.parse(init.body) as Record<string, unknown>)
      : {};
  const genId = () => store.nextId++;
  const nowIso = () => new Date().toISOString();

  const pushAudit = (action: string, entityType: string, entityId: string, details: string) => {
    store.auditLogs.unshift({
      id: genId(),
      actorUserId: store.currentUser?.id ?? 1,
      actorEmail: store.currentUser?.email ?? 'surin-eng@surinhosp.go.th',
      action,
      entityType,
      entityId,
      details,
      createdAt: nowIso(),
    });
    if (store.auditLogs.length > 100) store.auditLogs.length = 100;
  };

  try {
    if (method === 'GET' && urlPath === '/api/bootstrap') {
      const { attachmentsData: _omit, nextId: _n, ...bootstrap } = store;
      return jsonResponse(bootstrap);
    }

    if (method === 'POST' && urlPath === '/api/session/profile') {
      const role = body.role as UserRole;
      const employeeId = (body.employeeId as number | null | undefined) ?? null;
      if (store.currentUser) {
        store.currentUser.role = role;
        store.currentUser.employeeId = employeeId;
      }
      pushAudit('CHANGE_ROLE_VIEW', 'user', String(store.currentUser?.id ?? 1), `เปลี่ยนมุมมองบทบาทเป็น ${role}`);
      saveStore(store);
      return jsonResponse({ user: store.currentUser });
    }

    if (method === 'POST' && urlPath === '/api/leaves/check-manpower') {
      const res = computeManpower(store, {
        employeeId: Number(body.employeeId),
        startDate: String(body.startDate),
        endDate: String(body.endDate),
        excludeRequestId: body.excludeRequestId ? Number(body.excludeRequestId) : undefined,
      });
      return jsonResponse(res);
    }

    if (method === 'POST' && urlPath === '/api/leaves') {
      const empId = Number(body.employeeId);
      const ltId = Number(body.leaveTypeId);
      const emp = store.employees.find((e) => e.id === empId);
      const lt = store.leaveTypes.find((l) => l.id === ltId);
      if (!emp || !lt) return jsonResponse({ error: 'ไม่พบข้อมูลบุคลากรหรือประเภทการลา' }, 400);

      const startDate = String(body.startDate);
      const endDate = String(body.endDate);
      const startPeriod = (body.startPeriod as DayPeriod) || 'full';
      const endPeriod = (body.endPeriod as DayPeriod) || 'full';
      const status = body.status === 'draft' ? 'draft' : 'pending_head';

      const calc = calculateLeaveDays({
        startDate,
        endDate,
        startPeriod,
        endPeriod,
        countWeekends: lt.countWeekends,
        holidayDates: new Set(store.workCalendar.map((h) => h.holidayDate)),
      });
      if (calc.totalDays <= 0) {
        return jsonResponse({ error: 'ช่วงวันที่ที่เลือกไม่มีวันทำการที่นับเป็นวันลาได้ กรุณาตรวจสอบปฏิทินวันหยุด' }, 400);
      }

      const manpower = computeManpower(store, { employeeId: empId, startDate, endDate });
      if (manpower.hasSelfOverlap && status === 'pending_head') {
        return jsonResponse({ error: 'พบคำขอลาซ้ำซ้อนในช่วงวันที่เดียวกัน กรุณาตรวจสอบรายการใบลาเดิม' }, 400);
      }

      const policies = store.leavePolicies.filter(
        (p) => p.employmentTypeId === emp.employmentTypeId && p.leaveTypeId === ltId && p.isActive,
      );
      const activePolicy =
        policies.find((p) => p.effectiveFrom <= startDate && (!p.effectiveTo || p.effectiveTo >= startDate)) ??
        policies[0] ??
        null;

      const fiscalYear = getThaiFiscalYear(startDate);
      let balance = store.leaveBalances.find(
        (b) => b.employeeId === empId && b.leaveTypeId === ltId && b.fiscalYear === fiscalYear,
      );
      if (!balance) {
        balance = {
          id: genId(),
          employeeId: empId,
          leaveTypeId: ltId,
          fiscalYear,
          entitledDays: activePolicy?.annualQuota ?? 0,
          carriedDays: 0,
          usedDays: 0,
          pendingDays: 0,
          adjustedDays: 0,
          adjustmentReason: '',
        };
        store.leaveBalances.push(balance);
      }

      if (status === 'pending_head' && lt.deductsBalance && (activePolicy?.annualQuota ?? 0) > 0) {
        const available =
          balance.entitledDays + balance.carriedDays + balance.adjustedDays - balance.usedDays - balance.pendingDays;
        if (calc.totalDays > available) {
          return jsonResponse(
            { error: `สิทธิวันลาคงเหลือไม่เพียงพอ (คงเหลือ ${available} วัน, ขอลา ${calc.totalDays} วัน)` },
            400,
          );
        }
      }

      const att = body.attachment as { fileName: string; mimeType: string; fileSize: number; fileData: string } | null | undefined;
      const reqId = genId();
      const requestNo = `SRH-LV-${fiscalYear}-${String(Date.now()).slice(-5)}`;
      const ts = nowIso();
      const createdReq: LeaveRequest = {
        id: reqId,
        requestNo,
        employeeId: empId,
        leaveTypeId: ltId,
        policyId: activePolicy?.id ?? null,
        startDate,
        endDate,
        startPeriod,
        endPeriod,
        totalDays: calc.totalDays,
        reason: String(body.reason || ''),
        contactInfo: String(body.contactInfo || ''),
        replacementEmployeeId: body.replacementEmployeeId ? Number(body.replacementEmployeeId) : null,
        attachmentPath: att?.fileName ?? '',
        status,
        submittedAt: status === 'pending_head' ? ts : null,
        createdAt: ts,
        updatedAt: ts,
      };
      store.leaveRequests.unshift(createdReq);

      if (att?.fileData) {
        const attId = genId();
        store.leaveAttachments.push({
          id: attId,
          leaveRequestId: reqId,
          fileName: att.fileName,
          mimeType: att.mimeType,
          fileSize: att.fileSize,
          uploadedAt: ts,
        });
        store.attachmentsData.push({
          id: attId,
          leaveRequestId: reqId,
          fileName: att.fileName,
          mimeType: att.mimeType,
          fileSize: att.fileSize,
          uploadedAt: ts,
          fileData: att.fileData,
        });
      }

      if (status === 'pending_head') {
        balance.pendingDays += calc.totalDays;
        store.leaveApprovals.push({
          id: genId(),
          leaveRequestId: reqId,
          stepLevel: 0,
          approverUserId: store.currentUser?.id ?? 1,
          approverName: `${emp.prefix}${emp.firstName} ${emp.lastName}`,
          approverPosition: 'ผู้ยื่นใบลา',
          action: 'submitted',
          comment: 'ยื่นคำขอลาเข้าสู่ระบบ',
          manpowerSnapshot: JSON.stringify(manpower),
          actedAt: ts,
        });
        store.notifications.unshift({
          id: genId(),
          targetRole: 'head',
          targetEmployeeId: null,
          title: `คำขอลาใหม่: ${emp.prefix}${emp.firstName} ${emp.lastName}`,
          message: `${lt.nameTh} ${calc.totalDays} วัน (${manpower.departmentName})`,
          isRead: false,
          relatedRequestId: reqId,
          createdAt: ts,
        });
      }

      pushAudit(
        status === 'draft' ? 'CREATE_LEAVE_DRAFT' : 'SUBMIT_LEAVE_REQUEST',
        'leave_request',
        requestNo,
        `${emp.prefix}${emp.firstName} ${emp.lastName} ${lt.nameTh} ${calc.totalDays} วัน`,
      );
      saveStore(store);
      return jsonResponse({ leaveRequest: createdReq });
    }

    const actionMatch = urlPath.match(/^\/api\/leaves\/(\d+)\/action$/);
    if (method === 'POST' && actionMatch) {
      const reqId = Number(actionMatch[1]);
      const req = store.leaveRequests.find((r) => r.id === reqId);
      if (!req) return jsonResponse({ error: 'ไม่พบคำขอลา' }, 404);
      const emp = store.employees.find((e) => e.id === req.employeeId);
      const lt = store.leaveTypes.find((l) => l.id === req.leaveTypeId);
      const fiscalYear = getThaiFiscalYear(req.startDate);
      const balance = store.leaveBalances.find(
        (b) => b.employeeId === req.employeeId && b.leaveTypeId === req.leaveTypeId && b.fiscalYear === fiscalYear,
      );
      const action = String(body.action);
      const comment = String(body.comment || '');
      const updatedFields = (body.updatedFields || {}) as Record<string, unknown>;
      const manpower = computeManpower(store, {
        employeeId: req.employeeId,
        startDate: String(updatedFields.startDate ?? req.startDate),
        endDate: String(updatedFields.endDate ?? req.endDate),
        excludeRequestId: req.id,
      });

      let nextStatus: LeaveStatus = req.status;
      let stepLevel = 1;
      let approverName = store.systemSettings['head_name'] || 'หัวหน้ากลุ่มงาน';
      let approverPosition = store.systemSettings['head_position'] || 'หัวหน้ากลุ่มงาน';
      let approvalAction = 'approved';

      if (action === 'head_approve') {
        nextStatus = 'pending_approver';
      } else if (action === 'head_reject') {
        nextStatus = 'rejected';
        approvalAction = 'rejected';
        if (balance) balance.pendingDays = Math.max(0, balance.pendingDays - req.totalDays);
      } else if (action === 'head_revision') {
        nextStatus = 'revision_requested';
        approvalAction = 'revision_requested';
        if (balance) balance.pendingDays = Math.max(0, balance.pendingDays - req.totalDays);
      } else if (action === 'final_approve') {
        nextStatus = 'approved';
        stepLevel = 2;
        approverName = store.systemSettings['approver_name'] || 'ผู้อำนวยการโรงพยาบาลสุรินทร์';
        approverPosition = store.systemSettings['approver_position'] || 'ผู้มีอำนาจอนุมัติ';
        if (balance) {
          balance.pendingDays = Math.max(0, balance.pendingDays - req.totalDays);
          balance.usedDays += req.totalDays;
        }
      } else if (action === 'final_reject') {
        nextStatus = 'rejected';
        stepLevel = 2;
        approverName = store.systemSettings['approver_name'] || 'ผู้อำนวยการโรงพยาบาลสุรินทร์';
        approverPosition = store.systemSettings['approver_position'] || 'ผู้มีอำนาจอนุมัติ';
        approvalAction = 'rejected';
        if (balance) balance.pendingDays = Math.max(0, balance.pendingDays - req.totalDays);
      } else if (action === 'final_revision') {
        nextStatus = 'revision_requested';
        stepLevel = 2;
        approverName = store.systemSettings['approver_name'] || 'ผู้อำนวยการโรงพยาบาลสุรินทร์';
        approverPosition = store.systemSettings['approver_position'] || 'ผู้มีอำนาจอนุมัติ';
        approvalAction = 'revision_requested';
        if (balance) balance.pendingDays = Math.max(0, balance.pendingDays - req.totalDays);
      } else if (action === 'cancel') {
        const prev = req.status;
        nextStatus = 'cancelled';
        stepLevel = 0;
        approverName = emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : 'ผู้ใช้งาน';
        approverPosition = 'ผู้ยื่นใบลา / ผู้ดูแลระบบ';
        approvalAction = 'cancelled';
        if (balance) {
          if (prev === 'approved') balance.usedDays = Math.max(0, balance.usedDays - req.totalDays);
          else if (prev === 'pending_head' || prev === 'pending_approver' || prev === 'head_approved') {
            balance.pendingDays = Math.max(0, balance.pendingDays - req.totalDays);
          }
        }
      } else if (action === 'submit_draft' || action === 'resubmit') {
        const startD = String(updatedFields.startDate ?? req.startDate);
        const endD = String(updatedFields.endDate ?? req.endDate);
        const startP = (updatedFields.startPeriod ?? req.startPeriod) as DayPeriod;
        const endP = (updatedFields.endPeriod ?? req.endPeriod) as DayPeriod;
        const calc = calculateLeaveDays({
          startDate: startD,
          endDate: endD,
          startPeriod: startP,
          endPeriod: endP,
          countWeekends: lt?.countWeekends ?? false,
          holidayDates: new Set(store.workCalendar.map((h) => h.holidayDate)),
        });
        req.startDate = startD;
        req.endDate = endD;
        req.startPeriod = startP;
        req.endPeriod = endP;
        req.totalDays = calc.totalDays;
        req.reason = String(updatedFields.reason ?? req.reason);
        req.contactInfo = String(updatedFields.contactInfo ?? req.contactInfo);
        req.submittedAt = nowIso();
        nextStatus = 'pending_head';
        stepLevel = 0;
        approverName = emp ? `${emp.prefix}${emp.firstName} ${emp.lastName}` : 'ผู้ยื่นใบลา';
        approverPosition = 'ผู้ยื่นใบลา';
        approvalAction = 'submitted';
        if (balance) balance.pendingDays += calc.totalDays;
      }

      req.status = nextStatus;
      req.updatedAt = nowIso();

      store.leaveApprovals.push({
        id: genId(),
        leaveRequestId: req.id,
        stepLevel,
        approverUserId: store.currentUser?.id ?? 1,
        approverName,
        approverPosition,
        action: approvalAction,
        comment,
        manpowerSnapshot: JSON.stringify(manpower),
        actedAt: nowIso(),
      });
      store.notifications.unshift({
        id: genId(),
        targetRole: nextStatus === 'pending_approver' ? 'approver' : 'staff',
        targetEmployeeId: req.employeeId,
        title: `อัปเดตสถานะใบลา ${req.requestNo}`,
        message: `${emp?.prefix ?? ''}${emp?.firstName ?? ''} ${emp?.lastName ?? ''} — สถานะ: ${nextStatus}`,
        isRead: false,
        relatedRequestId: req.id,
        createdAt: nowIso(),
      });
      pushAudit(`LEAVE_${action.toUpperCase()}`, 'leave_request', req.requestNo, `${approverName} ดำเนินการ ${action}`);
      saveStore(store);
      return jsonResponse({ ok: true, status: nextStatus });
    }

    const attMatch = urlPath.match(/^\/api\/attachments\/(\d+)$/);
    if (method === 'GET' && attMatch) {
      const att = store.attachmentsData.find((a) => a.id === Number(attMatch[1]));
      if (!att) return jsonResponse({ error: 'ไม่พบเอกสารแนบ' }, 404);
      return jsonResponse({ attachment: att });
    }

    if (method === 'POST' && urlPath === '/api/employees') {
      const code = String(body.employeeCode || '');
      if (store.employees.some((e) => e.employeeCode === code)) {
        return jsonResponse({ error: 'ไม่สามารถเพิ่มบุคลากรได้ (รหัสพนักงานอาจซ้ำ)' }, 400);
      }
      const created: Employee = {
        id: genId(),
        employeeCode: code,
        prefix: String(body.prefix || ''),
        firstName: String(body.firstName || ''),
        lastName: String(body.lastName || ''),
        email: String(body.email || ''),
        phone: String(body.phone || ''),
        employmentTypeId: Number(body.employmentTypeId),
        departmentId: Number(body.departmentId),
        positionId: Number(body.positionId),
        startDate: String(body.startDate),
        contractEndDate: body.contractEndDate ? String(body.contractEndDate) : null,
        employmentStatus: String(body.employmentStatus || 'active'),
        photoUrl: typeof body.photoUrl === 'string' ? body.photoUrl : '',
      };
      store.employees.push(created);
      const policies = store.leavePolicies.filter(
        (p) => p.employmentTypeId === created.employmentTypeId && p.isActive,
      );
      for (const p of policies) {
        store.leaveBalances.push({
          id: genId(),
          employeeId: created.id,
          leaveTypeId: p.leaveTypeId,
          fiscalYear: 2570,
          entitledDays: p.annualQuota,
          carriedDays: 0,
          usedDays: 0,
          pendingDays: 0,
          adjustedDays: 0,
          adjustmentReason: '',
        });
      }
      pushAudit('CREATE_EMPLOYEE', 'employee', created.employeeCode, `เพิ่มบุคลากรใหม่: ${created.prefix}${created.firstName} ${created.lastName}`);
      saveStore(store);
      return jsonResponse({ employee: created });
    }

    const empPhotoMatch = urlPath.match(/^\/api\/employees\/(\d+)\/photo$/);
    if (method === 'POST' && empPhotoMatch) {
      const emp = store.employees.find((e) => e.id === Number(empPhotoMatch[1]));
      if (!emp) return jsonResponse({ error: 'ไม่พบข้อมูลบุคลากร' }, 404);
      emp.photoUrl = typeof body.photoUrl === 'string' ? body.photoUrl : '';
      pushAudit('UPDATE_EMPLOYEE_PHOTO', 'employee', emp.employeeCode, `อัปเดตรูปถ่ายเจ้าหน้าที่: ${emp.prefix}${emp.firstName} ${emp.lastName}`);
      saveStore(store);
      return jsonResponse({ employee: emp });
    }

    const empMatch = urlPath.match(/^\/api\/employees\/(\d+)$/);
    if (method === 'PUT' && empMatch) {
      const emp = store.employees.find((e) => e.id === Number(empMatch[1]));
      if (!emp) return jsonResponse({ error: 'ไม่พบข้อมูลบุคลากร' }, 404);
      emp.prefix = String(body.prefix ?? emp.prefix);
      emp.firstName = String(body.firstName ?? emp.firstName);
      emp.lastName = String(body.lastName ?? emp.lastName);
      emp.email = String(body.email ?? '');
      emp.phone = String(body.phone ?? '');
      emp.employmentTypeId = Number(body.employmentTypeId);
      emp.departmentId = Number(body.departmentId);
      emp.positionId = Number(body.positionId);
      emp.startDate = String(body.startDate);
      emp.contractEndDate = body.contractEndDate ? String(body.contractEndDate) : null;
      emp.employmentStatus = String(body.employmentStatus || 'active');
      if (typeof body.photoUrl === 'string') emp.photoUrl = body.photoUrl;
      pushAudit('UPDATE_EMPLOYEE', 'employee', emp.employeeCode, `แก้ไขข้อมูลบุคลากร: ${emp.prefix}${emp.firstName} ${emp.lastName}`);
      saveStore(store);
      return jsonResponse({ employee: emp });
    }

    if (method === 'POST' && urlPath === '/api/leave-balances/adjust') {
      const reason = String(body.reason || '').trim();
      if (!reason) return jsonResponse({ error: 'กรุณาระบุเหตุผลการปรับยอดสิทธิวันลา' }, 400);
      const empId = Number(body.employeeId);
      const ltId = Number(body.leaveTypeId);
      const fy = Number(body.fiscalYear);
      let bal = store.leaveBalances.find(
        (b) => b.employeeId === empId && b.leaveTypeId === ltId && b.fiscalYear === fy,
      );
      if (bal) {
        bal.adjustedDays = Number(body.adjustedDays);
        bal.carriedDays = Number(body.carriedDays);
        bal.adjustmentReason = reason;
      } else {
        bal = {
          id: genId(),
          employeeId: empId,
          leaveTypeId: ltId,
          fiscalYear: fy,
          entitledDays: 0,
          carriedDays: Number(body.carriedDays),
          usedDays: 0,
          pendingDays: 0,
          adjustedDays: Number(body.adjustedDays),
          adjustmentReason: reason,
        };
        store.leaveBalances.push(bal);
      }
      pushAudit('ADJUST_LEAVE_BALANCE', 'leave_balance', `${empId}-${ltId}-${fy}`, `ปรับยอดวันลา เหตุผล: ${reason}`);
      saveStore(store);
      return jsonResponse({ balance: bal });
    }

    if (method === 'POST' && urlPath === '/api/departments') {
      const created = {
        id: genId(),
        code: String(body.code),
        nameTh: String(body.nameTh),
        description: String(body.description || ''),
        minStaffRequired: Number(body.minStaffRequired) || 1,
        isActive: true,
      };
      store.departments.push(created);
      pushAudit('CREATE_DEPARTMENT', 'department', created.code, `เพิ่มกลุ่มงานย่อย: ${created.nameTh}`);
      saveStore(store);
      return jsonResponse({ department: created });
    }

    const deptMatch = urlPath.match(/^\/api\/departments\/(\d+)$/);
    if (method === 'PUT' && deptMatch) {
      const dept = store.departments.find((d) => d.id === Number(deptMatch[1]));
      if (!dept) return jsonResponse({ error: 'ไม่พบกลุ่มงาน' }, 404);
      dept.nameTh = String(body.nameTh);
      dept.description = String(body.description || '');
      dept.minStaffRequired = Number(body.minStaffRequired) || 1;
      dept.isActive = body.isActive !== false;
      pushAudit('UPDATE_DEPARTMENT', 'department', dept.code, `แก้ไขกลุ่มงานย่อย: ${dept.nameTh}`);
      saveStore(store);
      return jsonResponse({ department: dept });
    }

    if (method === 'POST' && urlPath === '/api/policies') {
      const created: LeavePolicy = {
        id: genId(),
        employmentTypeId: Number(body.employmentTypeId),
        leaveTypeId: Number(body.leaveTypeId),
        annualQuota: Number(body.annualQuota),
        paidLeaveQuota: Number(body.paidLeaveQuota),
        carryForwardLimit: Number(body.carryForwardLimit) || 0,
        minServiceMonths: Number(body.minServiceMonths) || 0,
        paidStatus: (body.paidStatus as LeavePolicy['paidStatus']) || 'paid',
        requireDocument: Boolean(body.requireDocument),
        documentRuleNote: String(body.documentRuleNote || 'ไม่บังคับ'),
        effectiveFrom: String(body.effectiveFrom),
        effectiveTo: body.effectiveTo ? String(body.effectiveTo) : null,
        policyReference: String(body.policyReference || ''),
        isActive: true,
        updatedBy: store.currentUser?.email || 'admin',
      };
      store.leavePolicies.push(created);
      pushAudit('CREATE_LEAVE_POLICY', 'leave_policy', String(created.id), `สร้างนโยบายสิทธิการลาใหม่`);
      saveStore(store);
      return jsonResponse({ policy: created });
    }

    const polMatch = urlPath.match(/^\/api\/policies\/(\d+)$/);
    if (method === 'PUT' && polMatch) {
      const pol = store.leavePolicies.find((p) => p.id === Number(polMatch[1]));
      if (!pol) return jsonResponse({ error: 'ไม่พบนโยบาย' }, 404);
      pol.annualQuota = Number(body.annualQuota);
      pol.paidLeaveQuota = Number(body.paidLeaveQuota);
      pol.carryForwardLimit = Number(body.carryForwardLimit) || 0;
      pol.minServiceMonths = Number(body.minServiceMonths) || 0;
      pol.paidStatus = (body.paidStatus as LeavePolicy['paidStatus']) || 'paid';
      pol.requireDocument = Boolean(body.requireDocument);
      pol.documentRuleNote = String(body.documentRuleNote || 'ไม่บังคับ');
      pol.effectiveFrom = String(body.effectiveFrom);
      pol.effectiveTo = body.effectiveTo ? String(body.effectiveTo) : null;
      pol.policyReference = String(body.policyReference || '');
      pol.isActive = body.isActive !== false;
      pol.updatedBy = store.currentUser?.email || 'admin';
      pushAudit('UPDATE_LEAVE_POLICY', 'leave_policy', String(pol.id), `แก้ไขนโยบายสิทธิการลา ID ${pol.id}`);
      saveStore(store);
      return jsonResponse({ policy: pol });
    }

    if (method === 'POST' && urlPath === '/api/leave-types') {
      const created = {
        id: genId(),
        code: String(body.code),
        nameTh: String(body.nameTh),
        colorHex: String(body.colorHex || '#0D9488'),
        countWeekends: Boolean(body.countWeekends),
        deductsBalance: Boolean(body.deductsBalance),
        isActive: true,
        sortOrder: Number(body.sortOrder) || 99,
      };
      store.leaveTypes.push(created);
      pushAudit('CREATE_LEAVE_TYPE', 'leave_type', created.code, `เพิ่มประเภทการลา: ${created.nameTh}`);
      saveStore(store);
      return jsonResponse({ leaveType: created });
    }

    if (method === 'POST' && urlPath === '/api/holidays') {
      const created = {
        id: genId(),
        holidayDate: String(body.holidayDate),
        nameTh: String(body.nameTh),
        holidayType: String(body.holidayType || 'public'),
        fiscalYear: Number(body.fiscalYear) || 2570,
      };
      store.workCalendar.push(created);
      store.workCalendar.sort((a, b) => a.holidayDate.localeCompare(b.holidayDate));
      pushAudit('ADD_HOLIDAY', 'work_calendar', created.holidayDate, `เพิ่มวันหยุด: ${created.nameTh}`);
      saveStore(store);
      return jsonResponse({ holiday: created });
    }

    const holMatch = urlPath.match(/^\/api\/holidays\/(\d+)$/);
    if (method === 'DELETE' && holMatch) {
      store.workCalendar = store.workCalendar.filter((h) => h.id !== Number(holMatch[1]));
      saveStore(store);
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && urlPath === '/api/settings') {
      for (const [key, val] of Object.entries(body)) {
        store.systemSettings[key] = String(val);
      }
      pushAudit('UPDATE_SYSTEM_SETTINGS', 'system_settings', 'approvers', 'อัปเดตรายชื่อผู้มีอำนาจอนุมัติและตั้งค่าระบบ');
      saveStore(store);
      return jsonResponse({ ok: true });
    }

    if (method === 'POST' && urlPath === '/api/notifications/read-all') {
      store.notifications = store.notifications.map((n) => ({ ...n, isRead: true }));
      saveStore(store);
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: `ไม่พบเส้นทาง API: ${urlPath}` }, 404);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการประมวลผล' },
      400,
    );
  }
}
