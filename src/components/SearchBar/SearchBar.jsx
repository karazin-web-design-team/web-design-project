import { useId, useRef, useState } from 'react';
import { MAX_QUERY_LENGTH, TYPE_LABELS } from '../../search/config.js';
import { useTitleSuggestions } from '../../hooks/useTitleSuggestions.js';
import styles from './SearchBar.module.scss';

/**
 * Рядок пошуку (US-2) + кнопка фільтрів.
 *
 * - debounce: поки користувач набирає, замість іконки лупи крутиться спінер;
 * - після паузи під рядком з'являється до 5 найближчих назв (combobox / listbox за WAI-ARIA);
 * - клавіатура: ↑ ↓ — вибір, Enter — відкрити обране (або застосувати пошук), Esc — закрити список;
 * - клік по підказці викликає onSelectSuggestion(item) і закриває список;
 * - збій у підказках не ламає рядок: показується повідомлення, а Enter усе одно шукає в каталозі.
 */
export function SearchBar({
    value,
    onChange,
    onApply,
    onToggleFilters,
    onSelectSuggestion,
    catalog = null,
    isFiltersOpen = false,
    filtersPanelId,
    filtersButtonRef,
    hasPendingChanges = false,
}) {
    const uid = useId();
    const listId = `${uid}-suggestions`;
    const wrapperRef = useRef(null);
    const [isOpen, setIsOpen] = useState(false);
    const [activeId, setActiveId] = useState(null);

    const hasQuery = value.trim() !== '';
    const { items, strategy, effectiveQuery, error, isPending } = useTitleSuggestions(value, catalog);

    // Список показуємо лише після паузи в наборі (поки триває debounce — крутиться спінер).
    const showDropdown = isOpen && hasQuery && !isPending;
    const hasOptions = showDropdown && items.length > 0;
    const activeIndex = hasOptions ? items.findIndex((item) => item.id === activeId) : -1;

    const close = () => {
        setIsOpen(false);
        setActiveId(null);
    };

    const handleChange = (event) => {
        onChange(event.target.value);
        setIsOpen(true);
    };

    const select = (item) => {
        close();
        onSelectSuggestion?.(item);
    };

    const move = (delta) => {
        if (items.length === 0) return;
        const next =
            activeIndex === -1
                ? delta > 0 ? 0 : items.length - 1
                : (activeIndex + delta + items.length) % items.length;
        setActiveId(items[next].id);
    };

    const handleKeyDown = (event) => {
        if (event.nativeEvent.isComposing) return; // Enter/стрілки під час IME-вводу — не наші

        switch (event.key) {
            case 'ArrowDown':
                if (!hasQuery) return;
                event.preventDefault();
                if (!showDropdown) setIsOpen(true);
                else move(1);
                break;
            case 'ArrowUp':
                if (!hasOptions) return;
                event.preventDefault();
                move(-1);
                break;
            case 'Enter':
                if (hasOptions && activeIndex >= 0) {
                    event.preventDefault();
                    select(items[activeIndex]);
                }
                break; // інакше спрацює submit форми → onApply
            case 'Escape':
                if (showDropdown) {
                    event.preventDefault(); // не даємо type="search" очистити поле
                    event.stopPropagation();
                    close();
                }
                break;
            default:
                break;
        }
    };

    const handleSubmit = (event) => {
        event.preventDefault();
        close();
        onApply?.('search');
    };

    // Закриваємо список, коли фокус пішов за межі всього блоку (клік повз, Tab).
    const handleBlur = (event) => {
        if (!wrapperRef.current?.contains(event.relatedTarget)) close();
    };

    let liveMessage = '';
    if (hasQuery && isPending) liveMessage = 'Пошук…';
    else if (showDropdown) {
        if (error) liveMessage = 'Підказки тимчасово недоступні';
        else if (items.length > 0) liveMessage = `Знайдено підказок: ${items.length}`;
        else liveMessage = 'Нічого не знайдено';
    }

    let note = '';
    if (hasOptions && strategy === 'fuzzy') note = 'Точних збігів немає — схожі назви';
    if (hasOptions && strategy === 'layout') note = `Показано результати для «${effectiveQuery}»`;

    return (
        <div className={styles.wrapper} ref={wrapperRef} onBlur={handleBlur}>
            <form className={styles.bar} onSubmit={handleSubmit} role="search">
                {isPending ? (
                    <span className={styles.spinner} aria-hidden="true" data-testid="search-spinner" />
                ) : (
                    <span className={styles.icon} aria-hidden="true">⌕</span>
                )}

                <input
                    type="search"
                    className={styles.input}
                    value={value}
                    onChange={handleChange}
                    onKeyDown={handleKeyDown}
                    placeholder="Пошук за назвою..."
                    aria-label="Пошук за назвою"
                    autoComplete="off"
                    enterKeyHint="search"
                    maxLength={MAX_QUERY_LENGTH}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={hasOptions}
                    aria-controls={hasOptions ? listId : undefined}
                    aria-activedescendant={activeIndex >= 0 ? `${uid}-opt-${activeIndex}` : undefined}
                />

                <button
                    type="button"
                    ref={filtersButtonRef}
                    className={`${styles.secondaryBtn} ${isFiltersOpen ? styles.secondaryBtnActive : ''}`}
                    onClick={onToggleFilters}
                    aria-expanded={isFiltersOpen}
                    aria-controls={isFiltersOpen ? filtersPanelId : undefined}
                >
                    Фільтри
                </button>

                <button
                    type="submit"
                    className={`${styles.applyBtn} ${hasPendingChanges ? styles.applyBtnHighlight : ''}`}
                >
                    Застосувати
                </button>
            </form>

            {showDropdown && (
                <div className={styles.dropdown}>
                    {note && <p className={styles.note}>{note}</p>}

                    {hasOptions ? (
                        <ul
                            id={listId}
                            role="listbox"
                            aria-label="Підказки назв"
                            className={styles.list}
                        >
                            {items.map((item, index) => {
                                const meta = [TYPE_LABELS[item.type], item.year].filter(Boolean).join(' · ');
                                return (
                                    <li
                                        key={item.id}
                                        id={`${uid}-opt-${index}`}
                                        role="option"
                                        aria-selected={index === activeIndex}
                                        className={`${styles.option} ${index === activeIndex ? styles.optionActive : ''}`}
                                        onMouseDown={(event) => event.preventDefault() /* не віднімаємо фокус у поля */}
                                        onMouseEnter={() => setActiveId(item.id)}
                                        onClick={() => select(item)}
                                    >
                                        <span className={styles.optionTitle}>{item.title}</span>
                                        {meta && <span className={styles.optionMeta}>{meta}</span>}
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <p className={styles.empty}>
                            {error
                                ? 'Підказки тимчасово недоступні. Натисніть Enter, щоб шукати в каталозі.'
                                : `Нічого не знайдено за «${value.trim()}»`}
                        </p>
                    )}
                </div>
            )}

            <div className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">
                {liveMessage}
            </div>
        </div>
    );
}
