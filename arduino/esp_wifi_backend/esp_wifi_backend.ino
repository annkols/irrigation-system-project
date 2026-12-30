#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecureBearSSL.h>
#include "arduino_secrets.h"
#include "device_config.h"
#include <ArduinoJson.h>
#include <time.h>
#include <sys/time.h>

unsigned long lastCommandCheckAt = 0, lastConfigCheckAt = 0;
const unsigned long commandCheckIntervalMs = 500, configCheckIntervalMs = 30000;
const unsigned long MAX_START_AGE_MS = 5000;
const unsigned long MAX_CONTROL_RESPONSE_MS = 4000;
const unsigned long MAX_ACTIVE_FEEDBACK_MS = 11000;
int activePumpPot = 0;
unsigned long activePumpSince = 0;
byte nextCommandChannel = 0;
bool checkActiveFirst = true;
int assignedExperimentId = 0, assignedStationNumber = 0;
int assignedPotNumbers[POT_CHANNEL_COUNT] = {};
int lastForwardedCommandIds[POT_CHANNEL_COUNT] = {};
String lastForwardedConfig = "";
bool assignmentReady = false;

const size_t MAX_PAYLOAD = 512;
char serialBuf[MAX_PAYLOAD + 1];
size_t serialLen = 0;
bool droppingLongLine = false;

// Dwa komplety pomiarow. Staly bufor nie fragmentuje pamieci potrzebnej do TLS.
const byte MEASUREMENT_QUEUE_SIZE = 2 * POT_CHANNEL_COUNT;
char pendingMeasurements[MEASUREMENT_QUEUE_SIZE][MAX_PAYLOAD + 1];
byte pendingHead = 0, pendingCount = 0;
const unsigned long MEASUREMENT_RETRY_MS = 5000;
unsigned long lastMeasurementFailureAt = 0;
bool measurementRetry = false;

bool clockReady = false;
bool wifiConnected = false;
WiFiEventHandler wifiDisconnectHandler;
wl_status_t lastWifiStatus = WL_IDLE_STATUS;
unsigned long wifiStatusSince = 0;
const unsigned long WIFI_FAILURE_RETRY_MS = 30000;
const unsigned long WIFI_CONNECT_TIMEOUT_MS = 90000;
unsigned long lastWifiLogAt = 0, lastClockAttemptAt = 0;
const unsigned long WIFI_LOG_INTERVAL_MS = 10000, CLOCK_RETRY_MS = 30000;
// Granice waznosci certyfikatu GTS Root R4. Zegar ESP pracuje w UTC.
const time_t MIN_VALID_TIME = 1700000000;
const time_t MAX_VALID_TIME = 2097705600; // 22.06.2036 00:00 UTC
bool clockRequested = false;
const unsigned long CONFIG_RETRY_MS = 5000;
bool configRetry = false;
bool configInProgress = false;
static const char BACKEND_CA_CERT[] PROGMEM = R"EOF(
-----BEGIN CERTIFICATE-----
MIICCTCCAY6gAwIBAgINAgPlwGjvYxqccpBQUjAKBggqhkjOPQQDAzBHMQswCQYD
VQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2VzIExMQzEUMBIG
A1UEAxMLR1RTIFJvb3QgUjQwHhcNMTYwNjIyMDAwMDAwWhcNMzYwNjIyMDAwMDAw
WjBHMQswCQYDVQQGEwJVUzEiMCAGA1UEChMZR29vZ2xlIFRydXN0IFNlcnZpY2Vz
IExMQzEUMBIGA1UEAxMLR1RTIFJvb3QgUjQwdjAQBgcqhkjOPQIBBgUrgQQAIgNi
AATzdHOnaItgrkO4NcWBMHtLSZ37wWHO5t5GvWvVYRg1rkDdc/eJkTBa6zzuhXyi
QHY7qca4R9gq55KRanPpsXI5nymfopjTX15YhmUPoYRlBtHci8nHc8iMai/lxKvR
HYqjQjBAMA4GA1UdDwEB/wQEAwIBhjAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQW
BBSATNbrdP9JNqPV2Py1PsVq8JQdjDAKBggqhkjOPQQDAwNpADBmAjEA6ED/g94D
9J+uHXqnLrmvT/aDHQ4thQEd0dlq7A/Cr8deVl5c1RxYIigL9zC2L7F8AjEA8GE8
p/SgguMh1YQdc4acLa/KNJvxn7kjNuK8YAOdgLOaVsjh4rsUecrNIdSUtUlD
-----END CERTIFICATE-----
)EOF";

static BearSSL::X509List backendTrustAnchor(BACKEND_CA_CERT);
// Wszystkie trzy endpointy korzystaja z tego samego serwera HTTPS.
static BearSSL::Session backendSession;
static BearSSL::WiFiClientSecure client;
static HTTPClient http;

void setup() {
  // Mega może wysłać kilka rekordów jeden po drugim. W czasie wykonywania HTTPS
  // POST ESP nie czyta UART, dlatego powiększony bufor chroni kolejne rekordy.
  Serial.setRxBufferSize(1024);
  Serial.begin(9600);
  client.setTrustAnchors(&backendTrustAnchor);
  client.setSession(&backendSession);
  http.setReuse(true);
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  wifiDisconnectHandler = WiFi.onStationModeDisconnected([](const WiFiEventStationModeDisconnected& event) {
    Serial.print("WiFi - przyczyna rozlaczenia ");
    Serial.println(static_cast<int>(event.reason));
  });
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  wifiStatusSince = lastWifiLogAt = millis();
  Serial.println("Laczenie z WiFi");
}

void loop() {
  // Odbieraj rekordy z Mega rowniez podczas utraty WiFi i synchronizacji NTP.
  readSerialPayload();
  if (!connectionReady()) {
    delay(50);
    return;
  }
  if (activePumpPot && millis() - activePumpSince >= MAX_ACTIVE_FEEDBACK_MS) activePumpPot = 0;
  if (assignmentReady && (lastCommandCheckAt == 0 ||
      millis() - lastCommandCheckAt >= commandCheckIntervalMs)) {
    lastCommandCheckAt = millis();
    fetchPumpCommands();
    readSerialPayload();
  }
  // Nie rozpoczynaj kolejnego zadania sieciowego po przekazaniu START do Mega.
  if (activePumpPot || (assignmentReady && lastCommandCheckAt == 0)) return;
  const unsigned long configInterval = configRetry ? CONFIG_RETRY_MS : configCheckIntervalMs;
  if (configInProgress || lastConfigCheckAt == 0 || millis() - lastConfigCheckAt >= configInterval) {
    fetchSensorConfigs();
  } else {
    flushPendingMeasurement();
  }
  delay(1);
}

bool connectionReady() {
  const unsigned long now = millis();
  const wl_status_t wifiStatus = WiFi.status();
  if (wifiStatus != lastWifiStatus) {
    lastWifiStatus = wifiStatus;
    wifiStatusSince = now;
  }
  if (wifiStatus != WL_CONNECTED) {
    if (wifiConnected) {
      Serial.println("Brak WiFi");
      wifiConnected = false;
      client.stop();
      configInProgress = false;
    }
    if (now - lastWifiLogAt >= WIFI_LOG_INTERVAL_MS) {
      lastWifiLogAt = now;
      Serial.print("Oczekiwanie na WiFi - status ");
      Serial.println(wifiStatus);
    }
    // Status 7 moze oznaczac trwajace laczenie. Daj mu wiecej czasu niz
    // jednoznacznemu bledowi. Zmiana statusu rozpoczyna odliczanie od nowa.
    const unsigned long retryAfter = wifiStatus == WL_DISCONNECTED
      ? WIFI_CONNECT_TIMEOUT_MS : WIFI_FAILURE_RETRY_MS;
    if (now - wifiStatusSince >= retryAfter) {
      Serial.println("Ponawiam WiFi po utrzymujacym sie braku polaczenia");
      WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
      wifiStatusSince = now;
    }
    return false;
  }
  if (!wifiConnected) {
    wifiConnected = true;
    clockRequested = false;
    lastConfigCheckAt = 0;
    lastCommandCheckAt = 0;
    Serial.print("IP ESP: "); Serial.println(WiFi.localIP());
  }
  const time_t utc = time(nullptr);
  if (utc >= MIN_VALID_TIME && utc < MAX_VALID_TIME) {
    if (!clockReady) {
      char stamp[24];
      struct tm utcTime;
      gmtime_r(&utc, &utcTime);
      strftime(stamp, sizeof(stamp), "%Y-%m-%d %H:%M:%S", &utcTime);
      Serial.print("Zegar UTC: "); Serial.println(stamp);
      Serial.println("Zegar ustawiony - rozpoczynam HTTPS");
      lastConfigCheckAt = 0;
      lastCommandCheckAt = 0;
    }
    clockReady = true;
    return true;
  }
  clockReady = false;
  if (!clockRequested || now - lastClockAttemptAt >= CLOCK_RETRY_MS) {
    clockRequested = true;
    lastClockAttemptAt = now;
    Serial.println("Czekam na czas NTP - ponowie za 30 s");
    configTime(0, 0, "pool.ntp.org", "time.nist.gov", "time.google.com");
  }
  return false;
}

void readSerialPayload() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\n') {
      if (!droppingLongLine) {
        if (serialLen > 0 && serialBuf[serialLen - 1] == '\r') {
          serialLen--;
        }
        serialBuf[serialLen] = '\0';
        String payload(serialBuf);
        payload.trim();
        if (payload == "CONFIG_REQUEST") {
          activePumpPot = 0;
          lastConfigCheckAt = 0;
          lastCommandCheckAt = 0;
        } else if (payload.startsWith("PUMP_ACTIVE:")) {
          activePumpPot = payload.substring(12).toInt();
          activePumpSince = millis();
          checkActiveFirst = true;
          lastCommandCheckAt = 0;
        } else if (payload == "PUMP_IDLE") {
          activePumpPot = 0;
          lastCommandCheckAt = 0;
        } else if (payload.startsWith("{")) {
          if (pendingCount < MEASUREMENT_QUEUE_SIZE) {
            const byte tail = (pendingHead + pendingCount) % MEASUREMENT_QUEUE_SIZE;
            payload.toCharArray(pendingMeasurements[tail], MAX_PAYLOAD + 1);
            pendingCount++;
          } else {
            Serial.println("Pelna kolejka pomiarow - odrzucam nowy rekord");
          }
        }
      }
      serialLen = 0;
      droppingLongLine = false;
      continue;
    }
    if (droppingLongLine) {
      continue;
    }
    if (serialLen < MAX_PAYLOAD) {
      serialBuf[serialLen++] = c;
    } else {
      Serial.println("BLAD: rekord Serial przekracza 512 bajtow — odrzucam linie");
      serialLen = 0;
      droppingLongLine = true;
    }
  }
}


bool ensureWifi() {
  return WiFi.status() == WL_CONNECTED;
}

void flushPendingMeasurement() {
  if (!pendingCount || !clockReady || !ensureWifi()) return;
  if (measurementRetry && millis() - lastMeasurementFailureAt < MEASUREMENT_RETRY_MS) return;

  const int status = sendToBackend(pendingMeasurements[pendingHead]);
  // Bledny rekord nie powinien blokowac kolejnych pomiarow w kolejce.
  const bool invalidRecord = status == 400 || status == 413 || status == 422;
  if ((status >= 200 && status < 300) || invalidRecord) {
    if (invalidRecord) Serial.println("Odrzucam nieprawidlowy pomiar");
    pendingHead = (pendingHead + 1) % MEASUREMENT_QUEUE_SIZE;
    pendingCount--;
    measurementRetry = false;
  } else {
    lastMeasurementFailureAt = millis();
    measurementRetry = true;
    Serial.println("Pomiar w kolejce - ponowie za 5 s");
  }
}

void logHttpsError(BearSSL::WiFiClientSecure& client, int status) {
  if (status >= 0) return;

  char detail[160];
  const int tlsError = client.getLastSSLError(detail, sizeof(detail));
  Serial.print("HTTPS ");
  Serial.print(status);
  Serial.print(" - ");
  Serial.print(HTTPClient::errorToString(status));
  Serial.print(" - wolna pamiec ");
  Serial.println(ESP.getFreeHeap());
  if (tlsError != 0) {
    Serial.print("TLS ");
    Serial.print(tlsError);
    Serial.print(" - ");
    Serial.println(detail);
  } else {
    Serial.println("TLS - brak zapisanego bledu BearSSL");
  }
}

int sendToBackend(const char* payload) {
  if (!http.begin(client, MEASUREMENTS_API_URL)) {
    Serial.println("Nie udalo sie rozpoczac wysylki pomiaru");
    return HTTPC_ERROR_CONNECTION_FAILED;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Pump-Device-Key", PUMP_DEVICE_API_KEY);
  int status = http.POST(reinterpret_cast<const uint8_t*>(payload), strlen(payload));
  Serial.print("POST pomiaru: "); Serial.println(status);
  if (status < 0) {
    logHttpsError(client, status);
  } else if (status < 200 || status >= 300) {
    Serial.print("Odpowiedz backendu: "); Serial.println(http.getString());
  }
  http.end();
  return status;
}

void fetchSensorConfigs() {
  if (!clockReady || !ensureWifi()) return;
  // Jeden kanal na obieg petli. Publikuj dopiero spojny komplet przypisan.
  static byte channel;
  static int experiment, station;
  static int pots[POT_CHANNEL_COUNT];
  static JsonDocument configDoc;
  static bool incomplete;
  if (!configInProgress) {
    channel = 0;
    experiment = station = 0;
    memset(pots, 0, sizeof(pots));
    configDoc.clear();
    incomplete = false;
    configInProgress = true;
    lastConfigCheckAt = millis();
    configRetry = true;
  }
  String url;
  url.reserve(256);

  for (; channel < POT_CHANNEL_COUNT; channel++) {
    String moistureId = String(SOIL_MOISTURE_IDS[channel]);
    String temperatureId = String(SOIL_TEMPERATURE_IDS[channel]);
    String pumpId = String(PUMP_IDS[channel]);
    moistureId.trim(); temperatureId.trim(); pumpId.trim();
    if (moistureId.length() == 0 && temperatureId.length() == 0 && pumpId.length() == 0) continue;

    url = String(ACTIVE_SENSOR_CONFIG_API_URL);
    url += "?sensor_set_id=";
    url += SENSOR_SET_ID;

    if (moistureId.length() > 0) {
      url += "&soil_moisture_id=";
      url += urlEncode(moistureId.c_str());
    }
    if (temperatureId.length() > 0) {
      url += "&soil_temperature_id=";
      url += urlEncode(temperatureId.c_str());
    }
    if (pumpId.length() > 0) {
      url += "&pump_id=";
      url += urlEncode(pumpId.c_str());
    }

    if (!http.begin(client, url)) {
      Serial.println("Nie udalo sie rozpoczac pobierania konfiguracji");
      incomplete = true;
      continue;
    }

    http.addHeader("X-Pump-Device-Key", PUMP_DEVICE_API_KEY);
    int status = http.GET();
    logHttpsError(client, status);
    if (status == 200) {
      String response = http.getString();
      JsonDocument doc;
      DeserializationError error = deserializeJson(doc, response);

      if (error) {
        Serial.print(F("Błąd parsowania konfiguracji JSON: "));
        Serial.println(error.c_str());
        incomplete = true;
      } else {
        int currentExperiment = doc["experiment_id"] | 0;
        int currentStation = doc["sensor_set_id"] | 0;
        int currentPot = doc["pot_number"] | 0;

        if (currentExperiment > 0 && currentStation > 0 && currentPot > 0
            && (experiment == 0 ||
                (experiment == currentExperiment && station == currentStation))) {
          experiment = currentExperiment;
          station = currentStation;
          pots[channel] = currentPot;

          if (configDoc.isNull()) configDoc = std::move(doc);
        } else {
          Serial.println("Niezgodna konfiguracja doniczek");
          http.end();
          configInProgress = false;
          configDoc.clear();
          return;
        }
      }
    } else {
      Serial.print("Konfiguracja kanalu "); Serial.print(channel + 1);
      Serial.print(" HTTP: "); Serial.println(status);
      if (status == 401 || status == 403) {
        http.end();
        configInProgress = false;
        configDoc.clear();
        clearAssignment();
        return;
      }
      if (status != 404) incomplete = true;
    }
    http.end();
    if (++channel < POT_CHANNEL_COUNT) return;
  }

  configInProgress = false;
  // Przy chwilowym bledzie zachowaj poprzednie przypisania. Przy pierwszym
  // uruchomieniu obsluz zweryfikowane kanaly, reszta czeka na ponowienie.
  configRetry = incomplete;
  if (incomplete && (assignmentReady || experiment == 0)) {
    configDoc.clear();
    return;
  }
  if (experiment == 0 || station == 0) { clearAssignment(); return; }
  assignedExperimentId = experiment; assignedStationNumber = station;
  assignmentReady = false;
  for (byte i = 0; i < POT_CHANNEL_COUNT; i++) {
    if (assignedPotNumbers[i] != pots[i]) {
      lastForwardedCommandIds[i] = 0;
      lastCommandCheckAt = 0;
    }
    assignedPotNumbers[i] = pots[i];
    assignmentReady = assignmentReady || pots[i] > 0;
  }

  String config = buildConfig(configDoc);
  configDoc.clear();
  // Wysylaj konfiguracje przy kazdym odswiezeniu. Mega moze zostac zresetowana
  // lub przeprogramowana niezaleznie od ESP i wtedy musi odzyskac przypisania.
  Serial.println(config);
  lastForwardedConfig = config;
}

String buildConfig(JsonDocument& doc) {
  JsonObject frequencies = doc["sensor_frequencies"].as<JsonObject>();

  String value = "CONFIG:experiment_id=" + String(assignedExperimentId)
    + ";station_number=" + String(assignedStationNumber);
  for (byte i = 0; i < POT_CHANNEL_COUNT; i++) {
    value += ";pot" + String(i + 1) + "=" + String(assignedPotNumbers[i]);
  }
  value += ";soil_moisture=" + String(frequencies["soil_moisture"] | 0);
  value += ";light=" + String(frequencies["light"] | 0);
  value += ";soil_temperature=" + String(frequencies["soil_temperature"] | 0);
  value += ";air_temperature=" + String(frequencies["air_temperature"] | 0);
  value += ";air_humidity=" + String(frequencies["air_humidity"] | 0);
  value += ";pressure=" + String(frequencies["pressure"] | 0);
  return value;
}


// Django zwraca ISO 8601 z przesunieciem strefy, np. +01:00 lub Z.
// Zegar ESP pracuje w UTC. Nie uruchamiaj pompy z dawnego polecenia ON.
bool startAgeMs(const char* timestamp, double& ageMs) {
  struct tm issued = {};
  const char* zone = strptime(timestamp, "%Y-%m-%dT%H:%M:%S", &issued);
  if (!zone) return false;
  double fraction = 0;
  if (*zone == '.') {
    ++zone;
    double place = 0.1;
    while (*zone >= '0' && *zone <= '9') {
      fraction += (*zone++ - '0') * place;
      place *= 0.1;
    }
  }
  int offset = 0;
  if (*zone == '+' || *zone == '-') {
    int hours, minutes;
    if (sscanf(zone + 1, "%2d:%2d", &hours, &minutes) != 2) return false;
    offset = (hours * 3600 + minutes * 60) * (*zone == '-' ? -1 : 1);
  } else if (*zone != 'Z') {
    return false;
  }
  const time_t issuedAt = mktime(&issued);
  if (issuedAt == (time_t)-1) return false;
  timeval now;
  gettimeofday(&now, nullptr);
  ageMs = (difftime(now.tv_sec, issuedAt - offset) - fraction) * 1000.0 + now.tv_usec / 1000.0;
  return true;
}

void fetchPumpCommands() {
  if (!assignmentReady || !clockReady || !ensureWifi()) return;

  String url;
  url.reserve(256);

  const bool priority = activePumpPot && checkActiveFirst;
  checkActiveFirst = true;
  for (byte offset = 0; offset < POT_CHANNEL_COUNT; offset++) {
    const byte channel = (nextCommandChannel + offset) % POT_CHANNEL_COUNT;
    if (assignedPotNumbers[channel] < 1) continue;
    if (priority && assignedPotNumbers[channel] != activePumpPot) continue;
    if (!priority) nextCommandChannel = (channel + 1) % POT_CHANNEL_COUNT;
    
    url = String(PUMP_COMMAND_API_URL);
    url += "?station_number=";
    url += assignedStationNumber;
    url += "&pot_number=";
    url += assignedPotNumbers[channel];

    if (!http.begin(client, url)) {
      http.end();
      return;
    }

    http.setTimeout(MAX_CONTROL_RESPONSE_MS);
    http.addHeader("X-Pump-Device-Key",PUMP_DEVICE_API_KEY);
    const unsigned long startedAt = millis();
    const int status = http.GET();
    logHttpsError(client, status);
    if (status == 200) {
      String response = http.getString();
      JsonDocument doc;
      DeserializationError error = deserializeJson(doc, response);

      if (error) {
        Serial.print(F("Błąd parsowania polecenia JSON: "));
        Serial.println(error.c_str());
      } else {
        int id = doc["id"] | 0;
        const char* commandValue = doc["arduino_command"] | "";
        String command = commandValue;

        if (id > 0 && doc["station_number"].as<int>() == assignedStationNumber
            && doc["pot_number"].as<int>() == assignedPotNumbers[channel]) {
          String forwarded = commandForPot(command, assignedPotNumbers[channel]);

          if (forwarded.length() > 0) {
            const unsigned long responseMs = millis() - startedAt;
            const bool freshResponse = responseMs < MAX_CONTROL_RESPONSE_MS;
            if (id != lastForwardedCommandIds[channel]) {
              // OFF zawsze ma pierwszenstwo. Opoznione ON nie moze uruchomic pompy.
              if (command.startsWith("PUMP_ON")) {
                double ageMs = 0;
                const bool validTime = startAgeMs(doc["created_at"] | "", ageMs);
                Serial.print("START P"); Serial.print(assignedPotNumbers[channel]);
                Serial.print(" - odpowiedz ms "); Serial.print(responseMs);
                Serial.print(" - wiek ms ");
                if (validTime) Serial.println(ageMs, 0);
                else Serial.println("nieprawidlowy czas");
                if (!freshResponse || !validTime || ageMs < -1000 || ageMs >= MAX_START_AGE_MS) {
                  Serial.println("Pominieto stare lub nieprawidlowe polecenie ON");
                  forwarded = "PUMP_OFF:" + String(assignedPotNumbers[channel]);
                } else {
                  lastCommandCheckAt = 0;
                }
              }
              Serial.println(forwarded);
              lastForwardedCommandIds[channel] = id;
            }
            if (freshResponse) {
              Serial.print("PUMP_OK:"); Serial.println(assignedPotNumbers[channel]);
            }
          }
        }
      }
    } else if (status == 404 && http.getString().indexOf("Brak komend sterowania pompa.") >= 0
        && millis() - startedAt < MAX_CONTROL_RESPONSE_MS) {
      // Aktywna doniczka bez polecenia recznego moze pracowac w trybie AUTO.
      Serial.print("PUMP_OK:"); Serial.println(assignedPotNumbers[channel]);
    } else {
      Serial.print("Blad sterowania P"); Serial.print(assignedPotNumbers[channel]);
      Serial.print(" HTTP: "); Serial.println(status);
    }
    http.end();
    // Dodatkowy kanal tylko po szybkiej odpowiedzi dla podlewanej doniczki.
    if (priority && millis() - startedAt < 1000) checkActiveFirst = false;
    return;
  }
}

String commandForPot(String command, int pot) {
  if (command == "PUMP_ON" || command == "PUMP_OFF" || command == "PUMP_AUTO")
    return command + ":" + String(pot);
  if (command.startsWith("PUMP_ON:"))
    return "PUMP_ON:" + String(pot) + ":" + command.substring(8);
  return "";
}

void clearAssignment() {
  if (assignmentReady || lastForwardedConfig.length() > 0) Serial.println("UNASSIGNED");
  assignmentReady = false; assignedExperimentId = 0; assignedStationNumber = 0; lastForwardedConfig = "";
  for (byte i = 0; i < POT_CHANNEL_COUNT; i++) { assignedPotNumbers[i] = 0; lastForwardedCommandIds[i] = 0; }
}

String urlEncode(const char* value) {
  const char* hex = "0123456789ABCDEF"; String encoded = "";
  while (*value) {
    uint8_t c = static_cast<uint8_t>(*value++);
    if (isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') encoded += static_cast<char>(c);
    else { encoded += '%'; encoded += hex[c >> 4]; encoded += hex[c & 15]; }
  }
  return encoded;
}
