/**
 * The routes of the administration of the organisations (spec V2 §4.14, mock-ups A1 to A7), for
 * administrators only: the list, one organisation and what is decided about it, one change request.
 * Spelled once, for the notifications that open them (`src/notifications/routing.ts`) and the screens
 * themselves. The links of the API are the same paths (`uzu://admin/organizations/<id>`).
 */
export const adminRoutes = {
  organizations: '/admin/organizations',
  organization: '/admin/organizations/[id]',
  rejectOrganization: '/admin/organizations/[id]/reject',
  withdrawApproval: '/admin/organizations/[id]/withdraw',
  changeRequest: '/admin/organization-change-requests/[id]',
  declineChangeRequest: '/admin/organization-change-requests/[id]/decline',
} as const;
