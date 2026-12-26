/* tslint:disable */
/* eslint-disable */

/**
 * Lighter versions of a model, one per allowed error (see `mesh`). `soup`: triangles without shared corners,
 * ten numbers per corner (position, normal, colour, lit).
 */
export class Lods {
    free(): void;
    [Symbol.dispose](): void;
    index(level: number): Uint32Array;
    constructor(soup: Float32Array, errors: Float32Array);
    /**
     * Ten numbers per corner.
     */
    verts(level: number): Float32Array;
}

export class Zouip {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Plays by itself (tests and demonstrations). Stops when a question must be written.
     */
    auto(n: number): void;
    blob_n(): number;
    /**
     * `levels × kinds` numbers of matrices used.
     */
    counts_ptr(): number;
    /**
     * Writes the matrices of what is visible, from the view in `io`: t, motion, tiny, –, margin, two ships (x, z, hatch), floor, –, camera (x, y, z), six planes from 16, steps from 40.
     */
    draw(): void;
    events_ptr(): number;
    /**
     * First matrix of a kind (and `first(kinds)` = the total).
     */
    first(kind: number): number;
    io_ptr(): number;
    /**
     * One thing: kind, class, size, x, z, state (0 on the ground, 1 going up, 2 gone).
     */
    item(i: number): Float32Array;
    item_count(): number;
    /**
     * Tests and pictures only: jump to a level.
     */
    jump(level: number): void;
    landing_n(): number;
    landings_ptr(): number;
    /**
     * `(levels + 1) × item_count` matrices: the levels of detail, then the shadows.
     */
    matrices_ptr(): number;
    /**
     * `kinds`: seven numbers per kind (class, float, shadow width, alive, golden, turn, road). `band`: 0 little, 1 middle, 2 big.
     */
    constructor(kinds: Float32Array, seed: number, band: number, skill: number, players: number);
    robot(skill: number, clumsy: boolean, mega: boolean): void;
    set_question(answer: number, a: number, b: number, c: number): void;
    state_ptr(): number;
    /**
     * `n` steps of 1/60 s with the same directions (two saucers: x0, z0, x1, z1).
     */
    step(n: number, x0: number, z0: number, x1: number, z1: number): void;
    /**
     * Moves the events out; returns how many (read them at `events_ptr`, five numbers each).
     */
    take_events(): number;
    use_mega(): boolean;
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_lods_free: (a: number, b: number) => void;
    readonly __wbg_zouip_free: (a: number, b: number) => void;
    readonly lods_index: (a: number, b: number, c: number) => void;
    readonly lods_new: (a: number, b: number, c: number, d: number) => number;
    readonly lods_verts: (a: number, b: number, c: number) => void;
    readonly zouip_auto: (a: number, b: number) => void;
    readonly zouip_blob_n: (a: number) => number;
    readonly zouip_counts_ptr: (a: number) => number;
    readonly zouip_draw: (a: number) => void;
    readonly zouip_events_ptr: (a: number) => number;
    readonly zouip_first: (a: number, b: number) => number;
    readonly zouip_io_ptr: (a: number) => number;
    readonly zouip_item: (a: number, b: number, c: number) => void;
    readonly zouip_item_count: (a: number) => number;
    readonly zouip_jump: (a: number, b: number) => void;
    readonly zouip_landing_n: (a: number) => number;
    readonly zouip_landings_ptr: (a: number) => number;
    readonly zouip_matrices_ptr: (a: number) => number;
    readonly zouip_new: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
    readonly zouip_robot: (a: number, b: number, c: number, d: number) => void;
    readonly zouip_set_question: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly zouip_state_ptr: (a: number) => number;
    readonly zouip_step: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly zouip_take_events: (a: number) => number;
    readonly zouip_use_mega: (a: number) => number;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export2: (a: number, b: number) => number;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
