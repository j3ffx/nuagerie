import { useState } from 'react';
import common from '../ui/common.module.css';
import { Logo } from '../ui/Logo.tsx';
import styles from './Banner.module.css';
import { latestLabel } from './latestVersion.ts';
import { applyUpdate, useUpdateState } from './updates.ts';
import { localized } from '../lib/i18n.ts';

const t = localized({
  fr: {
    title: 'Nouvelle version',
    available: 'disponible',
    install: 'Installer',
    installing: 'Installation…',
    later: 'Plus tard',
  },
  en: {
    title: 'New version',
    available: 'available',
    install: 'Install',
    installing: 'Installing…',
    later: 'Later',
  },
});

/** Offers to load a newer version once it is downloaded; never reloads by itself. */
export function UpdateBanner() {
  const { status, latest } = useUpdateState();
  const label = latestLabel(latest, { version: __APP_VERSION__, commit: __APP_COMMIT__ });
  const [dismissed, setDismissed] = useState(false);
  const installing = status === 'installing';
  if ((status !== 'ready' && !installing) || dismissed) return null;

  return (
    <div className={styles.banner} role="status">
      <Logo size={32} />
      <span className={styles.text}>
        <span className={styles.title}>{t.title}</span>
        <span className={styles.subtitle}>{label ?? t.available}</span>
      </span>
      <button
        type="button"
        className={`${common.button} ${styles.action}`}
        onClick={() => void applyUpdate()}
        disabled={installing}
        aria-busy={installing}
      >
        {installing ? t.installing : t.install}
      </button>
      <button
        type="button"
        className={styles.close}
        hidden={installing}
        onClick={() => setDismissed(true)}
        aria-label={t.later}
      >
        ×
      </button>
    </div>
  );
}
