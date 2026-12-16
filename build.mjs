import { build } from 'esbuild';
import { copyFileSync, readdirSync, readFileSync } from 'fs';

// Keep translations in the card bundle so the Marketplace only needs one JavaScript file.
const translations = {};
for (const file of readdirSync('src/translations').sort()) {
  if (!file.endsWith('.json')) continue;
  const code = file.slice(0, -5).replaceAll('_', '-').toLowerCase();
  Intl.getCanonicalLocales(code); // Check that the filename is a valid language tag.
  if (translations[code]) throw new Error(`Duplicate translation: ${file}`);
  translations[code] = JSON.parse(readFileSync(`src/translations/${file}`, 'utf8'));
}
if (!translations.en) throw new Error('Missing src/translations/en.json');
const placeholders = text => (text.match(/\{\w+\}/g) || []).sort().join();
for (const [code, messages] of Object.entries(translations)) {
  for (const [key, text] of Object.entries(messages)) {
    const source = translations.en[key];
    if (typeof source !== 'string' || typeof text !== 'string' || placeholders(text) !== placeholders(source)) {
      throw new Error(`Check the key, text and placeholders for "${key}" in ${code}.json against en.json`);
    }
  }
}
const define = { __GFT_TRANSLATIONS__: JSON.stringify(translations) };
await build({ define, entryPoints: ['src/card.js'], bundle: true, format: 'esm', minify: true, target: 'es2021', outfile: 'dist/garage-for-tesla-card.js', legalComments: 'eof' });
copyFileSync('src/model3.glb', 'dist/garage-for-tesla-model3-highland.glb');
copyFileSync('src/model3_classic.glb', 'dist/garage-for-tesla-model3-classic.glb');
copyFileSync('src/modely_juniper.glb', 'dist/garage-for-tesla-modely-juniper.glb');
copyFileSync('src/modely_classic.glb', 'dist/garage-for-tesla-modely-classic.glb');
copyFileSync('src/models_palladium.glb', 'dist/garage-for-tesla-models-palladium.glb');
copyFileSync('src/modelx_classic.glb', 'dist/garage-for-tesla-modelx-classic.glb');
copyFileSync('src/wallconnector.glb', 'dist/garage-for-tesla-wallconnector.glb');
copyFileSync('src/supercharger.glb', 'dist/garage-for-tesla-supercharger.glb');
await build({ define, entryPoints: ['test/harness.js'], bundle: true, format: 'esm', target: 'es2021', outfile: 'test/harness.bundle.js', minify: true, supported: { 'top-level-await': true }, logLevel: 'error' });
console.log('ok');
