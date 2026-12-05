import { describe, expect, it } from 'vitest';
import { AVATAR_ICONS, cleanSeat, MAX_PHOTO_CHARS, parseAvatar } from '../avatar';

describe('player avatars', () => {
  it('accepts the built-in icons and nothing else by that kind', () => {
    for (const icon of AVATAR_ICONS) expect(parseAvatar({ kind: 'icon', icon })).toEqual({ kind: 'icon', icon });
    expect(parseAvatar({ kind: 'icon', icon: 'skull' })).toBeUndefined();
  });

  it('accepts small inline pictures only, never links', () => {
    const ok = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';
    expect(parseAvatar({ kind: 'photo', src: ok })).toEqual({ kind: 'photo', src: ok });
    expect(parseAvatar({ kind: 'photo', src: 'https://example.com/me.jpg' })).toBeUndefined();
    expect(parseAvatar({ kind: 'photo', src: 'javascript:alert(1)' })).toBeUndefined();
    expect(parseAvatar({ kind: 'photo', src: 'data:image/svg+xml;base64,PHN2Zz4=' })).toBeUndefined();
    expect(parseAvatar({ kind: 'photo', src: `data:image/png;base64,${'A'.repeat(MAX_PHOTO_CHARS)}` })).toBeUndefined();
  });

  it('drops a bad avatar from a seat and keeps the rest', () => {
    expect(cleanSeat({ kind: 'human', name: 'Ada', avatar: { kind: 'photo', src: 'http://x' } })).toEqual({ kind: 'human', name: 'Ada' });
    expect(cleanSeat({ kind: 'bot', name: 'Rook', level: 'hard', avatar: { kind: 'icon', icon: 'gull' } }).avatar).toEqual({ kind: 'icon', icon: 'gull' });
  });
});
