// SoilWatch 10 - pomiar napięcia z użyciem mikrokontrolera ATmega2560.
// S1 -> A0, S2 -> A1, S3 -> A2. Monitor portu szeregowego: 9600 baud.
const byte SENSOR_PINS[] = {A0, A1, A2};
const byte SENSOR_COUNT = sizeof(SENSOR_PINS) / sizeof(SENSOR_PINS[0]);
const byte SAMPLE_COUNT = 10;
const byte MEASUREMENT_COUNT = 3;

// Przetwornik analogowo-cyfrowy (ADC) używa napięcia AVCC jako odniesienia.
// Do przeliczenia odczytu na wolty przyjmujemy, że AVCC wynosi 5,0 V.
const float ADC_REFERENCE_VOLTAGE = 5.0F;

void setup() {
  Serial.begin(9600);
  analogReference(DEFAULT);
  Serial.println(F("F: S1 (V)\tG: S2 (V)\tH: S3 (V)"));
}

float readVoltage(byte pin) {
  // Po zmianie wejścia pomijamy pierwszy odczyt, aby pomiar się ustabilizował.
  analogRead(pin);
  unsigned long sum = 0;
  for (byte sample = 0; sample < SAMPLE_COUNT; sample++) {
    sum += analogRead(pin);
    delay(2);
  }
  const float raw = static_cast<float>(sum) / SAMPLE_COUNT;
  return raw * ADC_REFERENCE_VOLTAGE / 1023.0F;
}

void printVoltage(float voltage) {
  // Przecinek dziesiętny ułatwia wklejanie wyników do polskiego arkusza kalkulacyjnego.
  char text[12];
  dtostrf(voltage, 0, 4, text);
  for (char* digit = text; *digit != '\0'; digit++) {
    if (*digit == '.') *digit = ',';
  }
  Serial.print(text);
}

void loop() {
  float totals[SENSOR_COUNT] = {};
  // Każdy wiersz zawiera średnią z trzech pomiarów wykonanych co sekundę.
  for (byte measurement = 0; measurement < MEASUREMENT_COUNT; measurement++) {
    for (byte channel = 0; channel < SENSOR_COUNT; channel++) {
      totals[channel] += readVoltage(SENSOR_PINS[channel]);
    }
    delay(1000);
  }

  for (byte channel = 0; channel < SENSOR_COUNT; channel++) {
    if (channel > 0) Serial.print('\t');
    printVoltage(totals[channel] / MEASUREMENT_COUNT);
  }
  Serial.println();
}
