/**
 * The game's car model IDs, as the race traffic carries them, and the names the game shows. From the
 * game's car XML and English localization (the server's `docs/lobby-car-track-mapping.md`). A suffix
 * after the ID's number is the car's colour or variant and does not change its name.
 */

export type Brand = 'cobretti' | 'elite' | 'hanzo' | 'ryback';

const NAMES: Record<string, string> = {
    Musclecar_01: 'Ryback Brawler',
    Musclecar_02: 'Cobretti Nero GT400',
    Musclecar_03: 'Cobretti Iridium',
    Musclecar_04: 'Ryback Mohawk',
    Musclecar_05: 'Cobretti GT500',
    Musclecar_06: 'Cobretti Pursuit',
    Musclecar_07: 'Ryback Coyote',
    Musclecar_08: 'Hanzo GT',
    Musclecar_09: 'Ryback Firestorm',
    Musclecar_10: 'Cobretti Cascade',
    Musclecar_11: 'Cobretti Iridium BBX',
    Musclecar_12: 'Ryback Brawler GSX',
    Musclecar_13: 'Ryback Mohawk XDX',
    Musclecar_14: 'Ryback Coyote AMX',
    Musclecar_15: 'Ryback Mohawk FSX',
    Musclecar_16: 'Ryback Mohawk XL',
    Supercar_01: 'Ryback Cyclone RS',
    Supercar_02: 'Cobretti Vortex',
    Supercar_03: 'Hanzo Indus V8R',
    Supercar_04: 'Cobretti 455 GT',
    Supercar_05: 'Cobretti 530 GTS',
    Supercar_06: 'Cobretti GT RS',
    Supercar_07: 'Cobretti Slipstream',
    Supercar_08: 'Hanzo FX350',
    Supercar_09: 'Hanzo Bayonet R',
    Supercar_10: 'Cobretti 455 GT BBX',
    Supercar_11: 'Cobretti Slipstream FSX',
    Supercar_12: 'Cobretti Vortex GX',
    Supercar_13: 'Hanzo Indus GSX',
    Supercar_14: 'Hanzo Bayonet MX',
    Supercar_15: 'Hanzo FX350 CX',
    Supercar_16: 'Cobretti Slipstream XL',
    Truck_01: 'Ryback Titan',
    Truck_02: 'Ryback Thunder',
    Truck_03: 'Ryback Tornado',
    Truck_04: 'Ryback Bandit',
    Truck_05: 'Ryback Tornado BBX',
    Truck_06: 'Ryback Titan WMX',
    Truck_07: 'Ryback Bandit FSX',
    Truck_08: 'Ryback Bandit XL',
    Unique_01: 'Elite 440 Special',
    Unique_02: 'Elite S510',
    Unique_03: 'Elite Goliath',
    Unique_04: 'Elite GT12',
};

export interface Car {
    /** The ID as the game sent it. */
    id: string;
    /** The game's name for it, or null for an ID not in the list (a placeholder or a new one). */
    name: string | null;
    brand: Brand | null;
}

/** `Musclecar_01`, also with a variant suffix such as `Musclecar_01_04`. */
export function car(id: string): Car {
    const base = /^(Musclecar|Supercar|Truck|Unique)_\d+/.exec(id)?.[0];
    const name = base ? (NAMES[base] ?? null) : null;
    const brand = name ? (name.split(' ')[0].toLowerCase() as Brand) : null;
    return { id, name, brand };
}
