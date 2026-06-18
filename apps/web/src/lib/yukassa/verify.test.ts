import { afterEach, describe, expect, it } from 'vitest';
import { verifyYukassaIpAllowlist } from './verify.js';

afterEach(() => {
  delete process.env.YUKASSA_SKIP_IP_CHECK;
});

describe('verifyYukassaIpAllowlist', () => {
  it('пропускает IP внутри 185.71.76.0/27', () => {
    expect(verifyYukassaIpAllowlist('185.71.76.5')).toBe(true);
    expect(verifyYukassaIpAllowlist('185.71.76.31')).toBe(true);
  });

  it('отсекает IP вне разрешённых диапазонов', () => {
    expect(verifyYukassaIpAllowlist('8.8.8.8')).toBe(false);
    expect(verifyYukassaIpAllowlist('185.71.76.33')).toBe(false);
  });

  it('ловит edge IP на границе /27', () => {
    expect(verifyYukassaIpAllowlist('77.75.156.11')).toBe(true);
    expect(verifyYukassaIpAllowlist('77.75.156.12')).toBe(false);
  });

  it('возвращает false для пустой строки', () => {
    expect(verifyYukassaIpAllowlist('')).toBe(false);
  });

  it('возвращает false для битого IP', () => {
    expect(verifyYukassaIpAllowlist('999.999.999.999')).toBe(false);
    expect(verifyYukassaIpAllowlist('not-an-ip')).toBe(false);
  });

  it('пропускает всё в dev с YUKASSA_SKIP_IP_CHECK=true', () => {
    process.env.YUKASSA_SKIP_IP_CHECK = 'true';
    const prevNode = process.env.NODE_ENV;
    (process.env as Record<string, string>).NODE_ENV = 'development';
    expect(verifyYukassaIpAllowlist('8.8.8.8')).toBe(true);
    (process.env as Record<string, string>).NODE_ENV = prevNode ?? 'test';
  });
});
