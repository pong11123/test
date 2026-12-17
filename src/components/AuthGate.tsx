import { useState, type FormEvent } from 'react';
import { Building2, CheckSquare, Eye, EyeOff, KeyRound, ShieldCheck, UserPlus, Users } from 'lucide-react';

interface AuthGateProps {
  onGoogleSignIn: () => void;
  onPasswordSignIn: (usernameOrEmail: string, password: string) => Promise<void>;
  onRegister: (params: { username: string; password: string; displayName: string }) => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function AuthGate({
  onGoogleSignIn,
  onPasswordSignIn,
  onRegister,
  loading,
  error,
}: AuthGateProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const combinedError = localError || error;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const trimmedUser = username.trim();
    if (trimmedUser.length < 3) {
      setLocalError('กรุณาระบุชื่อผู้ใช้อย่างน้อย 3 ตัวอักษร (ตัวอักษรภาษาอังกฤษ ตัวเลข จุด หรือ _ )');
      return;
    }
    if (password.length < 6) {
      setLocalError('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
      return;
    }

    if (mode === 'register') {
      if (!displayName.trim()) {
        setLocalError('กรุณาระบุชื่อ-นามสกุลผู้ใช้งาน');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
      if (!trimmedUser.includes('@') && !/^[a-zA-Z0-9._-]+$/.test(trimmedUser)) {
        setLocalError('ชื่อผู้ใช้รองรับเฉพาะตัวอักษรภาษาอังกฤษ a-z, ตัวเลข 0-9, จุด (.), _ หรือ -');
        return;
      }
      await onRegister({
        username: trimmedUser,
        password,
        displayName: displayName.trim(),
      });
      return;
    }

    await onPasswordSignIn(trimmedUser, password);
  };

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
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setLocalError(null);
              }}
              className="px-4 py-2 bg-[#0F2942] hover:bg-[#173A5E] text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              {mode === 'login' ? 'สมัครใช้งาน' : 'เข้าสู่ระบบ'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div className="space-y-3">
              <p className="text-sm font-medium text-teal-700">
                โรงพยาบาลสุรินทร์ · กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 leading-tight text-balance">
                ระบบบริหารจัดการการลาออนไลน์และกำลังคน
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
                ศูนย์กลางการยื่นใบลา ตรวจสอบสิทธิวันลาตามประเภทการจ้างงานทั้ง 6 ประเภท
                และประเมินกำลังคนในงานระบบวิศวกรรมโรงพยาบาล พร้อมระบบยืนยันตัวตนและกำหนดสิทธิ์บน Firebase
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200">
              <div>
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <Users className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>บุคลากร 6 ประเภท</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  ข้าราชการ พกส. ลูกจ้างชั่วคราว จ้างเหมา พนักงานราชการ และลูกจ้างประจำ
                </p>
              </div>
              <div>
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <CheckSquare className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>อนุมัติ 2 ระดับ</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  หัวหน้ากลุ่มงานตรวจกำลังคน ก่อนส่งต่อผู้มีอำนาจอนุมัติลงนาม
                </p>
              </div>
              <div>
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>กำหนดสิทธิ์รายบุคคล</span>
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  สมัครสมาชิกด้วยชื่อผู้ใช้และรหัสผ่าน พร้อมกำหนดบทบาทและสิทธิ์ใช้งาน
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
            <div className="space-y-5">
              {/* Tab Toggle: Sign In / Register */}
              <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setLocalError(null);
                  }}
                  className={`py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <KeyRound className="w-4 h-4" />
                  <span>เข้าสู่ระบบ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setLocalError(null);
                  }}
                  className={`py-2 text-sm font-medium rounded-md flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="w-4 h-4" />
                  <span>สมัครใช้งาน</span>
                </button>
              </div>

              {combinedError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                  {combinedError}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ชื่อ-นามสกุล
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="เช่น นายอัธยา วงศาประเทศ"
                      required
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {mode === 'register' ? 'ชื่อผู้ใช้ (ภาษาอังกฤษหรือตัวเลข)' : 'ชื่อผู้ใช้ หรือ อีเมล'}
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={mode === 'register' ? 'เช่น surin48 หรือ pong088' : 'เช่น surin48 หรือ email@example.com'}
                    required
                    autoComplete="username"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      className="w-full px-3.5 py-2.5 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="แสดงหรือซ่อนรหัสผ่าน"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'register' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ยืนยันรหัสผ่านอีกครั้ง
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      autoComplete="new-password"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#0D9488] hover:bg-[#0F766E] text-white font-medium text-sm rounded-lg transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {loading
                    ? 'กำลังดำเนินการ...'
                    : mode === 'register'
                      ? 'สมัครสมาชิกและเข้าสู่ระบบ'
                      : 'เข้าสู่ระบบด้วยชื่อผู้ใช้และรหัสผ่าน'}
                </button>
              </form>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-white px-3 text-slate-400">หรือ</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={loading}
                className="w-full py-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-medium text-sm rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <span>เข้าสู่ระบบด้วย Google Account</span>
              </button>

              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                บัญชีที่สมัครใหม่จะได้รับสิทธิ์เจ้าหน้าที่เป็นค่าเริ่มต้น และผู้ดูแลระบบสามารถกำหนดบทบาทและสิทธิ์เฉพาะทางเพิ่มเติมได้
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>กลุ่มงานโครงสร้างพื้นฐานและวิศวกรรมการแพทย์ โรงพยาบาลสุรินทร์</span>
          <span>Surin Hospital Leave Management · Firebase Cloud Firestore</span>
        </div>
      </footer>
    </div>
  );
}
