import { act, renderHook } from '@testing-library/react-native';

import { usePullToRefresh } from '../hooks';

describe('usePullToRefresh', () => {
  it('shows the spinner from the pull until every read has answered', async () => {
    let answer = () => {};
    const refetchAll = jest.fn(() => new Promise<void>((resolve) => (answer = resolve)));
    const { result } = await renderHook(() => usePullToRefresh(refetchAll));
    expect(result.current.refreshing).toBe(false);
    expect(refetchAll).not.toHaveBeenCalled();

    let pulled: Promise<void>;
    await act(async () => {
      pulled = result.current.onRefresh();
    });
    expect(result.current.refreshing).toBe(true);
    expect(refetchAll).toHaveBeenCalledTimes(1);

    await act(async () => {
      answer();
      await pulled;
    });
    expect(result.current.refreshing).toBe(false);
  });

  it('stops the spinner when a read fails', async () => {
    const { result } = await renderHook(() =>
      usePullToRefresh(() => Promise.reject(new Error('offline'))),
    );
    await act(async () => {
      await expect(result.current.onRefresh()).rejects.toThrow('offline');
    });
    expect(result.current.refreshing).toBe(false);
  });
});
