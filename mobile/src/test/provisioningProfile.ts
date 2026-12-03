/**
 * A made-up `embedded.mobileprovision`: a property list in clear text inside a
 * binary signed container (every byte value, zeros and invalid UTF-8 included).
 * It holds no real certificate, device or team.
 */
export function provisioningProfile(
  expiration: string | null = '<date>2026-12-07T10:15:00Z</date>',
): Uint8Array {
  const plist = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<plist version="1.0">',
    '<dict>',
    '\t<key>CreationDate</key>',
    '\t<date>2026-11-30T10:15:00Z</date>',
    '\t<key>Name</key>',
    '\t<string>Profil de démonstration</string>',
    ...(expiration === null ? [] : ['\t<key>ExpirationDate</key>', `\t${expiration}`]),
    '\t<key>TimeToLive</key>',
    '\t<integer>7</integer>',
    '</dict>',
    '</plist>',
  ].join('\n');
  const noise = Array.from({ length: 512 }, (_, index) => index % 256);
  const text = Array.from(new TextEncoder().encode(plist));
  return Uint8Array.from([0x30, 0x80, 0x00, 0xff, ...noise, ...text, ...noise.reverse()]);
}
