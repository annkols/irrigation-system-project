import React, { useEffect, useMemo, useState, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { toast } from "react-toastify";
import "../App.css";
import logo from "./images/logo-color.png";
import logoName from "./images/name-color.png";
import TopBar from "./Topbar";
import ExperimentChart from "./ExperimentChart";
import PotComparisonChart from "./PotComparisonChart";
import { useTranslation } from "react-i18next";

const API_BASE_URL = import.meta.env.VITE_API_URL;
const MEASUREMENT_REFRESH_MS = 10000;
const CAMERA_FRAME_REFRESH_MS = 10000;
const INITIAL_MEASUREMENT_LIMIT = 5000;
const NOTE_IMAGE_MAX_BYTES = 700 * 1024;
const NOTE_IMAGE_MAX_DIMENSION = 1600;
const NOTE_ATTACHMENT_MAX_BYTES = 1 * 1024 * 1024;
const NOTE_ATTACHMENT_MAX_MB = NOTE_ATTACHMENT_MAX_BYTES / (1024 * 1024);
const NOTE_ATTACHMENTS_MAX_COUNT = 10;
const NOTE_ATTACHMENT_EXTENSIONS = ['pdf', 'docx', 'txt', 'csv', 'xlsx'];
const NOTE_ATTACHMENT_ACCEPT = NOTE_ATTACHMENT_EXTENSIONS.map(ext => `.${ext}`).join(',');
const NOTE_ATTACHMENT_TYPES_LABEL = NOTE_ATTACHMENT_EXTENSIONS.map(ext => ext.toUpperCase()).join(', ');

const getFileExtension = name => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

const getLocalDateInputValue = () => {
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
};

class NoteImageUploadError extends Error {}
class NoteAttachmentUploadError extends Error {}

const formatFileSize = bytes => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const canvasToJpegBlob = (canvas, quality) => new Promise((resolve, reject) => {
  canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new NoteImageUploadError()),
    'image/jpeg',
    quality,
  );
});

const loadImage = file => new Promise((resolve, reject) => {
  const image = new Image();
  const source = URL.createObjectURL(file);
  image.onload = () => resolve({ image, source });
  image.onerror = () => {
    URL.revokeObjectURL(source);
    reject(new NoteImageUploadError());
  };
  image.src = source;
});

const compressNoteImage = async file => {
  if (file.size <= NOTE_IMAGE_MAX_BYTES) return file;

  const loaded = await loadImage(file);
  try {
    const initialScale = Math.min(
      1,
      NOTE_IMAGE_MAX_DIMENSION / Math.max(loaded.image.naturalWidth, loaded.image.naturalHeight),
    );
    let width = Math.max(1, Math.round(loaded.image.naturalWidth * initialScale));
    let height = Math.max(1, Math.round(loaded.image.naturalHeight * initialScale));
    let quality = 0.82;

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) throw new NoteImageUploadError();
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.drawImage(loaded.image, 0, 0, width, height);

      const blob = await canvasToJpegBlob(canvas, quality);
      if (blob.size <= NOTE_IMAGE_MAX_BYTES) {
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'note-image';
        return new File([blob], `${baseName}.jpg`, {
          type: 'image/jpeg',
          lastModified: Date.now(),
        });
      }

      if (quality > 0.48) {
        quality -= 0.1;
      } else {
        width = Math.max(1, Math.round(width * 0.8));
        height = Math.max(1, Math.round(height * 0.8));
        quality = 0.72;
      }
    }
  } finally {
    URL.revokeObjectURL(loaded.source);
  }

  throw new NoteImageUploadError();
};

function AuthenticatedImage({ src, onImageClick, onRequestError, ...imageProps }) {
  const [objectUrl, setObjectUrl] = useState(null);
  const onRequestErrorRef = useRef(onRequestError);

  useEffect(() => {
    onRequestErrorRef.current = onRequestError;
  }, [onRequestError]);

  useEffect(() => {
    if (!src) return undefined;

    const controller = new AbortController();
    let currentObjectUrl = null;

    const loadImage = async () => {
      try {
        const token = localStorage.getItem('token');
        const response = await fetch(src, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));

        const blob = await response.blob();
        currentObjectUrl = URL.createObjectURL(blob);
        setObjectUrl(currentObjectUrl);
      } catch (error) {
        if (error.name !== 'AbortError') {
          setObjectUrl(null);
          onRequestErrorRef.current?.(error);
        }
      }
    };

    loadImage();

    return () => {
      controller.abort();
      if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
    };
  }, [src]);

  return (
    <img
      {...imageProps}
      src={objectUrl || undefined}
      onClick={objectUrl && onImageClick ? () => onImageClick(objectUrl) : undefined}
    />
  );
}

const irrigationCommands = [
  { command: "ON", labelKey: "experimentDetails.irrigationOn" },
  { command: "OFF", labelKey: "experimentDetails.irrigationOff" },
  { command: "AUTO", labelKey: "experimentDetails.irrigationAuto" },
];
const latestNonNull = rows => rows.length ? rows.reduceRight((result, row) => ({ ...result, ...Object.fromEntries(Object.entries(row).filter(([, value]) => value != null)) }), {}) : null;
const SENSOR_VALUE_KEYS = [
  'moisture_percent',
  'air_temperature',
  'air_humidity',
  'pressure_hpa',
  'soil_temperature',
  'light_lux',
];
const hasSensorReading = measurement => SENSOR_VALUE_KEYS.some(key => measurement[key] != null);
const latestReadingTime = rows => rows.reduce((latestTime, measurement) => {
  if (!hasSensorReading(measurement)) return latestTime;
  const measurementTime = new Date(measurement.created_at).getTime();
  return Number.isFinite(measurementTime) && measurementTime > latestTime
    ? measurementTime
    : latestTime;
}, 0);
const DAYLIGHT_PPFD_FACTOR = 0.0185;
const RED_LIGHT_SHARE = 700 / (700 + 400);
const BLUE_LIGHT_SHARE = 400 / (700 + 400);
const SOWELO_PPFD_FACTOR = RED_LIGHT_SHARE / 41.3 + BLUE_LIGHT_SHARE / 15.1;

const NAV_ITEMS = [
  { key: 'overview',  labelKey: 'experimentForm.overview',  icon: 'dashboard'  },
  { key: 'camera',    labelKey: 'experimentForm.camera',    icon: 'videocam'   },
  { key: 'analytics', labelKey: 'experimentForm.analytics', icon: 'bar_chart'  },
  { key: 'notes',     labelKey: 'experimentForm.notes',     icon: 'edit_note'  },
  { key: 'history',   labelKey: 'experimentForm.history',   icon: 'table_rows' },
];

function Experiment_details() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const hasShownToast = useRef(false);

  const [activeTab, setActiveTab] = useState(() => {
    return location.state?.defaultTab || 'overview';
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem("sidebar-collapsed") === "true"
  );
  const [experiment, setExperiment] = useState(null);
  const [design, setDesign] = useState(null);
  const [selectedPot, setSelectedPot] = useState(null);
  const [selectedCameraPot, setSelectedCameraPot] = useState(null);
  const [cameraFrameAvailable, setCameraFrameAvailable] = useState(false);
  const [cameraFrameRefreshKey, setCameraFrameRefreshKey] = useState(() => Date.now());
  const [isSavingFrame, setIsSavingFrame] = useState(false);
  const [measurements, setMeasurements] = useState([]);
  const [selectedPumpCommand, setSelectedPumpCommand] = useState(null);
  const [pumpCommandStatus, setPumpCommandStatus] = useState("");
  const [pumpCommandHasError, setPumpCommandHasError] = useState(false);
  const [isSendingPumpCommand, setIsSendingPumpCommand] = useState(false);
  const [pumpDurationSeconds, setPumpDurationSeconds] = useState("3");
  const [lightCalculatorLux, setLightCalculatorLux] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState('csv');
  const [selectedColumns, setSelectedColumns] = useState({
    moisture_percent: true,
    air_temperature: true,
    air_humidity: true,
    soil_temperature: true,
    pressure_hpa: true,
    light_lux: true,
    pump_on: true,
  });
  const lastSuccessTime = useRef(null);
  const latestMeasurementId = useRef(0);
  const [errors, setErrors] = useState({});
  const [errorTime, setErrorTime] = useState(null);
  const [notes, setNotes] = useState([]);
  const [noteFormOpen, setNoteFormOpen] = useState(false);
  const [draftNote, setDraftNote] = useState({ title: '', content: '', images: [], attachments: [] });
  const [openNote, setOpenNote] = useState(null);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [noteEditMode, setNoteEditMode] = useState(false);
  const [noteEditDraft, setNoteEditDraft] = useState({ title: '', content: '' });
  const [noteBusy, setNoteBusy] = useState(false);
  const [bbchRecords, setBbchRecords] = useState([]);
  const [bbchFormOpen, setBbchFormOpen] = useState(false);
  const [bbchBusy, setBbchBusy] = useState(false);
  const [bbchDraft, setBbchDraft] = useState({
    observation_date: getLocalDateInputValue(),
    phase: '',
    remarks: '',
  });

  const columnLabels = {
    moisture_percent: t('experimentForm.sensors.soilMoisture'),
    air_temperature: t('experimentForm.sensors.airTemperature'),
    air_humidity: t('experimentForm.sensors.airHumidity'),
    soil_temperature: t('experimentForm.sensors.soilTemperature'),
    pressure_hpa: t('experimentForm.sensors.pressure'),
    light_lux: t('experimentForm.sensors.light'),
    pump_on: t('experimentDetails.pumpStatus'),
  };

  const enabledSensorKeys = useMemo(() => {
    const configured = experiment?.sensor_frequencies;
    return configured && Object.keys(configured).length
      ? new Set(Object.keys(configured))
      : new Set(['air_temperature', 'air_humidity', 'pressure', 'light', 'soil_moisture', 'soil_temperature']);
  }, [experiment?.sensor_frequencies]);

  const handleExportClick = (format) => {
    setExportFormat(format);
    setExportOpen(false);
    setExportModalOpen(true);
  };

  const handleDownload = () => {
    const cols = Object.entries(selectedColumns)
      .filter(([, checked]) => checked)
      .map(([key]) => key)
      .join(',');
    window.open(
      `${API_BASE_URL}/experiments/${id}/export-csv/?export_format=${exportFormat}&columns=${cols}&pot_number=${selectedPot ?? ""}`,
      '_blank'
    );
    setExportModalOpen(false);
  };

  const getAuthHeaders = () => {
  const token = localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token && { Authorization: `Bearer ${token}` }),
  };
};

  // Bez Content-Type — przeglądarka sama ustawi boundary dla FormData
  const getAuthTokenHeader = () => {
    const token = localStorage.getItem("token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const uploadNoteImages = async (noteId, files) => {
    let updatedNote = null;

    for (const file of files) {
      const compressedFile = await compressNoteImage(file);
      const formData = new FormData();
      formData.append('images', compressedFile);

      let response;
      try {
        response = await fetch(`${API_BASE_URL}/notes/${noteId}/`, {
          method: 'PATCH',
          headers: getAuthTokenHeader(),
          body: formData,
        });
      } catch {
        throw new NoteImageUploadError();
      }

      if (!response.ok) {
        if (response.status === 413) throw new NoteImageUploadError();
        const error = new Error(String(response.status));
        error.status = response.status;
        throw error;
      }
      updatedNote = await response.json();
    }

    return updatedNote;
  };

  const attachmentHint = t('experimentDetails.filesHint', {
    types: NOTE_ATTACHMENT_TYPES_LABEL,
    max: NOTE_ATTACHMENT_MAX_MB,
    maxCount: NOTE_ATTACHMENTS_MAX_COUNT,
  });

  // Zwraca komunikat błędu albo null, jeśli plik można dodać
  const getAttachmentError = file => {
    if (!NOTE_ATTACHMENT_EXTENSIONS.includes(getFileExtension(file.name))) {
      return t('experimentDetails.errors.fileTypeNotAllowed', {
        name: file.name,
        types: NOTE_ATTACHMENT_TYPES_LABEL,
      });
    }
    if (file.size > NOTE_ATTACHMENT_MAX_BYTES) {
      return t('experimentDetails.errors.fileTooLarge', { name: file.name, max: NOTE_ATTACHMENT_MAX_MB });
    }
    if (file.size === 0) {
      return t('experimentDetails.errors.fileEmpty', { name: file.name });
    }
    return null;
  };

  // Pliki wysyłane pojedynczo, żeby jeden duży plik nie blokował pozostałych
  const uploadNoteAttachments = async (noteId, files, existingCount = 0) => {
    if (existingCount + files.length > NOTE_ATTACHMENTS_MAX_COUNT) {
      throw new NoteAttachmentUploadError(
        t('experimentDetails.errors.tooManyFiles', { max: NOTE_ATTACHMENTS_MAX_COUNT }),
      );
    }
    for (const file of files) {
      const error = getAttachmentError(file);
      if (error) throw new NoteAttachmentUploadError(error);
    }

    let updatedNote = null;
    for (const file of files) {
      const formData = new FormData();
      formData.append('attachments', file);
      let response;
      try {
        response = await fetch(`${API_BASE_URL}/notes/${noteId}/`, {
          method: 'PATCH',
          headers: getAuthTokenHeader(),
          body: formData,
        });
      } catch {
        // Serwer może zerwać połączenie przy zbyt dużym pliku
        throw new NoteAttachmentUploadError(t('experimentDetails.errors.fileTooLarge', {
          name: file.name,
          max: NOTE_ATTACHMENT_MAX_MB,
        }));
      }
      if (!response.ok) {
        if (response.status === 413) {
          throw new NoteAttachmentUploadError(t('experimentDetails.errors.fileTooLarge', {
            name: file.name,
            max: NOTE_ATTACHMENT_MAX_MB,
          }));
        }
        if (response.status === 400) {
          throw new NoteAttachmentUploadError(t('experimentDetails.errors.fileRejected', {
            name: file.name,
            types: NOTE_ATTACHMENT_TYPES_LABEL,
            max: NOTE_ATTACHMENT_MAX_MB,
          }));
        }
        throw new NoteAttachmentUploadError(t('experimentDetails.errors.addFile', { status: response.status }));
      }
      updatedNote = await response.json();
    }
    return updatedNote;
  };

  const handleDownloadAttachment = async (attachment) => {
    try {
      const response = await fetch(attachment.file_url, { headers: getAuthTokenHeader() });
      if (!response.ok) throw new Error(String(response.status));
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = attachment.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      toast.error(t('experimentDetails.errors.downloadFile'));
    }
  };

  const handleSaveCameraFrame = async () => {
    if (selectedCameraPot == null || !cameraFrameAvailable || isSavingFrame) return;

    setIsSavingFrame(true);
    try {
      const response = await fetch(`${API_BASE_URL}/experiments/${id}/frames/latest/save/`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ pot_number: selectedCameraPot }),
      });
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      toast.success(t('experimentDetails.frameSaved'));
    } catch {
      toast.error(t('experimentDetails.errors.saveFrame'));
    } finally {
      setIsSavingFrame(false);
    }
  };

  const closeNote = () => {
    setOpenNote(null);
    setNoteEditMode(false);
    setLightboxUrl(null);
  };

  // Odświeża pojedynczą notatkę z backendu (po dodaniu/usunięciu zdjęcia lub edycji)
  const refreshNote = async (noteId) => {
    try {
      const res = await fetch(`${API_BASE_URL}/notes/${noteId}/`, { headers: getAuthHeaders() });
      if (!res.ok) return;
      const fresh = await res.json();
      setNotes(prev => prev.map(n => (n.id === fresh.id ? fresh : n)));
      setOpenNote(prev => (prev && prev.id === fresh.id ? fresh : prev));
    } catch {
      // The existing note remains visible if refreshing it fails.
    }
  };

  const handleSaveNoteEdit = async () => {
    if (!openNote || !noteEditDraft.title.trim()) return;
    setNoteBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/notes/${openNote.id}/`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          title: noteEditDraft.title.trim(),
          content: noteEditDraft.content,
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        setNotes(prev => prev.map(n => (n.id === updated.id ? updated : n)));
        setOpenNote(updated);
        setNoteEditMode(false);
      } else {
        toast.error(t('experimentDetails.errors.updateNote', { status: res.status }));
      }
    } catch {
      toast.error(t('experimentForm.errors.connection'));
    }
    setNoteBusy(false);
  };

  const handleAddNoteImages = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!openNote || files.length === 0) return;
    setNoteBusy(true);
    try {
      const updated = await uploadNoteImages(openNote.id, files);
      if (updated) {
        setNotes(prev => prev.map(n => (n.id === updated.id ? updated : n)));
        setOpenNote(updated);
      }
    } catch (error) {
      if (error instanceof NoteImageUploadError) {
        toast.error(t('experimentDetails.errors.imagesTooLarge'));
      } else {
        toast.error(t('experimentDetails.errors.addImage', { status: error.status ?? '?' }));
      }
    }
    setNoteBusy(false);
  };

  const handleAddNoteAttachments = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!openNote || files.length === 0) return;
    setNoteBusy(true);
    try {
      const updated = await uploadNoteAttachments(openNote.id, files, openNote.attachments?.length ?? 0);
      if (updated) {
        setNotes(prev => prev.map(n => (n.id === updated.id ? updated : n)));
        setOpenNote(updated);
      }
    } catch (error) {
      await refreshNote(openNote.id);
      toast.error(error instanceof NoteAttachmentUploadError ? error.message : t('experimentForm.errors.connection'));
    }
    setNoteBusy(false);
  };

  const handleDeleteNoteAttachment = async (attachmentId) => {
    if (!openNote) return;
    setNoteBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/note-attachments/${attachmentId}/`, {
        method: 'DELETE',
        headers: getAuthTokenHeader(),
      });
      if (res.ok || res.status === 404) {
        await refreshNote(openNote.id);
      } else {
        toast.error(t('experimentDetails.errors.deleteFile', { status: res.status }));
      }
    } catch {
      toast.error(t('experimentForm.errors.connection'));
    }
    setNoteBusy(false);
  };

  const handleDeleteNoteImage = async (imageId) => {
    if (!openNote) return;
    setNoteBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/note-images/${imageId}/`, {
        method: 'DELETE',
        headers: getAuthTokenHeader(),
      });
      if (res.ok || res.status === 404) {
        await refreshNote(openNote.id);
      } else {
        toast.error(t('experimentDetails.errors.deleteImage', { status: res.status }));
      }
    } catch {
      toast.error(t('experimentForm.errors.connection'));
    }
    setNoteBusy(false);
  };

  const handleDeleteNote = async () => {
    if (!openNote) return;
    setNoteBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/notes/${openNote.id}/`, {
        method: 'DELETE',
        headers: getAuthTokenHeader(),
      });
      if (res.ok || res.status === 404) {
        setNotes(prev => prev.filter(n => n.id !== openNote.id));
        closeNote();
      } else {
        toast.error(t('experimentDetails.errors.deleteNote', { status: res.status }));
      }
    } catch {
      toast.error(t('experimentForm.errors.connection'));
    }
    setNoteBusy(false);
  };

  const closeBbchForm = () => {
    setBbchFormOpen(false);
    setBbchDraft({
      observation_date: getLocalDateInputValue(),
      phase: '',
      remarks: '',
    });
  };

  const handleSaveBbchRecord = async () => {
    if (!bbchDraft.observation_date || !bbchDraft.phase.trim()) return;
    setBbchBusy(true);
    try {
      const response = await fetch(`${API_BASE_URL}/experiments/${id}/bbch-observations/`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          observation_date: bbchDraft.observation_date,
          phase: bbchDraft.phase.trim(),
          remarks: bbchDraft.remarks.trim(),
        }),
      });
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      const savedRecord = await response.json();
      setBbchRecords(previous => [savedRecord, ...previous]);
      closeBbchForm();
    } catch (error) {
      toast.error(t('experimentDetails.errors.saveBbch', { status: error.message || '?' }));
    } finally {
      setBbchBusy(false);
    }
  };

  useEffect(() => {
    fetch(`${API_BASE_URL}/experiments/${id}/`, { headers: getAuthHeaders() })
      .then(res => res.json())
      .then(data => setExperiment(data))
      .catch(err => console.error(err));

    fetch(`${API_BASE_URL}/experiments/${id}/notes/`, { headers: getAuthHeaders() })
      .then(res => res.json())
      .then(data => setNotes(Array.isArray(data) ? data : []))
      .catch(err => console.error(err));

    fetch(`${API_BASE_URL}/experiments/${id}/bbch-observations/`, { headers: getAuthHeaders() })
      .then(res => res.json())
      .then(data => setBbchRecords(Array.isArray(data) ? data : []))
      .catch(err => console.error(err));

    let cancelled = false;
    let refreshTimer;

    const fetchMeasurements = async (initial = false) => {
      const currentTime = new Date().toLocaleString(undefined, { hourCycle: "h23" });
      const query = new URLSearchParams({
        experiment_id: id,
        limit: String(INITIAL_MEASUREMENT_LIMIT),
      });
      if (!initial && latestMeasurementId.current > 0) {
        query.set('after_id', String(latestMeasurementId.current));
      }

      try {
        const res = await fetch(`${API_BASE_URL}/measurements/?${query}`, { headers: getAuthHeaders() });
        if (!res.ok) throw new Error("Server error");
        const data = await res.json();
        if (cancelled || !Array.isArray(data)) return;

        if (data.length > 0) {
          latestMeasurementId.current = Math.max(
            latestMeasurementId.current,
            ...data.map(measurement => measurement.id)
          );
          if (initial) {
            setMeasurements(data);
          } else {
            setMeasurements(previous => {
              const knownIds = new Set(previous.map(measurement => measurement.id));
              const newMeasurements = data.filter(measurement => !knownIds.has(measurement.id));
              return newMeasurements.length ? [...newMeasurements, ...previous] : previous;
            });
          }
        } else if (initial) {
          setMeasurements([]);
        }

        lastSuccessTime.current = currentTime;
        setErrors(prev => ({ ...prev, measurements: null }));
        setErrorTime(null);
      } catch {
        if (cancelled) return;
        const successString = lastSuccessTime.current ?? t('experimentDetails.never');
        setErrorTime(new Date().toLocaleTimeString(i18n.resolvedLanguage, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
        setErrors(prev => ({
          ...prev,
          measurements: t('experimentDetails.errors.measurements', { time: successString })
        }));
      } finally {
        if (!cancelled) {
          refreshTimer = setTimeout(() => fetchMeasurements(false), MEASUREMENT_REFRESH_MS);
        }
      }
    };

    latestMeasurementId.current = 0;
    setMeasurements([]);
    fetchMeasurements(true);
    return () => {
      cancelled = true;
      clearTimeout(refreshTimer);
    };
  }, [id, i18n.resolvedLanguage, t]);

  useEffect(() => {
    fetch(`${API_BASE_URL}/experiments/${id}/design/`, { headers: getAuthHeaders() })
      .then(res => res.ok ? res.json() : Promise.reject(new Error("Design unavailable")))
      .then(data => setDesign(data))
      .catch(() => setDesign(null));
  }, [id]);

  const potNumbers = useMemo(() => {
    const planned = experiment?.pot_numbers || [];
    const measured = measurements
      .filter((measurement) => measurement.experiment_id === experiment?.id)
      .map((measurement) => measurement.pot_number);
    const available = planned.length ? planned : measured;
    return [...new Set(available)].sort((a, b) => a - b);
  }, [experiment, measurements]);

  const cameraPotNumbers = useMemo(() => {
    if (!design?.camera_assignments?.length) return [];
    const potsById = new Map(design.pots.map((pot) => [pot.id, pot.position]));
    return [...new Set(
      design.camera_assignments
        .map((assignment) => potsById.get(assignment.pot_id))
        .filter((position) => position != null)
    )].sort((a, b) => a - b);
  }, [design]);

  useEffect(() => {
    if (potNumbers.length && !potNumbers.includes(selectedPot)) setSelectedPot(potNumbers[0]);
  }, [potNumbers, selectedPot]);

  useEffect(() => {
    if (cameraPotNumbers.length && !cameraPotNumbers.includes(selectedCameraPot)) {
      setSelectedCameraPot(cameraPotNumbers[0]);
    }
    if (!cameraPotNumbers.length && selectedCameraPot !== null) setSelectedCameraPot(null);
  }, [cameraPotNumbers, selectedCameraPot]);

  useEffect(() => {
    if (activeTab !== 'camera' || selectedCameraPot == null) return undefined;

    setCameraFrameRefreshKey(Date.now());
    const refreshTimer = window.setInterval(() => {
      setCameraFrameRefreshKey(Date.now());
    }, CAMERA_FRAME_REFRESH_MS);

    return () => window.clearInterval(refreshTimer);
  }, [activeTab, selectedCameraPot]);

  const stationMeasurements = useMemo(() => {
    if (!experiment) return [];
    return measurements.filter(
      (measurement) => measurement.experiment_id === experiment.id
    );
  }, [experiment, measurements]);

  const selectedMeasurements = useMemo(
    () => stationMeasurements.filter(
      (measurement) => measurement.pot_number === selectedPot
    ),
    [stationMeasurements, selectedPot]
  );

  useEffect(() => {
    setSelectedPumpCommand(null);
    setPumpCommandStatus("");
    setPumpCommandHasError(false);
    if (!experiment || selectedPot == null) return undefined;

    const controller = new AbortController();
    fetch(`${API_BASE_URL}/pump-control/latest/?station_number=${experiment.sensor_set_id}&pot_number=${selectedPot}`, {
      signal: controller.signal,
      headers: getAuthHeaders(),
    })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => setSelectedPumpCommand(data?.command || null))
      .catch((error) => {
        if (error.name !== "AbortError") setSelectedPumpCommand(null);
      });
    return () => controller.abort();
  }, [experiment, selectedPot]);

  useEffect(() => {
    const message = location.state?.message || location.state?.successMessage;

    if (message && !hasShownToast.current) {
      // Oznaczamy, że toast dla tego przejścia został już wyświetlony
      hasShownToast.current = true;
  
      // Wyświetlamy powiadomienie
      toast.success(message);
     // Czyścimy stan w React Routerze (bez przeładowania strony)
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location, navigate]);

  const handleEndExperiment = () => {
    toast(
      ({ closeToast }) => (
        <div className="confirmation-toast">
          <p>{t('experimentDetails.confirmEnd')}</p>
          <div className="confirmation-toast-actions">
            <button
              onClick={async () => {
                closeToast();
                try {
                  const response = await fetch(`${API_BASE_URL}/experiments/${id}/end/`, {
                    method: 'POST',
                    headers: getAuthHeaders(),
                  });
                  const data = await response.json();
                  if (!response.ok) { toast.error(data.detail || t('experimentDetails.errors.end')); return; }
                  toast.success(t('experimentDetails.ended'));
                  setExperiment(data);
                } catch {
                  toast.error(t('experimentForm.errors.connection'));
                }
              }}
              className="confirmation-toast-btn confirmation-toast-btn--confirm"
            >{t('profile.yes')}</button>
            <button className="confirmation-toast-btn confirmation-toast-btn--cancel" onClick={closeToast}>{t('experimentForm.cancel')}</button>
          </div>
        </div>
      ),
      { autoClose: false, closeOnClick: false }
    );
  };

  const handleDeleteExperiment = () => {
    toast(
      ({ closeToast }) => (
        <div className="confirmation-toast">
          <p>{t('experimentDetails.confirmDelete')}</p>
          <div className="confirmation-toast-actions">
            <button
              onClick={async () => {
                closeToast();
                try {
                  const response = await fetch(`${API_BASE_URL}/experiments/${id}/delete/`, {
                    method: 'DELETE',
                    headers: getAuthHeaders(),
                  });
                  if (!response.ok) {
                    let errorMsg = t('experimentDetails.errors.deleteExperiment');
                    try {
                      const data = await response.json();
                      errorMsg = data.detail || errorMsg;
                    } catch {
                      // Keep the translated fallback when the response has no JSON body.
                    }
                    toast.error(errorMsg);
                    return;
                  }
                  toast.success(t('experimentDetails.deleted'));
                  navigate('/dashboard');
                } catch {
                  toast.error(t('experimentForm.errors.connection'));
                }
              }}
              className="confirmation-toast-btn confirmation-toast-btn--danger"
            >{t('experimentDetails.delete')}</button>
            <button className="confirmation-toast-btn confirmation-toast-btn--cancel" onClick={closeToast}>{t('experimentForm.cancel')}</button>
          </div>
        </div>
      ),
      { autoClose: false, closeOnClick: false }
    );
  };

  const sendPumpCommand = async (command, durationSeconds = null) => {
    setIsSendingPumpCommand(true);
    setPumpCommandStatus("");
    setPumpCommandHasError(false);
    try {
      const response = await fetch(`${API_BASE_URL}/pump-control/`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          command,
          ...(durationSeconds != null && { duration_seconds: durationSeconds }),
          station_number: experiment.sensor_set_id,
          pot_number: selectedPot,
        }),
      });
      if (!response.ok) throw new Error();
      setSelectedPumpCommand(command);
      const commandLabel = irrigationCommands.find(({ command: value }) => value === command)?.labelKey;
      setPumpCommandStatus(durationSeconds == null
        ? t('experimentDetails.commandSent', { command: commandLabel ? t(commandLabel) : command })
        : t('experimentDetails.timedCommandSent', { seconds: durationSeconds }));
    } catch {
      setPumpCommandStatus(t('experimentDetails.errors.command'));
      setPumpCommandHasError(true);
    } finally {
      setIsSendingPumpCommand(false);
    }
  };

  const handleWaterAllPots = () => {
    const duration = Number(pumpDurationSeconds);
    if (!Number.isInteger(duration) || duration < 1 || duration > 60) {
      setPumpCommandStatus(t('experimentDetails.errors.duration'));
      setPumpCommandHasError(true);
      return;
    }
    if (!experiment || potNumbers.length === 0 || isSendingPumpCommand) return;

    toast(
      ({ closeToast }) => (
        <div className="confirmation-toast">
          <p>{t('experimentDetails.confirmWaterAll', { count: potNumbers.length, seconds: duration })}</p>
          <div className="confirmation-toast-actions">
            <button
              className="confirmation-toast-btn confirmation-toast-btn--confirm"
              onClick={async () => {
                closeToast();
                setIsSendingPumpCommand(true);
                setPumpCommandStatus("");
                setPumpCommandHasError(false);
                try {
                  const responses = await Promise.all(potNumbers.map((potNumber) => fetch(`${API_BASE_URL}/pump-control/`, {
                    method: "POST",
                    headers: getAuthHeaders(),
                    body: JSON.stringify({
                      command: "ON",
                      duration_seconds: duration,
                      station_number: experiment.sensor_set_id,
                      pot_number: potNumber,
                    }),
                  })));
                  if (responses.some((response) => !response.ok)) throw new Error();
                  setSelectedPumpCommand(null);
                  setPumpCommandStatus(t('experimentDetails.waterAllSent', {
                    count: potNumbers.length,
                    seconds: duration,
                  }));
                } catch {
                  setPumpCommandStatus(t('experimentDetails.errors.waterAll'));
                  setPumpCommandHasError(true);
                } finally {
                  setIsSendingPumpCommand(false);
                }
              }}
            >{t('profile.yes')}</button>
            <button className="confirmation-toast-btn confirmation-toast-btn--cancel" onClick={closeToast}>
              {t('experimentForm.cancel')}
            </button>
          </div>
        </div>
      ),
      { autoClose: false, closeOnClick: false }
    );
  };

  const calculateProgress = (exp) => {
    if (!exp?.started_at || !exp?.planned_end_at) return 0;
    const start = new Date(exp.started_at).getTime();
    const end = new Date(exp.planned_end_at).getTime();
    const now = Date.now();
    if (now >= end) return 100;
    if (now <= start) return 0;
    return Math.round(((now - start) / (end - start)) * 100);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "-";
    return new Date(dateStr).toLocaleDateString(i18n.resolvedLanguage);
  };

  if (!experiment) return <div style={{ padding: 40 }}>{t('common.loading')}</div>;

  const latest = latestNonNull(selectedMeasurements);
  const latestShared = latestNonNull(stationMeasurements);
  const calculatorLuxValue = lightCalculatorLux ?? latestShared?.light_lux ?? "";
  const calculatorLux = Number(calculatorLuxValue);
  const hasCalculatorLux = calculatorLuxValue !== "" && Number.isFinite(calculatorLux) && calculatorLux >= 0;
  const progressPercent = calculateProgress(experiment);

  const now = new Date();
  // Rekord zmiany stanu pompy może nie zawierać żadnej wartości czujnika.
  // Nie wolno traktować go jako świeżego pomiaru ani oznaczać starych wartości
  // aktualnym czasem przeglądarki.
  const latestMeasurementTime = latestReadingTime(stationMeasurements);
  const selectedPotMeasurementTime = latestReadingTime(selectedMeasurements);
  const selectedPotMeasurementDateTime = selectedPotMeasurementTime
    ? new Date(selectedPotMeasurementTime).toLocaleString(i18n.resolvedLanguage, { hourCycle: "h23" })
    : t('experimentDetails.never');
  const measurementThresholdMs = Math.max(
    (experiment.measurement_frequency_seconds || 900) * 2 * 1000,
    30 * 60 * 1000
  );
  const experimentStartedAt = experiment.started_at
    ? new Date(experiment.started_at).getTime()
    : 0;
  const isExperimentRunning = experimentStartedAt > 0
    && experimentStartedAt <= now.getTime()
    && !experiment.finished_at;
  const lastHardwareContact = latestMeasurementTime || experimentStartedAt;
  const hasStaleMeasurements = isExperimentRunning
    && lastHardwareContact > 0
    && now.getTime() - lastHardwareContact > measurementThresholdMs;
  const lastHardwareContactLabel = latestMeasurementTime
    ? new Date(latestMeasurementTime).toLocaleString(i18n.resolvedLanguage, { hourCycle: "h23" })
    : t('experimentDetails.never');
  const measurementAlert = errors.measurements || (hasStaleMeasurements
    ? t('experimentDetails.measurementsStale', { time: lastHardwareContactLabel })
    : null);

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
          aria-label={sidebarCollapsed ? t('navigation.expandSidebar') : t('navigation.collapseSidebar')}
          title={sidebarCollapsed ? t('navigation.expandSidebar') : t('navigation.collapseSidebar')}
        >
          <span className="material-symbols-outlined">{sidebarCollapsed ? "chevron_right" : "chevron_left"}</span>
        </button>
        <div
          className="exp-sidebar-logo"
          onClick={() => navigate('/dashboard')}
          data-sidebar-tooltip={t('navigation.dashboard')}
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
          <p className="exp-sidebar-exp-name">{experiment.name}</p>
          <p className="exp-sidebar-exp-sub">
            {experiment.plant_name && <span>{experiment.plant_name}</span>}
            {experiment.is_public
              ? <span className="exp-sidebar-badge exp-sidebar-badge--public">{t('experimentForm.public')}</span>
              : <span className="exp-sidebar-badge exp-sidebar-badge--private">{t('experimentForm.private')}</span>
            }
          </p>
        </div>

        <p className="exp-sidebar-section-label">{t('experimentForm.controls')}</p>

        <nav className="exp-sidebar-nav">
          {NAV_ITEMS.map(item => (
            <button
              key={item.key}
              className={`exp-nav-item ${activeTab === item.key ? 'active' : ''}`}
              onClick={() => setActiveTab(item.key)}
              data-sidebar-tooltip={t(item.labelKey)}
              aria-label={t(item.labelKey)}
              title={t(item.labelKey)}
            >
              <span className="material-symbols-outlined">{item.icon}</span>
              <span className="exp-nav-item-label">{t(item.labelKey)}</span>
            </button>
          ))}
        </nav>
      </aside>

     
      <div className="exp-main">
       
        <TopBar experimentName={experiment.name} />

       
        <div className="exp-content">

         
          {activeTab === 'overview' && (
            <div className="exp-tab-overview">
              <div className="exp-tab-header">
                <h1 className="exp-tab-title">{experiment.name}</h1>
                <div className="exp-tab-actions">
                  <button className="exp-icon-btn" onClick={() => navigate(`/experiment/${id}/edit`)} title={t('editExperiment.edit')}>
                    <span className="material-symbols-outlined">edit</span>
                  </button>
                  <button className="exp-icon-btn exp-icon-btn--danger" onClick={handleDeleteExperiment} title={t('experimentDetails.delete')}>
                    <span className="material-symbols-outlined">delete</span>
                  </button>
                </div>
              </div>

              {/* Status + progress */}
              <div className="exp-status-row">
                <div className="exp-status-bar-wrap">
                  <div className="exp-status-bar">
                    <div className="exp-status-bar-fill" style={{ width: `${progressPercent}%` }} />
                  </div>
                  <span className="exp-status-pct">{progressPercent}%</span>
                </div>
                <span className="exp-status-label">{experiment.is_public ? t('experimentForm.public') : t('experimentForm.private')}</span>
              </div>

              {/* Info card: Plant type, Description, Collaborators */}
              <div className="exp-overview-card">
                <div className="exp-overview-field">
                  <span className="exp-info-label">{t('experimentForm.plant')}</span>
                  <span>{experiment.plant_name || "-"}</span>
                </div>
                <div className="exp-overview-field">
                  <span className="exp-info-label">{t('experimentForm.description')}</span>
                  <p className="exp-info-desc" style={{ margin: 0 }}>{experiment.description || "-"}</p>
                </div>
                <div className="exp-overview-field">
                  <span className="exp-info-label">{t('experimentForm.keywords')}</span>
                  <div className="exp-details-keywords">
                    {experiment.keywords?.length > 0 ? (
                      experiment.keywords.map((keyword, i) => (
                        <span key={i} className="exp-keyword">{keyword}</span>
                      ))
                    ) : (
                      <span className="exp-no-keywords">{t('experimentDetails.noKeywords')}</span>
                    )}
                  </div>
                </div>
                <div className="exp-overview-field exp-overview-field--last">
                <span className="exp-info-label">{t('experimentDetails.collaborators')}</span>
                  <div className="exp-collaborators">
                    {experiment.collaborators?.length > 0 ? (experiment.collaborators.map((collaborator) => (
                    <span key={collaborator.id} className="collab-chip">
                      {collaborator.user?.email ?? collaborator.user?.username ?? `User ${collaborator.user?.id ?? collaborator.id}`}
                    </span>))) : (
                    <span>{t('experimentDetails.none')}</span>)}
                  </div>
                </div>
              </div>

              {design?.pots?.length > 0 && (
                <div className="exp-overview-card experiment-layout-card">
                  <div className="exp-overview-field exp-overview-field--last">
                    <span className="exp-info-label">{t('experimentDetails.layout')}</span>
                    <p className="exp-info-desc">
                      {t('newExperiment.summaryCounts', { factors: design.factors.length, combinations: design.treatments.length, pots: design.pots.length })}
                    </p>
                    <div className="pot-grid">
                      {design.pots.map((pot) => (
                        <div className={`pot-card ${pot.is_monitored ? "monitored" : ""}`} key={pot.id}>
                          <strong>{pot.label}</strong>
                          {pot.user_defined_label && (
                            <span className="pot-custom-label">
                              {pot.user_defined_label}
                            </span>
                          )}
                          <small>{t('newExperiment.replicate', { number: pot.replicate_number })}</small>
                          {pot.treatment_levels.map((item) => (
                            <span key={item.factor}>{item.factor}: {item.level}</span>
                          ))}
                          <small>{pot.is_monitored ? t('newExperiment.monitored') : t('experimentDetails.manual')}</small>
                          {pot.hardware_assignments.map((item) => (
                            <small key={item.id}>{item.component_type}: {item.component_identifier}</small>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Dates card */}
              <div className="exp-overview-card exp-overview-card--dates">
                <div className="exp-dates-row">
                  <div className="exp-date-field">
                    <span className="exp-info-label">{t('experimentForm.startDate')}</span>
                    <span>{formatDate(experiment.started_at)}</span>
                  </div>
                  <div className="exp-date-field">
                    <span className="exp-info-label">{t('experimentForm.plannedEndDate')}</span>
                    <span>{formatDate(experiment.planned_end_at)}</span>
                  </div>
                  <div className="exp-date-field">
                    <span className="exp-info-label">{t('experimentDetails.endDate')}</span>
                    <span>{formatDate(experiment.finished_at)}</span>
                  </div>
                </div>
                {experiment.started_at && !experiment.finished_at && (
                  <button className="end-experiment-btn--new" onClick={handleEndExperiment}>
                    <span className="material-symbols-outlined">check</span>
                    {t('experimentDetails.endExperiment')}
                  </button>
                )}
              </div>

              {/* Experiment Alerts */}
              <div className="exp-alerts-section">
                <div className="exp-alerts-header">
                  <div className="exp-alerts-title-row">
                    <span className="exp-alerts-title">{t('experimentDetails.alerts')}</span>
                    {measurementAlert && <span className="exp-alerts-badge">{t('experimentDetails.oneCritical')}</span>}
                  </div>
                </div>

                {measurementAlert ? (
                  <div className="exp-alert-item">
                    <div className="exp-alert-icon exp-alert-icon--critical">
                      <span className="material-symbols-outlined">error</span>
                    </div>
                    <div className="exp-alert-content">
                      <span className="exp-alert-name">{t('experimentDetails.measurementFailed')}</span>
                      <span className="exp-alert-desc">{measurementAlert}</span>
                    </div>
                    {errorTime && <span className="exp-alert-time">{errorTime}</span>}
                  </div>
                ) : (
                  <div className="exp-alert-item">
                    <div className="exp-alert-icon exp-alert-icon--ok">
                      <span className="material-symbols-outlined">check_circle</span>
                    </div>
                    <div className="exp-alert-content">
                      <span className="exp-alert-name">{t('experimentDetails.systemsNormal')}</span>
                      <span className="exp-alert-desc">{t('experimentDetails.sensorsNormal')}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Sensor readings */}
              <div className="exp-sensors-section">
                <div className="exp-sensors-header">
                  <div>
                    <span className="exp-sensors-title">{t('experimentDetails.liveSensors')}</span>
                    <div className="pot-selector">
                      <label htmlFor="live-pot-select">{t('experimentDetails.pot')}</label>
                      <select id="live-pot-select" value={selectedPot ?? ""} onChange={(e) => setSelectedPot(Number(e.target.value))}>
                        {potNumbers.map((number) => <option key={number} value={number}>P{number}</option>)}
                      </select>
                    </div>
                  </div>
                  <span className="exp-sensors-time">{t('experimentDetails.updated', { date: selectedPotMeasurementDateTime })}</span>
                </div>
                <div className="exp-sensors-grid">
                  {[
                    { key: 'air_temperature', icon: 'device_thermostat', label: t('experimentDetails.tempInside'), value: latestShared?.air_temperature, unit: '°C' },
                    { key: 'soil_moisture', icon: 'water_drop', label: t('experimentForm.sensors.soilMoisture'), value: latest?.moisture_percent, unit: '%' },
                    { key: 'air_humidity', icon: 'cloud', label: t('experimentForm.sensors.airHumidity'), value: latestShared?.air_humidity, unit: '%' },
                    { key: 'light', icon: 'light_mode', label: t('experimentForm.sensors.light'), value: latestShared?.light_lux, unit: 'lx' },
                    { key: 'soil_temperature', icon: 'thermostat', label: t('experimentForm.sensors.soilTemperature'), value: latest?.soil_temperature, unit: '°C' },
                    { key: 'pressure', icon: 'speed', label: t('experimentForm.sensors.pressure'), value: latestShared?.pressure_hpa, unit: 'hPa' },
                  ].filter(({ key }) => enabledSensorKeys.has(key)).map(({ key, icon, label, value, unit }) => (
                    <div key={key} className="exp-sensor-card">
                      <span className="material-symbols-outlined exp-sensor-icon">{icon}</span>
                      <span className="exp-sensor-label">{label}</span>
                      <span className="exp-sensor-value">
                        {value ?? '-'}{value != null && <span className="exp-sensor-unit">{unit}</span>}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pump control */}
              <div className="exp-pump-control">
                <div className="exp-pump-header">
                  <span className="exp-pump-label">{t('experimentDetails.pumpControl')} {selectedPot != null ? `— P${selectedPot}` : ""}</span>
                  <span className={`exp-pump-status ${latest?.pump_on ? 'running' : 'stopped'}`}>
                    {t('experimentDetails.status')}: {latest ? (latest.pump_on ? t('experimentDetails.running') : t('experimentDetails.stopped')) : t('experimentDetails.noData')}
                  </span>
                </div>
                <div className="exp-pump-buttons">
                  {irrigationCommands.map(({ command, labelKey }) => (
                    <button
                      key={command}
                      className={`exp-pump-btn ${selectedPumpCommand === command ? 'active' : ''}`}
                      disabled={isSendingPumpCommand || selectedPot == null}
                      onClick={() => sendPumpCommand(command)}
                    >{t(labelKey)}</button>
                  ))}
                </div>
                <p className="exp-pump-delay-note">
                  {t('experimentDetails.pumpDelay')}
                </p>
                <form
                  className="exp-pump-timer"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const duration = Number(pumpDurationSeconds);
                    if (!Number.isInteger(duration) || duration < 1 || duration > 60) {
                      setPumpCommandStatus(t('experimentDetails.errors.duration'));
                      setPumpCommandHasError(true);
                      return;
                    }
                    sendPumpCommand("ON", duration);
                  }}
                >
                  <label htmlFor="pump-duration">{t('experimentDetails.operationTime')}</label>
                  <input
                    id="pump-duration"
                    type="number"
                    min="1"
                    max="60"
                    step="1"
                    value={pumpDurationSeconds}
                    onChange={(event) => setPumpDurationSeconds(event.target.value)}
                  />
                  <button
                    type="submit"
                    className="exp-pump-btn"
                    disabled={isSendingPumpCommand || selectedPot == null}
                  >{t('experimentDetails.runTimed')}</button>
                </form>
                <button
                  type="button"
                  className="exp-pump-btn exp-water-all-btn"
                  disabled={isSendingPumpCommand || potNumbers.length === 0}
                  onClick={handleWaterAllPots}
                >
                  <span className="material-symbols-outlined">format_color_fill</span>
                  {t('experimentDetails.waterAllActive')}
                </button>
                {pumpCommandStatus && (
                  <p className={
                    pumpCommandHasError ? "pump-command-error" : "pump-command-status"
                  }>
                    {pumpCommandStatus}
                  </p>
                )}
              </div>

              <section className="exp-light-calculator">
                <div className="exp-light-calculator-header">
                  <div>
                    <h3>{t('experimentDetails.lightCalculator')}</h3>
                    <p>{t('experimentDetails.lightCalculatorHelp')}</p>
                  </div>
                  <label>
                    {t('experimentDetails.illuminance')}
                    <span><input type="number" min="0" step="0.01" value={calculatorLuxValue} onChange={(event) => setLightCalculatorLux(event.target.value)} /> lx</span>
                  </label>
                </div>
                <div className="exp-light-results">
                  <div><span>{t('experimentDetails.daylight')}</span><strong>{hasCalculatorLux ? (calculatorLux * DAYLIGHT_PPFD_FACTOR).toFixed(2) : "-"}</strong><small>µmol/m²/s (CF: {DAYLIGHT_PPFD_FACTOR})</small></div>
                  <div><span>EKO-LED SOWELO-690-25-70D-CC-3535</span><strong>{hasCalculatorLux ? (calculatorLux * SOWELO_PPFD_FACTOR).toFixed(2) : "-"}</strong><small>µmol/m²/s ({t('experimentDetails.estimatedCf')}: {SOWELO_PPFD_FACTOR.toFixed(4)})</small></div>
                </div>
                <p className="exp-light-method">
                  {t('experimentDetails.lightMethod')}
                </p>
              </section>

            </div>
          )}

          {/* ── CAMERA VIEW ── */}
          {activeTab === 'camera' && (
            <div className="exp-tab-camera">
              <h2 className="exp-tab-section-title">{t('experimentForm.camera')}</h2>
              <div className="pot-selector pot-selector--section">
                <label htmlFor="camera-pot-select">{t('experimentDetails.pot')}</label>
                <select
                  id="camera-pot-select"
                  value={selectedCameraPot ?? ""}
                  disabled={!cameraPotNumbers.length}
                  onChange={(e) => {
                    setCameraFrameAvailable(false);
                    setSelectedCameraPot(Number(e.target.value));
                    setCameraFrameRefreshKey(Date.now());
                  }}
                >
                  {!cameraPotNumbers.length && <option value="">{t('experimentDetails.noCameraAssigned')}</option>}
                  {cameraPotNumbers.map((number) => <option key={number} value={number}>P{number}</option>)}
                </select>
              </div>
              <div className="exp-camera-main">
                <div className="exp-camera-frame-wrap">
                  {selectedCameraPot != null && (
                    <AuthenticatedImage
                      key={`${selectedCameraPot}-${cameraFrameRefreshKey}`}
                      src={`${API_BASE_URL}/experiments/${id}/frames/latest/image/?pot_number=${selectedCameraPot}&refresh=${cameraFrameRefreshKey}`}
                      alt={t('experimentDetails.latestFrameAlt', { pot: selectedCameraPot })}
                      className="exp-camera-stream"
                      onLoad={() => {
                        setCameraFrameAvailable(true);
                      }}
                      onError={() => {
                        setCameraFrameAvailable(false);
                      }}
                      onRequestError={() => setCameraFrameAvailable(false)}
                    />
                  )}
                  <div className={`exp-camera-placeholder ${selectedCameraPot == null || !cameraFrameAvailable ? 'exp-camera-placeholder-visible' : ''}`}>
                    <span className="material-symbols-outlined">photo_camera</span>
                    <span>{t('experimentDetails.noCameraFeed')}</span>
                  </div>
                </div>
                <div className="exp-camera-controls">
                  <button
                    className="capture-frame-btn"
                    onClick={handleSaveCameraFrame}
                    disabled={!cameraFrameAvailable || isSavingFrame}
                  >
                    <span className="material-symbols-outlined">add_photo_alternate</span>
                    {isSavingFrame ? t('experimentDetails.savingFrame') : t('experimentDetails.saveFrame')}
                  </button>
                  <button className="saved-frames-btn" onClick={() => navigate(`/experiment/${id}/frames`)}>
                    <span className="material-symbols-outlined">photo_library</span>
                    {t('experimentDetails.savedFrames')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ── ANALYTICS ── */}
          {activeTab === 'analytics' && (
            <div className="exp-tab-analytics">
              <h2 className="exp-tab-section-title">{t('experimentForm.analytics')}</h2>
              <div className="pot-selector pot-selector--section">
                <label htmlFor="analytics-pot-select">{t('experimentDetails.pot')}</label>
                <select id="analytics-pot-select" value={selectedPot ?? ""} onChange={(e) => setSelectedPot(Number(e.target.value))}>
                  {potNumbers.map((number) => <option key={number} value={number}>P{number}</option>)}
                </select>
              </div>
              <ExperimentChart measurements={stationMeasurements} selectedPot={selectedPot} />
              <PotComparisonChart measurements={stationMeasurements} potNumbers={potNumbers} />
            </div>
          )}

          {/* ── HISTORICAL DATA ── */}
          {activeTab === 'history' && (
            <div className="exp-tab-history">
              <div className="exp-tab-header">
                <div>
                  <h2 className="exp-tab-title">{t('experimentForm.history')}</h2>
                  <div className="pot-selector">
                    <label htmlFor="history-pot-select">{t('experimentDetails.pot')}</label>
                    <select id="history-pot-select" value={selectedPot ?? ""} onChange={(e) => setSelectedPot(Number(e.target.value))}>
                      {potNumbers.map((number) => <option key={number} value={number}>P{number}</option>)}
                    </select>
                  </div>
                </div>
                <div className="export-dropdown">
                  <button className="export-btn" onClick={() => setExportOpen(!exportOpen)}>
                    <span className="material-symbols-outlined">download</span>
                    {t('experimentDetails.export')}
                    <span className="material-symbols-outlined">expand_more</span>
                  </button>
                  {exportOpen && (
                    <div className="export-menu">
                      <button onClick={() => handleExportClick('csv')}>CSV</button>
                      <button onClick={() => handleExportClick('excel')}>Excel</button>
                    </div>
                  )}
                </div>
              </div>

              {selectedMeasurements.length === 0 ? (
                <div className="exp-empty-state">
                  <span className="material-symbols-outlined">table_rows</span>
                  <p>{t('experimentDetails.noMeasurements')}</p>
                </div>
              ) : (
                <div className="exp-history-table-wrap">
                  <table className="exp-history-table">
                    <thead>
                      <tr>
                        <th>{t('experimentDetails.dateTime')}</th>
                        {enabledSensorKeys.has('air_temperature') && <th>{t('experimentDetails.airTemp')} (°C)</th>}
                        {enabledSensorKeys.has('soil_moisture') && <th>{t('experimentForm.sensors.soilMoisture')} (%)</th>}
                        {enabledSensorKeys.has('air_humidity') && <th>{t('experimentForm.sensors.airHumidity')} (%)</th>}
                        {enabledSensorKeys.has('light') && <th>{t('experimentDetails.light')} (lx)</th>}
                        {enabledSensorKeys.has('soil_temperature') && <th>{t('experimentDetails.soilTemp')} (°C)</th>}
                        {enabledSensorKeys.has('pressure') && <th>{t('experimentForm.sensors.pressure')} (hPa)</th>}
                        <th>{t('experimentDetails.pump')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedMeasurements.map((m, i) => (
                        <tr key={i}>
                          <td>{m.created_at ? new Date(m.created_at).toLocaleString(i18n.resolvedLanguage, { hourCycle: "h23" }) : '-'}</td>
                          {enabledSensorKeys.has('air_temperature') && <td>{m.air_temperature ?? '-'}</td>}
                          {enabledSensorKeys.has('soil_moisture') && <td>{m.moisture_percent ?? '-'}</td>}
                          {enabledSensorKeys.has('air_humidity') && <td>{m.air_humidity ?? '-'}</td>}
                          {enabledSensorKeys.has('light') && <td>{m.light_lux ?? '-'}</td>}
                          {enabledSensorKeys.has('soil_temperature') && <td>{m.soil_temperature ?? '-'}</td>}
                          {enabledSensorKeys.has('pressure') && <td>{m.pressure_hpa ?? '-'}</td>}
                          <td>{m.pump_on != null ? (m.pump_on ? 'ON' : 'OFF') : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── NOTES ── */}
          {activeTab === 'notes' && (
            <div className="exp-tab-notes">
              {openNote ? (
                <>
                  <button className="note-back-btn" onClick={closeNote}>
                    <span className="material-symbols-outlined">arrow_back</span>
                    {t('experimentDetails.timeline')}
                  </button>

                  <div className="note-detail-card">
                    <span className="note-date">
                      {new Date(openNote.created_at || openNote.createdAt).toLocaleString(i18n.resolvedLanguage, {
                        year: 'numeric', month: 'short', day: 'numeric',
                        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
                      })}
                      {openNote.updated_at && openNote.updated_at !== openNote.created_at && (
                        <span className="note-edited-tag"> · {t('experimentDetails.edited')}</span>
                      )}
                    </span>

                    {noteEditMode ? (
                      <>
                        <input
                          className="note-input"
                          type="text"
                          placeholder={t('experimentDetails.noteTitle')}
                          value={noteEditDraft.title}
                          onChange={e => setNoteEditDraft(prev => ({ ...prev, title: e.target.value }))}
                        />
                        <textarea
                          className="note-textarea"
                          placeholder={t('experimentDetails.notePlaceholder')}
                          value={noteEditDraft.content}
                          onChange={e => setNoteEditDraft(prev => ({ ...prev, content: e.target.value }))}
                        />
                      </>
                    ) : (
                      <>
                        <h2 className="note-detail-title">{openNote.title}</h2>
                        {openNote.content && <p className="note-detail-content">{openNote.content}</p>}
                      </>
                    )}

                    {(openNote.images?.length > 0) && (
                      <div className="note-image-gallery">
                        {openNote.images.map(img => (
                          <div key={img.id} className="note-gallery-item">
                            <AuthenticatedImage
                              src={img.image_url}
                              alt={t('experimentDetails.noteAttachment')}
                              onImageClick={setLightboxUrl}
                              title={t('experimentDetails.enlarge')}
                            />
                            <button
                              className="note-image-remove"
                              disabled={noteBusy}
                              title={t('experimentDetails.removeImage')}
                              onClick={() => handleDeleteNoteImage(img.id)}
                            >
                              <span className="material-symbols-outlined">close</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {(openNote.attachments?.length > 0) && (
                      <ul className="note-attachment-list">
                        {openNote.attachments.map(attachment => (
                          <li key={attachment.id} className="note-attachment-item">
                            <button
                              className="note-attachment-download"
                              title={t('experimentDetails.downloadFile')}
                              onClick={() => handleDownloadAttachment(attachment)}
                            >
                              <span className="material-symbols-outlined">description</span>
                              <span className="note-attachment-name">{attachment.name}</span>
                              <span className="note-attachment-size">{formatFileSize(attachment.size)}</span>
                              <span className="material-symbols-outlined">download</span>
                            </button>
                            <button
                              className="note-attachment-remove"
                              disabled={noteBusy}
                              title={t('experimentDetails.removeFile')}
                              onClick={() => handleDeleteNoteAttachment(attachment.id)}
                            >
                              <span className="material-symbols-outlined">close</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {noteEditMode && <p className="note-attachment-hint">{attachmentHint}</p>}
                    <div className="note-detail-actions">
                      {noteEditMode ? (
                        <>
                          <label className="note-image-upload">
                            <span className="material-symbols-outlined">add_photo_alternate</span>
                            {t('experimentDetails.addImages')}
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              style={{ display: 'none' }}
                              disabled={noteBusy}
                              onChange={e => { handleAddNoteImages(e.target.files); e.target.value = ''; }}
                            />
                          </label>
                          <label className="note-image-upload" title={attachmentHint}>
                            <span className="material-symbols-outlined">attach_file</span>
                            {t('experimentDetails.addFiles')}
                            <input
                              type="file"
                              accept={NOTE_ATTACHMENT_ACCEPT}
                              multiple
                              style={{ display: 'none' }}
                              disabled={noteBusy}
                              onChange={e => { handleAddNoteAttachments(e.target.files); e.target.value = ''; }}
                            />
                          </label>
                          <div className="note-detail-actions-right">
                            <button className="note-cancel-btn" disabled={noteBusy} onClick={() => setNoteEditMode(false)}>
                              {t('experimentForm.cancel')}
                            </button>
                            <button
                              className="note-save-btn"
                              disabled={noteBusy || !noteEditDraft.title.trim()}
                              onClick={handleSaveNoteEdit}
                            >
                              {t('editExperiment.save')}
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <button
                            className="note-edit-inline-btn"
                            onClick={() => {
                              setNoteEditDraft({ title: openNote.title, content: openNote.content || '' });
                              setNoteEditMode(true);
                            }}
                          >
                            <span className="material-symbols-outlined">edit</span>
                            {t('experimentDetails.editNote')}
                          </button>
                          <button className="note-delete-inline-btn" disabled={noteBusy} onClick={handleDeleteNote}>
                            <span className="material-symbols-outlined">delete</span>
                            {t('experimentDetails.deleteNote')}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {lightboxUrl && (
                    <div className="note-lightbox" onClick={() => setLightboxUrl(null)}>
                      <img src={lightboxUrl} alt={t('experimentDetails.fullSize')} />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="notes-header">
                    <button className="notes-new-btn" onClick={() => setNoteFormOpen(true)}>
                      <span className="material-symbols-outlined">add</span>
                      {t('experimentDetails.newNote')}
                    </button>
                    <button className="notes-new-btn" onClick={() => setBbchFormOpen(true)}>
                      <span className="material-symbols-outlined">psychiatry</span>
                      {t('experimentDetails.recordBbch')}
                    </button>
                  </div>

                  <div className="notes-timeline-header">
                    <span className="notes-timeline-title">{t('experimentDetails.timeline')}</span>
                  </div>

                  <div className="notes-list">
                    {notes.length === 0 ? (
                      <div className="notes-empty">
                        <span className="material-symbols-outlined">edit_note</span>
                        <p>{t('experimentDetails.noNotes')}</p>
                      </div>
                    ) : (
                      notes.map(note => (
                        <div key={note.id} className="note-card" onClick={() => setOpenNote(note)}>
                          <div className="note-card-main">
                            <span className="note-date">
                              {new Date(note.created_at || note.createdAt).toLocaleString(i18n.resolvedLanguage, {
                                year: 'numeric', month: 'short', day: 'numeric',
                                hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
                              })}
                            </span>
                            <h3 className="note-title">{note.title}</h3>
                            {note.content && <p className="note-content">{note.content}</p>}
                            {note.attachments?.length > 0 && (
                              <span className="note-attachments-count">
                                <span className="material-symbols-outlined">attach_file</span>
                                {t('experimentDetails.filesCount', { count: note.attachments.length })}
                              </span>
                            )}
                          </div>
                          {note.images?.length > 0 && (
                            <div className="note-thumb-wrap">
                              <AuthenticatedImage
                                src={note.images[0].image_url}
                                alt={t('experimentDetails.noteAttachment')}
                                className="note-image"
                              />
                              {note.images.length > 1 && (
                                <span className="note-thumb-count">+{note.images.length - 1}</span>
                              )}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <section className="bbch-records-section">
                    <h3>{t('experimentDetails.bbchRecords')}</h3>
                    {bbchRecords.length === 0 ? (
                      <p className="bbch-empty">{t('experimentDetails.noBbchRecords')}</p>
                    ) : (
                      <div className="bbch-records-list">
                        {bbchRecords.map(record => (
                          <article key={record.id} className="bbch-record-card">
                            <div className="bbch-record-meta">
                              <time dateTime={record.observation_date}>
                                {new Date(`${record.observation_date}T00:00:00`).toLocaleDateString(
                                  i18n.resolvedLanguage,
                                  { year: 'numeric', month: 'long', day: 'numeric' },
                                )}
                              </time>
                              <span className="bbch-phase-badge">BBCH {record.phase}</span>
                            </div>
                            {record.remarks && <p>{record.remarks}</p>}
                          </article>
                        ))}
                      </div>
                    )}
                  </section>
                </>
              )}

              {bbchFormOpen && (
                <div className="note-modal-overlay" onClick={closeBbchForm}>
                  <div className="note-modal bbch-modal" onClick={event => event.stopPropagation()}>
                    <h3 className="note-modal-title">{t('experimentDetails.newBbchRecord')}</h3>

                    <label className="bbch-field">
                      <span>{t('experimentDetails.bbchDate')}</span>
                      <input
                        className="note-input"
                        type="date"
                        value={bbchDraft.observation_date}
                        onChange={event => setBbchDraft(previous => ({
                          ...previous,
                          observation_date: event.target.value,
                        }))}
                      />
                    </label>

                    <label className="bbch-field">
                      <span>{t('experimentDetails.bbchPhase')}</span>
                      <input
                        className="note-input"
                        type="text"
                        maxLength={20}
                        placeholder={t('experimentDetails.bbchPhasePlaceholder')}
                        value={bbchDraft.phase}
                        onChange={event => setBbchDraft(previous => ({
                          ...previous,
                          phase: event.target.value,
                        }))}
                      />
                    </label>

                    <label className="bbch-field">
                      <span>{t('experimentDetails.bbchRemarks')}</span>
                      <textarea
                        className="note-textarea bbch-remarks"
                        placeholder={t('experimentDetails.bbchRemarksPlaceholder')}
                        value={bbchDraft.remarks}
                        onChange={event => setBbchDraft(previous => ({
                          ...previous,
                          remarks: event.target.value,
                        }))}
                      />
                    </label>

                    <div className="note-modal-actions">
                      <button className="note-cancel-btn" disabled={bbchBusy} onClick={closeBbchForm}>
                        {t('experimentForm.cancel')}
                      </button>
                      <button
                        className="note-save-btn"
                        disabled={bbchBusy || !bbchDraft.observation_date || !bbchDraft.phase.trim()}
                        onClick={handleSaveBbchRecord}
                      >
                        {t('experimentDetails.saveBbch')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {noteFormOpen && (
                <div className="note-modal-overlay" onClick={() => setNoteFormOpen(false)}>
                  <div className="note-modal" onClick={e => e.stopPropagation()}>
                    <h3 className="note-modal-title">{t('experimentDetails.newObservation')}</h3>
                    <input
                      className="note-input"
                      type="text"
                      placeholder={t('experimentDetails.noteTitle')}
                      value={draftNote.title}
                      onChange={e => setDraftNote(prev => ({ ...prev, title: e.target.value }))}
                    />
                    <textarea
                      className="note-textarea"
                      placeholder={t('experimentDetails.notePlaceholder')}
                      value={draftNote.content}
                      onChange={e => setDraftNote(prev => ({ ...prev, content: e.target.value }))}
                    />
                    <label className="note-image-upload">
                      <span className="material-symbols-outlined">add_photo_alternate</span>
                      {t('experimentDetails.addImages')}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        style={{ display: 'none' }}
                        onChange={e => {
                          const files = Array.from(e.target.files || []);
                          if (files.length) setDraftNote(prev => ({
                            ...prev,
                            images: [...prev.images, ...files.map(file => ({ file, url: URL.createObjectURL(file) }))],
                          }));
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <label className="note-image-upload" title={attachmentHint}>
                      <span className="material-symbols-outlined">attach_file</span>
                      {t('experimentDetails.addFiles')}
                      <input
                        type="file"
                        accept={NOTE_ATTACHMENT_ACCEPT}
                        multiple
                        style={{ display: 'none' }}
                        onChange={e => {
                          const files = Array.from(e.target.files || []);
                          e.target.value = '';
                          const valid = [];
                          files.forEach(file => {
                            const error = getAttachmentError(file);
                            if (error) toast.error(error);
                            else valid.push(file);
                          });
                          if (draftNote.attachments.length + valid.length > NOTE_ATTACHMENTS_MAX_COUNT) {
                            toast.error(t('experimentDetails.errors.tooManyFiles', { max: NOTE_ATTACHMENTS_MAX_COUNT }));
                            return;
                          }
                          if (valid.length) setDraftNote(prev => ({
                            ...prev,
                            attachments: [...prev.attachments, ...valid],
                          }));
                        }}
                      />
                    </label>
                    <p className="note-attachment-hint">{attachmentHint}</p>
                    {draftNote.attachments.length > 0 && (
                      <ul className="note-attachment-list">
                        {draftNote.attachments.map((file, idx) => (
                          <li key={idx} className="note-attachment-item">
                            <span className="note-attachment-download">
                              <span className="material-symbols-outlined">description</span>
                              <span className="note-attachment-name">{file.name}</span>
                              <span className="note-attachment-size">{formatFileSize(file.size)}</span>
                            </span>
                            <button
                              className="note-attachment-remove"
                              title={t('experimentDetails.removeFile')}
                              onClick={() => setDraftNote(prev => ({
                                ...prev,
                                attachments: prev.attachments.filter((_, i) => i !== idx),
                              }))}
                            >
                              <span className="material-symbols-outlined">close</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {draftNote.images.length > 0 && (
                      <div className="note-image-gallery">
                        {draftNote.images.map((img, idx) => (
                          <div key={idx} className="note-gallery-item">
                            <img src={img.url} alt={t('experimentDetails.preview')} />
                            <button
                              className="note-image-remove"
                              title={t('experimentDetails.removeImage')}
                              onClick={() => setDraftNote(prev => ({
                                ...prev,
                                images: prev.images.filter((_, i) => i !== idx),
                              }))}
                            >
                              <span className="material-symbols-outlined">close</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="note-modal-actions">
                      <button className="note-cancel-btn" onClick={() => {
                        setNoteFormOpen(false);
                        setDraftNote({ title: '', content: '', images: [], attachments: [] });
                      }}>{t('experimentForm.cancel')}</button>
                      <button
                        className="note-save-btn"
                        disabled={noteBusy || !draftNote.title.trim()}
                        onClick={async () => {
                          setNoteBusy(true);
                          let savedNote = null;
                          try {
                            const preparedImages = await Promise.all(
                              draftNote.images.map(img => compressNoteImage(img.file)),
                            );
                            const formData = new FormData();
                            formData.append('title', draftNote.title);
                            formData.append('content', draftNote.content);
                            preparedImages.forEach(image => formData.append('images', image));

                            const res = await fetch(`${API_BASE_URL}/experiments/${id}/notes/`, {
                              method: 'POST',
                              headers: getAuthTokenHeader(),
                              body: formData,
                            });
                            if (res.ok) {
                              savedNote = await res.json();
                              if (draftNote.attachments.length > 0) {
                                const updatedNote = await uploadNoteAttachments(savedNote.id, draftNote.attachments);
                                if (updatedNote) savedNote = updatedNote;
                              }
                              setNotes(prev => [savedNote, ...prev]);
                              setNoteFormOpen(false);
                              setDraftNote({ title: '', content: '', images: [], attachments: [] });
                            } else {
                              if (res.status === 413) {
                                throw new NoteImageUploadError();
                              }
                              const errBody = await res.json().catch(() => ({}));
                        
                              if (res.status === 400 && errBody.images) {
                                const errorCode = Array.isArray(errBody.images) ? errBody.images[0] : errBody.images;
                          
                                const translatedMessage = t(`experimentDetails.errors.${errorCode}`, {
                                  defaultValue: t('experimentDetails.errors.saveNote', { status: res.status })
                                });
                          
                                toast.error(translatedMessage);
                              } else {
                                console.error('Note save error:', res.status, errBody);
                                toast.error(t('experimentDetails.errors.saveNote', { status: res.status }));
                              }
                            }
                          } catch (error) {
                            if (savedNote) {
                              setNotes(prev => [savedNote, ...prev]);
                              setNoteFormOpen(false);
                              setDraftNote({ title: '', content: '', images: [], attachments: [] });
                            }
                            if (savedNote) refreshNote(savedNote.id);
                            if (error instanceof NoteImageUploadError) {
                              toast.error(t('experimentDetails.errors.imagesTooLarge'));
                            } else if (error instanceof NoteAttachmentUploadError) {
                              toast.error(error.message);
                            } else {
                              toast.error(t('experimentForm.errors.connection'));
                            }
                          }
                          setNoteBusy(false);
                        }}
                      >{t('experimentDetails.saveNote')}</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      </div>

      {/* Export modal */}
      {exportModalOpen && (
        <div className="export-modal-overlay" onClick={() => setExportModalOpen(false)}>
          <div className="export-modal" onClick={e => e.stopPropagation()}>
            <h3>{t('experimentDetails.selectSensors')}</h3>
            <div className="export-checkboxes">
              {Object.entries(columnLabels).map(([key, label]) => (
                <label key={key} className="export-checkbox-label">
                  <input
                    type="checkbox"
                    checked={selectedColumns[key]}
                    onChange={() => setSelectedColumns(prev => ({ ...prev, [key]: !prev[key] }))}
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="export-modal-buttons">
              <button className="export-cancel-btn" onClick={() => setExportModalOpen(false)}>{t('experimentForm.cancel')}</button>
              <button className="export-download-btn" onClick={handleDownload}>{t('experimentDetails.download')} {exportFormat.toUpperCase()}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Experiment_details;
