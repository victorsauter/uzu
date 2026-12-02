import { appLinkTarget, clearPendingLink, setPendingLink, takePendingLink } from '../pendingLink';

const id = '6f1d3c1e-0000-4000-8000-0000000000a1';

describe('appLinkTarget', () => {
  it.each([
    [`uzu://walks/${id}`, { pathname: '/walks/[id]', params: { id } }],
    [`uzu://walks/${id}/`, { pathname: '/walks/[id]', params: { id } }],
    [`uzu://cares/${id}`, { pathname: '/cares/[id]', params: { id } }],
    [`  uzu://cares/${id}?utm=x`, { pathname: '/cares/[id]', params: { id } }],
    [`/walks/${id}`, { pathname: '/walks/[id]', params: { id } }],
    [`exp://192.168.1.2:8081/--/cares/${id}`, { pathname: '/cares/[id]', params: { id } }],
  ])('resolves %s', (url, target) => {
    expect(appLinkTarget(url)).toEqual(target);
  });

  it.each([
    'uzu://walks/new',
    'uzu://walks',
    'uzu://walks/',
    `uzu://walks/${id}/messages`,
    `uzu://walks/${id}/edit`,
    `uzu://cares/${id}/journal`,
    `https://example.test/walks/${id}`,
    `other://walks/${id}`,
    `uzu://walk/${id}`,
    'uzu://walks/not%20an%20id',
    `uzu://walks/${'a'.repeat(65)}`,
    `uzu://invitation/${id}`,
    '',
  ])('does not resolve %s', (url) => {
    expect(appLinkTarget(url)).toBeNull();
  });
});

describe('the pending link', () => {
  beforeEach(() => clearPendingLink());

  it('is given out once, and the last link wins', () => {
    setPendingLink({ pathname: '/walks/[id]', params: { id: 'a' } });
    setPendingLink({ pathname: '/cares/[id]', params: { id: 'b' } });
    expect(takePendingLink()).toEqual({ pathname: '/cares/[id]', params: { id: 'b' } });
    expect(takePendingLink()).toBeNull();
  });

  it('can be forgotten', () => {
    setPendingLink({ pathname: '/walks/[id]', params: { id: 'a' } });
    clearPendingLink();
    expect(takePendingLink()).toBeNull();
  });
});
