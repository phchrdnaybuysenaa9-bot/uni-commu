import { communityRequest } from '@/features/community/community-api';
import type { ReportReason } from '@/features/community/report-reasons';

export type Faculty = { id: string; name: string };
export type Organization = { id: string; name: string; kind: 'student_club' | 'student_council'; facultyIds: string[] };
export type AdminCatalog = { faculties: Faculty[]; organizations: Organization[] };
export type ManagedUser = {
  id: string; email: string; name: string; role: 'student' | 'department' | 'admin'; verified: boolean;
  organizations: { id: string; name: string; kind: Organization['kind']; approvedBy: string; approvedAt: string }[];
};
export type RoleMember = Pick<ManagedUser,'id'|'email'|'name'|'role'|'verified'>;
export type MemberPage = {items:RoleMember[];nextCursor:string|null};
export const getRoleMembers = (token:string,filter:{role:string;q:string;after:string})=>{
  const params=new URLSearchParams();
  if(filter.role)params.set('role',filter.role);
  if(filter.q)params.set('q',filter.q);
  if(filter.after)params.set('after',filter.after);
  return communityRequest<MemberPage>(token,`/admin/members?${params.toString()}`);
};
export const getAdminCatalog = (token: string) => communityRequest<AdminCatalog>(token, '/admin/catalog');
export const findAdminUser = (token: string, email: string) => communityRequest<{ user: ManagedUser }>(token, `/admin/users?email=${encodeURIComponent(email.trim())}`);
export const saveMemberships = (token: string, user: ManagedUser, organizationIds: string[]) => communityRequest<{ user: ManagedUser }>(token, `/admin/users/${user.id}/memberships`, 'PUT', {
  organizationIds, expectedOrganizationIds: user.organizations.map(org => org.id),
});
export const saveAdministrator = (token: string, user: ManagedUser, enabled: boolean, password: string) =>
  communityRequest<{ user: ManagedUser }>(token, `/admin/users/${user.id}/administrator`, 'PUT', { enabled, expectedRole: user.role, password });
export const savePermissions = (token: string, user: ManagedUser, role: ManagedUser['role'], organizationIds: string[], password?: string) =>
  communityRequest<{ user: ManagedUser }>(token, `/admin/users/${user.id}/permissions`, 'PUT', {
    role, organizationIds, expectedRole:user.role, expectedOrganizationIds:user.organizations.map(org=>org.id), ...(password ? {password} : {}),
  });

export type ReportStatus = 'pending' | 'reviewed';
export type PostReport = {
  id: string;
  postId: string;
  title: string | null;
  author: string | null;
  reason: ReportReason | null;
  detail: string | null;
  createdAt: string;
  reviewedAt: string | null;
  hiddenByReports: boolean;
};
type ReportPage = { items: PostReport[]; nextCursor: string | null };

export function getPostReports(token: string, status: ReportStatus, cursor?: string) {
  const params = new URLSearchParams({ status });
  if (cursor) params.set('cursor', cursor);
  return communityRequest<ReportPage>(token, `/admin/reports?${params}`);
}

export function reviewPostReport(token: string, id: string, reviewed: boolean) {
  return communityRequest<{ id: string; reviewed: boolean }>(token, `/admin/reports/${id}`, 'PUT', { reviewed });
}
