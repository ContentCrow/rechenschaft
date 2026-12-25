/**
 * Aussehen eines Stands: Farbe und Zeichen. Teal heißt „läuft“, Stein „abgeschlossen oder noch nicht
 * begonnen“, Ocker „zu klären“, Rot „zu spät oder Fehler“. Das Wort steht immer daneben.
 */
export type Statusart = 'laeuft' | 'ruht' | 'klaeren' | 'rot';
export type Status = [art: Statusart, zeichen: string];
