import { useState } from 'react';
import type { Employee } from '../types/leave.ts';

interface StaffAvatarProps {
  employee?: Employee | null;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const PALETTES = [
  'bg-teal-700 text-white',
  'bg-[#0F2942] text-white',
  'bg-sky-700 text-white',
  'bg-slate-700 text-white',
  'bg-emerald-700 text-white',
  'bg-indigo-700 text-white',
];

function getInitials(emp?: Employee | null): string {
  if (!emp) return '?';
  const f = emp.firstName?.trim().charAt(0) || '';
  const l = emp.lastName?.trim().charAt(0) || '';
  return `${f}${l}` || '?';
}

export function StaffAvatar({ employee, size = 'md' }: StaffAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const dims = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-12 h-12 text-base',
    xl: 'w-20 h-20 text-xl',
  }[size];

  const palette = employee
    ? PALETTES[employee.departmentId % PALETTES.length]
    : PALETTES[0];

  const fullName = employee
    ? `${employee.prefix}${employee.firstName} ${employee.lastName}`
    : 'เจ้าหน้าที่';

  const rawUrl = employee?.photoUrl?.trim() || '';
  const safePhotoUrl =
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(rawUrl) ||
    /^https:\/\//i.test(rawUrl)
      ? rawUrl
      : '';

  if (safePhotoUrl && !imgFailed) {
    return (
      <img
        src={safePhotoUrl}
        alt={fullName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dims} rounded-full object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      aria-label={fullName}
      className={`${dims} ${palette} rounded-full flex items-center justify-center font-semibold shrink-0 border border-black/10 select-none`}
    >
      {getInitials(employee)}
    </div>
  );
}

export async function resizeImageFileToDataUrl(file: File, maxDim = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
