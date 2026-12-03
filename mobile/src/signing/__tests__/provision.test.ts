import { provisioningProfile } from '@/test/provisioningProfile';

import { parseProvisionExpiry } from '../provision';

const ascii = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));

describe('parseProvisionExpiry', () => {
  it('reads the expiry date between the binary noise of the signed container', () => {
    expect(parseProvisionExpiry(provisioningProfile())?.toISOString()).toBe(
      '2026-12-07T10:15:00.000Z',
    );
  });

  it('reads a bare property list, with or without fractions of a second', () => {
    expect(
      parseProvisionExpiry(
        ascii('<key>ExpirationDate</key><date>2027-01-01T05:00:30Z</date>'),
      )?.toISOString(),
    ).toBe('2027-01-01T05:00:30.000Z');
    expect(
      parseProvisionExpiry(
        ascii('<key>ExpirationDate</key>\r\n <date>2027-01-01T05:00:30.250Z</date>'),
      )?.toISOString(),
    ).toBe('2027-01-01T05:00:30.000Z');
  });

  it('gives nothing without the key, even with other dates in the file', () => {
    expect(parseProvisionExpiry(provisioningProfile(null))).toBeNull();
  });

  it.each([
    '<date></date>',
    '<date>bientôt</date>',
    '<date>2026-12-07</date>',
    '<date>2026-13-07T10:15:00Z</date>',
    '<date>2026-02-30T10:15:00Z</date>',
    '<date>2026-12-07T10:15:00Z',
    '<string>2026-12-07T10:15:00Z</string>',
  ])('gives nothing for a bad date (%s)', (value) => {
    expect(parseProvisionExpiry(provisioningProfile(value))).toBeNull();
  });

  it('never takes the date of a later key for a missing value', () => {
    expect(
      parseProvisionExpiry(
        ascii('<key>ExpirationDate</key><true/><key>Other</key><date>2026-12-07T10:15:00Z</date>'),
      ),
    ).toBeNull();
  });

  it('copes with an empty or truncated file', () => {
    expect(parseProvisionExpiry(new Uint8Array())).toBeNull();
    expect(parseProvisionExpiry(ascii('<key>ExpirationDate</key>'))).toBeNull();
    expect(parseProvisionExpiry(ascii('<key>Expira'))).toBeNull();
  });
});
