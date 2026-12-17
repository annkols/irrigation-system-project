import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import AuthenticatedImage from "../components/AuthenticatedImage";

const API_BASE_URL = import.meta.env.VITE_API_URL;
const CAMERA_FRAME_REFRESH_MS = 10000;

export default function ExperimentCard({

    experiment,
    measurements = []

}) {

    const navigate = useNavigate();
    const { t } = useTranslation();
    const potNumbers = useMemo(() => {
        const fromPlan = experiment.pot_numbers || [];
        const fromMeasurements = measurements.map((measurement) => measurement.pot_number);
        const available = fromPlan.length ? fromPlan : fromMeasurements;
        return [...new Set(available)].sort((a, b) => a - b);
    }, [experiment.pot_numbers, measurements]);
    const [selectedPot, setSelectedPot] = useState(null);
    const [cameraImageAvailable, setCameraImageAvailable] = useState(false);
    const [cameraFrameRefreshKey, setCameraFrameRefreshKey] = useState(() => Date.now());
    const activePot = potNumbers.includes(selectedPot) ? selectedPot : potNumbers[0] ?? null;

    useEffect(() => {
        const refreshTimer = window.setInterval(() => {
            setCameraFrameRefreshKey(Date.now());
        }, CAMERA_FRAME_REFRESH_MS);

        return () => window.clearInterval(refreshTimer);
    }, []);

    const latestAirTemperature = measurements.find(
        (measurement) => measurement.air_temperature != null
    )?.air_temperature;
    const latestAirHumidity = measurements.find(
        (measurement) => measurement.air_humidity != null
    )?.air_humidity;
    const latestSoilMoisture = measurements.find(
        (measurement) => measurement.pot_number === activePot
            && (measurement.moisture_percent != null || measurement.soil_moisture != null)
    );
    const getStatusClass = (status) => {

        switch (status?.toLowerCase()) {

            case "completed":
                return "completed";

            case "in progress":
                return "progress";

            case "not started":
                return "not-started";

            default:
                return "default";
        }

    };

    const getStatusLabel = (status) => {
        switch (status?.toLowerCase()) {
            case "completed":
                return t("experimentCard.status.completed");
            case "in progress":
                return t("experimentCard.status.inProgress");
            case "not started":
                return t("experimentCard.status.notStarted");
            default:
                return status?.toUpperCase() || "-";
        }
    };

    const daysAgo = () => {

        if (!experiment.started_at) return "-";

        const start = new Date(experiment.started_at);

        const now = new Date();

        const diff = Math.floor(

            (now - start) / (1000 * 60 * 60 * 24)

        );

        return diff;

    };

    return (

        <div
            className="experiment-card"
            onClick={() => navigate(`/experiment/${experiment.id}`)}
        >

            <div className="card-image">

                <AuthenticatedImage
                    key={`${experiment.id}-${activePot ?? "none"}`}
                    src={`${API_BASE_URL}/experiments/${experiment.id}/frames/latest/image/?pot_number=${activePot ?? ""}&refresh=${cameraFrameRefreshKey}`}
                    alt={t("experimentCard.latestFrame")}
                    className="camera-stream"
                    preserveOnError
                    onLoad={() => setCameraImageAvailable(true)}
                    onError={() => setCameraImageAvailable(false)}
                />

                <div className={`card-image-placeholder ${!cameraImageAvailable ? 'card-image-placeholder-visible' : ''}`}>
                    <span className="material-symbols-outlined">photo_camera</span>
                </div>

                <span className={`status-badge ${getStatusClass(experiment.status)}`}>

                    {getStatusLabel(experiment.status)}

                </span>

            </div>

            <div className="card-body">

                <h2>

                    {experiment.name}

                </h2>

                <div className="card-divider"></div>

                <div className="pot-selector pot-selector--card" onClick={(event) => event.stopPropagation()}>
                    <label htmlFor={`dashboard-pot-${experiment.id}`}>{t("experimentCard.pot")}</label>
                    <select
                        id={`dashboard-pot-${experiment.id}`}
                        value={activePot ?? ""}
                        onChange={(event) => {
                            setCameraImageAvailable(false);
                            setCameraFrameRefreshKey(Date.now());
                            setSelectedPot(Number(event.target.value));
                        }}
                        disabled={!potNumbers.length}
                    >
                        {!potNumbers.length && <option value="">{t("experimentCard.noPots")}</option>}
                        {potNumbers.map((number) => <option key={number} value={number}>P{number}</option>)}
                    </select>
                </div>

                <div className="card-stats">

                    <div>

                        <span className="label">

                            {t("experimentCard.airTemperature")}

                        </span>

                        <strong>

                            {latestAirTemperature ?? "-"}°C

                        </strong>

                    </div>

                    <div>

                        <span className="label">

                            {t("experimentCard.airHumidity")}

                        </span>

                        <strong>

                            {latestAirHumidity ?? "-"}%

                        </strong>

                    </div>

                    <div>

                        <span className="label">

                            {t("experimentCard.soilMoisture")}

                        </span>

                        <strong>

                            {latestSoilMoisture?.moisture_percent ??
                                latestSoilMoisture?.soil_moisture ??
                                "-"}%

                        </strong>

                    </div>

                </div>

                <div className="card-divider"></div>

                <div className="card-footer">

                    <span>

                        {(() => {
                            const d = daysAgo();
                            if (d === null) return "-";
                            if (d === 0) return t("experimentCard.startingToday");
                            if (d > 0) return t("experimentCard.startedAgo", { count: d });
                            return t("experimentCard.startsIn", { count: Math.abs(d) });
                        })()}

                    </span>

                    <button
                        className="overview-btn"
                        onClick={(e) => {

                            e.stopPropagation();

                            navigate(`/experiment/${experiment.id}`);

                        }}
                    >

                        {t("experimentCard.overview")}

                    </button>

                </div>

            </div>

        </div>

    );

}
