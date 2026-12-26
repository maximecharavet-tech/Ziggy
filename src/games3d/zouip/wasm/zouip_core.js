/* @ts-self-types="./zouip_core.d.ts" */

/**
 * Lighter versions of a model, one per allowed error (see `mesh`). `soup`: triangles without shared corners,
 * ten numbers per corner (position, normal, colour, lit).
 */
export class Lods {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        LodsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_lods_free(ptr, 0);
    }
    /**
     * @param {number} level
     * @returns {Uint32Array}
     */
    index(level) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.lods_index(retptr, this.__wbg_ptr, level);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v1 = getArrayU32FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 4, 4);
            return v1;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * @param {Float32Array} soup
     * @param {Float32Array} errors
     */
    constructor(soup, errors) {
        const ptr0 = passArrayF32ToWasm0(soup, wasm.__wbindgen_export2);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passArrayF32ToWasm0(errors, wasm.__wbindgen_export2);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.lods_new(ptr0, len0, ptr1, len1);
        this.__wbg_ptr = ret;
        LodsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Ten numbers per corner.
     * @param {number} level
     * @returns {Float32Array}
     */
    verts(level) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.lods_verts(retptr, this.__wbg_ptr, level);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v1 = getArrayF32FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 4, 4);
            return v1;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
}
if (Symbol.dispose) Lods.prototype[Symbol.dispose] = Lods.prototype.free;

export class Zouip {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        ZouipFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_zouip_free(ptr, 0);
    }
    /**
     * Plays by itself (tests and demonstrations). Stops when a question must be written.
     * @param {number} n
     */
    auto(n) {
        wasm.zouip_auto(this.__wbg_ptr, n);
    }
    /**
     * @returns {number}
     */
    blob_n() {
        const ret = wasm.zouip_blob_n(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * `levels × kinds` numbers of matrices used.
     * @returns {number}
     */
    counts_ptr() {
        const ret = wasm.zouip_counts_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Writes the matrices of what is visible, from the view in `io`: t, motion, tiny, –, margin, two ships (x, z, hatch), floor, –, camera (x, y, z), six planes from 16, steps from 40.
     */
    draw() {
        wasm.zouip_draw(this.__wbg_ptr);
    }
    /**
     * @returns {number}
     */
    events_ptr() {
        const ret = wasm.zouip_events_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * First matrix of a kind (and `first(kinds)` = the total).
     * @param {number} kind
     * @returns {number}
     */
    first(kind) {
        const ret = wasm.zouip_first(this.__wbg_ptr, kind);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    io_ptr() {
        const ret = wasm.zouip_io_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * One thing: kind, class, size, x, z, state (0 on the ground, 1 going up, 2 gone).
     * @param {number} i
     * @returns {Float32Array}
     */
    item(i) {
        try {
            const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
            wasm.zouip_item(retptr, this.__wbg_ptr, i);
            var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
            var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
            var v1 = getArrayF32FromWasm0(r0, r1).slice();
            wasm.__wbindgen_export(r0, r1 * 4, 4);
            return v1;
        } finally {
            wasm.__wbindgen_add_to_stack_pointer(16);
        }
    }
    /**
     * @returns {number}
     */
    item_count() {
        const ret = wasm.zouip_item_count(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Tests and pictures only: jump to a level.
     * @param {number} level
     */
    jump(level) {
        wasm.zouip_jump(this.__wbg_ptr, level);
    }
    /**
     * @returns {number}
     */
    landing_n() {
        const ret = wasm.zouip_landing_n(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    landings_ptr() {
        const ret = wasm.zouip_landings_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * `(levels + 1) × item_count` matrices: the levels of detail, then the shadows.
     * @returns {number}
     */
    matrices_ptr() {
        const ret = wasm.zouip_matrices_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * `kinds`: seven numbers per kind (class, float, shadow width, alive, golden, turn, road). `band`: 0 little, 1 middle, 2 big.
     * @param {Float32Array} kinds
     * @param {number} seed
     * @param {number} band
     * @param {number} skill
     * @param {number} players
     */
    constructor(kinds, seed, band, skill, players) {
        const ptr0 = passArrayF32ToWasm0(kinds, wasm.__wbindgen_export2);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.zouip_new(ptr0, len0, seed, band, skill, players);
        this.__wbg_ptr = ret;
        ZouipFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {number} skill
     * @param {boolean} clumsy
     * @param {boolean} mega
     */
    robot(skill, clumsy, mega) {
        wasm.zouip_robot(this.__wbg_ptr, skill, clumsy, mega);
    }
    /**
     * @param {number} answer
     * @param {number} a
     * @param {number} b
     * @param {number} c
     */
    set_question(answer, a, b, c) {
        wasm.zouip_set_question(this.__wbg_ptr, answer, a, b, c);
    }
    /**
     * @returns {number}
     */
    state_ptr() {
        const ret = wasm.zouip_state_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * `n` steps of 1/60 s with the same directions (two saucers: x0, z0, x1, z1).
     * @param {number} n
     * @param {number} x0
     * @param {number} z0
     * @param {number} x1
     * @param {number} z1
     */
    step(n, x0, z0, x1, z1) {
        wasm.zouip_step(this.__wbg_ptr, n, x0, z0, x1, z1);
    }
    /**
     * Moves the events out; returns how many (read them at `events_ptr`, five numbers each).
     * @returns {number}
     */
    take_events() {
        const ret = wasm.zouip_take_events(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {boolean}
     */
    use_mega() {
        const ret = wasm.zouip_use_mega(this.__wbg_ptr);
        return ret !== 0;
    }
}
if (Symbol.dispose) Zouip.prototype[Symbol.dispose] = Zouip.prototype.free;
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_throw_41e9ee4f547fc59a: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
    };
    return {
        __proto__: null,
        "./zouip_core_bg.js": import0,
    };
}

const LodsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_lods_free(ptr, 1));
const ZouipFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_zouip_free(ptr, 1));

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

let cachedDataViewMemory0 = null;
function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    return decodeText(ptr >>> 0, len);
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function passArrayF32ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 4, 4) >>> 0;
    getFloat32ArrayMemory0().set(arg, ptr / 4);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(ptr, len) {
    numBytesDecoded += len;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
        cachedTextDecoder.decode();
        numBytesDecoded = len;
    }
    return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedDataViewMemory0 = null;
    cachedFloat32ArrayMemory0 = null;
    cachedUint32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;


    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('zouip_core_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
