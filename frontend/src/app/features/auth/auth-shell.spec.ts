import { safeReturnUrl } from './auth-shell';

describe('safeReturnUrl', () => {
  it('accepts in-app paths', () => {
    expect(safeReturnUrl('/app')).toBe('/app');
    expect(safeReturnUrl('/vendors?city=Pune&page=2')).toBe('/vendors?city=Pune&page=2');
  });

  it('rejects anything that could leave the site', () => {
    expect(safeReturnUrl('https://evil.example')).toBeNull();
    expect(safeReturnUrl('//evil.example')).toBeNull();
    expect(safeReturnUrl('/\\evil.example')).toBeNull();
    expect(safeReturnUrl('javascript:alert(1)')).toBeNull();
  });

  it('rejects the auth pages themselves and empty values', () => {
    expect(safeReturnUrl('/login')).toBeNull();
    expect(safeReturnUrl('/register?as=vendor')).toBeNull();
    expect(safeReturnUrl('')).toBeNull();
    expect(safeReturnUrl(null)).toBeNull();
    expect(safeReturnUrl(undefined)).toBeNull();
  });
});
