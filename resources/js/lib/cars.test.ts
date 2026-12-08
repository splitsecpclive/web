import { describe, expect, it } from 'vitest';

import { car } from './cars';

describe('car', () => {
    it('names a known car and its maker', () => {
        expect(car('Musclecar_01')).toEqual({ id: 'Musclecar_01', name: 'Ryback Brawler', brand: 'ryback' });
        expect(car('Unique_02')).toMatchObject({ name: 'Elite S510', brand: 'elite' });
        expect(car('Musclecar_08')).toMatchObject({ name: 'Hanzo GT', brand: 'hanzo' });
    });

    it('ignores a colour or variant suffix', () => {
        expect(car('Supercar_04_07').name).toBe('Cobretti 455 GT');
    });

    it('leaves unknown cars unnamed', () => {
        expect(car('Unique_05')).toEqual({ id: 'Unique_05', name: null, brand: null });
        expect(car('Musclecar_Ghost').name).toBeNull();
        expect(car('Musclecar_010').name).toBeNull();
    });
});
