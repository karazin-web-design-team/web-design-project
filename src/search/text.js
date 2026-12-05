/**
 * Чисті утиліти для роботи з текстом: нормалізація, відстань редагування,
 * виправлення розкладки клавіатури. Без залежностей від React.
 */

/**
 * Приводить рядок до «пошукового» вигляду:
 *  - нижній регістр;
 *  - без діакритики (é → e, ё → е, й → и, ї → і);
 *  - апострофи видаляються (п'ять → пять);
 *  - усе, що не літера й не цифра, стає пробілом; пробіли згортаються.
 *
 * Однаково застосовується і до назв тайтлів, і до запиту, тому порівняння стабільне.
 * Ніколи не кидає виняток: null/undefined/числа/об'єкти безпечно перетворюються на рядок.
 */
const PLAIN_ASCII = /^[\x00-\x7f]*$/;

export function normalizeText(value) {
    if (value === null || value === undefined) return '';
    let text = typeof value === 'string' ? value : String(value);

    // Швидкий шлях для чистого ASCII (більшість англійських назв): NFKD і діакритики тут не потрібні.
    // Результат гарантовано збігається з повним шляхом нижче (перевіряється тестом).
    if (PLAIN_ASCII.test(text)) {
        return text.toLowerCase().replace(/['`]+/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    }

    try {
        text = text.normalize('NFKD');
    } catch {
        /* дуже старий рушій без normalize — працюємо як є */
    }
    return text
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[’ʼ'`´]/g, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim();
}

/**
 * Відстань Дамерау—Левенштейна (з транспозиціями) із відсіканням за `max`.
 * Якщо відстань більша за `max`, повертає `max + 1` і не витрачає час на точний підрахунок.
 */
export function boundedEditDistance(a, b, max) {
    if (a === b) return 0;
    const lengthA = a.length;
    const lengthB = b.length;
    if (Math.abs(lengthA - lengthB) > max) return max + 1;
    if (lengthA === 0 || lengthB === 0) {
        const distance = Math.max(lengthA, lengthB);
        return distance <= max ? distance : max + 1;
    }

    let beforePrevious = null;
    let previous = Array.from({ length: lengthB + 1 }, (_, index) => index);

    for (let i = 1; i <= lengthA; i += 1) {
        const current = [i];
        let rowMin = i;
        for (let j = 1; j <= lengthB; j += 1) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            let value = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                value = Math.min(value, beforePrevious[j - 2] + 1);
            }
            current[j] = value;
            if (value < rowMin) rowMin = value;
        }
        if (rowMin > max) return max + 1;
        beforePrevious = previous;
        previous = current;
    }
    return Math.min(previous[lengthB], max + 1);
}

/* Відповідність клавіш QWERTY ↔ ЙЦУКЕН (українська). Обидва рядки по 32 символи. */
export const LAYOUT_EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
export const LAYOUT_UK = 'йцукенгшщзхїфівапролджєячсмитьбю';
const EN_TO_UK = new Map(Array.from(LAYOUT_EN, (char, index) => [char, LAYOUT_UK[index]]));
const UK_TO_EN = new Map(Array.from(LAYOUT_UK, (char, index) => [char, LAYOUT_EN[index]]));

/**
 * Якщо запит набрано «не в тій розкладці» (вгту замість dune), повертає виправлений текст.
 * Повертає null, якщо запит змішаний, без літер або нічого не змінилось.
 */
export function swapKeyboardLayout(raw) {
    const text = String(raw ?? '').toLowerCase();
    const hasCyrillic = /[\u0400-\u04FF]/.test(text);
    const hasLatin = /[a-z]/.test(text);
    if (hasCyrillic === hasLatin) return null;

    const map = hasCyrillic ? UK_TO_EN : EN_TO_UK;
    let changed = false;
    const swapped = Array.from(text, (char) => {
        const replacement = map.get(char);
        if (replacement === undefined) return char;
        changed = true;
        return replacement;
    }).join('');
    return changed ? swapped : null;
}
