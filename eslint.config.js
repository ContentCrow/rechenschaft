import prettier from 'eslint-config-prettier';
import path from 'node:path';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, includeIgnoreFile } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';

// Auch die .gitignore der Unterordner: desktop/ enthält Build-Kopie (app/), Pakete (paket/) und restic
const gitignores = ['.gitignore', 'desktop/.gitignore', 'desktop/werkzeug/.gitignore'].map(
	(datei) => path.resolve(import.meta.dirname, datei)
);

export default defineConfig(
	...includeIgnoreFile(gitignores, { gitignoreResolution: true }),
	js.configs.recommended,
	ts.configs.recommended,
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	{
		languageOptions: { globals: { ...globals.browser, ...globals.node } },
		rules: {
			// typescript-eslint strongly recommend that you do not use the no-undef lint rule on TypeScript projects.
			// see: https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
			'no-undef': 'off'
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser
			}
		}
	},
	{
		rules: {
			// Keine Browser-Dialoge: stattdessen frage()/mitBestaetigung() aus #lib/bestaetigung.svelte
			// (siehe CLAUDE.md, Abschnitt „Dialoge“)
			'no-alert': 'error',
			// Felder weglassen per Rest-Destrukturierung: const { id: _id, ...rest } = zeile
			'@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }]
		}
	},
	{
		// Electron-Preloads laufen in der Sandbox als CommonJS (desktop/*.cjs)
		files: ['**/*.cjs'],
		rules: { '@typescript-eslint/no-require-imports': 'off' }
	}
);
