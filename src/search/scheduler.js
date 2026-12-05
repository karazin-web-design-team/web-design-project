/**
 * Віддає керування браузеру між порціями довгої роботи, щоб сторінка лишалась чуйною
 * (прокрутка, кліки, анімації) навіть під час побудови індексу на 140+ тисяч записів.
 */
export function yieldToMain() {
    if (typeof globalThis.scheduler?.yield === 'function') return globalThis.scheduler.yield();
    return new Promise((resolve) => setTimeout(resolve, 0));
}

export const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Скільки мілісекунд працюємо без паузи. Менше за 50 мс — межа «довгого завдання». */
export const SLICE_MS = 12;
