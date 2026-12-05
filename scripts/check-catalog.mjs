#!/usr/bin/env node
/**
 * Перевірка файлу каталогу ДО запуску застосунку.
 *
 *   node scripts/check-catalog.mjs public/data/catalog.json
 *   node scripts/check-catalog.mjs public/data/catalog.json --minify     # + зберегти catalog.min.json без відступів
 *
 * Показує, скільки записів прийнято, скільки відкинуто і чому, розбивку за типами,
 * діапазон років, покриття оцінками, жанри та час побудови індексу.
 * Код виходу 1 — якщо файл непридатний (не читається, не масив, жодного коректного запису).
 * Запускати з кореня проєкту; потрібен "type": "module" у package.json (як у Vite-шаблоні).
 */
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { createCatalog } from '../src/search/catalog.js';

const [path, ...flags] = process.argv.slice(2);
if (!path) {
    console.error('Використання: node scripts/check-catalog.mjs <шлях до catalog.json> [--minify]');
    process.exit(1);
}

const fmt = (n) => n.toLocaleString('uk-UA');
const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} МБ`;
const time = (fn) => {
    const start = performance.now();
    const result = fn();
    return [result, Math.round(performance.now() - start)];
};

let raw;
try {
    const size = statSync(path).size;
    console.log(`Файл: ${path} (${mb(size)})`);
    let parsed;
    [parsed] = time(() => JSON.parse(readFileSync(path, 'utf8')));
    raw = parsed;
} catch (error) {
    console.error(`✖ Не вдалося прочитати файл: ${error.message}`);
    process.exit(1);
}

let catalog;
let buildMs;
try {
    [catalog, buildMs] = time(() => createCatalog(raw, { silent: true }));
} catch (error) {
    console.error(`✖ ${error.message}`);
    process.exit(1);
}

const { report } = catalog;
console.log(`\nЗаписів у файлі:   ${fmt(report.total)}`);
console.log(`Прийнято:          ${fmt(report.accepted)}`);
console.log(`Відкинуто:         ${fmt(report.skippedCount)}`);
for (const [reason, count] of Object.entries(report.reasons)) console.log(`   ${reason.padEnd(14)} ${fmt(count)}`);
if (report.skipped.length) {
    console.log('   приклади (номер запису у файлі, починаючи з 0):');
    for (const row of report.skipped.slice(0, 5)) console.log(`   #${row.index}: ${row.reason}  ${JSON.stringify(raw[row.index])?.slice(0, 100)}`);
}

console.log('\nЗа типами:');
for (const [type, count] of Object.entries(report.counts)) console.log(`   ${type.padEnd(8)} ${fmt(count)}`);

const withYear = catalog.items.filter((item) => item.year !== null);
const withRating = catalog.items.filter((item) => item.rating !== null);
// Math.min(...масив) на 140 тис. елементів переповнює стек викликів — рахуємо циклом
let minYear = Infinity;
let maxYear = -Infinity;
for (const item of withYear) {
    if (item.year < minYear) minYear = item.year;
    if (item.year > maxYear) maxYear = item.year;
}
const pct = (part) => `${((part / report.accepted) * 100).toFixed(1)}%`;
console.log(`\nРоки:     ${minYear}–${maxYear}  (без року: ${fmt(report.accepted - withYear.length)}, ${pct(report.accepted - withYear.length)})`);
console.log(`Оцінки:   є у ${pct(withRating.length)} тайтлів (без оцінки: ${fmt(report.accepted - withRating.length)})`);
console.log(`Жанри:    ${catalog.genres.length} — ${catalog.genres.join(', ')}`);
console.log(`\nПобудова індексу: ${buildMs} мс   (порядок показу: ${report.order})`);
if (catalog.genres.length > 32) console.log('ℹ Жанрів більше 32 — використовується кілька бітових слів, це нормально.');
if (report.skippedCount > report.total * 0.05) console.log('⚠ Відкинуто понад 5% записів — перевірте формат даних.');

if (flags.includes('--minify')) {
    const target = path.replace(/\.json$/i, '') + '.min.json';
    const text = JSON.stringify(raw);
    writeFileSync(target, text);
    console.log(`\nМінімізовано → ${target} (${mb(Buffer.byteLength(text))}). Замініть ним оригінал, якщо хочете менший файл.`);
}
