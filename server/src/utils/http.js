export function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function requireFields(body, fields) {
  const missing = fields.filter((field) => typeof body?.[field] !== 'string' || !body[field].trim());
  if (missing.length) throw new HttpError(400, `Please provide ${missing.join(', ')}.`);
}

export function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    jobTitle: user.jobTitle,
    employeeCode: user.employeeCode,
    role: user.role,
    accountStatus: user.accountStatus,
    permissions: user.permissionGrants?.map((grant) => grant.permission) ?? [],
    office: user.office ? { id: user.office.id, name: user.office.name, timeZone: user.office.timeZone } : undefined,
    branch: user.branch ? { id: user.branch.id, code: user.branch.code, name: user.branch.name, address: user.branch.address } : undefined,
  };
}
