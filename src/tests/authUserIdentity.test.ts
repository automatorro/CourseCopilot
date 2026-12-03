import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/supabaseClient', () => ({ supabase: {} }));
vi.mock('../services/leadService', () => ({ markDemoSessionConverted: vi.fn() }));

import { keepSameUser } from '../contexts/AuthContext';
import { Plan, User } from '../types';

const user = (overrides: Record<string, unknown> = {}): User => ({
    id: 'u1',
    email: 'trainer@example.test',
    plan: Plan.Trial,
    role: 'user',
    first_name: 'Ana',
    last_name: 'Pop',
    app_metadata: { provider: 'email' },
    user_metadata: { locale: 'ro' },
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
} as unknown as User);

describe('keepSameUser', () => {
    it('keeps the same object when a tab-focus event reports the same user', () => {
        const previous = user();
        const next = user({ updated_at: '2026-12-03T10:00:00Z' });

        expect(keepSameUser(previous, next)).toBe(previous);
    });

    it.each([
        ['another account', { id: 'u2' }],
        ['a new email', { email: 'other@example.test' }],
        ['a plan change', { plan: Plan.Pro }],
        ['a role change', { role: 'admin' }],
        ['a first name change', { first_name: 'Ioana' }],
        ['a last name change', { last_name: 'Ionescu' }],
        ['changed user metadata', { user_metadata: { locale: 'en' } }],
    ])('uses the new object after %s', (_label, overrides) => {
        const next = user(overrides);

        expect(keepSameUser(user(), next)).toBe(next);
    });

    it('uses the new object right after sign-in', () => {
        const next = user();

        expect(keepSameUser(null, next)).toBe(next);
    });
});
