import {
  applyUpdate,
  checkForUpdate,
  useUpdateState,
  type UpdateStatus,
} from '../../app/updates.ts';
import { Link } from 'wouter';
import { latestLabel } from '../../app/latestVersion.ts';
import { useData } from '../../data/dataContext.ts';
import { issueUrl, REPOSITORY_URL } from '../../lib/report.ts';
import common from '../../ui/common.module.css';
import { PRIVACY_PATH } from '../privacy/PrivacyScreen.tsx';
import { localized } from '../../lib/i18n.ts';

const t = localized({
  fr: {
    status: {
      idle: 'pas encore vérifiée',
      checking: 'recherche…',
      upToDate: 'à jour',
      downloading: 'téléchargement…',
      ready: 'prête à installer',
      installing: 'installation…',
      error: 'vérification impossible',
    },
    about: 'À propos',
    version: 'Version',
    update: 'Mise à jour',
    install: 'Installer la nouvelle version',
    installing: 'Installation de la nouvelle version…',
    check: 'Rechercher une mise à jour',
    news: 'Nouveautés',
    privacy: 'Confidentialité',
    report: 'Signaler un problème',
    reportNote:
      'Ouvre GitHub (compte nécessaire), avec la version et le type d’appareil, rien de personnel.',
    places: 'Noms de lieux :',
    licence: ', licence CC BY 4.0. Code source sur',
  },
  en: {
    status: {
      idle: 'not checked yet',
      checking: 'checking…',
      upToDate: 'up to date',
      downloading: 'downloading…',
      ready: 'ready to install',
      installing: 'installing…',
      error: 'cannot check',
    },
    about: 'About',
    version: 'Version',
    update: 'Update',
    install: 'Install the new version',
    installing: 'Installing the new version…',
    check: 'Check for an update',
    news: 'What’s new',
    privacy: 'Privacy',
    report: 'Report a problem',
    reportNote:
      'Opens GitHub (an account is needed), with the version and the kind of device, nothing personal.',
    places: 'Place names:',
    licence: ', CC BY 4.0 licence. Source code on',
  },
});

const STATUS_LABELS: Record<UpdateStatus, string> = {
  idle: t.status.idle,
  checking: t.status.checking,
  'up-to-date': t.status.upToDate,
  downloading: t.status.downloading,
  ready: t.status.ready,
  installing: t.status.installing,
  error: t.status.error,
};

/** Version of the app, what is new, manual update check, and where to report a problem. */
export function AboutSection() {
  const { status, latest } = useUpdateState();
  const label = latestLabel(latest, { version: __APP_VERSION__, commit: __APP_COMMIT__ });
  const { mode } = useData();
  const busy = status === 'checking' || status === 'downloading';
  const report = () =>
    issueUrl({
      version: __APP_VERSION__,
      commit: __APP_COMMIT__,
      mode,
      userAgent: navigator.userAgent,
      installed: window.matchMedia('(display-mode: standalone)').matches,
      screenWidth: window.innerWidth,
    });

  return (
    <section className={common.section} aria-labelledby="settings-about">
      <h2 id="settings-about" className={common.sectionTitle}>
        {t.about}
      </h2>
      <div className={`${common.card} ${common.stack}`}>
        <dl className={common.definitionList}>
          <dt>{t.version}</dt>
          <dd>
            {__APP_VERSION__}
            {__APP_COMMIT__ && ` (${__APP_COMMIT__})`}
          </dd>
          <dt>{t.update}</dt>
          <dd>
            <span role="status">
              {STATUS_LABELS[status]}
              {label && status !== 'up-to-date' ? ` · ${label}` : ''}
            </span>
          </dd>
        </dl>
        {status === 'ready' || status === 'installing' ? (
          <button
            type="button"
            className={common.button}
            onClick={() => void applyUpdate()}
            disabled={status === 'installing'}
            aria-busy={status === 'installing'}
          >
            {status === 'installing' ? t.installing : t.install}
          </button>
        ) : (
          <button
            type="button"
            className={common.buttonSoft}
            onClick={() => void checkForUpdate()}
            disabled={busy}
          >
            {t.check}
          </button>
        )}
        <Link href="/nouveautes?retour=%2Freglages%2Fa-propos" className={common.buttonSoft}>
          {t.news}
        </Link>
        {/* A page of its own, readable signed out too (src/main.tsx). */}
        <a href={PRIVACY_PATH} className={common.buttonSoft}>
          {t.privacy}
        </a>
        <a
          href={report()}
          target="_blank"
          rel="noreferrer"
          className={common.buttonSoft}
          aria-describedby="report-note"
        >
          {t.report}
        </a>
        <p id="report-note" className={common.muted}>
          {t.reportNote}
        </p>
        <p className={common.muted}>
          {t.places}{' '}
          <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
            GeoNames
          </a>
          {t.licence}{' '}
          <a href={REPOSITORY_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
          .
        </p>
      </div>
    </section>
  );
}
