import { describe, expect, it } from 'vitest';
import { createNativeBiometrics } from '../../src/platform/native/biometrics';
import { nativeStubs } from '../stubs/native/modules';

describe('native biometrics (expo-local-authentication)', () => {
  it('is enrolled when the phone has the hardware and a finger or face is enrolled', async () => {
    expect(await createNativeBiometrics().isEnrolled()).toBe(true);
  });

  it('is not enrolled without hardware, and does not ask about enrolment then', async () => {
    const { localAuthentication } = nativeStubs();
    localAuthentication.hasHardwareAsync.mockResolvedValue(false);
    expect(await createNativeBiometrics().isEnrolled()).toBe(false);
    expect(localAuthentication.isEnrolledAsync).not.toHaveBeenCalled();
  });

  it('is not enrolled when nothing is enrolled', async () => {
    nativeStubs().localAuthentication.isEnrolledAsync.mockResolvedValue(false);
    expect(await createNativeBiometrics().isEnrolled()).toBe(false);
  });

  it('answers false instead of throwing when the module fails', async () => {
    nativeStubs().localAuthentication.hasHardwareAsync.mockRejectedValue(new Error('no_module'));
    expect(await createNativeBiometrics().isEnrolled()).toBe(false);
  });

  it('authenticates with the reason as the prompt text', async () => {
    const { localAuthentication } = nativeStubs();
    expect(await createNativeBiometrics().authenticate('Unlock the app')).toBe(true);
    expect(localAuthentication.authenticateAsync).toHaveBeenCalledWith({
      promptMessage: 'Unlock the app',
    });
  });

  it('resolves false when the person cancels or fails the check', async () => {
    nativeStubs().localAuthentication.authenticateAsync.mockResolvedValue({ success: false });
    expect(await createNativeBiometrics().authenticate('why')).toBe(false);
  });

  it('resolves false, never throws, when the prompt itself fails', async () => {
    nativeStubs().localAuthentication.authenticateAsync.mockRejectedValue(new Error('lockout'));
    expect(await createNativeBiometrics().authenticate('why')).toBe(false);
  });
});
