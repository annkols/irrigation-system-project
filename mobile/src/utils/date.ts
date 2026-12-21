// formatowanie daty w celu wyświetlenia jej w aplikacji
export function formatDateTime(value?: string | null): string {
    
    if (!value) return "—"

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "—";
    }

    return date.toLocaleString("pl-PL", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
}