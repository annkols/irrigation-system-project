#pragma once

const char* WIFI_SSID = "nazwaWifi";
const char* WIFI_PASSWORD = "hasloDoWifi";

const char* CAMERA_UPLOAD_URL = "https://<BACKEND_HOST>/api/camera/frames/upload/";
// Każda kamera musi mieć własny rekord CameraDevice i własny token.
// Token jest wyświetlany jednorazowo po utworzeniu kamery w panelu /admin/.
const char* CAMERA_UPLOAD_TOKEN = "token-skopiowany-z-panelu-admin";
// Musi być taki sam jak Hardware set ID doświadczenia.
const int CAMERA_SENSOR_SET_ID = 1;
// Podgląd w aplikacji odświeża się co 10 sekund, więc kamera powinna wysyłać
// klatki z taką samą częstotliwością.
const unsigned long CAMERA_UPLOAD_INTERVAL_MS = 10UL * 1000UL;

// Każda kamera musi mieć inny adres IP w tej samej sieci.
// Dostosuj wartości do swojej sieci i przed wgraniem ustaw osobny adres każdej kamery.
IPAddress CAMERA_LOCAL_IP(192, 168, 43, 47);
IPAddress CAMERA_GATEWAY(192, 168, 43, 1);
IPAddress CAMERA_SUBNET(255, 255, 255, 0);
IPAddress CAMERA_PRIMARY_DNS(8, 8, 8, 8);
IPAddress CAMERA_SECONDARY_DNS(8, 8, 4, 4);

// certyfikat CA
static const char BACKEND_CA_CERT[] = R"EOF(
-----BEGIN CERTIFICATE-----
PLACEHOLDER_CERTYFIKATU_BACKENDU
-----END CERTIFICATE-----
)EOF";