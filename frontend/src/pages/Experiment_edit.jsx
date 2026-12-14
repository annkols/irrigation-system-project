import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from "react-toastify";
import { useTranslation } from "react-i18next";
import LocalizedDateInput from "./LocalizedDateInput";
import TopBar from "./Topbar";
import PotModal from "./PotModal";
import {
  getFullName,
  getUserLabel,
  matchesUserName,
} from "./collaboratorSearchUtils";
import "../App.css";
import logo from "./images/logo-color.png";
import logoName from "./images/name-color.png";

const API_BASE_URL = import.meta.env.VITE_API_URL;
const getAuthHeaders = () => {
  const token = localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token && { Authorization: `Bearer ${token}` }),
  };
};
const parseHours = (value) => Number(String(value).trim().replace(",", "."));
const hoursToSeconds = (value) => Math.max(1, Math.round(parseHours(value) * 3600));
const secondsToHours = (value) => {
  const hours = Number(value || 3600) / 3600;
  return String(Number(hours.toFixed(4))).replace(".", ",");
};

const SENSORS = [
  { key: 'air_temperature', labelKey: 'airTemperature', scopeKey: 'shared' },
  { key: 'air_humidity', labelKey: 'airHumidity', scopeKey: 'shared' },
  { key: 'pressure', labelKey: 'pressure', scopeKey: 'shared' },
  { key: 'light', labelKey: 'light', scopeKey: 'shared' },
  { key: 'soil_moisture', labelKey: 'soilMoisture', scopeKey: 'perPot' },
  { key: 'soil_temperature', labelKey: 'soilTemperature', scopeKey: 'perPot' },
];

const NAV_ITEMS = [
  { key: 'overview', icon: 'dashboard' },
  { key: 'camera', icon: 'videocam' },
  { key: 'analytics', icon: 'bar_chart' },
  { key: 'notes', icon: 'edit_note' },
  { key: 'history', icon: 'table_rows' },
];

function Experiment_edit() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { id } = useParams();
  const [experimentName, setExperimentName] = useState("");
  const [name, setName] = useState("");
  const [plantName, setPlantName] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [keywords, setKeywords] = useState([]);
  const [keywordInput, setKeywordInput] = useState("");
  const [collaborators, setCollaborators] = useState([]);
  const [collaboratorQuery, setCollaboratorQuery] = useState("");
  const [collaboratorResults, setCollaboratorResults] = useState([]);
  const [collaboratorSearchLoading, setCollaboratorSearchLoading] = useState(false);
  const [collaboratorError, setCollaboratorError] = useState("");
  const [selectedSetup, setSelectedSetup] = useState(null);
  const [errors, setErrors] = useState({});
  const [enabledSensors, setEnabledSensors] = useState(() => SENSORS.map((sensor) => sensor.key));
  const [frequencies, setFrequencies] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem("sidebar-collapsed") === "true"
  );
  const [factors, setFactors] = useState([]);
  const [repetitions, setRepetitions] = useState(1);
  const [serverPots, setServerPots] = useState([]);
  const [hardware, setHardware] = useState({});
  const [customLabels, setCustomLabels] = useState({});
  const [selectedPot, setSelectedPot] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [cameras, setCameras] = useState([]);
  const [availableCameras, setAvailableCameras] = useState([]);

  useEffect(() => {
    fetch(`${API_BASE_URL}/experiments/${id}/design/`, {
      headers: getAuthHeaders(),
    })
      .then((res) => {
        if (res.status === 403) {
          toast.error(t("experimentForm.errors.permission"));
          navigate(`/experiment/${id}`);
          throw new Error("Forbidden");
        }
        if (!res.ok) throw new Error(t("experimentForm.errors.load"));
        return res.json();
      })
      .then((designData) => {
        return fetch(`${API_BASE_URL}/experiments/${id}/`, {
          headers: getAuthHeaders(),
        })
          .then(res => res.json())
          .then(baseData => ({ baseData, designData }));
      })
      .then(({ baseData, designData }) => {
        setExperimentName(baseData.name || "");
        setName(baseData.name || "");
        setPlantName(baseData.plant_name || "");
        setDescription(baseData.description || "");
        setIsPublic(baseData.is_public || false);
        setKeywords(baseData.keywords || []);

        setCollaborators(
          (baseData.collaborators || []).map((item) => ({
            user_id: item.user?.id ?? item.user_id,
            email: item.user?.email ?? item.user?.username ?? "",
            name: getFullName(item.user),
            can_edit_experiment: item.can_edit_experiment ?? false,
            can_end_experiment: item.can_end_experiment ?? false,
          }))
        );

        if (baseData.started_at) setStartDate(baseData.started_at.split('T')[0]);
        if (baseData.planned_end_at) setEndDate(baseData.planned_end_at.split('T')[0]);

        setSelectedSetup(baseData.sensor_set_id);

        const fallbackFrequency = baseData.measurement_frequency_seconds || 3600;
        const configuredSensors = baseData.sensor_frequencies && Object.keys(baseData.sensor_frequencies).length
          ? Object.keys(baseData.sensor_frequencies).filter((key) => SENSORS.some((sensor) => sensor.key === key))
          : SENSORS.map((sensor) => sensor.key);
        setEnabledSensors(configuredSensors);
        setFrequencies(Object.fromEntries(SENSORS.map((sensor) => [
          sensor.key,
          secondsToHours(baseData.sensor_frequencies?.[sensor.key] || fallbackFrequency),
        ])));

        if (designData.factors) {
          setFactors(designData.factors.map(f => ({
            name: f.name,
            unit: f.unit || "",
            levels: f.levels.map(l => ({ label: l.label, value: l.value || "", is_reference: l.is_reference }))
          })));
        }

        if (designData.pots && designData.pots.length > 0) {
          const maxRepetition = Math.max(...designData.pots.map(p => p.replicate_number || 1));
          setRepetitions(maxRepetition);
        }

        if (designData.pots) {
          setServerPots(designData.pots);

          const initialLabels = {};
          const initialHardware = {};

          designData.pots.forEach(pot => {
            if (pot.user_defined_label) {
              initialLabels[pot.label] = pot.user_defined_label;
            }
            
            const hwData = { is_monitored: pot.is_monitored };
            pot.hardware_assignments?.forEach(ha => {
              if (ha.component_type === 'soil_moisture') hwData.soil_moisture = ha.component_identifier;
              if (ha.component_type === 'soil_temperature') hwData.soil_temperature = ha.component_identifier;
              if (ha.component_type === 'pump') hwData.pump = ha.component_identifier;
            });
            initialHardware[pot.label] = hwData;
          });

          setCustomLabels(initialLabels);
          setHardware(initialHardware);
        }

        setCameras((designData.camera_assignments || []).map((assignment) => ({
          camera_id: String(assignment.camera_id),
          pot_label: assignment.pot_label,
          verification: "valid",
          camera_name: assignment.camera_name || "",
        })));

        setIsLoading(false);
      })
      .catch((err) => {
        console.error(err);
        toast.error(t("experimentForm.errors.load"));
        navigate('/dashboard');
      });
  }, [id, navigate, t]);

  const pots = useMemo(() => {
    if (!serverPots || serverPots.length === 0) return [];

    return serverPots.map((pot) => ({
      ...pot,
      user_defined_label: customLabels[pot.label] !== undefined ? customLabels[pot.label] : (pot.user_defined_label || ""),
      is_monitored: hardware[pot.label]?.is_monitored !== undefined ? hardware[pot.label].is_monitored : pot.is_monitored,
    }));
  }, [serverPots, customLabels, hardware]);

  const handleAddKeyword = () => {
    const trimmed = keywordInput.trim();
    if (trimmed && !keywords.includes(trimmed)) {
      setKeywords([...keywords, trimmed]);
      setKeywordInput("");
    }
  };

  const handleRemoveKeyword = (indexToRemove) => {
    setKeywords(keywords.filter((_, index) => index !== indexToRemove));
  };

  const handleFreqChange = (sensor, value) => {
    setFrequencies(prev => ({ ...prev, [sensor]: value }));
  };

  useEffect(() => {
    const hardwareSetId = Number(selectedSetup);
    if (!Number.isInteger(hardwareSetId) || hardwareSetId < 1) {
      setAvailableCameras([]);
      return undefined;
    }

    const controller = new AbortController();
    fetch(`${API_BASE_URL}/camera/devices/?sensor_set_id=${hardwareSetId}`, {
      headers: getAuthHeaders(),
      signal: controller.signal,
    })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => setAvailableCameras(Array.isArray(data) ? data : []))
      .catch((error) => {
        if (error?.name !== "AbortError") setAvailableCameras([]);
      });

    return () => controller.abort();
  }, [selectedSetup]);

  const addCamera = () => {
    setCameras((items) => [
      ...items,
      { camera_id: "", pot_label: "", verification: "idle", camera_name: "" },
    ]);
    setErrors((current) => ({ ...current, cameras: null }));
  };

  const changeCamera = (index, patch) => {
    setCameras((items) => items.map((item, current) => (
      current === index ? { ...item, ...patch } : item
    )));
    setErrors((current) => ({ ...current, cameras: null }));
  };

  const removeCamera = (index) => {
    setCameras((items) => items.filter((_, current) => current !== index));
    setErrors((current) => ({ ...current, cameras: null }));
  };

  useEffect(() => {
    const query = collaboratorQuery.trim();

    if (query.length < 2) {
      setCollaboratorResults([]);
      setCollaboratorSearchLoading(false);
      return;
    }

    let cancelled = false;

    const timeoutId = setTimeout(async () => {
      setCollaboratorSearchLoading(true);
      setCollaboratorError("");

      try {
        const response = await fetch(
          `${API_BASE_URL}/users/search/?q=${encodeURIComponent(query)}`,
          { headers: getAuthHeaders() }
        );

        if (!response.ok) {
          throw new Error(t("experimentForm.errors.find"));
        }

        const data = await response.json();
        const users = Array.isArray(data) ? data : data.results ?? [];
        const results = users.filter((user) => {
          const userId = user.id ?? user.user_id;

          const matches = matchesUserName(user, query);

          const alreadyAdded = collaborators.some(
            (item) => String(item.user_id) === String(userId)
          );

          return userId != null && matches && !alreadyAdded;
        });

        if (!cancelled) {
          setCollaboratorResults(results);
        }
      } catch (error) {
        if (!cancelled) {
          console.error(error);
          setCollaboratorResults([]);
          setCollaboratorError(t("experimentForm.errors.find"));
        }
      } finally {
        if (!cancelled) {
          setCollaboratorSearchLoading(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [collaboratorQuery, collaborators, t]);

  const handleRemoveCollaborator = (userId) => {
    setCollaborators((current) =>
      current.filter(
        (item) => String(item.user_id) !== String(userId)
      )
    );
  };

  const handleCollaboratorPermissionChange = (
    userId,
    permission,
    checked
  ) => {
    setCollaborators((current) =>
      current.map((item) =>
        String(item.user_id) === String(userId)
          ? { ...item, [permission]: checked }
          : item
      )
    );
  };


  const handleAddCollaborator = (user) => {
    const userId = user.id ?? user.user_id;

    if (!userId) return;

    if (collaborators.some((item) => String(item.user_id) === String(userId))) {
      setCollaboratorError(t("experimentForm.errors.collab_yes"));
      return;
    }

    setCollaborators((current) => [
      ...current,
      {
        user_id: userId,
        email: user.email ?? user.username ?? `User ${userId}`,
        name: getFullName(user),
        can_edit_experiment: false,
        can_end_experiment: false,
      },
    ]);

    setCollaboratorResults((current) =>
      current.filter((item) => String(item.id ?? item.user_id) !== String(userId))
    );

    setCollaboratorQuery("");
    setCollaboratorError("");
  };


  const handleSave = async () => {
    setErrors({});
    const localErrors = {};

    if (!name.trim()) {
      localErrors.name = [t("experimentForm.errors.required")];
    } else if (name.length > 100) {
      localErrors.name = [t("experimentForm.errors.nameLength")];
    }

    if (!plantName.trim()) {
      localErrors.plant_name = [t("experimentForm.errors.required")];
    } else if (plantName.length > 100) {
      localErrors.plant_name = [t("experimentForm.errors.plantLength")];
    }

    if (description.length > 2000) {
      localErrors.description = [t("experimentForm.errors.descriptionLength")];
    }

    if (!keywords || keywords.length === 0) {
      localErrors.keywords = [t("experimentForm.errors.keywordRequired")];
    } else if (keywords.length > 15) {
      localErrors.keywords = [t("experimentForm.errors.keywordCount")];
    } else if (keywords.some(kw => kw.length > 50)) {
      localErrors.keywords = [t("experimentForm.errors.keywordLength")];
    }

    if (!selectedSetup) {
      localErrors.sensor_set_id = [t("experimentForm.errors.hardwareMissing")];
    } else {
      const invalidSensors = !enabledSensors.length || SENSORS.some(sensor => {
        if (!enabledSensors.includes(sensor.key)) return false;
        const val = frequencies[sensor.key];
        const numVal = parseHours(val);
        const isEmpty = !val || val.trim() === "";
        const isNotNumber = !Number.isFinite(numVal);
        const isOutOfRange = numVal <= 0;
        return isEmpty || isNotNumber || isOutOfRange;
      });
      if (invalidSensors) {
        localErrors.sensor_set_id = [t(!enabledSensors.length ? "experimentForm.errors.sensorRequired" : "experimentForm.errors.frequency")];
      }
    }

    if (!startDate) {
      localErrors.started_at = [t("experimentForm.errors.startRequired")];
    }

    if (!endDate) {
      localErrors.planned_end_at = [t("experimentForm.errors.endRequired")];
    } else if (startDate && new Date(endDate) < new Date(startDate)) {
      localErrors.planned_end_at = [t("experimentForm.errors.endBeforeStart")];
    }

    const incompleteCamera = cameras.some((camera) => !camera.camera_id || !camera.pot_label);
    const cameraIds = cameras.map((camera) => String(camera.camera_id).trim()).filter(Boolean);
    if (incompleteCamera) {
      localErrors.cameras = [t("newExperiment.validation.cameraIncomplete")];
    } else if (new Set(cameraIds).size !== cameraIds.length) {
      localErrors.cameras = [t("newExperiment.validation.cameraDuplicate")];
    } else if (cameras.some((camera) => camera.verification !== "valid")) {
      localErrors.cameras = [t("newExperiment.validation.cameraUnverified")];
    }

    if (Object.keys(localErrors).length > 0) {
      setErrors(localErrors);
      return;
    }

    const sensorFrequencies = Object.fromEntries(
      enabledSensors.map(sensorKey => [sensorKey, hoursToSeconds(frequencies[sensorKey])])
    );

    const updatedExperiment = {
      name,
      description,
      plant_name: plantName,
      keywords,
      collaborators: collaborators.map((collaborator) => ({
        user_id: collaborator.user_id,
        can_edit_experiment: collaborator.can_edit_experiment,
        can_end_experiment: collaborator.can_end_experiment,
      })),
      measurement_frequency_seconds: Math.min(...Object.values(sensorFrequencies)),
      sensor_frequencies: sensorFrequencies,
      started_at: startDate || null,
      planned_end_at: endDate || null,
      is_public: isPublic,
    };

    const designPayload = {
      factors,
      repetitions,
      camera_assignments: cameras.map((camera) => ({
        camera_id: Number(camera.camera_id),
        pot_label: camera.pot_label,
      })),
      pot_assignments: serverPots.map((serverPot) => {
        const potHardware = hardware[serverPot.label] || {};
        const customLabel = customLabels[serverPot.label] !== undefined 
          ? customLabels[serverPot.label] 
          : serverPot.user_defined_label;

        const getOriginalHardware = (type) => {
          const assignment = serverPot.hardware_assignments?.find(
            (h) => h.component_type === type
          );
          return assignment ? assignment.component_identifier : "";
        };

        return {
          label: serverPot.label,
          user_defined_label: customLabel || "",
          is_monitored: Boolean(potHardware.is_monitored ?? serverPot.is_monitored),
          soil_moisture: getOriginalHardware('soil_moisture'),
          soil_temperature: getOriginalHardware('soil_temperature'),
          pump: getOriginalHardware('pump'),
        };
      }),
    };


    setIsSaving(true);
    try {
      const resEdit = await fetch(`${API_BASE_URL}/experiments/${id}/edit/`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify(updatedExperiment),
      });

      if (resEdit.status === 403) {
        toast.error(t("experimentForm.errors.permission"));
        navigate(`/experiment/${id}`);
        return;
      }

      if (!resEdit.ok) {
        const data = await resEdit.json();
        setErrors(data);
        toast.error(t("editExperiment.fixFields"));
        return;
      }

      const resDesign = await fetch(`${API_BASE_URL}/experiments/${id}/design/`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify(designPayload),
      });

      if (resDesign.ok) {
        navigate(`/experiment/${id}`, {
          state: { message: t("editExperiment.updated") },
        });
      } else {
        toast.error(t("editExperiment.fixFields"));
      }
    } catch (err) {
      console.error("Error updating experiment:", err);
      toast.error(t("experimentForm.errors.connection"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="exp-layout">
      <aside className={`exp-sidebar ${sidebarCollapsed ? "exp-sidebar--collapsed" : ""}`}>
        <button
          type="button"
          className="sidebar-collapse-button exp-sidebar-collapse-button"
          onClick={() => setSidebarCollapsed((current) => {
            const next = !current;
            localStorage.setItem("sidebar-collapsed", String(next));
            return next;
          })}
          aria-label={sidebarCollapsed ? t("navigation.expandSidebar") : t("navigation.collapseSidebar")}
          title={sidebarCollapsed ? t("navigation.expandSidebar") : t("navigation.collapseSidebar")}
        >
          <span className="material-symbols-outlined">{sidebarCollapsed ? "chevron_right" : "chevron_left"}</span>
        </button>
        <div
          className="exp-sidebar-logo"
          onClick={() => navigate('/dashboard')}
          data-sidebar-tooltip={t("navigation.dashboard")}
          tabIndex={0}
          role="button"
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") navigate('/dashboard');
          }}
        >
          <img src={logo} alt="Logo" className="exp-sidebar-logo-mark" />
          <img src={logoName} alt="PlantStalker" className="exp-sidebar-logo-text" />
        </div>

        <div className="exp-sidebar-meta">
          <p className="exp-sidebar-exp-name">{experimentName || t("experimentForm.experiment")}</p>
          <p className="exp-sidebar-exp-sub">
            {plantName && <span>{plantName}</span>}
            {isPublic
              ? <span className="exp-sidebar-badge exp-sidebar-badge--public">{t("experimentForm.public")}</span>
              : <span className="exp-sidebar-badge exp-sidebar-badge--private">{t("experimentForm.private")}</span>
            }
          </p>
        </div>

        <p className="exp-sidebar-section-label">{t("experimentForm.controls")}</p>

        <nav className="exp-sidebar-nav">
          {NAV_ITEMS.map(item => (
            <button
              key={item.key}
              className="exp-nav-item"
              onClick={() => navigate(`/experiment/${id}`)}
              data-sidebar-tooltip={t(`experimentForm.${item.key}`)}
              aria-label={t(`experimentForm.${item.key}`)}
              title={t(`experimentForm.${item.key}`)}
            >
              <span className="material-symbols-outlined">{item.icon}</span>
              <span className="exp-nav-item-label">{t(`experimentForm.${item.key}`)}</span>
            </button>
          ))}
        </nav>
      </aside>

      <div className="exp-main">
        <TopBar experimentName={experimentName || t("experimentForm.experiment")} />

        <div className="exp-content">
          {isLoading ? (
            <div className="exp-tab-overview"><p>{t("editExperiment.loading")}</p></div>
          ) : (
            <div className="exp-tab-overview exp-edit">
              <div className="exp-tab-header">
                <h1 className="exp-tab-title">{t("editExperiment.title")}</h1>
                <div className="exp-tab-actions">
                  <button
                    className="exp-btn exp-btn--ghost"
                    onClick={() => navigate(`/experiment/${id}`)}
                    disabled={isSaving}
                  >
                    {t("experimentForm.cancel")}
                  </button>
                  <button className="exp-btn exp-btn--primary" onClick={handleSave} disabled={isSaving}>
                    {isSaving ? t("editExperiment.saving") : t("editExperiment.save")}
                  </button>
                </div>
              </div>

              <div className="exp-overview-card">
                <div className="exp-overview-field">
                  <label className="exp-info-label" htmlFor="exp-name">{t("experimentForm.name")}</label>
                  <input
                    id="exp-name"
                    className={`exp-edit-input ${errors.name ? "exp-edit-input--error" : ""}`}
                    type="text"
                    placeholder={t("editExperiment.namePlaceholder")}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  {errors.name && <span className="error-text">{errors.name[0]}</span>}
                </div>

                <div className="exp-overview-field">
                  <label className="exp-info-label" htmlFor="exp-plant">{t("experimentForm.plant")}</label>
                  <input
                    id="exp-plant"
                    className={`exp-edit-input ${errors.plant_name ? "exp-edit-input--error" : ""}`}
                    type="text"
                    placeholder={t("editExperiment.plantPlaceholder")}
                    value={plantName}
                    onChange={(e) => setPlantName(e.target.value)}
                  />
                  {errors.plant_name && <span className="error-text">{errors.plant_name[0]}</span>}
                </div>

                <div className="exp-overview-field exp-overview-field--last">
                  <label className="exp-info-label" htmlFor="exp-desc">{t("experimentForm.description")}</label>
                  <textarea
                    id="exp-desc"
                    className={`exp-edit-input exp-edit-textarea ${errors.description ? "exp-edit-input--error" : ""}`}
                    placeholder={t("editExperiment.descriptionPlaceholder")}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                  {errors.description && <span className="error-text">{errors.description[0]}</span>}
                </div>
              </div>

              <div className="exp-overview-card">
                  <div className="exp-overview-field exp-overview-field--last">
                    <span className="exp-info-label">
                      {t("experimentDetails.collaborators")}
                    </span>

                    <div className="exp-collaborator-search">
                      <input
                        className="exp-edit-input"
                        type="text"
                        autoComplete="off"
                        placeholder={t("experimentForm.find_mail")}
                        value={collaboratorQuery}
                        onChange={(e) => {
                          setCollaboratorQuery(e.target.value);
                          setCollaboratorError("");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();

                            if (collaboratorResults.length > 0) {
                              handleAddCollaborator(collaboratorResults[0]);
                            }
                          }

                          if (e.key === "Escape") {
                            setCollaboratorResults([]);
                          }
                        }}
                      />

                      {collaboratorSearchLoading && (
                        <p className="collaborator-search-status">
                          {t("common.loading")}
                        </p>
                      )}

                      {collaboratorQuery.trim().length >= 2 &&
                        !collaboratorSearchLoading &&
                        collaboratorResults.length === 0 &&
                        !collaboratorError && (
                          <p className="collaborator-search-status">
                            {t("newExperiment.UsersNotFound")}
                          </p>
                        )}

                      {collaboratorResults.length > 0 && (
                        <div
                          className="exp-collaborator-search-results"
                          role="listbox"
                        >
                          {collaboratorResults.map((user) => {
                            const userId = user.id ?? user.user_id;
                            const label = getUserLabel(user) || `User ${userId}`;

                            return (
                              <button
                                key={userId}
                                type="button"
                                className="exp-collaborator-edit-row exp-collaborator-suggestion"
                                role="option"
                                aria-selected="false"
                                onClick={() => handleAddCollaborator(user)}
                              >
                                <span>
                                  {label}
                                  {user.email && getFullName(user) && (
                                    <small> ({user.email})</small>
                                  )}
                                </span>
                                <span className="exp-collaborator-add-icon">+</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {collaboratorError && (
                        <span className="error-text">{collaboratorError}</span>
                      )}
                    </div>

                    <div className="exp-collaborator-edit-list">
                      {collaborators.length === 0 ? (
                        <p>{t("experimentDetails.none")}</p>
                      ) : (
                        collaborators.map((collaborator) => (
                          <div
                            key={collaborator.user_id}
                            className="exp-collaborator-edit-item"
                          >
                            <div className="exp-collaborator-edit-header">
                              <strong>
                                {collaborator.name ||
                                  collaborator.email ||
                                  `User ${collaborator.user_id}`}
                              </strong>

                              <button
                                type="button"
                                className="btn-remove-tag"
                                onClick={() =>
                                  handleRemoveCollaborator(collaborator.user_id)
                                }
                                aria-label={`${t("experimentDetails.delete")} ${collaborator.email}`}
                              >
                                &times;
                              </button>
                            </div>

                            <label className="exp-edit-checkbox">
                              <input
                                type="checkbox"
                                checked={Boolean(collaborator.can_edit_experiment)}
                                onChange={(e) =>
                                  handleCollaboratorPermissionChange(
                                    collaborator.user_id,
                                    "can_edit_experiment",
                                    e.target.checked
                                  )
                                }
                              />
                              <span>{t("experimentForm.can_edit")}</span>
                            </label>
                              {/*tu był przyciks który dawał permisje współpracownikom na usuwanie eksperymentu*/}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

              <div className="exp-overview-card">
                <div className="exp-overview-field">
                  <span className="exp-info-label">{t("experimentForm.keywords")}</span>
                  <div className="exp-edit-keyword-row">
                    <input
                      className={`exp-edit-input ${errors.keywords ? "exp-edit-input--error" : ""}`}
                      type="text"
                      placeholder={t("editExperiment.keywordPlaceholder")}
                      value={keywordInput}
                      onChange={(e) => setKeywordInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddKeyword();
                        }
                      }}
                    />
                    <button type="button" className="exp-btn exp-btn--primary" onClick={handleAddKeyword}>
                      {t("experimentForm.add")}
                    </button>
                  </div>
                  {keywords.length > 0 && (
                    <div className="exp-details-keywords">
                      {keywords.map((kw, index) => (
                        <span key={index} className="exp-keyword">
                          {kw}
                          <button
                            type="button"
                            className="btn-remove-tag"
                            onClick={() => handleRemoveKeyword(index)}
                          >
                            &times;
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  {errors.keywords && <span className="error-text">{errors.keywords[0]}</span>}
                </div>

                
                <div className="exp-overview-field exp-overview-field--last">
                  <div className="exp-edit-row">
                    <div className="exp-edit-col">
                      <label className="exp-info-label" htmlFor="start_date">{t("experimentForm.startDate")}</label>
                      <LocalizedDateInput value={startDate} onChange={setStartDate} ariaLabel={t("experimentForm.startDate")} error={errors.started_at} />
                      {errors.started_at && <span className="error-text">{errors.started_at[0]}</span>}
                    </div>
                    <div className="exp-edit-col">
                      <label className="exp-info-label" htmlFor="end_date">{t("experimentForm.plannedEndDate")}</label>
                      <LocalizedDateInput value={endDate} onChange={setEndDate} ariaLabel={t("experimentForm.plannedEndDate")} error={errors.planned_end_at} />
                      {errors.planned_end_at && <span className="error-text">{errors.planned_end_at[0]}</span>}
                    </div>
                  </div>
                </div>
              </div>

              {pots.length > 0 && (
                <div className="exp-overview-card">
                  <div className="exp-overview-field exp-overview-field--last">
                    <span className="exp-info-label">{t('experimentDetails.layout')}</span>
                    <div className="pot-grid">
                      {pots.map((pot) => (
                        <div
                          key={pot.id}
                          className={`pot-card clickable ${pot.is_monitored ? "monitored" : ""}`}
                          onClick={() => {
                            setSelectedPot(pot);
                            setIsModalOpen(true);
                          }}
                        >
                          <div className="pot-card-header">
                            <strong>{pot.label}</strong>
                            <span className="material-symbols-outlined pot-edit-icon">edit</span>
                          </div>
                          
                          {pot.user_defined_label && (
                            <span className="pot-custom-label">
                              {pot.user_defined_label}
                            </span>
                          )}
                          
                          <small>{t('newExperiment.replicate', { number: pot.replicate_number })}</small>
                          
                          {pot.treatment_levels ? (
                            pot.treatment_levels.map((item) => (
                              <span key={item.factor}>{item.factor}: {item.level}</span>
                            ))
                          ) : (
                            <span>{pot.treatment_name}</span>
                          )}
                          
                          <small>{pot.is_monitored ? t('newExperiment.monitored') : t('experimentDetails.manual')}</small>
                          
                          {pot.hardware_assignments?.map((item) => (
                            <small key={item.id || item.component_identifier}>{item.component_type}: {item.component_identifier}</small>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="exp-overview-card">
                <div className="exp-overview-field exp-overview-field--last">
                  <span className="exp-info-label">{t("newExperiment.cameraAssignment")}</span>
                  <p className="hardware-help">{t("newExperiment.cameraHelp")}</p>
                  {!cameras.length && <p className="camera-empty-state">{t("newExperiment.noCameras")}</p>}

                  <div className="camera-assignment-list">
                    {cameras.map((camera, index) => (
                      <div className="designer-row camera-row" key={index}>
                        <label>
                          <span>{t("newExperiment.cameraDevice", { number: index + 1 })}</span>
                          <select
                            value={camera.camera_id}
                            onChange={(event) => {
                              const selectedCamera = availableCameras.find(
                                (item) => String(item.id) === event.target.value
                              );
                              changeCamera(index, {
                                camera_id: event.target.value,
                                verification: event.target.value ? "valid" : "idle",
                                camera_name: selectedCamera?.name || "",
                              });
                            }}
                            className={errors.cameras ? "input-error" : ""}
                          >
                            <option value="">{t("newExperiment.selectCamera")}</option>
                            {availableCameras.map((item) => (
                              <option
                                key={item.id}
                                value={item.id}
                                disabled={cameras.some((assigned, current) => current !== index && String(assigned.camera_id) === String(item.id))}
                              >
                                {item.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          <span>{t("newExperiment.observedPot")}</span>
                          <select
                            value={camera.pot_label}
                            onChange={(event) => changeCamera(index, { pot_label: event.target.value })}
                            className={errors.cameras ? "input-error" : ""}
                          >
                            <option value="">{t("newExperiment.selectPot")}</option>
                            {serverPots.map((pot) => (
                              <option key={pot.label} value={pot.label}>{pot.label}</option>
                            ))}
                          </select>
                        </label>
                        <div className="camera-row-actions">
                          <button className="designer-remove" type="button" onClick={() => removeCamera(index)}>
                            {t("newExperiment.removeCamera")}
                          </button>
                        </div>
                        {camera.verification === "valid" && (
                          <span className="camera-verification camera-verification--valid">
                            {t("newExperiment.cameraVerified", { name: camera.camera_name })}
                          </span>
                        )}
                        {camera.verification === "invalid" && (
                          <span className="camera-verification camera-verification--invalid">
                            {t("newExperiment.cameraNotFound")}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  <button className="btn-back camera-add-btn" type="button" onClick={addCamera}>
                    {t("newExperiment.addCamera")}
                  </button>
                  {errors.cameras && <p className="error-text designer-error">{errors.cameras[0] || errors.cameras}</p>}
                </div>
              </div>

              <div className="exp-overview-card">
                <div className="exp-overview-field exp-overview-field--last">
                  <span className="exp-info-label">
                    {t("experimentForm.hardwareSetId")}: <strong>{selectedSetup}</strong> · {t("experimentForm.readingFrequency")}
                  </span>
                  <p className="hardware-help">{t("experimentForm.selectAvailableSensors")}</p>
                  <div className="frequency-grid">
                    {SENSORS.map((sensor) => (
                      <label key={sensor.key}>
                        <span className="frequency-sensor-label">
                          <input
                            type="checkbox"
                            className="sensor-toggle-checkbox"
                            checked={enabledSensors.includes(sensor.key)}
                            onChange={(event) => setEnabledSensors((current) => event.target.checked
                              ? [...current, sensor.key]
                              : current.filter((sensorKey) => sensorKey !== sensor.key))}
                          />
                          {t(`experimentForm.sensors.${sensor.labelKey}`)} ({t(`experimentForm.sensors.${sensor.scopeKey}`)})
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder={t("experimentForm.exampleDecimal")}
                          className={errors.sensor_set_id && (!frequencies[sensor.key] || parseHours(frequencies[sensor.key]) <= 0) ? "exp-edit-input--error" : ""}
                          value={frequencies[sensor.key] || ""}
                          disabled={!enabledSensors.includes(sensor.key)}
                          onKeyDown={(e) => {
                            if (["e", "E"].includes(e.key)) e.preventDefault();
                          }}
                          onChange={(e) => handleFreqChange(sensor.key, e.target.value)}
                        />
                      </label>
                    ))}
                  </div>
                  {errors.sensor_set_id && <span className="error-text">{errors.sensor_set_id[0]}</span>}
                </div>
              </div>

              <div className="exp-overview-card">
                <div className="exp-overview-field exp-overview-field--last">
                  <label className="exp-edit-checkbox">
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                    />
                    <span>{t("experimentForm.makePublic")}</span>
                  </label>
                </div>
              </div>

              <div className="exp-edit-footer">
                <button
                  className="exp-btn exp-btn--ghost"
                  onClick={() => navigate(`/experiment/${id}`)}
                  disabled={isSaving}
                >
                  {t("experimentForm.cancel")}
                </button>
                <button className="exp-btn exp-btn--primary" onClick={handleSave} disabled={isSaving}>
                  {isSaving ? t("editExperiment.saving") : t("editExperiment.save")}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <PotModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        pot={selectedPot}
        factors={factors}
        onSave={(label, newLabel) => {
          setCustomLabels(prev => ({
            ...prev,
            [label]: newLabel
          }));
        }}
      />
    </div>
  );
}

export default Experiment_edit;
