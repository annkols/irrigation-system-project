import React from "react";
import "../App.css";

export default function PrivacyPolicy({
  appName = "PlantStalker",
  administratorName = "Katedra Agronomii Uniwersytetu Przyrodniczego w Poznaniu",
  administratorAddress = "ul. Dojazd 11, 60-632 Poznań ",
  contactEmail = "anna.kolanos@up.poznan.pl",
  effectiveDate = "31.12.2026",
}) {
  return (
    <main className="dashboard-page">
      <article className="content-body">
        <div className="form-card new-exp-form">

          <header className="dashboard-header">
            <div>
              <p className="designer-help">
                <strong>INFORMACJE PRAWNE</strong>
              </p>

              <h1>Polityka prywatności</h1>

              <p>
                Zasady przetwarzania danych osobowych w aplikacji{" "}
                <strong>{appName}</strong>.
              </p>
            </div>
          </header>

          {/* 1. Administrator */}
          <section className="factor-card">
            <h2>1. Administrator danych</h2>

            <p>
              Administratorem danych osobowych użytkowników aplikacji{" "}
              <strong>{appName}</strong> jest:
            </p>

            <ul>
              <li>Nazwa: <strong>{administratorName}</strong></li>
              <li>Adres: <strong>{administratorAddress}</strong></li>
              <li>E-mail: <strong>{contactEmail}</strong></li>
            </ul>

            <p>
              W sprawach związanych z przetwarzaniem danych osobowych
              można kontaktować się z administratorem za pomocą
              wskazanego adresu e-mail.
            </p>
          </section>

          {/* 2. Zakres danych */}
          <section className="factor-card">
            <h2>2. Jakie dane zbiera aplikacja?</h2>

            <p>
              W zależności od korzystania z aplikacji przetwarzane
              mogą być następujące dane:
            </p>

            <ul>
              <li>
                Dane konta: adres e-mail, imię, nazwisko, hasło,
                rola użytkownika, uczelnia i wydział.
              </li>
              <li>
                Dane profilu: zdjęcie profilowe, jeśli użytkownik
                je doda.
              </li>
              <li>
                Dane eksperymentów: nazwy, opisy, informacje o roślinach,
                właścicielach i współpracownikach.
              </li>
              <li>
                Dane pomiarowe: temperatura, wilgotność, ciśnienie,
                natężenie światła i informacje o pracy pompy.
              </li>
              <li>
                Dane obserwacji: notatki, obserwacje BBCH oraz zdjęcia
                roślin i zdjęcia wykonywane przez kamery.
              </li>
              <li>
                Załączniki dodawane do notatek i eksperymentów.
              </li>
              <li>
                Dane techniczne: informacje o logowaniu, tokeny
                uwierzytelniające oraz tokeny powiadomień push.
              </li>
            </ul>
          </section>

          {/* 3. Cele i podstawy */}
          <section className="factor-card">
            <h2>3. Cele i podstawy przetwarzania danych</h2>

            <p>Dane przetwarzane są w celu:</p>

            <ul>
              <li>rejestracji użytkowników i obsługi kont;</li>
              <li>logowania i resetowania haseł;</li>
              <li>tworzenia i zarządzania eksperymentami;</li>
              <li>umożliwienia współpracy między użytkownikami;</li>
              <li>przechowywania pomiarów, zdjęć i obserwacji;</li>
              <li>obsługi czujników, kamer i urządzeń;</li>
              <li>wysyłania powiadomień push;</li>
              <li>zapewnienia bezpieczeństwa aplikacji.</li>
            </ul>

            <p>
              Przetwarzanie danych odbywa się na podstawach prawnych
              określonych w art. 6 ust. 1 RODO. Konkretne podstawy
              prawne dla poszczególnych celów określa administrator
              danych.
            </p>
          </section>

          {/* 4. Odbiorcy */}
          <section className="factor-card">
            <h2>4. Odbiorcy danych</h2>

            <p>
              Dane mogą być udostępniane podmiotom niezbędnym do
              prawidłowego działania aplikacji, w szczególności:
            </p>

            <ul>
              <li>dostawcy hostingu i infrastruktury serwerowej;</li>
              <li>dostawcy poczty elektronicznej, np. Gmail;</li>
              <li>usłudze Expo obsługującej powiadomienia push;</li>
              <li>osobom upoważnionym do administracji systemem;</li>
              <li>innym użytkownikom aplikacji zgodnie z uprawnieniami.</li>
            </ul>

            <p>
              Eksperymenty oznaczone jako publiczne mogą być
              przeglądane przez innych zalogowanych użytkowników.
              Eksperymenty prywatne są dostępne dla właściciela
              i uprawnionych współpracowników.
            </p>
          </section>

          {/* 5. Przechowywanie i usuwanie */}
          <section className="factor-card">
            <h2>5. Okres przechowywania i usuwanie danych</h2>

            <p>
              Dane są przechowywane przez okres niezbędny do realizacji
              celów, dla których zostały zebrane, z uwzględnieniem
              obowiązujących przepisów prawa.
            </p>

            <p>
              Szczegółowe okresy przechowywania danych kont,
              eksperymentów, pomiarów i materiałów dodanych przez
              użytkowników określa administrator.
            </p>

            <p>
              Użytkownik może zażądać usunięcia swojego konta.
              Usunięcie konta nie powoduje automatycznego usunięcia
              eksperymentów. Pozostają one w systemie, a powiązanie
              z dotychczasowym właścicielem jest usuwane.
            </p>
          </section>

          {/* 6. Prawa użytkownika */}
          <section className="factor-card">
            <h2>6. Prawa użytkowników</h2>

            <p>
              Użytkownikowi przysługują prawa wynikające z RODO,
              w szczególności:
            </p>

            <ul>
              <li>prawo dostępu do danych;</li>
              <li>prawo do otrzymania kopii danych;</li>
              <li>prawo do sprostowania danych;</li>
              <li>prawo do usunięcia danych;</li>
              <li>prawo do ograniczenia przetwarzania;</li>
              <li>prawo do przenoszenia danych, jeśli ma zastosowanie;</li>
              <li>prawo do wniesienia sprzeciwu, jeśli ma zastosowanie;</li>
              <li>prawo do cofnięcia zgody, jeśli dane są przetwarzane na jej podstawie.</li>
            </ul>

            <p>
              W celu skorzystania z tych praw należy skontaktować się
              z administratorem pod adresem:
              {" "}
              <strong>{contactEmail}</strong>.
            </p>

          </section>

          {/* 7. Pozostałe informacje */}
          <section className="factor-card">
            <h2>7. Pozostałe informacje</h2>

            <p>
              Podanie danych wymaganych podczas rejestracji jest
              niezbędne do utworzenia konta. Niepodanie tych danych
              uniemożliwia rejestrację.
            </p>

            <p>
              Dodawanie zdjęć, notatek i załączników jest dobrowolne.
            </p>

            <p>
              Aplikacja wykorzystuje mechanizmy zabezpieczające
              konta użytkowników, w tym uwierzytelnianie i czasową
              blokadę logowania po wielokrotnym podaniu błędnego hasła.
            </p>

            <p>
              Na podstawie przedstawionej implementacji aplikacja
              nie wykorzystuje profilowania ani zautomatyzowanego
              podejmowania decyzji wywołującego skutki prawne
              wobec użytkowników.
            </p>
          </section>

          {/* 8. Zmiany */}
          <section className="factor-card">
            <h2>8. Zmiany polityki prywatności</h2>

            <p>
              Polityka prywatności może być aktualizowana w przypadku
              zmian funkcjonalności aplikacji lub obowiązujących
              przepisów prawa.
            </p>

            <p>
              Data obowiązywania: <strong>{effectiveDate}</strong>
            </p>
          </section>

        </div>
      </article>
    </main>
  );
}