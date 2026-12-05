import { APP_VERSION } from '#lib/server/version.js';
import { aenderungenFuer } from '#lib/server/aenderungen.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
	versionen: aenderungenFuer(APP_VERSION),
	installiert: APP_VERSION
});
