"""Run after npm run build with python3 -m http.server 8765 at the project root."""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

translations = Path(__file__).resolve().parents[1] / 'src' / 'translations'
english = json.loads((translations / 'en.json').read_text(encoding='utf-8'))
for code in ('de', 'fr', 'pt', 'ru'):
    messages = json.loads((translations / f'{code}.json').read_text(encoding='utf-8'))
    assert messages.keys() == english.keys(), code
    assert all(messages[key] or not text for key, text in english.items()), code

with sync_playwright() as p:
    # The translations and interactions can be tested without a GPU.
    browser = p.chromium.launch(channel='chrome' if sys.platform == 'win32' else None, args=['--disable-webgl'])
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://127.0.0.1:8765/test/?lang=fr-CA&ed=1&chg=charging&ttf=min&door=1&ds=rhd')
    page.wait_for_function('window.__card')

    def change_language(language, fallback='en'):
        page.evaluate("""([language, fallback]) => {
          const card = window.__card;
          card.hass = { ...card.hass, locale: { language }, language: fallback };
          document.querySelector('garage-for-tesla-card-editor').hass = card.hass;
        }""", [language, fallback])

    def text(selector):
        return page.locator(selector).first.text_content()

    assert text('.menu h2') == 'Commandes'
    assert '80 % dans 1 h 25 min' in text('.status')
    assert '1 porte ouverte' in text('.alerts')
    assert text('.row:has(.seg) b') == 'Siège conducteur'
    assert text('#edpanel .hl') == 'Véhicule'
    assert 'Blanc nacré' in text('#edpanel')
    page.evaluate('window.__card._wcPanel(true)')
    assert text('.wcs .wr .l') == 'Dernière session'
    page.evaluate('window.__card._wcPanel(false)')

    page.evaluate("window.__card._act('trunk')")
    assert text('[role=alertdialog] p') == ''
    change_language('de-AT')
    assert text('.menu h2') == 'Steuerung'
    assert text('[role=alertdialog] .no') == 'Abbrechen'
    assert text('#edpanel .hl') == 'Auto'
    change_language('FR_fr', 'de')
    assert text('[role=alertdialog] .no') == 'Annuler'
    page.locator('[role=alertdialog] .no').click()
    assert page.evaluate('window.__calls') == []

    page.evaluate("window.__card._act('frunk')")
    change_language('pt-PT')
    page.locator('[role=alertdialog] .yes').click()
    page.wait_for_function('window.__card._st("frunk").state === "open"')
    assert [call[1] for call in page.evaluate('window.__calls')] == ['open_cover']

    for tag, title in [('pt-BR', 'Controlos'), ('deferred', 'Controls'), ('en', 'Controls')]:
        change_language(tag)
        assert text('.menu h2') == title
        assert page.locator('.menu').get_attribute('aria-label') == title
    change_language('ru-RU')
    assert text('.menu h2') == 'Управление'
    assert text('#edpanel .hl') == 'Автомобиль'

    page.evaluate("window.__card.setConfig({ device_id: 'none' })")
    assert 'Tesla не найдена' in text('.empty')
    change_language(None, 'fr')
    assert 'Aucune Tesla détectée' in text('.empty')
    assert text('.menubtn span') == 'Commandes'
    assert not errors, errors
    browser.close()
