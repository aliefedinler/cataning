import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, parsePrefs } from '../prefs';

describe('display preferences', () => {
  it('starts with everything on', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS).toEqual({ dayNight: true, weather: true, autoQuality: true });
  });

  it('keeps saved choices and fills in what is missing', () => {
    expect(parsePrefs('{"weather":false}')).toEqual({ dayNight: true, weather: false, autoQuality: true });
  });

  it('ignores broken or wrongly typed data', () => {
    expect(parsePrefs('not json')).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{"dayNight":"no","autoQuality":0}')).toEqual(DEFAULT_PREFS);
  });
});
