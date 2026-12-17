import { Building2, CheckSquare, ShieldCheck, Users } from 'lucide-react';

interface AuthGateProps {
  onSignIn: () => void;
  loading: boolean;
  error: string | null;
  staticMode?: boolean;
}

export function AuthGate({ onSignIn, loading, error, staticMode = false }: AuthGateProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
            <div className="w-9 h-9 rounded-lg bg-[#0F2942] text-white flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <span className="font-display font-bold text-slate-900 text-base tracking-tight">
              SURIN HOSPITAL
            </span>
          </div>
          <span className="text-sm text-slate-500 hidden sm:inline whitespace-nowrap">
            กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์
          </span>
          <button
            type="button"
            onClick={onSignIn}
            disabled={loading}
            className="px-4 py-2 bg-[#0F2942] hover:bg-[#173A5E] text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'กำลังเชื่อมต่อ...' : 'เข้าสู่ระบบ'}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <div className="space-y-3">
              <p className="text-sm font-medium text-teal-700">
                โรงพยาบาลสุรินทร์ · กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 leading-tight text-balance">
                ระบบบริหารจัดการการลาออนไลน์และกำลังคน
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
                ศูนย์กลางการยื่นใบลา ตรวจสอบสิทธิวันลาตามประเภทการจ้างงานทั้ง 6 ประเภท
                และประเมินกำลังคนในงานระบบวิศวกรรมโรงพยาบาลก่อนการอนุมัติ 2 ระดับ
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200">
              <div className="pt-3">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <Users className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>บุคลากร 6 ประเภท</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  ข้าราชการ พกส. ลูกจ้างชั่วคราว จ้างเหมาบริการ พนักงานราชการ และลูกจ้างประจำ
                </p>
              </div>
              <div className="pt-3">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <CheckSquare className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>อนุมัติ 2 ระดับ</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  หัวหน้ากลุ่มงานตรวจสอบกำลังคน ก่อนส่งต่อผู้มีอำนาจอนุมัติลงนาม
                </p>
              </div>
              <div className="pt-3">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>คำนวณวันลาอัตโนมัติ</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  หักวันหยุดราชการ รองรับลาครึ่งวัน ตรวจสอบวันลาซ้อนและเกณฑ์ขั้นต่ำ
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-8 flex flex-col justify-between">
            <div className="space-y-4">
              <h2 className="text-xl font-semibold text-slate-900">
                เข้าสู่ระบบด้วยบัญชีผู้ใช้งาน
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {staticMode
                  ? 'พร้อมใช้งานทันทีในโหมดเว็บแอปพลิเคชันสำหรับบุคลากร 40 ราย พร้อมบันทึกข้อมูลบนเบราว์เซอร์'
                  : 'ยืนยันตัวตนเพื่อเข้าถึงหน้าจอเจ้าหน้าที่ หัวหน้ากลุ่มงาน ผู้มีอำนาจอนุมัติ และผู้ดูแลระบบ พร้อมฐานข้อมูล PostgreSQL จริง'}
              </p>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {error}
                </div>
              )}
            </div>

            <div className="pt-8 space-y-4">
              <button
                type="button"
                onClick={onSignIn}
                disabled={loading}
                className="w-full py-3 px-4 bg-[#0D9488] hover:bg-[#0F766E] text-white font-medium text-sm rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <span>
                  {loading
                    ? 'กำลังเข้าสู่ระบบ...'
                    : staticMode
                      ? 'เข้าใช้งานระบบทันที'
                      : 'เข้าสู่ระบบด้วย Google Account'}
                </span>
              </button>
              <p className="text-xs text-slate-500 text-center">
                บันทึกประวัติการทำรายการและสิทธิการเข้าถึงตามบทบาท (RBAC)
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์ โรงพยาบาลสุรินทร์</span>
          <span>Surin Hospital Leave Management System</span>
        </div>
      </footer>
    </div>
  );
}
