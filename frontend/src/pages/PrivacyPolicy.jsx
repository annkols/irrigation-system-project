import React from "react";
import { Trans, useTranslation } from "react-i18next";
import "../App.css";

export default function PrivacyPolicy({
  appName = "PlantStalker",
  administratorName,
  administratorAddress = "ul. Dojazd 11, 60-632 Poznań",
  contactEmail = "anna.kolanos@up.poznan.pl",
  effectiveDate,
}) {
  const { t } = useTranslation();

  return (
    <main className="dashboard-page">
      <article className="content-body">
        <div className="form-card new-exp-form">
          <header className="dashboard-header">
            <div>
              <p className="designer-help">
                <strong>{t("privacyPolicy.legalInformation")}</strong>
              </p>

              <h1>{t("privacyPolicy.title")}</h1>

              <p><Trans i18nKey="privacyPolicy.intro" values={{ appName }} /></p>
            </div>
          </header>

          <section className="factor-card">
            <h2>1. {t("privacyPolicy.controller.title")}</h2>

            <p><Trans i18nKey="privacyPolicy.controller.intro" values={{ appName }} /></p>

            <ul>
              <li>{t("privacyPolicy.controller.name")}: <strong>{administratorName ?? t("privacyPolicy.controller.defaultName")}</strong></li>
              <li>{t("privacyPolicy.controller.address")}: <strong>{administratorAddress}</strong></li>
              <li>{t("privacyPolicy.controller.email")}: <strong>{contactEmail}</strong></li>
            </ul>

            <p>{t("privacyPolicy.controller.contact")}</p>
          </section>

          <section className="factor-card">
            <h2>2. {t("privacyPolicy.data.title")}</h2>

            <p>{t("privacyPolicy.data.intro")}</p>

            <ul>
              <li>{t("privacyPolicy.data.account")}</li>
              <li>{t("privacyPolicy.data.profile")}</li>
              <li>{t("privacyPolicy.data.experiments")}</li>
              <li>{t("privacyPolicy.data.measurements")}</li>
              <li>{t("privacyPolicy.data.observations")}</li>
              <li>{t("privacyPolicy.data.attachments")}</li>
              <li>{t("privacyPolicy.data.technical")}</li>
            </ul>
          </section>

          <section className="factor-card">
            <h2>3. {t("privacyPolicy.purposes.title")}</h2>

            <p>{t("privacyPolicy.purposes.intro")}</p>

            <ul>
              <li>{t("privacyPolicy.purposes.accounts")}</li>
              <li>{t("privacyPolicy.purposes.login")}</li>
              <li>{t("privacyPolicy.purposes.experiments")}</li>
              <li>{t("privacyPolicy.purposes.collaboration")}</li>
              <li>{t("privacyPolicy.purposes.storage")}</li>
              <li>{t("privacyPolicy.purposes.devices")}</li>
              <li>{t("privacyPolicy.purposes.notifications")}</li>
              <li>{t("privacyPolicy.purposes.security")}</li>
            </ul>

            <p>{t("privacyPolicy.purposes.legalBasis")}</p>
          </section>

          <section className="factor-card">
            <h2>4. {t("privacyPolicy.recipients.title")}</h2>

            <p>{t("privacyPolicy.recipients.intro")}</p>

            <ul>
              <li>{t("privacyPolicy.recipients.hosting")}</li>
              <li>{t("privacyPolicy.recipients.email")}</li>
              <li>{t("privacyPolicy.recipients.expo")}</li>
              <li>{t("privacyPolicy.recipients.administrators")}</li>
              <li>{t("privacyPolicy.recipients.users")}</li>
            </ul>

            <p>{t("privacyPolicy.recipients.visibility")}</p>
          </section>

          <section className="factor-card">
            <h2>5. {t("privacyPolicy.retention.title")}</h2>

            <p>{t("privacyPolicy.retention.period")}</p>

            <p>{t("privacyPolicy.retention.details")}</p>

            <p>{t("privacyPolicy.retention.deletion")}</p>
          </section>

          <section className="factor-card">
            <h2>6. {t("privacyPolicy.rights.title")}</h2>

            <p>{t("privacyPolicy.rights.intro")}</p>

            <ul>
              <li>{t("privacyPolicy.rights.access")}</li>
              <li>{t("privacyPolicy.rights.copy")}</li>
              <li>{t("privacyPolicy.rights.correction")}</li>
              <li>{t("privacyPolicy.rights.deletion")}</li>
              <li>{t("privacyPolicy.rights.restriction")}</li>
              <li>{t("privacyPolicy.rights.portability")}</li>
              <li>{t("privacyPolicy.rights.objection")}</li>
              <li>{t("privacyPolicy.rights.withdrawal")}</li>
            </ul>

            <p>
              <Trans i18nKey="privacyPolicy.rights.contact" values={{ contactEmail }} />
            </p>
          </section>

          <section className="factor-card">
            <h2>7. {t("privacyPolicy.other.title")}</h2>

            <p>{t("privacyPolicy.other.registration")}</p>

            <p>{t("privacyPolicy.other.optional")}</p>

            <p>{t("privacyPolicy.other.security")}</p>

            <p>{t("privacyPolicy.other.profiling")}</p>
          </section>

          <section className="factor-card">
            <h2>8. {t("privacyPolicy.changes.title")}</h2>

            <p>{t("privacyPolicy.changes.updates")}</p>

            <p>{t("privacyPolicy.changes.effectiveDate")}: <strong>{effectiveDate ?? t("privacyPolicy.changes.defaultDate")}</strong></p>
          </section>
        </div>
      </article>
    </main>
  );
}