import type { AuthSession } from './registration-api';

export const roleLabels = {
  student: 'นักศึกษา',
  department: 'ผู้เผยแพร่ประกาศ',
  admin: 'แอดมิน',
} satisfies Record<AuthSession['user']['role'], string>;
