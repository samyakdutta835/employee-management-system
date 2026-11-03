import { HttpError } from './http.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function branchIdForRequest(user, requestedBranchId) {
  if (requestedBranchId !== undefined && (typeof requestedBranchId !== 'string' || !UUID.test(requestedBranchId))) {
    throw new HttpError(400, 'Branch id is invalid.');
  }
  if (user.role !== 'PROPRIETOR') {
    if (requestedBranchId && requestedBranchId !== user.branchId) throw new HttpError(403, 'You can only access records for your assigned branch.', 'BRANCH_ACCESS_DENIED');
    return user.branchId;
  }
  return requestedBranchId || undefined;
}

export function branchScope(user, requestedBranchId) {
  const branchId = branchIdForRequest(user, requestedBranchId);
  return branchId ? { branchId } : {};
}

export function branchRelationScope(user, requestedBranchId, relation = 'user') {
  const scope = { officeId: user.officeId, ...branchScope(user, requestedBranchId) };
  return { [relation]: scope };
}
