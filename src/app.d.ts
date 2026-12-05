// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface Locals {
			nutzer: {
				id: number;
				name: string;
				email: string;
				firmaId: number;
				rolle: 'admin' | 'nutzer';
				/** Reines Admin-Konto (Verwaltungs-Firma ohne Geschäftsdaten). */
				verwaltung: boolean;
			} | null;
		}
	}
}

export {};
