import { act, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { renderWithTheme } from '@/test/render';
import { lightColors } from '@/theme';

import { Avatar } from '../Avatar';
import { IMAGE_FADE_MS, RemoteImage } from '../RemoteImage';

describe('RemoteImage', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  it('passes the URI and keeps the photo in memory and on disk', async () => {
    await renderWithTheme(<RemoteImage uri="http://api.test/photos/a.jpg" testID="photo" />);

    const image = screen.getByTestId('photo');
    expect(image.props.source).toEqual({ uri: 'http://api.test/photos/a.jpg' });
    expect(image.props.cachePolicy).toBe('memory-disk');
    expect(image.props.contentFit).toBe('cover');
  });

  it('maps the fit, the recycling key, the priority and the placeholder', async () => {
    await renderWithTheme(
      <RemoteImage
        uri="http://api.test/photos/a.jpg"
        testID="photo"
        fit="contain"
        recyclingKey="photo-1"
        priority="high"
        placeholder={{ blurhash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' }}
      />,
    );

    const image = screen.getByTestId('photo');
    expect(image.props.contentFit).toBe('contain');
    expect(image.props.recyclingKey).toBe('photo-1');
    expect(image.props.priority).toBe('high');
    expect(image.props.placeholder).toEqual({ blurhash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' });
  });

  it('draws nothing without a URI and keeps the accessibility props of the caller', async () => {
    await renderWithTheme(
      <RemoteImage uri={undefined} testID="photo" accessibilityLabel="Photo" accessible />,
    );

    const image = screen.getByTestId('photo');
    expect(image.props.source).toBeNull();
    expect(screen.getByLabelText('Photo')).toBeTruthy();
  });

  it('is on a neutral themed background while loading, unless the caller says otherwise', async () => {
    await renderWithTheme(
      <>
        <RemoteImage uri="http://api.test/a.jpg" testID="a" style={{ width: 10 }} />
        <RemoteImage uri="http://api.test/b.jpg" testID="b" style={{ backgroundColor: 'red' }} />
      </>,
    );

    expect(screen.getByTestId('a')).toHaveStyle({
      backgroundColor: lightColors.surfaceMuted,
      width: 10,
    });
    expect(screen.getByTestId('b')).toHaveStyle({ backgroundColor: 'red' });
  });

  it('fades in briefly, and not at all with « Réduire les animations »', async () => {
    await renderWithTheme(<RemoteImage uri="http://api.test/a.jpg" testID="photo" />);
    await act(async () => {});
    expect(screen.getByTestId('photo').props.transition.duration).toBe(IMAGE_FADE_MS);
    expect(IMAGE_FADE_MS).toBeLessThanOrEqual(200);

    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await renderWithTheme(<RemoteImage uri="http://api.test/a.jpg" testID="still" />);
    await act(async () => {});
    expect(screen.getByTestId('still').props.transition.duration).toBe(0);
  });
});

describe('Avatar photo', () => {
  it('goes through the wrapper: the API URL and the memory-disk cache', async () => {
    await renderWithTheme(<Avatar name="Marie Schmitt" photo={{ photoUrl: '/photos/a.png' }} />);

    const image = screen.getByLabelText('Photo de Marie Schmitt');
    expect(image.props.source.uri).toMatch(/\/photos\/a\.png$/);
    expect(image.props.cachePolicy).toBe('memory-disk');
  });
});
