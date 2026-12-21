import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fensterVerwaltung } from '../../../desktop/fenster.mjs';

/** Fenster wie unter macOS: isVisible() ist nicht verlässlich, `offen` zeigt den wahren Zustand */
class Fenster extends EventEmitter {
	offen = true;
	klein = false;
	zu = false;
	deckkraft = 1;
	setOpacity = (wert: number) => void (this.deckkraft = wert);
	isVisible = () => false;
	isMinimized = () => this.klein;
	isDestroyed = () => this.zu;
	hide() {
		this.offen = false;
	}
	show() {
		this.offen = true;
		this.emit('show');
	}
	minimize() {
		this.klein = true;
		this.offen = true;
	}
	restore() {
		this.klein = false;
		this.offen = true;
		this.emit('restore');
	}
	schliesse() {
		this.zu = true;
		this.emit('closed');
	}
}
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function aufbau(wahl = {}) {
	const v = fensterVerwaltung(wahl);
	const [haupt, beleg, klein] = [new Fenster(), new Fenster(), new Fenster()];
	klein.klein = true;
	for (const f of [haupt, beleg, klein]) v.melde(f);
	const offen = () => [haupt, beleg, klein].map((f) => f.offen);
	return { v, haupt, beleg, klein, offen };
}

describe('Inhaltsfenster', () => {
	it('verbirgt alle, auch minimierte und als unsichtbar gemeldete', () => {
		const { v, haupt, klein, offen } = aufbau();
		v.verberge('sperre');
		expect(offen()).toEqual([false, false, false]);
		v.zeige('sperre', haupt);
		expect(offen()).toEqual([true, true, true]);
		expect(klein.klein).toBe(true); // bleibt im Dock
	});

	it('lässt sich während der Sperre nicht von außen zurückholen', () => {
		const { v, haupt, klein, offen } = aufbau();
		v.verberge('sperre');
		klein.restore(); // Klick im Dock
		haupt.show(); // zweiter Programmstart
		expect(offen()).toEqual([false, false, false]);
	});

	it('fasst nach, wenn macOS ein Fenster ohne Ereignis zurückholt, und hört danach auf', () => {
		const { v, haupt, beleg, offen } = aufbau({ durchsichtig: true });
		v.verberge('sperre');
		haupt.offen = true; // Ende einer Animation, kein „show“
		expect(haupt.deckkraft).toBe(0); // bis dahin nichts zu sehen
		vi.advanceTimersByTime(250);
		expect(offen()).toEqual([false, false, false]);
		v.zeige('sperre', haupt);
		vi.advanceTimersByTime(1000);
		expect(offen()).toEqual([true, true, true]);
		expect([haupt.deckkraft, beleg.deckkraft]).toEqual([1, 1]);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('verbirgt Fenster, die erst während der Sperre entstehen', () => {
		const { v } = aufbau();
		v.verberge('sperre');
		const neu = new Fenster();
		v.melde(neu);
		neu.show();
		expect(neu.offen).toBe(false);
		v.zeige('sperre');
		expect(neu.offen).toBe(true);
	});

	it('zeigt erst, wenn kein Grund mehr besteht (gesperrt während der Sicherung)', () => {
		const { v, haupt, offen } = aufbau();
		v.verberge('beenden');
		v.verberge('sperre');
		v.zeige('beenden', haupt);
		expect(offen()).toEqual([false, false, false]);
		v.zeige('sperre', haupt);
		expect(offen()).toEqual([true, true, true]);
	});

	it('holt ein minimiertes Hauptfenster nach vorn und vergisst geschlossene Fenster', () => {
		const { v, haupt, beleg } = aufbau();
		haupt.klein = true;
		beleg.schliesse();
		expect(v.anzahl()).toBe(2);
		v.verberge('sperre');
		v.zeige('sperre', haupt);
		expect([haupt.klein, haupt.offen]).toEqual([false, true]);
	});
});
