import { SUPER_ADMIN_EMAIL } from '../constants/superAdmin';
import { describe, it, expect } from 'vitest';
import type { UserRecord } from 'firebase-admin/auth';
import { capabilities, digest, requireMember, validPair } from '../../api/_lib/karlIdentity';
describe('private pilot', () => {
  it('requires a current verified owner even if the team member is listed', () => {
    const user = { email: SUPER_ADMIN_EMAIL, emailVerified: true, disabled: false } as UserRecord;
    const member = { enabled: true, emailHash: digest(user.email!) };
    expect(requireMember(user, member)).toBe(user.email);
    for (const patch of [{ disabled: true }, { emailVerified: false }, { email: 'someone-else' }])
      expect(() => requireMember({ ...user, ...patch } as UserRecord, member)).toThrow();
    const other = { email: 'other@test.com', emailVerified: true, disabled: false } as UserRecord;
    expect(() => requireMember(other, { ...member, emailHash: digest(other.email!) })).toThrow();
    expect(() => requireMember(user, undefined)).toThrow();
    expect(() => requireMember(user, { ...member, enabled: false })).toThrow();
  });
  it('does not equate co-admin with course editor', () => {
    const user = { email: 'other@test.com' };
    expect(capabilities({ ...user, customClaims: { coAdmin: true, editableCourses: ['x'] } })).toEqual({
      canPublish: true,
      courses: [],
      allCourses: false,
    });
    expect(
      capabilities({ ...user, customClaims: { role: 'admin', editableCourses: ['x'] } }).courses,
    ).toEqual(['x']);
  });
  it('requires exact unexpired challenge, fails after consumption', () => {
    const code = 'a'.repeat(48),
      pending = { pending: digest(code), until: 6 };
    expect(validPair(pending, code, 5)).toBe(true);
    expect(validPair(pending, code, 6)).toBe(false);
    expect(validPair(pending, 'b'.repeat(48), 5)).toBe(false);
    expect(validPair({}, code, 5)).toBe(false);
  });
});
