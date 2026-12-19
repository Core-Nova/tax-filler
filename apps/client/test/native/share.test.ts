import { Share as RNShare } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNativeShare } from '../../src/platform/native/share';
import { nativeStubs } from '../stubs/native/modules';

afterEach(() => vi.restoreAllMocks());

const pdf = { name: 'return.pdf', type: 'application/pdf', size: 3, blob: new Blob(['x']) };

describe('native share (expo-sharing for files, the system sheet for text)', () => {
  it('hands a file with a local address to expo-sharing with its type and the title', async () => {
    const { sharing } = nativeStubs();
    const result = await createNativeShare().share({
      title: 'Return',
      file: { ...pdf, uri: 'file:///cache/return.pdf' },
    });
    expect(result).toBe('shared');
    expect(sharing.shareAsync).toHaveBeenCalledWith('file:///cache/return.pdf', {
      mimeType: 'application/pdf',
      dialogTitle: 'Return',
    });
  });

  it('is unavailable when the phone has no way to share files, and shares nothing', async () => {
    const { sharing } = nativeStubs();
    sharing.isAvailableAsync.mockResolvedValue(false);
    const result = await createNativeShare().share({ file: { ...pdf, uri: 'file:///a.pdf' } });
    expect(result).toBe('unavailable');
    expect(sharing.shareAsync).not.toHaveBeenCalled();
  });

  it('sends text and address together through the system sheet', async () => {
    const sheet = vi
      .spyOn(RNShare, 'share')
      .mockResolvedValue({ action: RNShare.sharedAction } as never);
    const result = await createNativeShare().share({
      title: 'Hello',
      text: 'See this',
      url: 'https://example.com/a',
    });
    expect(result).toBe('shared');
    expect(sheet).toHaveBeenCalledWith({
      title: 'Hello',
      message: 'See this\nhttps://example.com/a',
    });
  });

  it('answers dismissed when the sheet is closed', async () => {
    vi.spyOn(RNShare, 'share').mockResolvedValue({ action: RNShare.dismissedAction } as never);
    expect(await createNativeShare().share({ text: 'x' })).toBe('dismissed');
  });

  it('answers dismissed, never throws, when sharing fails', async () => {
    nativeStubs().sharing.shareAsync.mockRejectedValue(new Error('no_app'));
    const result = await createNativeShare().share({ file: { ...pdf, uri: 'file:///a.pdf' } });
    expect(result).toBe('dismissed');
    vi.spyOn(RNShare, 'share').mockRejectedValue(new Error('no_sheet'));
    expect(await createNativeShare().share({ text: 'x' })).toBe('dismissed');
  });

  it('shares a file without a local address as text, as it cannot hand over bytes', async () => {
    const sheet = vi
      .spyOn(RNShare, 'share')
      .mockResolvedValue({ action: RNShare.sharedAction } as never);
    await createNativeShare().share({ text: 'x', file: pdf });
    expect(nativeStubs().sharing.shareAsync).not.toHaveBeenCalled();
    expect(sheet).toHaveBeenCalledTimes(1);
  });
});
