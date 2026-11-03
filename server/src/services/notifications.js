export async function notifyUsers(tx, userIds, notification) {
  const uniqueIds = [...new Set(userIds)].filter(Boolean);
  if (!uniqueIds.length) return { count: 0 };
  return tx.notification.createMany({
    data: uniqueIds.map((userId) => ({ userId, ...notification })),
  });
}

export async function officeReviewers(tx, officeId, permission, excludeUserId, branchId) {
  const roleScope = branchId
    ? { OR: [{ role: 'PROPRIETOR' }, { role: 'SENIOR_STAFF', branchId, permissionGrants: { some: { permission } } }] }
    : { OR: [{ role: 'PROPRIETOR' }, { role: 'SENIOR_STAFF', permissionGrants: { some: { permission } } }] };
  const reviewers = await tx.user.findMany({
    where: {
      officeId,
      accountStatus: 'ACTIVE',
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      ...roleScope,
    },
    select: { id: true },
  });
  return reviewers.map(({ id }) => id);
}
