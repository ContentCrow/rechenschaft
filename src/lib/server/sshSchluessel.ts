/**
 * SSH-Schlüsselpaar (ed25519) im OpenSSH-Format, ganz im Speicher erzeugt. ssh-keygen könnte den
 * privaten Teil nur in eine Datei schreiben – nach einem Absturz läge er im Klartext im Temp-Ordner.
 * Aufbau: https://github.com/openssh/openssh-portable/blob/master/PROTOCOL.key
 */
import { generateKeyPairSync, randomBytes } from 'node:crypto';

const ART = 'ssh-ed25519';

const zahl = (n: number) => {
	const b = Buffer.alloc(4);
	b.writeUInt32BE(n);
	return b;
};
/** Länge (4 Byte) und Inhalt */
const feld = (x: string | Buffer) => {
	const b = Buffer.isBuffer(x) ? x : Buffer.from(x, 'utf8');
	return Buffer.concat([zahl(b.length), b]);
};

export function erzeugeSshSchluessel(kommentar = 'rechenschaft-sicherung'): {
	privat: string;
	oeffentlich: string;
} {
	const jwk = generateKeyPairSync('ed25519').privateKey.export({ format: 'jwk' });
	const oeffentlich = Buffer.from(jwk.x!, 'base64url');
	const geheim = Buffer.from(jwk.d!, 'base64url');
	const oeffentlicherTeil = Buffer.concat([feld(ART), feld(oeffentlich)]);

	// Zweimal dieselbe Zufallszahl: daran erkennt OpenSSH, dass richtig entschlüsselt wurde
	const pruefzahl = randomBytes(4);
	let privaterTeil = Buffer.concat([
		pruefzahl,
		pruefzahl,
		oeffentlicherTeil,
		feld(Buffer.concat([geheim, oeffentlich])),
		feld(kommentar)
	]);
	const rest = (8 - (privaterTeil.length % 8)) % 8;
	privaterTeil = Buffer.concat([privaterTeil, Buffer.from([1, 2, 3, 4, 5, 6, 7].slice(0, rest))]);

	const inhalt = Buffer.concat([
		Buffer.from('openssh-key-v1\0', 'latin1'),
		feld('none'), // Verschlüsselung: keine, der Schlüssel liegt in der verschlüsselten Datenbank
		feld('none'),
		feld(''),
		zahl(1),
		feld(oeffentlicherTeil),
		feld(privaterTeil)
	]);
	return {
		privat: [
			'-----BEGIN OPENSSH PRIVATE KEY-----', // gitleaks:allow (nur die Kopfzeile)
			...inhalt.toString('base64').match(/.{1,70}/g)!,
			'-----END OPENSSH PRIVATE KEY-----',
			''
		].join('\n'),
		oeffentlich: `${ART} ${oeffentlicherTeil.toString('base64')} ${kommentar}`
	};
}
