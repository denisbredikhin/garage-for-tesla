"""Run after npm run build with python3 -m http.server 8765 from the project root."""
from playwright.sync_api import expect, sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(args=['--disable-webgl'])
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://127.0.0.1:8765/test/?lang=en&ed=1')
    access = page.locator('#edpanel .hf').filter(has_text='Controls · 3D model')
    expect(access.locator('input:checked')).to_have_count(3)
    expect(page.locator('.tag .pill')).to_have_count(4)
    page.evaluate("window.__card._act('frunk')")
    expect(page.locator('.scrim.show')).to_have_count(1)
    access.get_by_label('Frunk').uncheck()
    expect(page.locator('.scrim.show')).to_have_count(0)
    expect(page.locator('.tag b')).to_have_text(['Trunk', 'Charge port'])
    access.get_by_label('Lock / Unlock').uncheck()
    expect(page.locator('.tag.round')).to_have_count(0)
    access.get_by_label('Trunk').uncheck()
    expect(page.locator('.tag b')).to_have_text(['Charge port'])
    assert page.evaluate('window.__card._config.access_controls') == []
    page.evaluate("['lock', 'frunk', 'trunk'].forEach(key => window.__card._act(key))")
    expect(page.locator('.scrim.show')).to_have_count(0)
    assert page.evaluate('window.__calls') == []
    access.get_by_label('Lock / Unlock').check()
    expect(page.locator('.tag.round')).to_have_count(1)
    expect(page.locator('.tag b')).to_have_text(['Charge port'])

    # Keep the simulated ha-form connected without covering the card.
    page.locator('#edpanel').evaluate("panel => panel.style.display = 'none'")
    button = page.get_by_role('button', name='Controls', exact=True)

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
    expect(page.locator('.menubtn')).to_be_hidden()
    assert not errors, errors
    browser.close()
