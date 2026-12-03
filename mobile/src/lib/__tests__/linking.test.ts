import { Linking } from 'react-native';

import { mailtoUrl, openExternal, telUrl, websiteUrl } from '../linking';

afterEach(() => jest.restoreAllMocks());

describe('telUrl', () => {
  it('keeps the digits and a leading +, and drops the separators', () => {
    expect(telUrl('03 89 12 34 56')).toBe('tel:0389123456');
    expect(telUrl('+33 (0)3 89.12-34-56')).toBe('tel:+330389123456');
    expect(telUrl('  (03) 89 12 34 56 ')).toBe('tel:0389123456');
  });

  it('is null when nothing can be dialled', () => {
    expect(telUrl('')).toBeNull();
    expect(telUrl(' - ')).toBeNull();
  });
});

describe('mailtoUrl and websiteUrl', () => {
  it('builds a mailto address', () => {
    expect(mailtoUrl(' contact@pension.example ')).toBe('mailto:contact@pension.example');
  });

  it('opens https addresses only', () => {
    expect(websiteUrl(' https://pension.example/a ')).toBe('https://pension.example/a');
    expect(websiteUrl('HTTPS://pension.example')).toBe('HTTPS://pension.example');
    expect(websiteUrl('http://pension.example')).toBeNull();
    expect(websiteUrl('javascript:alert(1)')).toBeNull();
    expect(websiteUrl('pension.example')).toBeNull();
  });
});

describe('openExternal', () => {
  it('hands the address to the system', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue();
    await expect(openExternal('tel:0389123456')).resolves.toBe(true);
    expect(open).toHaveBeenCalledWith('tel:0389123456');
  });

  it('never throws: false when nothing can open it', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no app'));
    await expect(openExternal('mailto:a@b.example')).resolves.toBe(false);
  });
});
