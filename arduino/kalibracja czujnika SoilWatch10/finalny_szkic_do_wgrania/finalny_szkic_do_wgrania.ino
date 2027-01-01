/*
  Opracowano dwie kalibracje czujnika SoilWatch 10:
    1. Gleba mineralna ze Złotnik  – soilWatchVwcZlotniki()
    2. Podłoże torfowe Kronen     – soilWatchVwcKronen()

  Obie kalibracje opisano w komentarzu przed funkcją readMoisture().
  W tej wersji dla wejść A0, A1 i A2 aktywny jest wzór producenta soilWatchVwc().

  ATmega2560 przekazuje pomiary do ESP8266 przez Serial3 (9600 bit/s).
*/

#include <Wire.h>
#include <BH1750.h>
#include <Adafruit_Sensor.h>
#include <Adafruit_BME280.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <util/atomic.h>

const byte CHANNEL_COUNT = 3;
const byte SOIL_MOISTURE_PINS[CHANNEL_COUNT] = {A0, A1, A2};
const byte SOIL_TEMPERATURE_PINS[CHANNEL_COUNT] = {35, 36, 38};
const byte PUMP_RELAY_PIN = 22;
constexpr byte VALVE_RELAY_PINS[CHANNEL_COUNT] = {23, 24, 25};
const byte RELAY_ON = LOW;
const byte RELAY_OFF = HIGH;
const byte BH1750_ADDRESS = 0x23;
const byte BME280_I2C_ADDRESS = 0x76;

const float ADC_REFERENCE_VOLTAGE = 5.0F;
const float MIN_VALID_SOIL_VOLTAGE = 0.15F;
const float MAX_VALID_SOIL_VOLTAGE = 3.15F;
const float MOISTURE_START_PERCENT = 16.0F;
const float MOISTURE_STOP_PERCENT = 25.0F;
const byte MAX_WATERING_SECONDS = 10;
const unsigned long MAX_WATERING_TIME_MS = MAX_WATERING_SECONDS * 1000UL;
const unsigned long PUMP_CONTACT_TIMEOUT_MS = 5000;
const unsigned long MAX_QUEUED_WAIT_MS = (CHANNEL_COUNT - 1) * MAX_WATERING_TIME_MS + PUMP_CONTACT_TIMEOUT_MS;
const byte TIMER_TICK_MS = 10;
unsigned long lastPumpContactAt[CHANNEL_COUNT] = {};
bool pumpContactReady[CHANNEL_COUNT] = {};
const unsigned long VALVE_SWITCH_DELAY_MS = 200;
const unsigned long MEASUREMENT_SEND_GAP_MS = 7000;

const size_t MAX_ESP_COMMAND = 512;
char espCommandBuf[MAX_ESP_COMMAND + 1];
size_t espCommandLen = 0;
bool droppingLongEspCommand = false;

#if defined(UBRR3H)
#define EspSerial Serial3
#else
#define EspSerial Serial1
#endif

BH1750 lightMeter;
Adafruit_BME280 bme;
OneWire oneWire0(SOIL_TEMPERATURE_PINS[0]);
OneWire oneWire1(SOIL_TEMPERATURE_PINS[1]);
OneWire oneWire2(SOIL_TEMPERATURE_PINS[2]);
DallasTemperature ds0(&oneWire0), ds1(&oneWire1), ds2(&oneWire2);
DallasTemperature* soilTemperatureSensors[CHANNEL_COUNT] = {&ds0, &ds1, &ds2};

enum ControlMode { MODE_AUTO, MODE_MANUAL_ON, MODE_MANUAL_OFF, MODE_TIMED };
struct ChannelState {
  int potNumber;
  float moisture;
  float soilTemperature;
  bool moistureValid;
  bool temperatureValid;
  bool autoDemand;
  bool safetyLockout;
  ControlMode mode;
  unsigned long timedUntil;
  unsigned long timedDurationMs;
  unsigned long queuedAt;
};
ChannelState channels[CHANNEL_COUNT];

int experimentId = 0, stationNumber = 0;
bool assignmentReady = false, hasLightSensor = false, hasAirSensor = false;
float lightLux = 0, airTemperature = 0, airHumidity = 0, pressureHpa = 0;
unsigned long soilMoistureIntervalMs = 10000, soilTemperatureIntervalMs = 10000;
unsigned long lightIntervalMs = 10000, airTemperatureIntervalMs = 10000;
unsigned long airHumidityIntervalMs = 10000, pressureIntervalMs = 10000;
unsigned long lastMoistureAt = 0, lastSoilTemperatureAt = 0, lastLightAt = 0;
unsigned long lastAirTemperatureAt = 0, lastAirHumidityAt = 0, lastPressureAt = 0;
int activeChannel = -1, nextChannel = 0;
unsigned long wateringStartedAt = 0;
volatile unsigned int wateringTicksLeft = 0;
volatile unsigned int contactTicksLeft = 0;
volatile bool wateringLimitReached = false;
bool irrigationStateChanged = false;
bool measurementPending[CHANNEL_COUNT] = {false, false, false};
bool pendingMoisture[CHANNEL_COUNT] = {false, false, false};
bool pendingSoilTemperature[CHANNEL_COUNT] = {false, false, false};
bool pendingLight[CHANNEL_COUNT] = {false, false, false};
bool pendingAirTemperature[CHANNEL_COUNT] = {false, false, false};
bool pendingAirHumidity[CHANNEL_COUNT] = {false, false, false};
bool pendingPressure[CHANNEL_COUNT] = {false, false, false};
byte nextMeasurementChannel = 0;
unsigned long lastMeasurementSentAt = 0;

// Mega 2560: D22-D25 to PA0-PA3. HIGH wyłącza wszystkie cztery przekaźniki.
static_assert(PUMP_RELAY_PIN == 22 && VALVE_RELAY_PINS[0] == 23 &&
              VALVE_RELAY_PINS[1] == 24 && VALVE_RELAY_PINS[2] == 25 &&
              RELAY_OFF == HIGH, "Sprawdź ustawienia awaryjnego wyłączenia przekaźników");
ISR(TIMER1_COMPA_vect) {
  if (--contactTicksLeft == 0 || --wateringTicksLeft == 0) {
    PORTA |= _BV(PA0) | _BV(PA1) | _BV(PA2) | _BV(PA3);
    TIMSK1 &= ~_BV(OCIE1A);
    TCCR1B = 0;
    wateringLimitReached = true;
  }
}

void setup() {
  Serial.begin(9600);
  EspSerial.begin(9600);
  digitalWrite(PUMP_RELAY_PIN, RELAY_OFF);
  pinMode(PUMP_RELAY_PIN, OUTPUT);
  for (byte i = 0; i < CHANNEL_COUNT; i++) {
    digitalWrite(VALVE_RELAY_PINS[i], RELAY_OFF);
    pinMode(VALVE_RELAY_PINS[i], OUTPUT);
    channels[i] = {0, 0, 0, false, false, false, false, MODE_AUTO, 0, 0, 0};
    soilTemperatureSensors[i]->begin();
    soilTemperatureSensors[i]->setWaitForConversion(false);
    Serial.print("DS18B20 na D"); Serial.print(SOIL_TEMPERATURE_PINS[i]);
    Serial.print(": wykryto "); Serial.print(soilTemperatureSensors[i]->getDeviceCount());
    Serial.println(" czujnik(ów)");
  }
  Wire.begin(); // Mega: SDA=D20 i SCL=D21; oba komplety gniazd I2C są wspólne.
  Wire.setWireTimeout(25000, true);
  hasLightSensor = lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE, BH1750_ADDRESS);
  hasAirSensor = bme.begin(BME280_I2C_ADDRESS);
  Serial.println("Sterownik trzech doniczek uruchomiony");
  Serial.println(hasLightSensor ? "BH1750: OK" : "BH1750: BRAK ODPOWIEDZI");
  Serial.println(hasAirSensor ? "BME280: OK" : "BME280: BRAK ODPOWIEDZI");
  EspSerial.println("CONFIG_REQUEST");
}

void loop() {
  checkWateringLimit();
  handleEspCommands();
  checkPumpContact();
  unsigned long now = millis();
  bool moistureUpdated = due(lastMoistureAt, soilMoistureIntervalMs, now);
  bool soilTemperatureUpdated = soilTemperatureReady(now);
  bool lightUpdated = hasLightSensor && due(lastLightAt, lightIntervalMs, now);
  bool airTemperatureUpdated = hasAirSensor && due(lastAirTemperatureAt, airTemperatureIntervalMs, now);
  bool airHumidityUpdated = hasAirSensor && due(lastAirHumidityAt, airHumidityIntervalMs, now);
  bool pressureUpdated = hasAirSensor && due(lastPressureAt, pressureIntervalMs, now);
  bool airUpdated = airTemperatureUpdated || airHumidityUpdated || pressureUpdated;

  if (moistureUpdated) { readMoisture(); lastMoistureAt = now; }
  if (soilTemperatureUpdated) { readSoilTemperatures(); lastSoilTemperatureAt = millis(); }
  if (lightUpdated) { lightLux = lightMeter.readLightLevel(); lastLightAt = now; }
  if (airUpdated) {
    airTemperature = bme.readTemperature(); airHumidity = bme.readHumidity();
    pressureHpa = bme.readPressure() / 100.0F;
    if (airTemperatureUpdated) lastAirTemperatureAt = now;
    if (airHumidityUpdated) lastAirHumidityAt = now;
    if (pressureUpdated) lastPressureAt = now;
  }

  updateAutoDemand();
  checkPumpContact();
  updateIrrigation(millis());
  if (assignmentReady && (moistureUpdated || soilTemperatureUpdated || lightUpdated || airUpdated || irrigationStateChanged)) {
    for (byte i = 0; i < CHANNEL_COUNT; i++) if (channels[i].potNumber > 0)
      queueMeasurement(i, moistureUpdated, soilTemperatureUpdated, lightUpdated,
        airTemperatureUpdated, airHumidityUpdated, pressureUpdated);
    irrigationStateChanged = false;
  }
  flushMeasurementQueue(now);
  delay(25);
}

bool due(unsigned long lastAt, unsigned long interval, unsigned long now) {
  return interval > 0 && (lastAt == 0 || now - lastAt >= interval);
}

// SoilWatch 10 | Aktywny wzór producenta dla gleb mineralnych.
float soilWatchVwc(float voltage) {
  float value = 2.8432F * voltage * voltage * voltage - 9.1993F * voltage * voltage
              + 20.2553F * voltage - 4.1882F;
  return constrain(value, 0.0F, 100.0F);
}

/*
  SoilWatch 10 | Kalibracje dla dwóch podłoży w systemie PlantStalker

  Aktywny wzór producenta znajduje się powyżej, w funkcji soilWatchVwc().
  Poniższe funkcje i przykładowy wybór kalibracji pozostają w komentarzu.

  U   – napięcie wyjściowe czujnika w woltach (voltage).
  VWC – wilgotność objętościowa podłoża w procentach.
  Dla każdego podłoża dopasowano jeden wielomian III stopnia do odczytów
  trzech czujników z serii A i B. Seria C posłużyła do weryfikacji.
  Źródło współczynników: SoilWatch_10_kalibracja.xlsx, arkusz Wyniki.

  KALIBRACJA 1 | Gleba mineralna ze Złotnik
  VWC = 2,54162433 U³ − 7,47295083 U² + 16,53421475 U − 4,50896265
  Zakres kalibracji: 0,2894–2,7005 V.
  RMSE wielomianu na serii C: 2,47 punktu procentowego (24 odczyty).

float soilWatchVwcZlotniki(float voltage) {
  if (!isfinite(voltage) || voltage < 0.2894F || voltage > 2.7005F) {
    return NAN;
  }

  const float vwc = ((2.54162433F * voltage - 7.47295083F) * voltage
                     + 16.53421475F) * voltage - 4.50896265F;
  return constrain(vwc, 0.0F, 100.0F);
}

  KALIBRACJA 2 | Podłoże torfowe Kronen
  VWC = 6,47259784 U³ − 24,11106092 U² + 28,71002344 U − 4,14838973
  Zakres kalibracji: 0,1380–2,8958 V.
  RMSE wielomianu na serii C: 2,62 punktu procentowego (24 odczyty).
  Wzór do testów pomiarowych. Krzywa maleje między 0,99 a 1,49 V.
  Przed włączeniem automatycznego podlewania sprawdź odczyty przy 16% i 25%.

float soilWatchVwcKronen(float voltage) {
  if (!isfinite(voltage) || voltage < 0.1380F || voltage > 2.8958F) {
    return NAN;
  }

  const float vwc = ((6.47259784F * voltage - 24.11106092F) * voltage
                     + 28.71002344F) * voltage - 4.14838973F;
  return constrain(vwc, 0.0F, 100.0F);
}

  Przykład wyboru kalibracji dla poszczególnych wejść

  Aby użyć własnych wzorów, skopiuj obie funkcje oraz poniższy fragment
  poza komentarz, bezpośrednio przed readMoisture(). Dopasuj kolejność
  funkcji do podłoży przy czujnikach podłączonych do A0, A1 i A2.

float soilWatchVwcProducer(float voltage) {
  if (!isfinite(voltage) || voltage < MIN_VALID_SOIL_VOLTAGE ||
      voltage > MAX_VALID_SOIL_VOLTAGE) {
    return NAN;
  }
  return soilWatchVwc(voltage);
}

float (*const soilCalibration[CHANNEL_COUNT])(float) = {
  soilWatchVwcZlotniki,  // A0 – gleba mineralna ze Złotnik
  soilWatchVwcKronen,    // A1 – torf Kronen
  soilWatchVwcProducer   // A2 – wzór producenta
};

  W readMoisture() zastąp obie linie sprawdzające zakres napięcia
  w przypisaniu do channels[channel].moistureValid tymi dwiema liniami:

    const float vwc = soilCalibration[channel](voltage);
    channels[channel].moistureValid = isfinite(vwc);

  W warunku if (channels[channel].moistureValid) zastąp przypisanie
  z wywołaniem soilWatchVwc(voltage) następującą linią:

      channels[channel].moisture = vwc;

  Każda funkcja sprawdza własny zakres napięcia. Wynik NAN oznacza
  nieprawidłowy odczyt i wyłącza żądanie automatycznego podlewania.
*/

void readMoisture() {
  for (byte channel = 0; channel < CHANNEL_COUNT; channel++) {
    unsigned long sum = 0;
    for (byte sample = 0; sample < 10; sample++) { sum += analogRead(SOIL_MOISTURE_PINS[channel]); delay(2); }
    float voltage = (sum / 10.0F) * ADC_REFERENCE_VOLTAGE / 1023.0F;
    channels[channel].moistureValid = voltage >= MIN_VALID_SOIL_VOLTAGE
      && voltage <= MAX_VALID_SOIL_VOLTAGE;
    Serial.print("SoilWatch "); Serial.print(channel + 1);
    Serial.print(" (A"); Serial.print(channel); Serial.print("): raw=");
    Serial.print(sum / 10.0F, 1); Serial.print(", napięcie=");
    Serial.print(voltage, 3); Serial.print(" V");
    if (channels[channel].moistureValid) {
      channels[channel].moisture = soilWatchVwc(voltage);
      Serial.print(", VWC="); Serial.print(channels[channel].moisture, 1); Serial.println(" %");
    } else {
      channels[channel].autoDemand = false;
      Serial.println(" -> NIEPRAWIDŁOWY ODCZYT");
    }
  }
}

// DS18B20: rozpocznij pomiar na wszystkich kanałach i obsłuż polecenia w czasie konwersji.
bool soilTemperatureReady(unsigned long now) {
  static bool converting = false;
  static unsigned long startedAt = 0;
  if (!converting && due(lastSoilTemperatureAt, soilTemperatureIntervalMs, now)) {
    for (byte i = 0; i < CHANNEL_COUNT; i++) soilTemperatureSensors[i]->requestTemperatures();
    startedAt = millis();
    converting = true;
    return false;
  }
  if (!converting || now - startedAt < 750) return false;
  converting = false;
  return soilTemperatureIntervalMs > 0;
}

void readSoilTemperatures() {
  for (byte i = 0; i < CHANNEL_COUNT; i++) {
    float value = soilTemperatureSensors[i]->getTempCByIndex(0);
    channels[i].temperatureValid = value != DEVICE_DISCONNECTED_C && value > -55 && value < 125;
    if (channels[i].temperatureValid) channels[i].soilTemperature = value;
    Serial.print("DS18B20 "); Serial.print(i + 1);
    Serial.print(" (D"); Serial.print(SOIL_TEMPERATURE_PINS[i]); Serial.print("): ");
    if (channels[i].temperatureValid) {
      Serial.print(value, 2); Serial.println(" C");
    } else {
      Serial.print(value, 2); Serial.println(" C -> NIEPRAWIDŁOWY ODCZYT");
    }
  }
}

void updateAutoDemand() {
  for (byte i = 0; i < CHANNEL_COUNT; i++) {
    if (channels[i].mode != MODE_AUTO || !channels[i].moistureValid || channels[i].potNumber < 1) {
      if (channels[i].mode == MODE_AUTO) channels[i].autoDemand = false;
      continue;
    }
    if (channels[i].moisture >= MOISTURE_STOP_PERCENT) {
      channels[i].autoDemand = false;
      channels[i].safetyLockout = false;
    } else if (channels[i].moisture <= MOISTURE_START_PERCENT && !channels[i].safetyLockout) {
      channels[i].autoDemand = true;
    }
  }
}

void checkPumpContact() {
  const unsigned long now = millis();
  for (byte i = 0; i < CHANNEL_COUNT; i++) {
    if (!pumpContactReady[i] || now - lastPumpContactAt[i] < PUMP_CONTACT_TIMEOUT_MS) continue;
    pumpContactReady[i] = false;
    if (activeChannel == i) {
      stopOnContactLoss();
      return;
    }
    if (channels[i].mode == MODE_AUTO ||
        (channels[i].mode == MODE_TIMED && channels[i].timedUntil == 0)) continue;
    channels[i].mode = MODE_MANUAL_OFF;
    channels[i].autoDemand = false;
    channels[i].timedUntil = 0;
  }
}

void stopOnContactLoss() {
  // Po awarii nie wznawiaj oczekujących poleceń ręcznych po powrocie sieci.
  for (byte i = 0; i < CHANNEL_COUNT; i++) {
    if (i != activeChannel && channels[i].mode == MODE_AUTO) continue;
    channels[i].mode = MODE_MANUAL_OFF;
    channels[i].autoDemand = false;
    channels[i].timedUntil = 0;
  }
  stopIrrigation();
  Serial.println("STOP: brak odpowiedzi serwera przez 5 sekund");
}

bool demandsWater(byte channel, unsigned long now) {
  ChannelState &state = channels[channel];
  if (state.mode == MODE_TIMED && state.timedUntil == 0 && now - state.queuedAt >= MAX_QUEUED_WAIT_MS)
    state.mode = MODE_MANUAL_OFF;
  if (state.potNumber < 1 || !pumpContactReady[channel]) return false;
  if (state.mode == MODE_TIMED && state.timedUntil != 0 && (long)(now - state.timedUntil) >= 0)
    state.mode = MODE_MANUAL_OFF;
  if (state.mode == MODE_MANUAL_ON || state.mode == MODE_TIMED) return true;
  return state.mode == MODE_AUTO && state.autoDemand && !state.safetyLockout;
}

void checkWateringLimit() {
  if (activeChannel < 0) return;
  if (!wateringLimitReached && millis() - wateringStartedAt < MAX_WATERING_TIME_MS) return;
  if (contactTicksLeft == 0) {
    stopOnContactLoss();
    return;
  }
  ChannelState &state = channels[activeChannel];
  state.safetyLockout = true;
  state.autoDemand = false;
  if (state.mode != MODE_AUTO) state.mode = MODE_MANUAL_OFF;
  stopIrrigation();
  Serial.println("STOP: limit 10 sekund podlewania");
}

void updateIrrigation(unsigned long now) {
  if (!assignmentReady) { stopIrrigation(); return; }
  checkWateringLimit();
  if (activeChannel >= 0 && !demandsWater(activeChannel, now)) {
    int finished = activeChannel; stopIrrigation(); nextChannel = (finished + 1) % CHANNEL_COUNT;
  }
  if (activeChannel < 0) {
    for (byte offset = 0; offset < CHANNEL_COUNT; offset++) {
      byte candidate = (nextChannel + offset) % CHANNEL_COUNT;
      if (demandsWater(candidate, now)) { startIrrigation(candidate); nextChannel = (candidate + 1) % CHANNEL_COUNT; break; }
    }
  }
}

void startIrrigation(byte channel) {
  stopIrrigation();
  digitalWrite(VALVE_RELAY_PINS[channel], RELAY_ON);
  delay(VALVE_SWITCH_DELAY_MS);
  const unsigned long contactAge = millis() - lastPumpContactAt[channel];
  if (contactAge > PUMP_CONTACT_TIMEOUT_MS - TIMER_TICK_MS) {
    digitalWrite(VALVE_RELAY_PINS[channel], RELAY_OFF);
    return;
  }
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {
    TCCR1A = 0;
    TCCR1B = 0;
    TCNT1 = 0;
    OCR1A = F_CPU / 64UL * TIMER_TICK_MS / 1000UL - 1;
    TIFR1 = _BV(OCF1A);
    wateringTicksLeft = MAX_WATERING_TIME_MS / TIMER_TICK_MS;
    contactTicksLeft = (PUMP_CONTACT_TIMEOUT_MS - contactAge) / TIMER_TICK_MS;
    wateringLimitReached = false;
    TIMSK1 |= _BV(OCIE1A);
    activeChannel = channel;
    wateringStartedAt = millis();
    digitalWrite(PUMP_RELAY_PIN, RELAY_ON);
    TCCR1B = _BV(WGM12) | _BV(CS11) | _BV(CS10);
  }
  irrigationStateChanged = true;
  if (channels[channel].mode == MODE_TIMED && channels[channel].timedUntil == 0)
    channels[channel].timedUntil = wateringStartedAt + channels[channel].timedDurationMs;
  EspSerial.print("PUMP_ACTIVE:"); EspSerial.println(channels[channel].potNumber);
  Serial.print("Podlewanie P"); Serial.println(channels[channel].potNumber);
}

void stopIrrigation() {
  bool wasRunning = activeChannel >= 0;
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {
    digitalWrite(PUMP_RELAY_PIN, RELAY_OFF);
    TIMSK1 &= ~_BV(OCIE1A);
    TCCR1B = 0;
    wateringLimitReached = false;
  }
  if (activeChannel >= 0) delay(VALVE_SWITCH_DELAY_MS);
  for (byte i = 0; i < CHANNEL_COUNT; i++) digitalWrite(VALVE_RELAY_PINS[i], RELAY_OFF);
  activeChannel = -1;
  if (wasRunning) {
    // Kolejna doniczka musi otrzymać aktualne potwierdzenie po zakończeniu cyklu.
    for (byte i = 0; i < CHANNEL_COUNT; i++) pumpContactReady[i] = false;
    EspSerial.println("PUMP_IDLE");
    irrigationStateChanged = true;
  }
}

int channelForPot(int pot) {
  for (byte i = 0; i < CHANNEL_COUNT; i++) if (channels[i].potNumber == pot) return i;
  return -1;
}

void handleEspCommands() {
  while (EspSerial.available() > 0) {
    char c = EspSerial.read();
    if (c == '\n') {
      if (!droppingLongEspCommand) {
        if (espCommandLen > 0 &&
            espCommandBuf[espCommandLen - 1] == '\r') {
          espCommandLen--;
        }

        espCommandBuf[espCommandLen] = '\0';
        String command(espCommandBuf);
        command.trim();

        if (command.length() > 0) {
          if (!command.startsWith("PUMP_OK:")) {
            Serial.print("ESP -> Mega: ");
            Serial.println(command);
          }

          if (command.startsWith("CONFIG:")) {
            applyConfig(command);
          } else if (command == "UNASSIGNED") {
            clearAssignments();
          } else {
            applyPumpCommand(command);
          }
        }
      }

      espCommandLen = 0;
      droppingLongEspCommand = false;
      continue;
    }

    if (droppingLongEspCommand) {
      continue;
    }

    if (espCommandLen < MAX_ESP_COMMAND) {
      espCommandBuf[espCommandLen++] = c;
    } else {
      espCommandLen = 0;
      droppingLongEspCommand = true;
    }
  }
}


void applyPumpCommand(String command) {
  int firstColon = command.indexOf(':');
  if (firstColon < 0) return;
  if (!assignmentReady) {
    Serial.println("Pominięto polecenie: Mega nie ma jeszcze konfiguracji doniczek");
    return;
  }
  String action = command.substring(0, firstColon);
  int secondColon = command.indexOf(':', firstColon + 1);
  int pot = command.substring(firstColon + 1, secondColon < 0 ? command.length() : secondColon).toInt();
  int channel = channelForPot(pot);
  if (channel < 0) {
    Serial.print("Pominięto polecenie: doniczka P"); Serial.print(pot);
    Serial.println(" nie jest przypisana do tego sterownika");
    return;
  }
  if (action == "PUMP_OK") {
    if (activeChannel == channel) {
      ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {
        if (wateringLimitReached) return;
        contactTicksLeft = PUMP_CONTACT_TIMEOUT_MS / TIMER_TICK_MS;
      }
    }
    pumpContactReady[channel] = true;
    lastPumpContactAt[channel] = millis();
    return;
  }
  if (action == "PUMP_ON") {
    channels[channel].safetyLockout = false;
    if (secondColon > 0) {
      unsigned long seconds = command.substring(secondColon + 1).toInt();
      if (seconds < 1 || seconds > 60) return;
      channels[channel].mode = MODE_TIMED;
      channels[channel].queuedAt = millis();
      channels[channel].timedDurationMs = min(seconds, (unsigned long)MAX_WATERING_SECONDS) * 1000UL;
      channels[channel].timedUntil = activeChannel == channel ? millis() + channels[channel].timedDurationMs : 0;
    } else {
      channels[channel].mode = MODE_MANUAL_ON; channels[channel].timedUntil = 0;
    }
  } else if (action == "PUMP_OFF") {
    channels[channel].mode = MODE_MANUAL_OFF; channels[channel].timedUntil = 0;
    if (activeChannel == channel) stopIrrigation();
  } else if (action == "PUMP_AUTO") {
    channels[channel].mode = MODE_AUTO; channels[channel].safetyLockout = false; channels[channel].timedUntil = 0;
  }
  Serial.print("Przyjęto polecenie "); Serial.print(action);
  Serial.print(" dla P"); Serial.print(pot);
  Serial.print(" (kanał "); Serial.print(channel + 1); Serial.println(")");
}

void applyConfig(String command) {
  int newExperimentId = configInt(command, "experiment_id");
  int newStationNumber = configInt(command, "station_number");
  int newPotNumbers[CHANNEL_COUNT];
  bool anyPot = false;
  for (byte i = 0; i < CHANNEL_COUNT; i++) {
    newPotNumbers[i] = configInt(command, "pot" + String(i + 1));
    anyPot = anyPot || newPotNumbers[i] > 0;
  }
  setInterval(command, "soil_moisture", soilMoistureIntervalMs);
  setInterval(command, "soil_temperature", soilTemperatureIntervalMs);
  setInterval(command, "light", lightIntervalMs); setInterval(command, "air_temperature", airTemperatureIntervalMs);
  setInterval(command, "air_humidity", airHumidityIntervalMs); setInterval(command, "pressure", pressureIntervalMs);
  for (byte i = 0; i < CHANNEL_COUNT; i++) {
    if (soilMoistureIntervalMs == 0) {
      channels[i].moistureValid = false;
      channels[i].autoDemand = false;
    }
    if (soilTemperatureIntervalMs == 0) channels[i].temperatureValid = false;
  }
  bool configValid = newExperimentId > 0 && newStationNumber > 0 && anyPot;
  if (!configValid) {
    clearAssignments();
    return;
  }

  bool sameConfig = assignmentReady
    && experimentId == newExperimentId
    && stationNumber == newStationNumber;
  for (byte i = 0; i < CHANNEL_COUNT; i++) {
    sameConfig = sameConfig && channels[i].potNumber == newPotNumbers[i];
  }
  if (sameConfig) {
    Serial.println("Konfiguracja doniczek potwierdzona");
    return;
  }

  stopIrrigation();
  experimentId = newExperimentId;
  stationNumber = newStationNumber;
  assignmentReady = true;
  for (byte i = 0; i < CHANNEL_COUNT; i++) {
    channels[i].potNumber = newPotNumbers[i];
    pumpContactReady[i] = false;
    channels[i].mode = MODE_AUTO; channels[i].autoDemand = false; channels[i].safetyLockout = false;
    channels[i].timedUntil = 0; channels[i].timedDurationMs = 0;
    measurementPending[i] = false;
    pendingMoisture[i] = false; pendingSoilTemperature[i] = false;
    pendingLight[i] = false; pendingAirTemperature[i] = false;
    pendingAirHumidity[i] = false; pendingPressure[i] = false;
  }
  nextMeasurementChannel = 0;
  lastMeasurementSentAt = 0;
  // Po restarcie lub zmianie doświadczenia wykonaj pełny odczyt od razu,
  // zamiast czekać do końca interwału skonfigurowanego w backendzie.
  lastMoistureAt = 0;
  lastSoilTemperatureAt = 0;
  lastLightAt = 0;
  lastAirTemperatureAt = 0;
  lastAirHumidityAt = 0;
  lastPressureAt = 0;
  Serial.print("Konfiguracja: P"); Serial.print(channels[0].potNumber);
  Serial.print(", P"); Serial.print(channels[1].potNumber);
  Serial.print(", P"); Serial.println(channels[2].potNumber);
}

void clearAssignments() {
  stopIrrigation(); experimentId = 0; stationNumber = 0; assignmentReady = false;
  for (byte i = 0; i < CHANNEL_COUNT; i++) {
    channels[i].potNumber = 0; channels[i].mode = MODE_AUTO; channels[i].autoDemand = false;
    pumpContactReady[i] = false;
    channels[i].timedUntil = 0; channels[i].timedDurationMs = 0;
    measurementPending[i] = false;
    pendingMoisture[i] = false; pendingSoilTemperature[i] = false;
    pendingLight[i] = false; pendingAirTemperature[i] = false;
    pendingAirHumidity[i] = false; pendingPressure[i] = false;
  }
  Serial.println("Brak przypisania sprzętu");
}

int configInt(String command, String key) {
  int keyAt = command.indexOf(key + "="); if (keyAt < 0) return 0;
  int start = keyAt + key.length() + 1, end = command.indexOf(';', start);
  if (end < 0) end = command.length();
  return command.substring(start, end).toInt();
}

void setInterval(String command, String key, unsigned long &interval) {
  int seconds = configInt(command, key);
  interval = seconds > 0 ? (unsigned long)seconds * 1000UL : 0;
}

void nullable(float value, bool valid) {
  if (valid && isfinite(value)) EspSerial.print(value, 2); else EspSerial.print("null");
}

void queueMeasurement(byte channel, bool moistureUpdated, bool temperatureUpdated, bool lightUpdated,
    bool airTemperatureUpdated, bool airHumidityUpdated, bool pressureUpdated) {
  measurementPending[channel] = true;
  pendingMoisture[channel] = pendingMoisture[channel] || moistureUpdated;
  pendingSoilTemperature[channel] = pendingSoilTemperature[channel] || temperatureUpdated;
  pendingLight[channel] = pendingLight[channel] || lightUpdated;
  pendingAirTemperature[channel] = pendingAirTemperature[channel] || airTemperatureUpdated;
  pendingAirHumidity[channel] = pendingAirHumidity[channel] || airHumidityUpdated;
  pendingPressure[channel] = pendingPressure[channel] || pressureUpdated;
}

void flushMeasurementQueue(unsigned long now) {
  if (!assignmentReady) return;
  if (lastMeasurementSentAt != 0 && now - lastMeasurementSentAt < MEASUREMENT_SEND_GAP_MS) return;

  for (byte offset = 0; offset < CHANNEL_COUNT; offset++) {
    byte channel = (nextMeasurementChannel + offset) % CHANNEL_COUNT;
    if (!measurementPending[channel]) continue;

    sendMeasurement(channel, pendingMoisture[channel], pendingSoilTemperature[channel], pendingLight[channel],
      pendingAirTemperature[channel], pendingAirHumidity[channel], pendingPressure[channel]);
    measurementPending[channel] = false;
    pendingMoisture[channel] = false; pendingSoilTemperature[channel] = false;
    pendingLight[channel] = false; pendingAirTemperature[channel] = false;
    pendingAirHumidity[channel] = false; pendingPressure[channel] = false;
    nextMeasurementChannel = (channel + 1) % CHANNEL_COUNT;
    lastMeasurementSentAt = millis();
    return;
  }
}

void sendMeasurement(byte channel, bool moistureUpdated, bool temperatureUpdated, bool lightUpdated,
    bool airTemperatureUpdated, bool airHumidityUpdated, bool pressureUpdated) {
  ChannelState &state = channels[channel];
  EspSerial.print("{\"experiment_id\":"); EspSerial.print(experimentId);
  EspSerial.print(",\"station_number\":"); EspSerial.print(stationNumber);
  EspSerial.print(",\"pot_number\":"); EspSerial.print(state.potNumber);
  EspSerial.print(",\"moisture_percent\":"); nullable(state.moisture, moistureUpdated && state.moistureValid);
  EspSerial.print(",\"air_temperature\":"); nullable(airTemperature, airTemperatureUpdated && hasAirSensor);
  EspSerial.print(",\"air_humidity\":"); nullable(airHumidity, airHumidityUpdated && hasAirSensor && airHumidity >= 0 && airHumidity <= 100);
  EspSerial.print(",\"pressure_hpa\":"); nullable(pressureHpa, pressureUpdated && hasAirSensor && pressureHpa > 0);
  EspSerial.print(",\"soil_temperature\":"); nullable(state.soilTemperature, temperatureUpdated && state.temperatureValid);
  EspSerial.print(",\"light_lux\":"); nullable(lightLux, lightUpdated && hasLightSensor && lightLux >= 0);
  EspSerial.print(",\"pump_on\":"); EspSerial.print(activeChannel == channel ? "true" : "false");
  EspSerial.println("}");
}
