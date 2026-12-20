/** Version der App, z. B. „v0.1.0-alpha.1“. Die Desktop-Hülle setzt sie vor dem Start (desktop/main.mjs). */
export const APP_VERSION = process.env.RECHENSCHAFT_VERSION_INFO ?? 'entwicklung';

/** Commit, aus dem das Paket gebaut wurde (desktop/vorbereiten.mjs) */
export const APP_BAU = process.env.RECHENSCHAFT_BAU ?? null;
