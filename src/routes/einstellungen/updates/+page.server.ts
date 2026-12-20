import { APP_BAU } from '#lib/server/version.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({ bau: APP_BAU });
