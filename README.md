# Garage for Tesla

A 3D dashboard card for Home Assistant that puts your Tesla front and centre: a real 3D model on a glass floor, tinted to match your paint, with the car's status where it belongs and every control one tap away.

> **Not affiliated with Tesla, Inc.** "Tesla", "Model 3" and "Model Y" are trademarks of Tesla, Inc. This is a free community project.

![Garage for Tesla](docs/preview-dark.png)

## What you get

- **3D car** you can rotate, with a reflective glass floor and a background that matches your paint colour.
- **Information on the car itself**: lock state on the roof, frunk and trunk at each end, charging power at the charge port, tyre pressures on a top-down view, battery and range in the header.
- **Live effects on the 3D car**: charging light under the car, energy added written on the floor next to the car while the cable is plugged in, Sentry Mode scan, open doors/frunk and low tyres blinking orange, heated seats and heated steering wheel blinking red, ventilated seats blinking blue.
- **Charger next to the car**: a Wall Connector on a pedestal while charging at a normal (AC) charger, with the handle in the charge port and the light bar showing the state (green running while charging, blue when plugged in but not charging); a Supercharger V4 while fast charging. Option to show the Wall Connector always (cable coiled when unplugged) or no charger at all.
- **Tap the Wall Connector** to see its readings (last session, total energy, temperatures, current, voltage), if you have the Tesla Wall Connector integration.
- **Your own order**: the pencil next to "Controls" lets you drag the groups and controls into the order you like. It is saved for your Home Assistant user, so it is the same on your phone and computer.
- **History**: tap the battery, range, status, location, temperatures, odometer, tyre pressures or warnings to open Home Assistant's own history for that sensor.
- **Controls menu on the right**, grouped like iOS Settings: security, climate, charging, doors & windows, quick actions. You choose which ones appear.
- **Shortcut row** under the car (lights, horn, climate, windows, frunk… you pick).
- Light and dark mode (follows Home Assistant or set it yourself).
- The card and editor follow your Home Assistant language automatically. English, French, German (by dedeyo), Portuguese and Russian are included.
- Right-hand-drive option (`drive_side: rhd`): the driver's seat and doors are on the right, and the driver's seat comes first in the menu (thanks to BashScratch).
- Safety prompts before unlocking or opening the frunk/trunk.
- Ventilated front seats (Tessie, Teslemetry, Tesla Custom Integration): tap the seat icon to switch between heating and ventilating; the icon shows which one the level buttons will use.

## Works with

The card does not log in to Tesla. It reads the entities that your Tesla integration already created in Home Assistant and finds them automatically:

| Integration | Status |
|---|---|
| [Tessie](https://www.home-assistant.io/integrations/tessie) | Tested |
| [Teslemetry](https://www.home-assistant.io/integrations/teslemetry) | Supported (same entity keys) |
| [Tesla Fleet](https://www.home-assistant.io/integrations/tesla_fleet) | Supported (same entity keys) |
| [Tesla Custom Integration](https://github.com/alandtse/tesla) | Best effort (matched by entity name) |
| [TeslaMate](https://docs.teslamate.org/docs/integrations/home_assistant) | Read only (no buttons): information only, see below |

The card editor shows which car and which integration the card is using, under the **Car** field.

### TeslaMate

TeslaMate can create the car in Home Assistant by itself (MQTT discovery, see the [TeslaMate docs](https://docs.teslamate.org/docs/integrations/home_assistant)). The card then finds it like any other Tesla:

- **TeslaMate only**: you get the 3D car with battery, range, charging, doors, frunk/trunk, tyres, temperatures and location. TeslaMate cannot send commands to the car, so there are no buttons.
- **TeslaMate and another integration** (for example Tesla Fleet): pick the car from the other integration under **Car** and the TeslaMate car under **TeslaMate data**. The information comes from TeslaMate, which updates more often; the buttons keep using the other integration.

```yaml
type: custom:garage-for-tesla-card
device_id: 0123456789abcdef            # the car from Tesla Fleet, Tessie, Teslemetry…
teslamate_device_id: fedcba9876543210  # the car created by TeslaMate
```

If something isn't detected, you can point the card to the right entity with `entities:` (see below).

<!-- ha-marketplace:exclude-start -->
## Install

**Home Assistant 2026.11 or newer**

1. Settings → Marketplace → search for **Garage for Tesla** and install it.
2. Reload the browser when asked.

Not in the search results yet? Settings → Marketplace → **Add from link** and paste `https://github.com/diogopires21-alt/garage-for-tesla`.

**Older versions of Home Assistant**: the card is also in the community store that the Marketplace replaced. Search for **Garage for Tesla** under *Dashboard*.
<!-- ha-marketplace:exclude-end -->

## Add it to a dashboard

The best fit is a dashboard (or view) in **Panel** mode so the card fills the screen:

1. Create a new dashboard, open a view, set the view type to **Panel (single card)**.
2. Add card → **Garage for Tesla**. Your car is picked automatically.

Minimal YAML:

```yaml
type: custom:garage-for-tesla-card
```

All options:

```yaml
type: custom:garage-for-tesla-card
device_id: 0123456789abcdef          # optional, first Tesla car found if empty
teslamate_device_id: fedcba987654321 # optional, the TeslaMate car: information comes from it (see TeslaMate above)
name: K.I.T.T.                       # optional, defaults to the device name
car_model: model3_highland           # model3_highland, model3_classic, modely_juniper, modely_classic, models_palladium, modelx_classic
color: pearl_white                   # only colours that exist for the chosen model (see below)
interior: white                      # white or black
theme: auto                          # auto (follow HA), light, dark
drive_side: lhd                      # lhd or rhd (right-hand drive: driver's seat and doors on the right)
charger: plugged                     # plugged (only while plugged in), always (Wall Connector also when unplugged), off
access_controls: [lock, frunk, trunk, charge_port] # controls on the 3D car, all shown by default
shortcuts: [flash, honk, climate, windows, frunk]
menu: [lock, sentry, climate, defrost, seat_fl, seat_fr, charge, charge_port, charge_limit, frunk, trunk, windows, flash, honk]
height: 720px                        # optional, full height by default
mobile:                              # optional, separate buttons on the phone (see below)
  access_controls: []
  shortcuts: [lock, climate, frunk, trunk, windows]
confirm: true                        # ask before unlock / frunk / trunk
feedback: true                       # false hides "Suggest an idea" and "Report a problem" at the end of the menu
entities:                            # optional overrides
  battery: sensor.my_car_battery
```

Models and colours (only real factory colours for each one):

| `car_model` | Car | Colours |
|---|---|---|
| `model3_highland` | Model 3 (2024+) | `pearl_white`, `stealth_grey`, `quicksilver`, `diamond_black`, `solid_black`, `ultra_red`, `deep_blue`, `marine_blue` |
| `model3_classic` | Model 3 (2017–2023) | `pearl_white`, `midnight_silver`, `silver_metallic`, `solid_black`, `deep_blue`, `red_multicoat` |
| `modely_juniper` | Model Y (2025+) | `pearl_white`, `stealth_grey`, `quicksilver`, `diamond_black`, `solid_black`, `ultra_red`, `glacier_blue`, `deep_blue`, `marine_blue`, `frost_blue`, `coastal_blue` |
| `modely_classic` | Model Y (2020–2024) | `pearl_white`, `midnight_silver`, `stealth_grey`, `quicksilver`, `solid_black`, `deep_blue`, `red_multicoat`, `ultra_red`, `midnight_cherry` |
| `models_palladium` | Model S (2021+) | `pearl_white`, `midnight_silver`, `stealth_grey`, `lunar_silver`, `solid_black`, `deep_blue`, `frost_blue`, `red_multicoat`, `ultra_red` |
| `modelx_classic` | Model X (2016–2020) | `pearl_white`, `midnight_silver`, `silver_metallic`, `titanium`, `solid_black`, `obsidian_black`, `deep_blue`, `red_multicoat` |

Control keys (for `shortcuts:`, `menu:` and `entities:`): `lock, sentry, valet, climate, defrost, steering_heat, steering_level, seat_fl, seat_fr, seat_rl, seat_rr, charge, charge_port, charge_limit, charge_amps, frunk, trunk, windows, flash, honk, wake, homelink, boombox, keyless`.

On narrow cards, clear every checkbox under **Controls in the menu** or set `menu: []` to remove the **Controls** button. A small **i** button takes its place, with the 3D model credits and the links to suggest an idea or report a problem. Leave out `menu` to use the default controls.

Under **Controls · 3D model**, choose which buttons appear on the car. For example, `access_controls: [lock]` keeps only the lock/unlock button. Use `access_controls: []` to hide all four. A button you remove from the car can go in the shortcuts or in the menu instead: tick it there, or add its key to `shortcuts:` or `menu:`. If you don't, it is hidden. With the lock hidden, the top of the card says whether the car is locked. With the charge port hidden, the charging power (kW) is shown on the floor, under the energy added. The open-trunk and open-port indicators still work. This setting only affects this card and does not change Home Assistant permissions.

### Separate buttons on the phone

Set **Phone layout** to **Separate** to choose other buttons for the phone, for example a clean 3D car on the phone and every button on the computer. In YAML, use `mobile:` with any of `access_controls`, `shortcuts`, `menu` and `height`. Anything you leave out is the same as on the computer (`height: auto` goes back to the normal height).

The card looks at its own width, not at the device: below 860 px it uses the phone version, so a narrow column on a computer or a tablet held upright uses it too.

### Info keys

The card finds these sensors by itself with Tessie, Teslemetry, Tesla Fleet and the Tesla Custom Integration. It also finds them in the car that TeslaMate creates. If yours come from somewhere else (for example Fleet Telemetry over MQTT), point the card to them under `entities:` with the keys below. Use the entity type shown: the card reads the state exactly as described.

| Key | Entity | What the card expects |
|---|---|---|
| `battery` | `sensor` | Battery level in % |
| `range` | `sensor` | Range, with its unit (km or mi) |
| `charging` | `sensor` | Charging state as text: `charging`, `starting`, `complete`, `stopped`, `disconnected` (any case) |
| `charge_power` | `sensor` | Charging power (kW), shown at the charge port while charging |
| `charge_rate` | `sensor` | Charging speed (km/h or mi/h). Not shown yet |
| `time_to_full` | `sensor` | When charging ends: a date/time (`device_class: timestamp`) or minutes left (or hours, with unit `h`) |
| `energy_added` | `sensor` | Energy added in this session (kWh), written on the floor next to the car while the cable is plugged in |
| `cable` | `binary_sensor` | Charge cable plugged in: `on` = plugged, `off` = not plugged. **Not** `charge_port`: that one is the charge port door control (a `cover`) |
| `fast_charger` | `binary_sensor` | Fast (DC) charging: `on` = fast. Shows the Supercharger instead of the Wall Connector |
| `charger_type` | `sensor` | Charger type: `Supercharger`, CCS or CHAdeMO = fast; `ACSingleWireCAN` = Wall Connector |
| `charger_current` | `sensor` | Current through the car's own charger (A). About 0 A while charging means fast charging |
| `wall_connector` | `sensor` | Optional: the state sensor of your Wall Connector (Tesla Wall Connector integration). An `error` state turns its light red. If you have more than one Wall Connector, it also chooses which one opens when you tap the charger |
| `odometer` | `sensor` | Odometer, with its unit |
| `inside_temp`, `outside_temp` | `sensor` | Temperatures in °C or °F |
| `tpms_fl`, `tpms_fr`, `tpms_rl`, `tpms_rr` | `sensor` | Tyre pressure (front left, front right, rear left, rear right), with its unit (bar or psi) |
| `tpms_warn_fl`, `tpms_warn_fr`, `tpms_warn_rl`, `tpms_warn_rr` | `binary_sensor` | Low tyre pressure warning: `on` = low |
| `shift` | `sensor` | Gear: `P`, `R`, `N`, `D` (any case). `D`, `R` or `N` shows "Driving" |
| `speed` | `sensor` | Speed, with its unit, shown while driving |
| `location` | `device_tracker` | `home` or `not_home`. Any other zone name is shown as it is |
| `online` | `binary_sensor` | Car awake: `on` = awake, `off` = asleep |
| `update` | `update` | Software update: `on` = an update is available |
| `door_df`, `door_dr`, `door_pf`, `door_pr` | `binary_sensor` | Doors (driver front, driver rear, passenger front, passenger rear): `on` = open |

Example with the charge cable and the location set by hand:

```yaml
type: custom:garage-for-tesla-card
entities:
  cable: binary_sensor.my_car_charge_cable    # on/off sensor, not the charge port door
  location: device_tracker.my_car_location   # home / not_home
```

## Translations

The card uses the language in your Home Assistant profile. For example, both `fr-CA` and `fr-FR` use French. If a translation is missing, the card tries the parent language and then English. There is no extra YAML setting.

### Add a language

1. Copy [en.json](src/translations/en.json) into the same folder using the Home Assistant language code as the filename, for example `es.json`. A regional file such as `es-MX.json` can contain just the keys that differ from `es.json`.
2. Translate the values. Keep the keys and placeholders such as `{time}` and `{limit}`. You can move the placeholders to suit the sentence. An empty string intentionally hides the text. Omit a key to use its fallback.
3. Run `npm ci` and `npm run build`. The build checks the keys and placeholders and bundles every translation into the JavaScript file. No registration or extra downloads are needed.
4. Run `python3 -m http.server 8765 --bind 127.0.0.1` from the project root and open `http://127.0.0.1:8765/test/?lang=es&ed=1` with your language code. With Playwright for Python and Chromium installed, run `python3 test/i18n.py` in another terminal to check language switching and fallback.

## Ideas and problems

At the end of the controls menu there are two links, **Suggest an idea** and **Report a problem**. They open a form on GitHub with the card version already filled in (for problems also the 3D model, the integration, the Home Assistant version and the browser or app). The card sends nothing by itself: you see everything first and you decide whether to submit it. Your car's name, licence plate, location and entity names are not included.

You can also [open the forms here](https://github.com/diogopires21-alt/garage-for-tesla/issues/new/choose).

## Credits

3D models (compressed for the web, rotated and with renamed materials; the paint and seats are recoloured at runtime):

- Model 3 (2024+): ["2024 Tesla Model 3"](https://sketchfab.com/3d-models/2024-tesla-model-3-fd22be415215453693d67e33aa7812d0) by **RBLXSupercars**, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Model 3 (2017–2023): ["Tesla M3 model"](https://sketchfab.com/3d-models/tesla-m3-model-3a602469d7874d1397efa67182198705) by **wintrez**, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Model Y (2025+): ["2025 Tesla Model Y"](https://sketchfab.com/3d-models/2025-tesla-model-y-619601e7800d418da5922c4fa7833f74) by **BloxBloger**, [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). **Non-commercial use only**: you can use it freely at home, but not in anything sold or used commercially.
- Model Y (2020–2024): ["Tesla Model Y 2021"](https://sketchfab.com/3d-models/tesla-model-y-2021-c0a86cac582d4b33aba0fb1b1912d970) by **763468712**, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: paint holes and inward-facing panels fixed, glass made see-through, a centre screen added, and the mesh simplified.
- Model S (2021+): ["Tesla Model S Plaid"](https://sketchfab.com/3d-models/tesla-model-s-plaid-9de8855fae324e6cbbb83c9b5288c961) by **Lals**, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: parts sorted into paint, glass, lights, wheels, seats and trim (it came all in one colour), glass made see-through and the paint smoothed.
- Model X (2016–2020): ["TESLA MODEL X (Part 1)"](https://sketchfab.com/3d-models/tesla-model-x-part-1-b69c8d8f607e4822b93eaf277bd36588) by **Number1FanGuy98**, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified: new materials and colours (it came all in black), hidden duplicate faces removed and the mesh simplified.

Other:

- Wall Connector, pedestal and Supercharger V4: made from scratch for this card (from Tesla's published dimensions), [MIT licence](LICENSE) like the code.
- 3D engine: [three.js](https://threejs.org) (MIT).
- Font for the energy on the floor: [Inter](https://github.com/rsms/inter) Light by The Inter Project Authors, [SIL Open Font License 1.1](third-party/Inter-OFL.txt) (only the characters it needs are embedded).
- Code: [MIT licence](LICENSE). The 3D models and the font keep their own licences: see [third-party](third-party/README.md).

## Roadmap

- More 3D models (Model X, Cybertruck) so you can pick yours.
- Open windows shown on the 3D model.
- Steering wheel on the right on the 3D model, for right-hand-drive cars.
- Map card with the car's location.
