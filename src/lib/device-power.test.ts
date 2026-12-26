import { describe, expect, it } from 'vitest';
import { appleTouch, weakChip } from './device-power';

const iphone = (os: string, v: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${os} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Mobile/15E148 Safari/604.1`;
const ipad = (v: string) => `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/${v} Safari/605.1.15`;
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const PC = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

describe('weak devices', () => {
  it('a recent iPhone or iPad is strong, whatever Safari says about its cores', () => {
    for (const cores of [2, 4, undefined]) {
      expect(weakChip({ ua: iphone('17_5_1', '17.5'), cores, touchPoints: 5 })).toBe(false);
      expect(weakChip({ ua: iphone('18_6', '26.1'), cores, touchPoints: 5 })).toBe(false); // the system number is frozen
      expect(weakChip({ ua: ipad('18.2'), cores, touchPoints: 5 })).toBe(false);
    }
    // Chrome on an iPhone, and the Ziggy app (no Version/…).
    expect(weakChip({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1', cores: 4, touchPoints: 5 })).toBe(false);
    expect(weakChip({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ZiggyApp/1.0.0 (ios)', cores: 4, touchPoints: 5 })).toBe(false);
  });
  it('an old iPhone or iPad stays on the light version', () => {
    expect(weakChip({ ua: iphone('15_8', '15.6'), cores: 4, touchPoints: 5 })).toBe(true);
    expect(weakChip({ ua: ipad('17.6'), cores: 4, touchPoints: 5 })).toBe(true);
    expect(weakChip({ ua: ipad('16.4'), cores: 8, touchPoints: 5 })).toBe(false); // eight cores: an iPad Pro
    expect(weakChip({ ua: 'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X)', cores: undefined, touchPoints: 5 })).toBe(true);
  });
  it('elsewhere the cores and the memory decide, as before', () => {
    expect(weakChip({ ua: ANDROID, cores: 8, memory: 6, touchPoints: 5 })).toBe(false);
    expect(weakChip({ ua: ANDROID, cores: 8, memory: 2, touchPoints: 5 })).toBe(true);
    expect(weakChip({ ua: ANDROID, cores: 4, memory: 4, touchPoints: 5 })).toBe(true);
    expect(weakChip({ ua: PC, cores: 12, memory: 8, touchPoints: 0 })).toBe(false);
    expect(weakChip({ ua: PC, cores: undefined, touchPoints: 0 })).toBe(true);
    expect(weakChip({ ua: ipad('17.6'), cores: 4, touchPoints: 0 })).toBe(true); // a real Mac with four cores
    expect(weakChip(null)).toBe(true);
    expect(appleTouch({ ua: ipad('17.6'), touchPoints: 0 })).toBeNull();
  });
});
