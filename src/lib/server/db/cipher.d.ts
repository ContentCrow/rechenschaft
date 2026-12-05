// better-sqlite3-multiple-ciphers hat dieselbe API wie better-sqlite3, bringt aber keine Typen mit.
declare module 'better-sqlite3-multiple-ciphers' {
	import Database from 'better-sqlite3';
	export default Database;
}
