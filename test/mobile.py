"""Run after npm run build with python3 -m http.server 8765 from the project root."""
import sys

from playwright.sync_api import expect, sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome' if sys.platform == 'win32' else None, args=['--disable-webgl'])
    page = browser.new_page(viewport={'width': 1300, 'height': 844})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto('http://127.0.0.1:8765/test/?lang=en&ed=1')
    page.evaluate('localStorage.clear()')

    def field(label):
        return page.locator('#edpanel .hf').filter(has=page.locator('.hl', has_text=label))

    def wide(): page.set_viewport_size({'width': 1300, 'height': 844})
    def phone(): page.set_viewport_size({'width': 390, 'height': 844})
    def config(): return page.evaluate('window.__card._config')
    def height(): return page.evaluate("window.__card.shadowRoot.querySelector('.root').offsetHeight")

    tags, shortcuts, rows = page.locator('.tag .pill'), page.locator('.sc .l'), page.locator('.menu .row b')

    # A control stays on the car unless it is removed there; then it is offered, unticked, in the other two lists.
    expect(tags).to_have_count(4)
    expect(field('Shortcuts').get_by_label('Lock / Unlock')).to_have_count(0)
    before = rows.all_text_contents()
    field('Controls · 3D model').get_by_label('Lock / Unlock').uncheck()
    expect(tags).to_have_count(3)
    assert rows.all_text_contents() == before
    expect(field('Controls in the menu').get_by_label('Lock / Unlock')).not_to_be_checked()
    expect(field('Shortcuts').get_by_label('Lock / Unlock')).not_to_be_checked()
    page.evaluate("window.__card._act('lock')")
    expect(page.locator('.scrim.show')).to_have_count(0)

    field('Controls in the menu').get_by_label('Lock / Unlock').check()
    expect(rows.filter(has_text='Doors')).to_have_count(1)
    field('Shortcuts').get_by_label('Lock / Unlock').check()
    expect(rows.filter(has_text='Doors')).to_have_count(0)
    expect(field('Controls in the menu').get_by_label('Lock / Unlock')).to_have_count(0)
    expect(shortcuts.last).to_have_text('Locked')
    # Unlocking still asks first.
    page.evaluate("document.getElementById('edpanel').style.display = 'none'")
    page.locator('.sc').last.click()
    expect(page.locator('.scrim.show b')).to_have_text('Unlock the car?')
    assert page.evaluate('window.__calls') == []
    page.locator('.scrim.show .yes').click()
    expect(shortcuts.last).to_have_text('Unlocked')
    expect(page.locator('.sc.warn')).to_have_count(1)
    assert page.evaluate('window.__calls.map(c => c[1])') == ['unlock']
    page.evaluate("document.getElementById('edpanel').style.display = ''")
    # Back on the car: gone from the shortcuts.
    field('Controls · 3D model').get_by_label('Lock / Unlock').check()
    expect(tags).to_have_count(4)
    expect(shortcuts.filter(has_text='ocked')).to_have_count(0)

    # Separate phone layout: starts as a copy, then each side changes on its own.
    assert 'mobile' not in config()
    page.locator('#edpanel select').filter(has=page.locator('option[value=own]')).select_option('own')
    expect(field('Phone · ')).to_have_count(4)
    c = config()
    assert c['mobile'] == {k: c[k] for k in ('access_controls', 'shortcuts', 'menu')}, c
    for name in ['Lock / Unlock', 'Frunk', 'Trunk', 'Charge port']:
        field('Phone · Controls · 3D model').get_by_label(name, exact=True).uncheck()
    field('Phone · Shortcuts').get_by_label('Lock / Unlock').check()
    field('Phone · Controls in the menu').get_by_label('Trunk', exact=True).check()
    field('Computer · Shortcuts').get_by_label('Honk').uncheck()
    expect(tags).to_have_count(4)
    expect(shortcuts.filter(has_text='Honk')).to_have_count(0)
    page.evaluate("document.getElementById('edpanel').style.display = 'none'")
    page.evaluate("window.__card._act('frunk')")
    expect(page.locator('.scrim.show')).to_have_count(1)
    phone()
    expect(page.locator('.scrim.show')).to_have_count(0)
    expect(tags).to_have_count(0)
    expect(shortcuts.filter(has_text='Honk')).to_have_count(1)
    expect(shortcuts.filter(has_text='Unlocked')).to_have_count(1)
    expect(rows.filter(has_text='Trunk')).to_have_count(1)
    page.evaluate("window.__card._act('frunk')")
    expect(page.locator('.scrim.show')).to_have_count(0)
    wide()
    expect(tags).to_have_count(4)
    expect(rows.filter(has_text='Trunk')).to_have_count(0)

    # Height: an empty phone height means the normal one, not the computer's.
    page.evaluate("document.getElementById('edpanel').style.display = ''")
    h = field('Computer · Height').locator('input'); h.fill('600px'); h.press('Tab')
    assert config()['mobile']['height'] == 'auto'
    assert height() == 600
    phone(); page.wait_for_timeout(100)
    assert height() > 700, height()
    expect(field('Phone · Height').locator('input')).to_have_value('')
    h = field('Phone · Height').locator('input'); h.fill('500px'); h.press('Tab')
    assert height() == 500
    wide(); page.wait_for_timeout(100)
    assert height() == 600

    # Back to the same layout, and separate again without losing the phone choices.
    mode = page.locator('#edpanel select').filter(has=page.locator('option[value=own]'))
    mine = config()['mobile']
    mode.select_option('same')
    assert 'mobile' not in config()
    expect(field('Phone · ')).to_have_count(0)
    phone()
    expect(tags).to_have_count(4)
    mode.select_option('own')
    assert config()['mobile'] == mine
    expect(tags).to_have_count(0)
    # In YAML, whatever is missing from "mobile" comes from the general options.
    page.evaluate("window.__card.setConfig({ shortcuts: ['honk'], mobile: { access_controls: [] } })")
    expect(tags).to_have_count(0)
    expect(shortcuts).to_have_text(['Honk'])
    assert not errors, errors
    browser.close()
