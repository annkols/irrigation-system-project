import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useTranslation } from "react-i18next";
import LocalizedDateInput from "./LocalizedDateInput";
import "../App.css";
import Sidebar from "./Sidebar";
import TopBar from "./Topbar";
import PotModal from "./PotModal";
import {
  getFullName,
  getUserLabel,
  matchesUserName,
} from "./collaboratorSearchUtils";

const getAuthHeaders = () => {
  const token = localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token && { Authorization: `Bearer ${token}` }),
  };
};
const SENSORS = [
  ["air_temperature", "airTemperature", "shared"],
  ["air_humidity", "airHumidity", "shared"],
  ["pressure", "pressure", "shared"],
  ["light", "light", "shared"],
  ["soil_moisture", "soilMoisture", "perPot"],
  ["soil_temperature", "soilTemperature", "perPot"],
];
const level = (label = "", reference = false) => ({ label, value: "", is_reference: reference });
const keyOf = (combination) => combination.map((item) => item.label).join("\u001f");
const parseHours = (value) => Number(String(value).trim().replace(",", "."));
const hoursToSeconds = (value) => Math.max(1, Math.round(parseHours(value) * 3600));
const cartesian = (lists) => lists.reduce(
  (rows, items) => rows.flatMap((row) => items.map((item) => [...row, item])),
  [[]],
);
const apiErrorMessage = (error, fallback) => {
  if (typeof error === "string") return error;
  if (Array.isArray(error)) return error.map((item) => apiErrorMessage(item, fallback)).filter(Boolean).join(" ");
  if (error && typeof error === "object") {
    return Object.values(error).map((item) => apiErrorMessage(item, fallback)).filter(Boolean).join(" ");
  }
  return fallback;
};

function New_experiment() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const api = import.meta.env.VITE_API_URL;
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [plantName, setPlantName] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [keywords, setKeywords] = useState([]);
  const [keywordInput, setKeywordInput] = useState("");
  const [collaboratorEmail, setCollaboratorEmail] = useState("");
  const [collaborators, setCollaborators] = useState([]);
  const [addingCollaborator, setAddingCollaborator] = useState(false);
  const [collaboratorError, setCollaboratorError] = useState("");
  const [collaboratorSuggestions, setCollaboratorSuggestions] = useState([]);
  const [searchingCollaborators, setSearchingCollaborators] = useState(false);
  const [isPublic, setIsPublic] = useState(false);
  const [sensorSetId, setSensorSetId] = useState(1);
  const [enabledSensors, setEnabledSensors] = useState(() => SENSORS.map(([id]) => id));
  const [frequencies, setFrequencies] = useState(Object.fromEntries(SENSORS.map(([id]) => [id, "1"])));
  const [factors, setFactors] = useState([{ name: "", unit: "", levels: [level(t("newExperiment.control"), true), level()] }]);
  const [repetitions, setRepetitions] = useState(1);
  const [excluded, setExcluded] = useState([]);
  const [hardware, setHardware] = useState({});
  const [cameras, setCameras] = useState([]);
  const [availableCameras, setAvailableCameras] = useState([]);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [activePotModal, setActivePotModal] = useState(null);
  const [customLabels, setCustomLabels] = useState({});

  useEffect(() => {
    const query = collaboratorEmail.trim();

    if (query.length < 2) {
      setCollaboratorSuggestions([]);
      setSearchingCollaborators(false);
      return;
    }

    let cancelled = false;

    const timeoutId = setTimeout(async () => {
      setSearchingCollaborators(true);

      try {
        const response = await fetch(
          `${api}/users/search/?q=${encodeURIComponent(query)}`,
          { headers: getAuthHeaders() }
        );

        if (!response.ok) {
          throw new Error("User search failed");
        }

        const data = await response.json();
        const users = Array.isArray(data) ? data : data.results ?? [];

        const filteredUsers = users.filter((user) => {
          const userId = user.id ?? user.user_id;

          const matches = matchesUserName(user, query);

          const alreadyAdded = collaborators.some(
            (item) => String(item.user_id) === String(userId)
          );

          return matches && userId != null && !alreadyAdded;
        });

        if (!cancelled) {
          setCollaboratorSuggestions(filteredUsers);
        }
      } catch {
        if (!cancelled) {
          setCollaboratorSuggestions([]);
        }
      } finally {
        if (!cancelled) {
          setSearchingCollaborators(false);
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [collaboratorEmail, collaborators, api]);

  useEffect(() => {
    const hardwareSetId = Number(sensorSetId);
    if (!Number.isInteger(hardwareSetId) || hardwareSetId < 1) {
      setAvailableCameras([]);
      return undefined;
    }

    const controller = new AbortController();
    fetch(`${api}/camera/devices/?sensor_set_id=${hardwareSetId}`, {
      headers: getAuthHeaders(),
      signal: controller.signal,
    })
      .then((response) => response.ok ? response.json() : Promise.reject())
      .then((data) => setAvailableCameras(Array.isArray(data) ? data : []))
      .catch((error) => {
        if (error?.name !== "AbortError") setAvailableCameras([]);
      });

    return () => controller.abort();
  }, [api, sensorSetId]);

  const addCollaborator = async (selectedUser = null) => {
    const query = collaboratorEmail.trim();

    if (!selectedUser && !query) return;

    setAddingCollaborator(true);
    setCollaboratorError("");

    try {
      let user = selectedUser;

      if (!user) {
        const response = await fetch(
          `${api}/users/search/?q=${encodeURIComponent(query)}`,
          { headers: getAuthHeaders() }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(t("experimentDetails.lost_user"));
        }

        const users = Array.isArray(data) ? data : data.results ?? [];
        const matchingUsers = users.filter((item) => matchesUserName(item, query));

        // Bez wybrania z listy dodajemy tylko wtedy, gdy wynik jest jednoznaczny.
        user = matchingUsers.length === 1 ? matchingUsers[0] : undefined;
      }

      if (!user) {
        setCollaboratorError(t("experimentDetails.lost_user"));
        return;
      }

      const userId = user.id ?? user.user_id;

      if (userId == null) {
        setCollaboratorError(t("experimentDetails.lost_user"));
        return;
      }

      if (
        collaborators.some(
          (item) => String(item.user_id) === String(userId)
        )
      ) {
        setCollaboratorError(t("experimentDetails.already_user"));
        return;
      }

      setCollaborators((current) => [
        ...current,
        {
          user_id: userId,
          email: user.email ?? user.username ?? query,
          name: getFullName(user),
          can_edit_experiment: true,
          can_end_experiment: false,
        },
      ]);

      setCollaboratorEmail("");
      setCollaboratorSuggestions([]);
    } catch (err) {
      console.error("Error adding collaborator:", err);
      setCollaboratorError(
        err.message || t("experimentDetails.lost_user")
      );
    } finally {
      setAddingCollaborator(false);
    }
  };

  const updateCollaboratorPermission = (userId, permission, checked) => {
    setCollaborators((current) =>
      current.map((item) =>
        String(item.user_id) === String(userId)
          ? { ...item, [permission]: checked }
          : item
      )
    );
  };

  const removeCollaborator = (userId) => {
    setCollaborators((current) =>
      current.filter((item) => item.user_id !== userId)
    );
  };

  const combinations = useMemo(() => {
    if (factors.some((factor) => !factor.name.trim() || factor.levels.some((item) => !item.label.trim()))) return [];
    return cartesian(factors.map((factor) => factor.levels));
  }, [factors]);
  const selected = combinations.filter((combination) => !excluded.includes(keyOf(combination)));
  const pots = useMemo(() => {
    let number = 1;
    return selected.flatMap((combination) => Array.from(
      { length: Number(repetitions) || 0 },
      (_, index) => {
        const label = `P${number++}`;
        return {
          label,
          replicate: index + 1,
          combination,
          user_defined_label: customLabels[label] || "",
        };
      }
    ));
  }, [selected, repetitions, customLabels]);

  const changeFactor = (index, patch) => {
    setFactors((items) => items.map((item, current) => current === index ? { ...item, ...patch } : item));
    setExcluded([]);
  };
  const changeLevel = (factorIndex, levelIndex, patch) => {
    setFactors((items) => items.map((factor, currentFactor) => {
      if (currentFactor !== factorIndex) return factor;
      let levels = factor.levels.map((item, currentLevel) => currentLevel === levelIndex ? { ...item, ...patch } : item);
      if (patch.is_reference) levels = levels.map((item, currentLevel) => ({ ...item, is_reference: currentLevel === levelIndex }));
      return { ...factor, levels };
    }));
    setExcluded([]);
  };
  const changeHardware = (label, patch) => setHardware((items) => ({
    ...items,
    [label]: { is_monitored: false, soil_moisture: "", soil_temperature: "", pump: "", ...items[label], ...patch },
  }));

  const addCamera = () => {
    setCameras((items) => [
      ...items,
      { camera_id: "", pot_label: "", verification: "idle", camera_name: "" },
    ]);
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

  const validate = () => {
    const next = {};
    if (step === 1) {
      if (!name.trim()) {
        next.name = t("newExperiment.validation.name");
      } else if (name.trim().length > 100) {
        next.name = t("newExperiment.validation.nameTooLong");
      }

      if (!plantName.trim()) {
        next.plant = t("newExperiment.validation.plant");
      } else if (plantName.trim().length > 100) {
        next.plant = t("newExperiment.validation.plantTooLong");
      }

      if (description.length > 2000) {
        next.description = t("newExperiment.validation.descriptionTooLong");
      }

      if (!startDate || !endDate) {
        next.dates = t("newExperiment.validation.dates");
      } else if (new Date(endDate) < new Date(startDate)) {
        next.dates = t("newExperiment.validation.dateOrder");
      }

      if (!keywords.length) {
        next.keywords = t("newExperiment.validation.keywords");
      }
    }
    if (step === 2) {
      if (!factors.length) {
        next.factors = t("newExperiment.validation.factor");
      } else {
        const factorNames = factors.map((f) => f.name.trim().toLowerCase());
        const duplicateFactorNames = new Set(factorNames).size !== factorNames.length;

        factors.forEach((factor, fIndex) => {
          if (!factor.name.trim()) {
            next[`factor_${fIndex}_name`] = t("newExperiment.validation.factorNameRequired");
          } else if (factor.name.trim().length > 100) {
            next[`factor_${fIndex}_name`] = t("newExperiment.validation.factorNameTooLong");
          } else if (duplicateFactorNames && factorNames.filter(n => n === factor.name.trim().toLowerCase()).length > 1) {
            next[`factor_${fIndex}_name`] = t("newExperiment.validation.duplicateFactorName");
          }
          if (factor.unit && factor.unit.trim().length > 30) {
            next[`factor_${fIndex}_unit`] = t("newExperiment.validation.factorUnitTooLong");
          }
          if (!factor.levels || factor.levels.length < 2) {
            next[`factor_${fIndex}_levels`] = t("newExperiment.validation.factorDetails");
          } else {
            const levelLabels = factor.levels.map((l) => l.label.trim().toLowerCase());
            const duplicateLevels = new Set(levelLabels).size !== levelLabels.length;

            factor.levels.forEach((level, lIndex) => {
              if (!level.label.trim()) {
                next[`factor_${fIndex}_level_${lIndex}_label`] = t("newExperiment.validation.levelRequired");
              } else if (level.label.trim().length > 100) {
                next[`factor_${fIndex}_level_${lIndex}_label`] = t("newExperiment.validation.levelTooLong");
              } else if (duplicateLevels && levelLabels.filter(l => l === level.label.trim().toLowerCase()).length > 1) {
                next[`factor_${fIndex}_level_${lIndex}_label`] = t("newExperiment.validation.duplicateLevelLabel");
              }

              if (level.value && level.value.trim().length > 100) {
                next[`factor_${fIndex}_level_${lIndex}_value`] = t("newExperiment.validation.levelValueTooLong");
              }
            });
          }
          const refCount = factor.levels.filter((item) => item.is_reference).length;
          if (refCount !== 1) {
            next[`factor_${fIndex}_reference`] = t("newExperiment.validation.reference");
          }
        });
      }
    }
    if (step === 3) {
      if (!selected.length) {
        next.combinations = t("newExperiment.validation.combination");
      }
  
      if (!Number.isInteger(Number(repetitions)) || Number(repetitions) < 1 || Number(repetitions) > 50) {
        next.repetitions = t("newExperiment.validation.repetitions");
      }
  
      if (pots.length > 500) {
        next.pots = t("newExperiment.validation.potLimit");
      }
    }
    if (step === 4) {
      if (!Number.isInteger(Number(sensorSetId)) || Number(sensorSetId) < 1) {
        next.sensorSetId = t("newExperiment.validation.hardware");
      }
  
      if (!enabledSensors.length) {
        next.frequencies = t("experimentForm.errors.sensorRequired");
      } else if (SENSORS.some(([id]) => enabledSensors.includes(id) && (!Number.isFinite(parseHours(frequencies[id])) || parseHours(frequencies[id]) <= 0))) {
        next.frequencies = t("experimentForm.errors.frequency");
      }

      const deviceTypes = ["soil_moisture", "soil_temperature", "pump"];
      const duplicatedType = deviceTypes.find((type) => {
        const identifiers = Object.values(hardware)
          .map((assignment) => assignment[type]?.trim().toLowerCase())
          .filter(Boolean);
        return new Set(identifiers).size !== identifiers.length;
      });
      if (duplicatedType) {
        next.hardwareDevices = t("newExperiment.validation.duplicateDevice");
      }

      const incompleteCamera = cameras.some((camera) => !camera.camera_id || !camera.pot_label);
      const cameraIds = cameras.map((camera) => String(camera.camera_id).trim()).filter(Boolean);
  
      if (incompleteCamera) {
        next.cameras = t("newExperiment.validation.cameraIncomplete");
      } else if (new Set(cameraIds).size !== cameraIds.length) {
        next.cameras = t("newExperiment.validation.cameraDuplicate");
      } else if (cameras.some((camera) => camera.verification !== "valid")) {
        next.cameras = t("newExperiment.validation.cameraUnverified");
      }
    }
    setErrors(next);
    return !Object.keys(next).length;
  };

  const save = async () => {
    setSaving(true);
    setErrors({});
    let experimentId;
    try {
      const numericFrequencies = Object.fromEntries(
        enabledSensors.map((id) => [id, hoursToSeconds(frequencies[id])])
      );
      const experimentResponse = await fetch(`${api}/experiments/`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name, plant_name: plantName, description, keywords,
          sensor_set_id: Number(sensorSetId),
          measurement_frequency_seconds: Math.min(...Object.values(numericFrequencies)),
          sensor_frequencies: numericFrequencies,
          started_at: startDate, planned_end_at: endDate, finished_at: null,
          owner: null,
          initial_collaborators: collaborators.map((collaborator) => ({
            user_id: collaborator.user_id,
            can_edit_experiment: collaborator.can_edit_experiment,
            can_end_experiment: collaborator.can_end_experiment,
          })), is_public: isPublic,
        }),
      });
      const experiment = await experimentResponse.json();
      if (!experimentResponse.ok) throw experiment;
      experimentId = experiment.id;

      const designResponse = await fetch(`${api}/experiments/${experimentId}/design/`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          factors,
          repetitions: Number(repetitions),
          selected_combinations: selected.map((combination) => Object.fromEntries(combination.map((item, index) => [factors[index].name, item.label]))),
          pot_assignments: pots.map((pot) => ({ 
            label: pot.label, 
            user_defined_label: pot.user_defined_label || "",
            ...hardware[pot.label], 
            is_monitored: Boolean(hardware[pot.label]?.is_monitored) 
          })),
          camera_assignments: cameras.map((item) => ({
            camera_id: Number(item.camera_id),
            pot_label: item.pot_label,
          })),
        }),
      });
      const design = await designResponse.json();
      if (!designResponse.ok) throw design;
      toast.success(t("newExperiment.created"));
      navigate("/dashboard");
    } catch (error) {
      if (experimentId) {
        await fetch(`${api}/experiments/${experimentId}/delete/`, {
          method: "DELETE",
          headers: getAuthHeaders(),
        });
      }
      const serverMessage = error?.camera_assignments
        ? t("newExperiment.validation.cameraBackend")
        : apiErrorMessage(error, t("newExperiment.unexpectedError"));
      setErrors({ server: serverMessage });
      toast.error(t("newExperiment.createFailed"));
    } finally {
      setSaving(false);
    }
  };

  const handleSavePotLabel = (potLabel, newLabel) => {
    setCustomLabels((prev) => ({
      ...prev,
      [potLabel]: newLabel,
    }));
  };

  const error = Object.entries(errors).find(([key, value]) => key !== "cameras" && value)?.[1];
  return (
    <div className="dashboard-page">
      <Sidebar />
      <div className="dashboard-content">
        <TopBar />
        <main className="content-body">
          <div className="steps-progress-bar">{[1, 2, 3, 4, 5].map((number, index) => <React.Fragment key={number}>{index > 0 && <div className={`step-line ${step >= number ? "active" : ""}`} />}<div className={`step-circle ${step >= number ? "active" : ""}`}>{number}</div></React.Fragment>)}</div>
          <div className="form-card experiment-designer">
            {step === 1 && <div className="step-content">
              <div className="new-exp-form"><h2>{t("newExperiment.describe")}</h2></div>

                {/* Nazwa eksperymentu */}
                <div className="form-section">
                  <p>{t("newExperiment.nameLabel")}</p>
                  <input 
                    value={name} 
                    onChange={(event) => setName(event.target.value)} 
                    className={errors.name ? "input-error" : ""}
                  />
                  {errors.name && <p className="error-text">{errors.name}</p>}
                </div>

                {/* Nazwa rośliny */}
                <div className="form-section">
                  <p>{t("newExperiment.plantSpecies")}</p>
                  <input 
                    value={plantName} 
                    onChange={(event) => setPlantName(event.target.value)} 
                    className={errors.plant ? "input-error" : ""}
                  />
                  {errors.plant && <p className="error-text">{errors.plant}</p>}
                </div>

                {/* Daty */}
                <div className="dates-choices">
                  <div className="date-choice">
                    <label>{t("experimentForm.startDate")}</label>
                    <LocalizedDateInput 
                      value={startDate} 
                      onChange={setStartDate} 
                      ariaLabel={t("experimentForm.startDate")} 
                      error={Boolean(errors.dates)}
                    />
                  </div>
                  <div className="date-choice">
                    <label>{t("experimentForm.plannedEndDate")}</label>
                    <LocalizedDateInput 
                      value={endDate} 
                      onChange={setEndDate} 
                      ariaLabel={t("experimentForm.plannedEndDate")} 
                      error={Boolean(errors.dates)}
                    />
                  </div>
                </div>
                {errors.dates && <p className="error-text">{errors.dates}</p>}

                {/* Opis */}
                <div className="form-section">
                  <p>{t("newExperiment.descriptionLabel")}</p>
                  <textarea 
                    rows="5" 
                    className={`description-textarea ${errors.description ? "input-error" : ""}`}
                    value={description} 
                    onChange={(event) => setDescription(event.target.value)} 
                  />
                  {errors.description && <p className="error-text">{errors.description}</p>}
                </div>

              {/* Słowa kluczowe */}
                <div className="form-section">
                  <p>{t("newExperiment.keywordsLabel")}</p>
                  <div className="keyword-input-wrapper">
                    <input 
                      value={keywordInput} 
                      onChange={(event) => setKeywordInput(event.target.value)} 
                      className={errors.keywords ? "input-error" : ""}
                    />
                    <button 
                      className="btn-create" 
                      type="button" 
                      onClick={() => { 
                        const value = keywordInput.trim(); 
                        if (value && !keywords.includes(value)) { 
                          setKeywords([...keywords, value]); 
                          setKeywordInput(""); 
                        } 
                      }}
                    >
                      {t("newExperiment.addUpper")}
                    </button>
                  </div>
                  {errors.keywords && <p className="error-text">{errors.keywords}</p>}
      
                  <div className="keywords-tags-container">
                    {keywords.map((item) => (
                      <span className="exp-keyword" key={item}>
                        {item}
                        <button 
                          className="btn-remove-tag" 
                          type="button" 
                          onClick={() => setKeywords(keywords.filter((value) => value !== item))}
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              
              <div className="form-section collaborators-section">
                <p>{t("experimentDetails.collaborators")}</p>
                <div className="collaborator-search">
                  <div className="keyword-input-wrapper">
                    <input
                      type="text"
                      autoComplete="off"
                      placeholder={t("newExperiment.enter_email")}
                      value={collaboratorEmail}
                      onChange={(event) => {
                        setCollaboratorEmail(event.target.value);
                        setCollaboratorError("");
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();

                          if (collaboratorSuggestions.length > 0) {
                            addCollaborator(collaboratorSuggestions[0]);
                          } else {
                            addCollaborator();
                          }
                        }

                        if (event.key === "Escape") {
                          setCollaboratorSuggestions([]);
                        }
                      }}
                    />

                    <button
                      className="btn-create"
                      type="button"
                      onClick={() => addCollaborator()}
                      disabled={addingCollaborator || !collaboratorEmail.trim()}
                    >
                      {addingCollaborator
                        ? t("experimentForm.Adding")
                        : t("experimentForm.add")}
                    </button>
                  </div>

                  {collaboratorEmail.trim().length >= 2 &&
                    collaboratorSuggestions.length > 0 && (
                      <div className="collaborator-suggestions" role="listbox">
                        {collaboratorSuggestions.map((user) => (
                          <button
                            key={user.id ?? user.user_id}
                            type="button"
                            className="collaborator-suggestion"
                            role="option"
                            aria-selected="false"
                            onClick={() => addCollaborator(user)}
                            disabled={addingCollaborator}
                          >
                            <span className="collaborator-suggestion-avatar">
                              {(getUserLabel(user) || "?")
                                .charAt(0)
                                .toUpperCase()}
                            </span>

                            <span className="collaborator-suggestion-info">
                              <strong>{getUserLabel(user)}</strong>

                              {user.email && getFullName(user) && (
                                <small>{user.email}</small>
                              )}
                            </span>

                            <span className="collaborator-suggestion-add">+</span>
                          </button>
                        ))}
                      </div>
                    )}

                  {searchingCollaborators && (
                    <p className="collaborator-search-status">
                      {t("newExperiment.peopleSearching")}
                    </p>
                  )}

                  {!searchingCollaborators &&
                    collaboratorEmail.trim().length >= 2 &&
                    collaboratorSuggestions.length === 0 &&
                    !collaboratorError && (
                      <p className="collaborator-search-status">
                        {t("newExperiment.UsersNotFound")}
                      </p>
                    )}
                </div>

                {collaboratorError && (
                  <p className="error-text">{collaboratorError}</p>
                )}

                <div className="collaborators-list">
                  {collaborators.map((collaborator) => (
                    <div
                      className="collaborator-item"
                      key={collaborator.user_id}
                    >
                      <div className="collaborator-details">
                        <strong>{collaborator.name || collaborator.email}</strong>
                        {collaborator.name && collaborator.email && (
                          <small>{collaborator.email}</small>
                        )}

                        <div className="collaborator-permissions">
                          <label>
                            <input
                              type="checkbox"
                              checked={Boolean(
                                collaborator.can_edit_experiment
                              )}
                              onChange={(event) =>
                                updateCollaboratorPermission(
                                  collaborator.user_id,
                                  "can_edit_experiment",
                                  event.target.checked
                                )
                              }
                            />
                            {t("experimentForm.can_edit")}
                          </label>
                            {/*tu był przyciks który dawał permisje współpracownikom na usuwanie eksperymentu*/}
                        </div>
                      </div>

                      <button
                        type="button"
                        className="btn-remove-tag"
                        onClick={() =>
                          removeCollaborator(collaborator.user_id)
                        }
                        aria-label={`${t("experimentDetails.delete")} ${collaborator.email}`}
                      >
                        &times;
                      </button>
                    </div>
                  ))}
                </div>
              </div>

            </div>}

            {step === 2 && (
              <div className="step-content">
                <div className="new-exp-form">
                  <h2>{t("newExperiment.defineFactors")}</h2>
                  <p>{t("newExperiment.factorHelp")}</p>
                </div>

                {errors.factors && <p className="error-text">{errors.factors}</p>}

                {factors.map((factor, factorIndex) => (
                  <section className="factor-card" key={factorIndex}>
        
                    {/* czynnik */}
                    <div className="designer-row">
                      <div className="input-group">
                        <input 
                          placeholder={t("newExperiment.factorPlaceholder")} 
                          value={factor.name} 
                          onChange={(event) => changeFactor(factorIndex, { name: event.target.value })} 
                          className={errors[`factor_${factorIndex}_name`] ? "input-error" : ""}
                        />
                        {errors[`factor_${factorIndex}_name`] && (
                          <p className="error-text">{errors[`factor_${factorIndex}_name`]}</p>
                        )}
                      </div>

                      <div className="input-group">
                        <input 
                          placeholder={t("newExperiment.unitPlaceholder")} 
                          value={factor.unit} 
                          onChange={(event) => changeFactor(factorIndex, { unit: event.target.value })} 
                          className={errors[`factor_${factorIndex}_unit`] ? "input-error" : ""}
                        />
                        {errors[`factor_${factorIndex}_unit`] && (
                          <p className="error-text">{errors[`factor_${factorIndex}_unit`]}</p>
                        )}
                      </div>

                      {factors.length > 1 && (
                        <button 
                          className="designer-remove" 
                          type="button" 
                          onClick={() => { 
                            setFactors(factors.filter((_, index) => index !== factorIndex)); 
                            setExcluded([]); 
                          }}
                        >
                          {t("newExperiment.removeFactor")}
                        </button>
                      )}
                    </div>

                    {errors[`factor_${factorIndex}_levels`] && (
                      <p className="error-text">{errors[`factor_${factorIndex}_levels`]}</p>
                    )}

                    {/* poziomy czynnika */}
                    {factor.levels.map((item, levelIndex) => (
                      <div className="level-row" key={levelIndex}>
                        <div className="input-group">
                          <input 
                            placeholder={t("newExperiment.levelPlaceholder")} 
                            value={item.label} 
                            onChange={(event) => changeLevel(factorIndex, levelIndex, { label: event.target.value })} 
                            className={errors[`factor_${factorIndex}_level_${levelIndex}_label`] ? "input-error" : ""}
                          />
                          {errors[`factor_${factorIndex}_level_${levelIndex}_label`] && (
                            <p className="error-text">{errors[`factor_${factorIndex}_level_${levelIndex}_label`]}</p>
                          )}
                        </div>

                        <div className="input-group">
                          <input 
                            placeholder={t("newExperiment.valuePlaceholder")} 
                            value={item.value} 
                            onChange={(event) => changeLevel(factorIndex, levelIndex, { value: event.target.value })} 
                            className={errors[`factor_${factorIndex}_level_${levelIndex}_value`] ? "input-error" : ""}
                          />
                          {errors[`factor_${factorIndex}_level_${levelIndex}_value`] && (
                            <p className="error-text">{errors[`factor_${factorIndex}_level_${levelIndex}_value`]}</p>
                          )}
                        </div>

                        <label>
                          <input 
                            type="radio" 
                            name={`reference-${factorIndex}`} 
                            checked={item.is_reference} 
                            onChange={() => changeLevel(factorIndex, levelIndex, { is_reference: true })} 
                          /> 
                          {t("newExperiment.reference")}
                        </label>

                        {factor.levels.length > 2 && (
                          <button 
                            className="designer-remove" 
                            type="button" 
                            onClick={() => { 
                              const levels = factor.levels.filter((_, index) => index !== levelIndex); 
                              if (!levels.some((value) => value.is_reference)) levels[0].is_reference = true; 
                              changeFactor(factorIndex, { levels }); 
                            }}
                          >
                            {t("newExperiment.remove")}
                          </button>
                        )}
                      </div>
                    ))}

                    {errors[`factor_${factorIndex}_reference`] && (
                      <p className="error-text">{errors[`factor_${factorIndex}_reference`]}</p>
                    )}

                    <button 
                      className="btn-back" 
                      type="button" 
                      onClick={() => changeFactor(factorIndex, { levels: [...factor.levels, level()] })}
                    >
                      {t("newExperiment.addLevel")}
                    </button>
                  </section>
                ))}

                <button 
                  className="btn-create" 
                  type="button" 
                  onClick={() => setFactors([...factors, { name: "", unit: "", levels: [level(t("newExperiment.control"), true), level()] }])}
                >
                  {t("newExperiment.addFactor")}
                </button>
              </div>
            )}

            {step === 3 && (
              <div className="step-content">
                <div className="new-exp-form">
                  <h2>{t("newExperiment.selectCombinations")}</h2>
                  <p className="designer-help">{t("newExperiment.combinationsHelp")}</p>
                </div>
    
                <div className="form-section compact-field">
                  <label>{t("newExperiment.repetitions")}</label>
                  <input 
                    type="number" 
                    min="1" 
                    max="50" 
                    value={repetitions} 
                    onChange={(event) => setRepetitions(event.target.value)}
                    className={errors.repetitions ? "input-error" : ""}
                  />
                  {errors.repetitions && <p className="error-text">{errors.repetitions}</p>}
                </div>

                {errors.combinations && <p className="error-text">{errors.combinations}</p>}

                <div className="combination-grid">
                  {combinations.map((combination) => { 
                    const key = keyOf(combination); 
                    const enabled = !excluded.includes(key); 
                    return (
                      <label className={`combination-card ${enabled ? "selected" : ""}`} key={key}>
                        <input 
                          type="checkbox" 
                          checked={enabled} 
                          onChange={() => setExcluded(enabled ? [...excluded, key] : excluded.filter((item) => item !== key))} 
                        />
                        <strong>{combination.every((item) => item.is_reference) ? t("newExperiment.referenceCombination") : t("newExperiment.treatment")}</strong>
                        {combination.map((item, index) => <span key={index}>{factors[index].name}: {item.label}</span>)}
                      </label>
                    ); 
                  })}
                </div>

                <h3>{t("newExperiment.potLayout", { count: pots.length })}</h3>

                {errors.pots && <p className="error-text">{errors.pots}</p>}
    
                <div className="pot-grid">
                  {pots.map((pot) => (
                    <div 
                      className="pot-card clickable" 
                      key={pot.label}
                      onClick={() => setActivePotModal(pot)} // Otwiera modal
                    >
                      <span className="pot-edit-icon">✎</span>
                      <strong>{pot.label}</strong>
          
                      {pot.user_defined_label && (
                        <span className="pot-custom-label">
                          {pot.user_defined_label}
                        </span>
                      )}

                      <small>{t("newExperiment.replicate", { number: pot.replicate })}</small>
                      {pot.combination.map((item, index) => <span key={index}>{factors[index].name}: {item.label}</span>)}
                    </div>
                  ))}
                </div>

                {activePotModal && (
                  <PotModal 
                    isOpen={Boolean(activePotModal)}
                    pot={activePotModal}
                    factors={factors}
                    onClose={() => setActivePotModal(null)}
                    onSave={handleSavePotLabel}
                  />
                )}
              </div>
            )}

            {step === 4 && (
              <div className="step-content">
                <div className="new-exp-form">
                  <h2>{t("newExperiment.assignHardware")}</h2>
                  <p>{t("newExperiment.hardwareHelp")}</p>
                </div>

                <section className="hardware-layout-preview">
                  <div className="hardware-layout-preview-header">
                    <h3>{t("newExperiment.layoutReference")}</h3>
                    <span>{t("newExperiment.potCount", { count: pots.length })}</span>
                  </div>
                  <p>{t("newExperiment.layoutHelp")}</p>
                  <div className="pot-grid pot-grid--reference">
                    {pots.map((pot) => (
                      <div className={`pot-card ${hardware[pot.label]?.is_monitored ? "monitored" : ""}`} key={pot.label}>
                        <strong>{pot.label}</strong>
                        {pot.user_defined_label && (
                          <span className="pot-custom-label">
                            {pot.user_defined_label}
                          </span>
                        )}
                        <small>{t("newExperiment.replicate", { number: pot.replicate })}</small>
                        {pot.combination.map((item, index) => <span key={index}>{factors[index].name}: {item.label}</span>)}
                      </div>
                    ))}
                  </div>
                </section>

                <div className="form-section compact-field">
                  <label>{t("experimentForm.hardwareSetId")}</label>
                  <input 
                    type="number" 
                    min="1" 
                    value={sensorSetId} 
                    onChange={(event) => { 
                      setSensorSetId(event.target.value); 
                      setCameras([]);
                    }} 
                    className={errors.sensorSetId ? "input-error" : ""}
                  />
                  {errors.sensorSetId && <p className="error-text">{errors.sensorSetId}</p>}
                </div>

                <h3>{t("experimentForm.frequencyTitle")}</h3>
                <p className="hardware-help">{t("experimentForm.selectAvailableSensors")}</p>
                {errors.frequencies && <p className="error-text">{errors.frequencies}</p>}
                <div className="frequency-grid">
                  {SENSORS.map(([id, labelKey, scopeKey]) => (
                    <label key={id}>
                      <span className="frequency-sensor-label">
                        <input
                          type="checkbox"
                          className="sensor-toggle-checkbox"
                          checked={enabledSensors.includes(id)}
                          onChange={(event) => setEnabledSensors((current) => event.target.checked
                            ? [...current, id]
                            : current.filter((sensorId) => sensorId !== id))}
                        />
                        {t(`experimentForm.sensors.${labelKey}`)}
                        <small>{t(`experimentForm.sensors.${scopeKey}`)}</small>
                      </span>
                      <input 
                        type="text" 
                        inputMode="decimal" 
                        placeholder={t("experimentForm.exampleDecimal")} 
                        value={frequencies[id]} 
                        disabled={!enabledSensors.includes(id)}
                        onChange={(event) => setFrequencies({ ...frequencies, [id]: event.target.value })} 
                        className={errors.frequencies ? "input-error" : ""}
                      />
                    </label>
                  ))}
                </div>

                <h3>{t("newExperiment.individualHardware")}</h3>
                <p className="hardware-help">{t("newExperiment.deviceIdHelp")}</p>
    
                {errors.hardwareDevices && <p className="error-text">{errors.hardwareDevices}</p>}

                <div className="pot-assignment-list">
                  {pots.map((pot) => { 
                    const assignment = hardware[pot.label] || {}; 
                    return (
                      <div className={`pot-assignment ${assignment.is_monitored ? "monitored" : ""}`} key={pot.label}>
                        <label className="monitor-toggle">
                          <input 
                            type="checkbox" 
                            checked={Boolean(assignment.is_monitored)} 
                            onChange={(event) => changeHardware(pot.label, { is_monitored: event.target.checked })} 
                          />
                          <strong>{pot.label}</strong>
                          <span className="pot-assignment-treatment">{pot.combination.map((item) => item.label).join(" · ")}</span>
                          <span>{assignment.is_monitored ? t("newExperiment.monitored") : t("newExperiment.notMonitored")}</span>
                        </label>
                        {assignment.is_monitored && (
                          <div className="designer-row hardware-fields">
                            {enabledSensors.includes("soil_moisture") && (
                              <label className="hardware-field">
                                <span>{t("newExperiment.soilMoistureId")}</span>
                                <input
                                  placeholder={t("newExperiment.exampleId")}
                                  value={assignment.soil_moisture || ""}
                                  onChange={(event) => changeHardware(pot.label, { soil_moisture: event.target.value })}
                                  className={errors.hardwareDevices && !assignment.soil_moisture ? "input-error" : ""}
                                />
                              </label>
                            )}
                            {enabledSensors.includes("soil_temperature") && (
                              <label className="hardware-field">
                                <span>{t("newExperiment.soilTemperatureId")}</span>
                                <input
                                  placeholder={t("newExperiment.exampleId")}
                                  value={assignment.soil_temperature || ""}
                                  onChange={(event) => changeHardware(pot.label, { soil_temperature: event.target.value })}
                                  className={errors.hardwareDevices && !assignment.soil_temperature ? "input-error" : ""}
                                />
                              </label>
                            )}
                            <label className="hardware-field">
                              <span>{t("newExperiment.pumpId")}</span>
                              <input 
                                placeholder={t("newExperiment.exampleId")} 
                                value={assignment.pump || ""} 
                                onChange={(event) => changeHardware(pot.label, { pump: event.target.value })} 
                                className={errors.hardwareDevices && !assignment.pump ? "input-error" : ""}
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    ); 
                  })}
                </div>

                <h3>{t("newExperiment.cameraAssignment")}</h3>
                <p className="hardware-help">{t("newExperiment.cameraHelp")}</p>
                {!cameras.length && <p className="camera-empty-state">{t("newExperiment.noCameras")}</p>}
    
                <div className="camera-assignment-list">
                  {cameras.map((camera, index) => (
                    <div className="designer-row camera-row" key={index}>
                      <label className="hardware-field">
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
                      <label className="hardware-field">
                        <span>{t("newExperiment.observedPot")}</span>
                        <select 
                          value={camera.pot_label} 
                          onChange={(event) => changeCamera(index, { pot_label: event.target.value })}
                          className={errors.cameras ? "input-error" : ""}
                        >
                          <option value="">{t("newExperiment.selectPot")}</option>
                          {pots.map((pot) => <option key={pot.label}>{pot.label}</option>)}
                        </select>
                      </label>
                      <div className="camera-row-actions">
                        <button className="designer-remove" type="button" onClick={() => removeCamera(index)}>{t("newExperiment.removeCamera")}</button>
                      </div>
                      {camera.verification === "valid" && <span className="camera-verification camera-verification--valid">{t("newExperiment.cameraVerified", { name: camera.camera_name })}</span>}
                      {camera.verification === "invalid" && <span className="camera-verification camera-verification--invalid">{t("newExperiment.cameraNotFound")}</span>}
                    </div>
                  ))}
                </div>

                <button className="btn-back camera-add-btn" type="button" onClick={addCamera}>{t("newExperiment.addCamera")}</button>
    
                {errors.cameras && <p className="error-text designer-error">{errors.cameras}</p>}
              </div>
            )}

            {step === 5 && <div className="step-content">
              <div className="new-exp-form"><h2>{t("newExperiment.review")}</h2></div>
              <div className="design-summary"><p><strong>{name}</strong> — {plantName}</p><p>{t("newExperiment.summaryCounts", { factors: factors.length, combinations: selected.length, pots: pots.length })}</p><p>{t("newExperiment.summaryHardware", { count: Object.values(hardware).filter((item) => item.is_monitored).length, id: sensorSetId })}</p></div>
              <div className="is-public"><label><input type="checkbox" checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} /> {t("experimentForm.makePublic")}</label></div>
            </div>}

            {error && <span className="error-text designer-error">{error}</span>}
            <div className="form-navigation designer-navigation"><button className="btn-back" onClick={() => step === 1 ? navigate("/dashboard") : setStep(step - 1)}>{step === 1 ? t("experimentForm.cancel").toUpperCase() : t("experimentForm.back").toUpperCase()}</button>{step < 5 ? <button className="btn-create" onClick={() => { if (validate()) setStep(step + 1); }}>{t("experimentForm.next").toUpperCase()}</button> : <button className="btn-create" disabled={saving} onClick={save}>{saving ? t("newExperiment.creating") : t("newExperiment.create")}</button>}</div>
          </div>
        </main>
      </div>
    </div>
  );
}

export default New_experiment;
