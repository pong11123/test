import { count } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  departments,
  employees,
  employmentTypes,
  leaveApprovals,
  leaveBalances,
  leavePolicies,
  leaveRequests,
  leaveTypes,
  notifications,
  positions,
  staffReplacements,
  systemSettings,
  workCalendar,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeedData(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeedIfEmpty().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  await seedPromise;
}

async function runSeedIfEmpty(): Promise<void> {
  const existing = await db.select({ total: count() }).from(employmentTypes);
  if ((existing[0]?.total ?? 0) > 0) {
    return;
  }

  // 1. ประเภทการจ้างงาน 6 ประเภท
  const empTypes = await db
    .insert(employmentTypes)
    .values([
      {
        code: 'EMP01',
        nameTh: 'ข้าราชการ',
        nameEn: 'Civil Servant',
        regulationSummary: 'ระเบียบสำนักนายกรัฐมนตรีว่าด้วยการลาของข้าราชการ พ.ศ. 2555 และฉบับแก้ไข',
        sortOrder: 1,
      },
      {
        code: 'EMP02',
        nameTh: 'พนักงานกระทรวงสาธารณสุข (พกส.)',
        nameEn: 'MOPH Employee',
        regulationSummary: 'ประกาศสิทธิประโยชน์พนักงานกระทรวงสาธารณสุข (ฉบับที่มีผลบังคับใช้ปัจจุบัน)',
        sortOrder: 2,
      },
      {
        code: 'EMP03',
        nameTh: 'ลูกจ้างชั่วคราว',
        nameEn: 'Temporary Employee',
        regulationSummary: 'หลักเกณฑ์ลูกจ้างชั่วคราวเงินบำรุงและเงื่อนไขการจ้างกระทรวงสาธารณสุข',
        sortOrder: 3,
      },
      {
        code: 'EMP04',
        nameTh: 'จ้างเหมาบริการ',
        nameEn: 'Service Contractor',
        regulationSummary: 'ข้อกำหนดตามสัญญาจ้างและขอบเขตงาน (TOR) โรงพยาบาลสุรินทร์ (ไม่ใช้สิทธิข้าราชการอัตโนมัติ)',
        sortOrder: 4,
      },
      {
        code: 'EMP05',
        nameTh: 'พนักงานราชการ',
        nameEn: 'Government Employee',
        regulationSummary: 'ประกาศคณะกรรมการบริหารพนักงานราชการ เรื่อง สิทธิประโยชน์ของพนักงานราชการ',
        sortOrder: 5,
      },
      {
        code: 'EMP06',
        nameTh: 'ลูกจ้างประจำ',
        nameEn: 'Permanent Employee',
        regulationSummary: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำของส่วนราชการและหลักเกณฑ์ที่เกี่ยวข้อง',
        sortOrder: 6,
      },
    ])
    .returning();

  const empTypeMap = new Map(empTypes.map((e) => [e.code, e.id]));

  // 2. กลุ่มงานย่อย 7 งาน
  const deptRows = await db
    .insert(departments)
    .values([
      {
        code: 'DEPT-ELEC',
        nameTh: 'งานระบบไฟฟ้าและเครื่องกำเนิดไฟฟ้า',
        description: 'ดูแลหม้อแปลงไฟฟ้าแรงสูง ตู้ MDB และเครื่องกำเนิดไฟฟ้าสำรองฉุกเฉิน 24 ชม.',
        minStaffRequired: 2,
      },
      {
        code: 'DEPT-HVAC',
        nameTh: 'งานระบบปรับอากาศและเครื่องกล',
        description: 'ดูแลระบบ Chiller ห้องผ่าตัด ห้องความดันลบ และระบบปรับอากาศอาคารผู้ป่วย',
        minStaffRequired: 2,
      },
      {
        code: 'DEPT-PLUMB',
        nameTh: 'งานระบบประปาและสุขาภิบาล',
        description: 'ดูแลระบบผลิตน้ำประปา น้ำ RO ระบบบำบัดน้ำเสีย และสุขภัณฑ์โรงพยาบาล',
        minStaffRequired: 1,
      },
      {
        code: 'DEPT-GAS',
        nameTh: 'งานก๊าซทางการแพทย์',
        description: 'ดูแลระบบออกซิเจนเหลว สุญญากาศ ลมอัดทางการแพทย์ และท่อส่งก๊าซหอผู้ป่วยวิกฤต',
        minStaffRequired: 2,
      },
      {
        code: 'DEPT-MED',
        nameTh: 'งานเครื่องมือและอุปกรณ์ทางการแพทย์',
        description: 'สอบเทียบ บำรุงรักษาเชิงป้องกัน (PM) และซ่อมแซมเครื่องมือแพทย์เร่งด่วน',
        minStaffRequired: 2,
      },
      {
        code: 'DEPT-BLDG',
        nameTh: 'งานอาคารสถานที่และซ่อมบำรุง',
        description: 'งานโยธา โครงสร้างอาคาร หลังคา ประตูอัตโนมัติ และระบบความปลอดภัยอาคาร',
        minStaffRequired: 2,
      },
      {
        code: 'DEPT-ADMIN',
        nameTh: 'งานธุรการและบริหารทั่วไป',
        description: 'งานสารบรรณ พัสดุ จัดซื้อจัดจ้าง ทะเบียนครุภัณฑ์ และประสานงานบุคลากร',
        minStaffRequired: 1,
      },
    ])
    .returning();

  const deptMap = new Map(deptRows.map((d) => [d.code, d.id]));

  // 3. ตำแหน่งบุคลากร
  const posRows = await db
    .insert(positions)
    .values([
      { titleTh: 'วิศวกรไฟฟ้าชำนาญการ', levelName: 'ชำนาญการ' },
      { titleTh: 'วิศวกรเครื่องกลปฏิบัติการ', levelName: 'ปฏิบัติการ' },
      { titleTh: 'วิศวกรชีวการแพทย์', levelName: 'ปฏิบัติการ' },
      { titleTh: 'นายช่างเทคนิคชำนาญงาน', levelName: 'ชำนาญงาน' },
      { titleTh: 'นายช่างเทคนิค', levelName: 'ปฏิบัติงาน' },
      { titleTh: 'นายช่างเครื่องมือแพทย์', levelName: 'ปฏิบัติงาน' },
      { titleTh: 'พนักงานซ่อมบำรุง', levelName: 'บริการ' },
      { titleTh: 'เจ้าพนักงานธุรการ', levelName: 'ปฏิบัติงาน' },
      { titleTh: 'พนักงานบริการด้านวิศวกรรม', levelName: 'จ้างเหมาบริการ' },
    ])
    .returning();

  const posMap = new Map(posRows.map((p) => [p.titleTh, p.id]));

  // 4. ประเภทการลา 8 ประเภท
  const ltRows = await db
    .insert(leaveTypes)
    .values([
      { code: 'SICK', nameTh: 'ลาป่วย', colorHex: '#0284C7', countWeekends: false, deductsBalance: true, sortOrder: 1 },
      { code: 'PERSONAL', nameTh: 'ลากิจส่วนตัว', colorHex: '#D97706', countWeekends: false, deductsBalance: true, sortOrder: 2 },
      { code: 'VACATION', nameTh: 'ลาพักผ่อน', colorHex: '#0D9488', countWeekends: false, deductsBalance: true, sortOrder: 3 },
      { code: 'MATERNITY', nameTh: 'ลาคลอดบุตร', colorHex: '#DB2777', countWeekends: true, deductsBalance: true, sortOrder: 4 },
      { code: 'PATERNITY', nameTh: 'ลาช่วยเหลือภริยาที่คลอดบุตร', colorHex: '#7C3AED', countWeekends: false, deductsBalance: true, sortOrder: 5 },
      { code: 'ORDINATION', nameTh: 'ลาอุปสมบท / ประกอบพิธีฮัจย์', colorHex: '#B45309', countWeekends: true, deductsBalance: true, sortOrder: 6 },
      { code: 'STUDY', nameTh: 'ลาศึกษา / ฝึกอบรม', colorHex: '#2563EB', countWeekends: false, deductsBalance: false, sortOrder: 7 },
      { code: 'OTHER', nameTh: 'ลาประเภทอื่น', colorHex: '#475569', countWeekends: false, deductsBalance: false, sortOrder: 8 },
    ])
    .returning();

  const ltMap = new Map(ltRows.map((l) => [l.code, l.id]));

  // 5. นโยบายสิทธิการลา (Leave Policies) แยกตามประเภทการจ้างงาน
  const policiesToSeed = [
    // EMP01 ข้าราชการ
    { emp: 'EMP01', lt: 'SICK', annual: 60, paid: 60, carry: 0, minM: 0, paidStatus: 'paid', doc: true, docNote: 'ลาป่วยตั้งแต่ 3 วันขึ้นไปต้องแนบใบรับรองแพทย์', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 ข้อ 18' },
    { emp: 'EMP01', lt: 'PERSONAL', annual: 45, paid: 45, carry: 0, minM: 0, paidStatus: 'paid', doc: false, docNote: 'ไม่บังคับ (ระบุเหตุผลชัดเจน)', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 ข้อ 21' },
    { emp: 'EMP01', lt: 'VACATION', annual: 10, paid: 10, carry: 20, minM: 6, paidStatus: 'paid', doc: false, docNote: 'ไม่บังคับ (อายุงาน 10 ปีขึ้นไปสะสมได้สูงสุด 30 วัน)', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 ข้อ 23-24' },
    { emp: 'EMP01', lt: 'MATERNITY', annual: 90, paid: 90, carry: 0, minM: 0, paidStatus: 'paid', doc: true, docNote: 'แนบใบรับรองแพทย์หรือสูติบัตร', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 ข้อ 19' },
    { emp: 'EMP01', lt: 'PATERNITY', annual: 15, paid: 15, carry: 0, minM: 0, paidStatus: 'paid', doc: true, docNote: 'แนบสำเนาสูติบัตร/ทะเบียนสมรส', ref: 'ระเบียบฯ การลาข้าราชการ (ฉบับแก้ไข) ข้อ 20/1' },
    { emp: 'EMP01', lt: 'ORDINATION', annual: 120, paid: 120, carry: 0, minM: 12, paidStatus: 'paid', doc: true, docNote: 'แนบหนังสือรับรองอุปสมบท/พิธีฮัจย์', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 ข้อ 27' },
    { emp: 'EMP01', lt: 'STUDY', annual: 30, paid: 30, carry: 0, minM: 12, paidStatus: 'conditional', doc: true, docNote: 'แนบหนังสืออนุมัติ/กำหนดการอบรม', ref: 'ระเบียบฯ การลาข้าราชการ พ.ศ. 2555 หมวด 3' },

    // EMP02 พกส.
    { emp: 'EMP02', lt: 'SICK', annual: 60, paid: 60, carry: 0, minM: 0, paidStatus: 'paid', doc: true, docNote: 'ลาป่วยตั้งแต่ 3 วันขึ้นไปแนบใบรับรองแพทย์', ref: 'ประกาศสิทธิประโยชน์ พกส. ฉบับปรับปรุงปัจจุบัน' },
    { emp: 'EMP02', lt: 'PERSONAL', annual: 45, paid: 45, carry: 0, minM: 0, paidStatus: 'paid', doc: false, docNote: 'ไม่บังคับ (ปีแรกไม่เกิน 15 วัน)', ref: 'ประกาศสิทธิประโยชน์ พกส.' },
    { emp: 'EMP02', lt: 'VACATION', annual: 10, paid: 10, carry: 5, minM: 6, paidStatus: 'paid', doc: false, docNote: 'ไม่บังคับ (สะสมรวมปีปัจจุบันได้ไม่เกิน 15 วัน)', ref: 'ประกาศสิทธิประโยชน์ พกส.' },
    { emp: 'EMP02', lt: 'MATERNITY', annual: 90, paid: 45, carry: 0, minM: 0, paidStatus: 'conditional', doc: true, docNote: 'แนบใบรับรองแพทย์ (รับค่าจ้าง 45 วัน + ประกันสังคม)', ref: 'ประกาศสิทธิประโยชน์ พกส.' },
    { emp: 'EMP02', lt: 'ORDINATION', annual: 120, paid: 120, carry: 0, minM: 12, paidStatus: 'paid', doc: true, docNote: 'แนบหนังสือรับรองวัด/สำนักจุฬาราชมนตรี', ref: 'ประกาศสิทธิประโยชน์ พกส.' },
    { emp: 'EMP02', lt: 'STUDY', annual: 30, paid: 30, carry: 0, minM: 6, paidStatus: 'conditional', doc: true, docNote: 'แนบหนังสือเชิญ/อนุมัติอบรม', ref: 'ประกาศสิทธิประโยชน์ พกส.' },

    // EMP03 ลูกจ้างชั่วคราว
    { emp: 'EMP03', lt: 'SICK', annual: 15, paid: 15, carry: 0, minM: 0, paidStatus: 'paid', doc: true, docNote: 'ลาป่วยตั้งแต่ 3 วันขึ้นไปแนบใบรับรองแพทย์', ref: 'หลักเกณฑ์ลูกจ้างชั่วคราวเงินบำรุง สธ.' },
    { emp: 'EMP03', lt: 'PERSONAL', annual: 10, paid: 10, carry: 0, minM: 0, paidStatus: 'paid', doc: false, docNote: 'ไม่บังคับ', ref: 'หลักเกณฑ์ลูกจ้างชั่วคราวเงินบำรุง สธ.' },
    { emp: 'EMP03', lt: 'VACATION', annual: 10, paid: 10, carry: 0, minM: 6, paidStatus: 'paid', doc: false, docNote: 'ต้องปฏิบัติงานครบ 6 เดือน (ไม่สะสมข้ามปี)', ref: 'หลักเกณฑ์ลูกจ้างชั่วคราวเงินบำรุง สธ.' },
    { emp: 'EMP03', lt: 'MATERNITY', annual: 90, paid: 45, carry: 0, minM: 0, paidStatus: 'conditional', doc: true, docNote: 'แนบใบรับรองแพทย์ (รับค่าจ้างตามเกณฑ์ประกันสังคม)', ref: 'หลักเกณฑ์ลูกจ้างชั่วคราวเงินบำรุง สธ.' },

    // EMP04 จ้างเหมาบริการ (ตามสัญญาจ้างเท่านั้น!)
    { emp: 'EMP04', lt: 'SICK', annual: 0, paid: 0, carry: 0, minM: 0, paidStatus: 'unpaid', doc: true, docNote: 'ต้องแจ้งหัวหน้างาน/แนบใบรับรองแพทย์และจัดหาผู้ปฏิบัติงานแทนตาม TOR', ref: 'สัญญาจ้างเหมาบริการ รพ.สุรินทร์ (ไม่รับค่าจ้างวันไม่ปฏิบัติงาน)' },
    { emp: 'EMP04', lt: 'PERSONAL', annual: 0, paid: 0, carry: 0, minM: 0, paidStatus: 'unpaid', doc: false, docNote: 'หักค่าจ้างตามวันหยุดปฏิบัติงานหรือจัดผู้แทนตามสัญญา', ref: 'สัญญาจ้างเหมาบริการ รพ.สุรินทร์' },
    { emp: 'EMP04', lt: 'VACATION', annual: 0, paid: 0, carry: 0, minM: 0, paidStatus: 'unpaid', doc: false, docNote: 'ไม่มีสิทธิลาพักผ่อนตามสัญญาจ้างเหมาบริการ', ref: 'สัญญาจ้างเหมาบริการ รพ.สุรินทร์' },
    { emp: 'EMP04', lt: 'OTHER', annual: 5, paid: 0, carry: 0, minM: 0, paidStatus: 'unpaid', doc: true, docNote: 'บันทึกขอหยุดปฏิบัติงานตามเงื่อนไขสัญญาจ้าง', ref: 'สัญญาจ้างเหมาบริการ รพ.สุรินทร์' },

    // EMP05 พนักงานราชการ
    { emp: 'EMP05', lt: 'SICK', annual: 60, paid: 60, carry: 0, minM: 0, paidStatus: 'paid', doc: true, docNote: 'ลาป่วยตั้งแต่ 3 วันขึ้นไปแนบใบรับรองแพทย์', ref: 'ประกาศคณะกรรมการบริหารพนักงานราชการ' },
    { emp: 'EMP05', lt: 'PERSONAL', annual: 10, paid: 10, carry: 0, minM: 0, paidStatus: 'paid', doc: false, docNote: 'ไม่บังคับ (ไม่เกิน 10 วันทำการต่อปี)', ref: 'ประกาศคณะกรรมการบริหารพนักงานราชการ' },
    { emp: 'EMP05', lt: 'VACATION', annual: 10, paid: 10, carry: 5, minM: 6, paidStatus: 'paid', doc: false, docNote: 'ไม่บังคับ (สะสมรวมปีปัจจุบันไม่เกิน 15 วัน)', ref: 'ประกาศคณะกรรมการบริหารพนักงานราชการ' },
    { emp: 'EMP05', lt: 'MATERNITY', annual: 90, paid: 45, carry: 0, minM: 0, paidStatus: 'conditional', doc: true, docNote: 'แนบใบรับรองแพทย์', ref: 'ประกาศคณะกรรมการบริหารพนักงานราชการ' },

    // EMP06 ลูกจ้างประจำ
    { emp: 'EMP06', lt: 'SICK', annual: 60, paid: 60, carry: 0, minM: 0, paidStatus: 'paid', doc: true, docNote: 'ลาป่วยตั้งแต่ 3 วันขึ้นไปแนบใบรับรองแพทย์', ref: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำ' },
    { emp: 'EMP06', lt: 'PERSONAL', annual: 45, paid: 45, carry: 0, minM: 0, paidStatus: 'paid', doc: false, docNote: 'ไม่บังคับ', ref: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำ' },
    { emp: 'EMP06', lt: 'VACATION', annual: 10, paid: 10, carry: 20, minM: 6, paidStatus: 'paid', doc: false, docNote: 'ไม่บังคับ (สะสมได้ตามอายุงาน)', ref: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำ' },
    { emp: 'EMP06', lt: 'MATERNITY', annual: 90, paid: 90, carry: 0, minM: 0, paidStatus: 'paid', doc: true, docNote: 'แนบใบรับรองแพทย์', ref: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำ' },
    { emp: 'EMP06', lt: 'PATERNITY', annual: 15, paid: 15, carry: 0, minM: 0, paidStatus: 'paid', doc: true, docNote: 'แนบสำเนาสูติบัตร', ref: 'ระเบียบกระทรวงการคลังว่าด้วยลูกจ้างประจำ' },
  ];

  const insertedPolicies = await db
    .insert(leavePolicies)
    .values(
      policiesToSeed.map((p) => ({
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
      })),
    )
    .returning();

  // 6. ทะเบียนบุคลากรจริง 40 ราย กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์ โรงพยาบาลสุรินทร์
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

  const insertedEmps = await db
    .insert(employees)
    .values(
      staffSeed.map((s) => ({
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
      })),
    )
    .returning();

  const empCodeMap = new Map(insertedEmps.map((e) => [e.employeeCode, e]));

  // 7. วันหยุดราชการ ปีงบประมาณ 2570 (ต.ค. 2569 - ก.ย. 2570)
  await db.insert(workCalendar).values([
    { holidayDate: '2026-10-13', nameTh: 'วันนวมินทรมหาราช', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2026-10-23', nameTh: 'วันปิยมหาราช', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2026-12-05', nameTh: 'วันคล้ายวันพระบรมราชสมภพ ร.9 / วันพ่อแห่งชาติ', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2026-12-07', nameTh: 'วันหยุดชดเชยวันพ่อแห่งชาติ', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2026-12-10', nameTh: 'วันรัฐธรรมนูญ', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2026-12-31', nameTh: 'วันสิ้นปี', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2027-01-01', nameTh: 'วันขึ้นปีใหม่', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2027-02-22', nameTh: 'วันมาฆบูชา', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2027-04-06', nameTh: 'วันจักรี', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2027-04-13', nameTh: 'วันสงกรานต์', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2027-04-14', nameTh: 'วันสงกรานต์', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2027-04-15', nameTh: 'วันสงกรานต์', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2027-05-04', nameTh: 'วันฉัตรมงคล', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2027-06-03', nameTh: 'วันเฉลิมพระชนมพรรษาพระราชินี', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2027-07-28', nameTh: 'วันเฉลิมพระชนมพรรษา ร.10', holidayType: 'public', fiscalYear: 2570 },
    { holidayDate: '2027-08-12', nameTh: 'วันแม่แห่งชาติ', holidayType: 'public', fiscalYear: 2570 },
  ]);

  // 8. ยอดสิทธิการลาประจำปีงบประมาณ 2570
  const balanceValues: Array<typeof leaveBalances.$inferInsert> = [];
  for (const emp of insertedEmps) {
    const matchingPolicies = insertedPolicies.filter(
      (p) => p.employmentTypeId === emp.employmentTypeId,
    );
    for (const pol of matchingPolicies) {
      const isVacation = pol.leaveTypeId === ltMap.get('VACATION');
      const carried = isVacation ? Math.min(pol.carryForwardLimit, 4) : 0;
      balanceValues.push({
        employeeId: emp.id,
        leaveTypeId: pol.leaveTypeId,
        fiscalYear: 2570,
        entitledDays: pol.annualQuota,
        carriedDays: carried,
        usedDays: 0,
        pendingDays: 0,
        adjustedDays: 0,
        adjustmentReason: '',
      });
    }
  }
  await db.insert(leaveBalances).values(balanceValues);

  // 9. ตัวอย่างคำขอลาจริงอ้างอิงรายชื่อเจ้าหน้าที่จริง
  const findPolicy = (empCode: string, ltCode: string) => {
    const e = empCodeMap.get(empCode)!;
    const ltId = ltMap.get(ltCode)!;
    return insertedPolicies.find(
      (p) => p.employmentTypeId === e.employmentTypeId && p.leaveTypeId === ltId,
    )?.id;
  };

  const reqSeed = [
    // 1. อนุมัติแล้ว - ลาวันนี้ (16 ธ.ค. 2569) งานระบบปรับอากาศ
    {
      requestNo: 'SRH-LV-2570-001',
      empCode: '541',
      ltCode: 'VACATION',
      startDate: '2026-12-16',
      endDate: '2026-12-17',
      startPeriod: 'full',
      endPeriod: 'full',
      totalDays: 2,
      reason: 'เดินทางไปทำธุระครอบครัวต่างจังหวัด',
      contactInfo: '081-234-0541',
      repCode: '113',
      status: 'approved',
    },
    // 2. อนุมัติแล้ว - ลาวันนี้ (16 ธ.ค. 2569) งานก๊าซทางการแพทย์
    {
      requestNo: 'SRH-LV-2570-002',
      empCode: '532',
      ltCode: 'SICK',
      startDate: '2026-12-15',
      endDate: '2026-12-16',
      startPeriod: 'full',
      endPeriod: 'full',
      totalDays: 2,
      reason: 'มีไข้สูงและพบแพทย์ที่คลินิกนอกเวลา รพ.สุรินทร์',
      contactInfo: '081-234-0532',
      repCode: '540',
      status: 'approved',
    },
    // 3. รอหัวหน้ากลุ่มงานตรวจสอบ - งานก๊าซทางการแพทย์ (ลาซ้อนวันที่ 16-18 ธ.ค.)
    {
      requestNo: 'SRH-LV-2570-003',
      empCode: '592',
      ltCode: 'PERSONAL',
      startDate: '2026-12-16',
      endDate: '2026-12-18',
      startPeriod: 'full',
      endPeriod: 'full',
      totalDays: 3,
      reason: 'ติดต่อราชการอำเภอและต่อใบอนุญาตขับขี่',
      contactInfo: '081-234-0592',
      repCode: '619',
      status: 'pending_head',
    },
    // 4. รอผู้มีอำนาจอนุมัติ (ขั้น 2) - หัวหน้ากลุ่มงานรับรองแล้ว
    {
      requestNo: 'SRH-LV-2570-004',
      empCode: '533',
      ltCode: 'STUDY',
      startDate: '2026-12-21',
      endDate: '2026-12-23',
      startPeriod: 'full',
      endPeriod: 'full',
      totalDays: 3,
      reason: 'เข้าร่วมอบรมเชิงปฏิบัติการมาตรฐานเครื่องมือแพทย์ ICU เขตสุขภาพที่ 9',
      contactInfo: '081-234-0533',
      repCode: '1082',
      status: 'pending_approver',
    },
    // 5. รอหัวหน้ากลุ่มงานตรวจสอบ - ลาครึ่งวัน งานระบบไฟฟ้า
    {
      requestNo: 'SRH-LV-2570-005',
      empCode: '527',
      ltCode: 'VACATION',
      startDate: '2026-12-24',
      endDate: '2026-12-24',
      startPeriod: 'afternoon',
      endPeriod: 'afternoon',
      totalDays: 0.5,
      reason: 'ขอลาพักผ่อนครึ่งวันบ่ายเพื่อทำธุระส่วนตัว',
      contactInfo: '081-234-0527',
      repCode: '547',
      status: 'pending_head',
    },
    // 6. อนุมัติแล้วเมื่อต้นเดือน
    {
      requestNo: 'SRH-LV-2570-006',
      empCode: '530',
      ltCode: 'VACATION',
      startDate: '2026-12-03',
      endDate: '2026-12-04',
      startPeriod: 'full',
      endPeriod: 'full',
      totalDays: 2,
      reason: 'ลาพักผ่อนประจำปี',
      contactInfo: '081-234-0530',
      repCode: '1459',
      status: 'approved',
    },
    // 7. ขอแก้ไขข้อมูล (revision_requested)
    {
      requestNo: 'SRH-LV-2570-007',
      empCode: '601',
      ltCode: 'SICK',
      startDate: '2026-12-08',
      endDate: '2026-12-11',
      startPeriod: 'full',
      endPeriod: 'full',
      totalDays: 3,
      reason: 'อาการปวดหลังเฉียบพลัน แพทย์แนะนำให้พักรักษาตัว',
      contactInfo: '081-234-0601',
      repCode: '548',
      status: 'revision_requested',
    },
  ];

  const insertedReqs = await db
    .insert(leaveRequests)
    .values(
      reqSeed.map((r) => ({
        requestNo: r.requestNo,
        employeeId: empCodeMap.get(r.empCode)!.id,
        leaveTypeId: ltMap.get(r.ltCode)!,
        policyId: findPolicy(r.empCode, r.ltCode) ?? null,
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
        submittedAt: new Date('2026-12-14T09:00:00Z'),
      })),
    )
    .returning();

  const reqNoMap = new Map(insertedReqs.map((r) => [r.requestNo, r]));

  // อัปเดตยอด usedDays / pendingDays ใน leave_balances ให้ตรงกับคำขอตั้งต้น
  for (const r of reqSeed) {
    const empId = empCodeMap.get(r.empCode)!.id;
    const ltId = ltMap.get(r.ltCode)!;
    const targetBal = balanceValues.find((b) => b.employeeId === empId && b.leaveTypeId === ltId);
    if (targetBal) {
      if (r.status === 'approved') {
        await db
          .update(leaveBalances)
          .set({ usedDays: r.totalDays })
          .where(
            (await import('drizzle-orm')).and(
              (await import('drizzle-orm')).eq(leaveBalances.employeeId, empId),
              (await import('drizzle-orm')).eq(leaveBalances.leaveTypeId, ltId),
            ),
          );
      } else if (r.status === 'pending_head' || r.status === 'pending_approver') {
        await db
          .update(leaveBalances)
          .set({ pendingDays: r.totalDays })
          .where(
            (await import('drizzle-orm')).and(
              (await import('drizzle-orm')).eq(leaveBalances.employeeId, empId),
              (await import('drizzle-orm')).eq(leaveBalances.leaveTypeId, ltId),
            ),
          );
      }
    }
  }

  // 10. ประวัติการอนุมัติขั้น 1 และ 2 สำหรับตัวอย่างที่ดำเนินการแล้ว
  await db.insert(leaveApprovals).values([
    {
      leaveRequestId: reqNoMap.get('SRH-LV-2570-001')!.id,
      stepLevel: 1,
      approverName: 'นายอัธยา วงศาประเทศ',
      approverPosition: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์',
      action: 'approved',
      comment: 'ตรวจสอบกำลังคนงานปรับอากาศแล้ว คงเหลือปฏิบัติงานผ่านเกณฑ์',
      manpowerSnapshot: JSON.stringify({ total: 6, overlapping: 0, remaining: 5, minRequired: 2 }),
    },
    {
      leaveRequestId: reqNoMap.get('SRH-LV-2570-001')!.id,
      stepLevel: 2,
      approverName: 'ผู้อำนวยการโรงพยาบาลสุรินทร์',
      approverPosition: 'ผู้มีอำนาจอนุมัติ',
      action: 'approved',
      comment: 'อนุมัติตามเสนอ',
      manpowerSnapshot: JSON.stringify({ total: 6, overlapping: 0, remaining: 5, minRequired: 2 }),
    },
    {
      leaveRequestId: reqNoMap.get('SRH-LV-2570-004')!.id,
      stepLevel: 1,
      approverName: 'นายอัธยา วงศาประเทศ',
      approverPosition: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์',
      action: 'approved',
      comment: 'เห็นควรอนุมัติ เป็นการอบรมพัฒนาทักษะเครื่องมือแพทย์ มีผู้ปฏิบัติงานแทนเรียบร้อย',
      manpowerSnapshot: JSON.stringify({ total: 6, overlapping: 0, remaining: 5, minRequired: 2 }),
    },
    {
      leaveRequestId: reqNoMap.get('SRH-LV-2570-007')!.id,
      stepLevel: 1,
      approverName: 'นายอัธยา วงศาประเทศ',
      approverPosition: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์',
      action: 'revision_requested',
      comment: 'กรุณาแนบไฟล์ใบรับรองแพทย์เพิ่มเติมเนื่องจากลาป่วยครบ 3 วันทำการ',
      manpowerSnapshot: JSON.stringify({ total: 6, overlapping: 0, remaining: 5, minRequired: 2 }),
    },
  ]);

  // 11. ผู้ปฏิบัติงานแทน
  await db.insert(staffReplacements).values(
    insertedReqs
      .filter((r) => r.replacementEmployeeId !== null)
      .map((r) => ({
        leaveRequestId: r.id,
        replacementEmployeeId: r.replacementEmployeeId!,
        acknowledged: true,
        note: 'รับทราบการปฏิบัติงานแทนตามเวรประจำวัน',
      })),
  );

  // 12. ตั้งค่าระบบ (ผู้มีอำนาจอนุมัติ 2 ระดับ & ปีงบประมาณ)
  await db.insert(systemSettings).values([
    { settingKey: 'head_name', settingValue: 'นายอัธยา วงศาประเทศ' },
    { settingKey: 'head_position', settingValue: 'หัวหน้ากลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์' },
    { settingKey: 'approver_name', settingValue: 'ผู้อำนวยการโรงพยาบาลสุรินทร์' },
    { settingKey: 'approver_position', settingValue: 'ผู้อำนวยการโรงพยาบาลสุรินทร์ (ผู้มีอำนาจอนุมัติ)' },
    { settingKey: 'fiscal_year', settingValue: '2570' },
  ]);

  // 13. แจ้งเตือนเริ่มต้น
  await db.insert(notifications).values([
    {
      targetRole: 'head',
      title: 'แจ้งเตือนคำขอลาซ้อน (งานก๊าซทางการแพทย์)',
      message: 'นายภานุวัฒน์ วันสุข (รหัส 592) ยื่นลากิจ 16-18 ธ.ค. 2569 ซ้อนกับวันลาป่วยของนายพงษ์ทอง กริชกระโทก (รหัส 532)',
      relatedRequestId: reqNoMap.get('SRH-LV-2570-003')!.id,
    },
    {
      targetRole: 'approver',
      title: 'คำขอลาผ่านการรับรองขั้นที่ 1 รอลงนามอนุมัติ',
      message: 'นายกฤตนัย ขันทอง (รหัส 533 · ลาศึกษา/ฝึกอบรม 3 วัน) ผ่านการพิจารณาจากหัวหน้ากลุ่มงานแล้ว',
      relatedRequestId: reqNoMap.get('SRH-LV-2570-004')!.id,
    },
  ]);

  // 14. ประวัติการใช้งานเริ่มต้น
  await db.insert(auditLogs).values([
    {
      actorEmail: 'system@surinhosp.go.th',
      action: 'INITIALIZE_SYSTEM',
      entityType: 'system',
      entityId: '2570',
      details: 'นำเข้ารายชื่อบุคลากรจริง 40 ราย กลุ่มงานย่อย 7 งาน และระเบียบการลาปีงบประมาณ 2570',
    },
  ]);
}
