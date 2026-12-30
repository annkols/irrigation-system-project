export function notificationMessage(notification, t) {
    const params = notification.params ?? {};
    const name = params.name?.replace(/-/g, " ") ?? "";

    if (notification.type === "sensor_error") {
        const values = Array.isArray(params.missing_pots) && params.missing_pots.length
            ? params.missing_pots
            : [params.pot];
        const pots = [...new Set(values.map(Number).filter(n => Number.isSafeInteger(n) && n > 0))];
        if (pots.length === 1) {
            return t("notifications.sensor_error_single_pot", { name, pot: pots[0] });
        }
        if (pots.length > 1) {
            return t("notifications.sensor_error_multiple_pots", { name, pots: pots.join(", ") });
        }
        return t("notifications.sensor_error_message", { name });
    }

    const messageKey = notification.type === "measurement_anomaly" && params.pot == null
        ? "measurement_anomaly_experiment_message"
        : `${notification.type}_message`;
    return t(`notifications.${messageKey}`, {
        ...params,
        name,
        metric_key: params.metric_key ? t(`metrics.${params.metric_key}`) : "",
    });
}
