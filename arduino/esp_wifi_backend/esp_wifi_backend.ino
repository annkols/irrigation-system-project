#include <ESP8266WiFi.h>
#include <ESP8266HTTPClient.h>
#include <WiFiClientSecureBearSSL.h>
#include "arduino_secrets.h"
#include "device_config.h"
#include <ArduinoJson.h>
#include <time.h>

unsigned long lastCommandCheckAt = 0, lastConfigCheckAt = 0;
const unsigned long commandCheckIntervalMs = 5000, configCheckIntervalMs = 30000;
int assignedExperimentId = 0, assignedStationNumber = 0;
int assignedPotNumbers[POT_CHANNEL_COUNT] = {};
int lastForwardedCommandIds[POT_CHANNEL_COUNT] = {};
String lastForwardedConfig = "";
bool assignmentReady = false;

const size_t MAX_PAYLOAD = 512;
char serialBuf[MAX_PAYLOAD + 1];
size_t serialLen = 0;
bool droppingLongLine = false;

bool clockReady = false;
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


void setup() {
  // Mega może wysłać kilka rekordów jeden po drugim. W czasie wykonywania HTTPS
  // POST ESP nie czyta UART, dlatego powiększony bufor chroni kolejne rekordy.
  Serial.setRxBufferSize(1024);
  Serial.begin(9600);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Laczenie z WiFi");
  while (WiFi.status() != WL_CONNECTED) { delay(500); Serial.print("."); }
  Serial.println(); Serial.print("IP ESP: "); Serial.println(WiFi.localIP());
  clockReady = syncClock();
  if (!clockReady) {
    Serial.println("Blad: nie udalo sie ustawic czasu; HTTPS wylaczone");
  }
}

void loop() {
  readSerialPayload();

  if (lastConfigCheckAt == 0 ||
      millis() - lastConfigCheckAt >= configCheckIntervalMs) {
    lastConfigCheckAt = millis();
    fetchSensorConfigs();
  }

  if (lastCommandCheckAt == 0 ||
      millis() - lastCommandCheckAt >= commandCheckIntervalMs) {
    lastCommandCheckAt = millis();
    fetchPumpCommands();
  }
}

bool syncClock() {
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");

  time_t now = time(nullptr);
  const time_t minValidTime = 1700000000;

  unsigned long startedAt = millis();
  while (now < minValidTime && millis() - startedAt < 15000) {
    delay(250);
    now = time(nullptr);
  }

  return now >= minValidTime;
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
        if (payload.startsWith("{")) {
          sendToBackend(payload);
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
  if (WiFi.status() == WL_CONNECTED) return true;
  WiFi.reconnect();
  Serial.println("Brak WiFi");
  return false;
}

void sendToBackend(String payload) {
  if (!clockReady || !ensureWifi()) return;
  BearSSL::WiFiClientSecure client;
  client.setTrustAnchors(&backendTrustAnchor);
  HTTPClient http; 
  http.begin(client, MEASUREMENTS_API_URL); 
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Pump-Device-Key", PUMP_DEVICE_API_KEY);
  int status = http.POST(payload);
  Serial.print("POST pomiaru: "); Serial.println(status);
  if (status < 200 || status >= 300) {
    Serial.print("Odpowiedz backendu: "); Serial.println(http.getString());
  }
  http.end();
}

void fetchSensorConfigs() {
  if (!clockReady || !ensureWifi()) return;
  int experiment = 0, station = 0;
  int pots[POT_CHANNEL_COUNT] = {};
  String frequencyResponse = "";

  BearSSL::WiFiClientSecure client;
  client.setTrustAnchors(&backendTrustAnchor);

  HTTPClient http;
  String url;
  url.reserve(256);

  for (byte channel = 0; channel < POT_CHANNEL_COUNT; channel++) {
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
      http.end();
      continue;
    }

    http.addHeader("X-Pump-Device-Key", PUMP_DEVICE_API_KEY);
    int status = http.GET();
    if (status == 200) {
      String response = http.getString();
      JsonDocument doc;
      DeserializationError error = deserializeJson(doc, response);

      if (error) {
        Serial.print(F("Błąd parsowania konfiguracji JSON: "));
        Serial.println(error.c_str());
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

          if (frequencyResponse.length() == 0) {
            frequencyResponse = response;
          }
        }
      }
    }
    http.end();
  }

  if (experiment == 0 || station == 0) { clearAssignment(); return; }
  assignedExperimentId = experiment; assignedStationNumber = station;
  assignmentReady = false;
  for (byte i = 0; i < POT_CHANNEL_COUNT; i++) {
    if (assignedPotNumbers[i] != pots[i]) lastForwardedCommandIds[i] = 0;
    assignedPotNumbers[i] = pots[i];
    assignmentReady = assignmentReady || pots[i] > 0;
  }

  if (frequencyResponse.length() == 0) {
    clearAssignment();
    return;
  }

  JsonDocument configDoc;
  DeserializationError configError = deserializeJson(configDoc, frequencyResponse);

  if (configError) {
    Serial.print(F("Błąd parsowania zapisanej konfiguracji: "));
    Serial.println(configError.c_str());
    clearAssignment();
    return;
  }

  String config = buildConfig(configDoc);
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


void fetchPumpCommands() {
  if (!assignmentReady || !clockReady || !ensureWifi()) return;

  BearSSL::WiFiClientSecure client;
  client.setTrustAnchors(&backendTrustAnchor);

  HTTPClient http;
  String url;
  url.reserve(256);

  for (byte channel = 0; channel < POT_CHANNEL_COUNT; channel++) {
    if (assignedPotNumbers[channel] < 1) continue;
    
    url = String(PUMP_COMMAND_API_URL);
    url += "?station_number=";
    url += assignedStationNumber;
    url += "&pot_number=";
    url += assignedPotNumbers[channel];

    if (!http.begin(client, url)) {
      http.end();
      continue;
    }

    http.addHeader("X-Pump-Device-Key",PUMP_DEVICE_API_KEY);
    if (http.GET() == 200) {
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

        if (id > 0 && id != lastForwardedCommandIds[channel]
            && command.length() > 0) {
          String forwarded = commandForPot(command, assignedPotNumbers[channel]);

          if (forwarded.length() > 0) {
            Serial.println(forwarded);
            lastForwardedCommandIds[channel] = id;
          }
        }
      }
    }
    http.end();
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
