"""Run after npm run build with python3 -m http.server 8765 from the project root."""
import sys

from playwright.sync_api import expect, sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome' if sys.platform == 'win32' else None, args=['--disable-webgl'])
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://127.0.0.1:8765/test/?lang=en&ed=1')
    access = page.locator('#edpanel .hf').filter(has_text='Controls · 3D model')
    expect(access.locator('input:checked')).to_have_count(4)
    expect(page.locator('.tag .pill')).to_have_count(4)
    page.evaluate("window.__card._act('frunk')")
    expect(page.locator('.scrim.show')).to_have_count(1)
    access.get_by_label('Frunk').uncheck()
    expect(page.locator('.scrim.show')).to_have_count(0)
    expect(page.locator('.tag b')).to_have_text(['Trunk', 'Charge port'])
    expect(page.locator('.status')).not_to_contain_text('Locked')
    access.get_by_label('Lock / Unlock').uncheck()
    expect(page.locator('.tag.round')).to_have_count(0)
    # With the lock hidden, the header says whether the car is locked.
    expect(page.locator('.status')).to_contain_text('Locked')
    set_lock = """state => { const c = window.__card, id = c._ent('lock'), s = c.hass.states;
      c.hass = { ...c.hass, states: { ...s, [id]: { ...s[id], state } } }; }"""
    page.evaluate(set_lock, 'unlocked')
    expect(page.locator('.alerts')).to_contain_text('Unlocked')
    expect(page.locator('.status')).not_to_contain_text('Locked')
    page.evaluate(set_lock, 'locked')
    expect(page.locator('.alerts')).not_to_contain_text('Unlocked')
    access.get_by_label('Trunk').uncheck()
    expect(page.locator('.tag b')).to_have_text(['Charge port'])
    access.get_by_label('Charge port').uncheck()
    expect(page.locator('.tag')).to_have_count(0)
    assert page.evaluate('window.__card._config.access_controls') == []
    page.evaluate("['lock', 'frunk', 'trunk', 'charge_port'].forEach(key => window.__card._act(key))")
    expect(page.locator('.scrim.show')).to_have_count(0)
    assert page.evaluate('window.__calls') == []
    access.get_by_label('Lock / Unlock').check()
    expect(page.locator('.tag.round')).to_have_count(1)
    expect(page.locator('.tag b')).to_have_count(0)

    # Keep the simulated ha-form connected without covering the card.
    page.locator('#edpanel').evaluate("panel => panel.style.display = 'none'")
    button = page.get_by_role('button', name='Controls', exact=True)
    about = page.get_by_role('button', name='About', exact=True)

    def select_menu(keys):
        page.locator('ha-form').evaluate("""(form, menu) => {
          form.dispatchEvent(new CustomEvent('value-changed', { detail: { value: { menu } } }));
        }""", keys)

    expect(button).to_be_visible()
    button.click()
    page.locator('.menu .ed').click()
    select_menu([])
    expect(button).to_be_hidden()
    expect(page.locator('.menu')).to_be_hidden()
    expect(page.locator('.root.menu-open')).to_have_count(0)
    # Without controls, a small "i" button keeps the credits and the feedback links within reach.
    expect(about).to_be_visible()
    about.click()
    expect(page.locator('.menu h2')).to_have_text('About')
    expect(page.locator('.menu .credit')).to_be_visible()
    expect(page.locator('.menu .fb a')).to_have_count(2)
    page.locator('.menu .x').click()
    expect(page.locator('.shortcuts button').first).to_be_visible()

    # The lock is on the car, the horn is a shortcut and the battery is read-only.
    select_menu(['lock', 'honk', 'battery'])
    expect(button).to_be_hidden()
    select_menu(['climate'])
    expect(button).to_be_visible()
    button.click()
    expect(page.locator('.menu .row b')).to_have_text('Temperature')
    page.locator('.menu .x').click()

    select_menu([])
    page.set_viewport_size({'width': 1200, 'height': 844})
    expect(page.locator('.menu')).to_be_visible()
    page.set_viewport_size({'width': 390, 'height': 844})
    expect(button).to_be_hidden()
    page.evaluate("window.__card.setConfig({ device_id: 'none' })")
    expect(button).to_be_visible()
    button.click()
    expect(page.locator('.menu .empty')).to_be_visible()
    page.goto('http://127.0.0.1:8765/test/?lang=en&integ=teslamate')
    page.wait_for_function('window.__card')
    expect(page.get_by_role('button', name='About', exact=True)).to_be_visible()
    assert not errors, errors
    browser.close()
