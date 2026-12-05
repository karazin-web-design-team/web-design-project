import { Component } from 'react';

function sameKeys(a = [], b = []) {
    return a.length === b.length && a.every((value, index) => Object.is(value, b[index]));
}

/**
 * Запобіжник від «білого екрана»: ловить помилки рендеру нижче по дереву.
 *
 *   <ErrorBoundary resetKeys={[filters]} fallback={({ error, reset }) => <ErrorState ... />}>
 *
 * - fallback отримує { error, reset }; reset() знову пробує відрендерити дітей;
 * - якщо змінився будь-який елемент resetKeys (наприклад, користувач змінив фільтри),
 *   стан помилки скидається автоматично.
 */
export class ErrorBoundary extends Component {
    state = { error: null };

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error, info) {
        console.error('[ErrorBoundary]', error, info?.componentStack);
    }

    componentDidUpdate(previousProps) {
        if (this.state.error && !sameKeys(previousProps.resetKeys, this.props.resetKeys)) {
            this.reset();
        }
    }

    reset = () => this.setState({ error: null });

    render() {
        if (this.state.error) {
            return this.props.fallback({ error: this.state.error, reset: this.reset });
        }
        return this.props.children;
    }
}
