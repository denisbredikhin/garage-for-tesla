import { SLOTS, COLORS, MODELS, DEFAULT_SHORTCUTS, MAX_SHORTCUTS, HIDDEN_BY_DEFAULT, ACCESS_KEYS, TAG_KEYS, detectEntities, findTeslaVehicle, integrationName, isTeslaMate } from './slots.js';
import { t, SEAT_SWAP, driverFirst } from './i18n.js';

// opções que podem ser diferentes no telemóvel. No formulário são campos soltos (mobile_…); na configuração ficam dentro de mobile: { … }
const MOBILE = ['access_controls', 'shortcuts', 'menu', 'height'], M = 'mobile_';

class GarageForTeslaCardEditor extends HTMLElement {
  setConfig(config) { this._config = Object.assign({}, config); this._render(); }
  set hass(h) { this._hass = h; this._render(); }

  _has(found, k) { return !!(found[k] || this._config.entities?.[k]); }
  // os três grupos de botões tal como o cartão os vai mostrar: cada comando num só sítio (carro > atalhos > menu)
  _lists(c, found, access) {
    const actions = Object.keys(SLOTS).filter(k => SLOTS[k].kind === 'action' && this._has(found, k));
    const car = c.access_controls || access, onCar = k => TAG_KEYS.includes(k) && car.includes(k);
    const shortcuts = (c.shortcuts || DEFAULT_SHORTCUTS.filter(k => actions.includes(k))).filter(k => !onCar(k));
    const inMenu = k => !onCar(k) && (k === 'climate' || !shortcuts.includes(k));
    const menu = c.menu || actions.filter(k => !TAG_KEYS.includes(k) && !(HIDDEN_BY_DEFAULT.includes(k) && !(k === 'steering_level' && !this._has(found, 'steering_heat'))));
    return { access_controls: car, shortcuts, menu: menu.filter(inMenu), canShortcut: actions.filter(k => !onCar(k)), canMenu: actions.filter(inMenu) };
  }

  _schema(access, pc, mob) {
    const h = this._hass, dev = this._config.device_id || findTeslaVehicle(h);
    const rhd = this._config.drive_side === 'rhd';
    const opt = k => ({ value: k, label: k === 'lock' ? t(h, 's_lock') + ' / ' + t(h, 's_unlock') : t(h, rhd && SEAT_SWAP[k] || k) });
    const many = (name, keys) => ({ name, selector: { select: { multiple: true, mode: 'list', options: driverFirst(keys, rhd).map(opt) } } });
    const buttons = (l, p) => [
      ...(access.length ? [many(p + 'access_controls', access)] : []),
      many(p + 'shortcuts', l.canShortcut), many(p + 'menu', l.canMenu),
      { name: p + 'height', selector: { text: {} } },
    ];
    return [
      { name: 'device_id', selector: { device: { filter: { manufacturer: 'Tesla' } } } },
      // só aparece quando há um carro do TeslaMate no HA e o carro escolhido não é ele
      ...(this._tmDevices(h).length && !isTeslaMate(h, dev) ? [{ name: 'teslamate_device_id', selector: { device: { filter: { integration: 'mqtt', manufacturer: 'Tesla' } } } }] : []),
      { name: 'name', selector: { text: {} } },
      { name: 'car_model', selector: { select: { mode: 'dropdown', options: Object.entries(MODELS).map(([k, m]) => ({ value: k, label: m.name })) } } },
      { type: 'grid', name: '', schema: [
        { name: 'color', selector: { select: { mode: 'dropdown', options: ((MODELS[this._config.car_model] || MODELS.model3_highland).colors || Object.keys(COLORS)).map(k => ({ value: k, label: t(h, k) })) } } },
        { name: 'interior', selector: { select: { mode: 'dropdown', options: [{ value: 'white', label: t(h, 'int_white') }, { value: 'black', label: t(h, 'int_black') }] } } },
        { name: 'theme', selector: { select: { mode: 'dropdown', options: [{ value: 'auto', label: t(h, 'ed_auto') }, { value: 'light', label: t(h, 'ed_light') }, { value: 'dark', label: t(h, 'ed_dark') }] } } },
      ] },
      { name: 'drive_side', selector: { select: { mode: 'dropdown', options: ['lhd', 'rhd'].map(k => ({ value: k, label: t(h, 'ds_' + k) })) } } },
      { name: 'charger', selector: { select: { mode: 'dropdown', options: ['plugged', 'always', 'off'].map(k => ({ value: k, label: t(h, 'wc_' + k) })) } } },
      { name: 'mobile_mode', selector: { select: { mode: 'dropdown', options: ['same', 'own'].map(k => ({ value: k, label: t(h, 'mob_' + k) })) } } },
      ...buttons(pc, ''), ...(mob ? buttons(mob, M) : []),
      { name: 'feedback', selector: { boolean: {} } },
    ];
  }

  _tmDevices(h) { return Object.keys((h && h.devices) || {}).filter(id => /tesla/i.test(h.devices[id].manufacturer || '') && isTeslaMate(h, id)); }
  // por baixo do campo "Carro": nome e integração do carro que o cartão está a usar (ex.: "K.I.T.T. · Tessie")
  _helper(s) {
    const h = this._hass, c = this._config;
    if (s.name === 'device_id') {
      const id = c.device_id || findTeslaVehicle(h), d = id && h.devices && h.devices[id]; if (!d) return '';
      const txt = [d.name_by_user || d.name, integrationName(h, id)].filter(Boolean).join(' · ');
      return (c.device_id ? '' : t(h, 'ed_auto_car') + ': ') + txt + (isTeslaMate(h, id) ? ' · ' + t(h, 'ed_readonly') : '');
    }
    if (s.name === 'teslamate_device_id') return t(h, 'ed_teslamate_help');
    if (s.name === 'charger') return t(h, 'ed_charger_help');
    if (s.name === 'drive_side') return t(h, 'ed_drive_side_help');
    if (s.name === 'mobile_mode') return c.mobile ? t(h, 'ed_mobile_mode_help') : '';
    if (s.name.endsWith('access_controls')) return this._actions ? t(h, 'ed_access_help') : '';
    if (s.name.endsWith('shortcuts')) return t(h, 'ed_shortcuts_help', { n: MAX_SHORTCUTS });
    return '';
  }

  _label(s) {
    const h = this._hass, mob = s.name.startsWith(M) && s.name !== 'mobile_mode', k = mob ? s.name.slice(M.length) : s.name;
    const txt = k === 'access_controls' ? t(h, 'menu_title') + ' · ' + t(h, 'ed_car_model')
      : t(h, 'ed_' + ({ device_id: 'device', teslamate_device_id: 'teslamate' }[k] || k));
    return this._config.mobile && MOBILE.includes(k) ? t(h, mob ? 'ed_on_mobile' : 'ed_on_computer') + ' · ' + txt : txt;
  }

  // do formulário para a configuração do cartão
  _fromForm(data) {
    const cfg = Object.assign({}, data), own = cfg.mobile_mode === 'own', had = this._config.mobile, mob = {};
    delete cfg.mobile_mode; delete cfg.mobile;
    for (const k of MOBILE) { if (cfg[M + k] !== undefined) mob[k] = cfg[M + k]; delete cfg[M + k]; }
    for (const k of Object.keys(cfg)) if (cfg[k] === '' || cfg[k] == null) delete cfg[k];
    if (own && !had) cfg.mobile = this._lastMobile || Object.fromEntries(MOBILE.filter(k => cfg[k] != null).map(k => [k, cfg[k]]));   // começa igual ao computador
    else if (own) {
      for (const k of MOBILE) if (mob[k] === '' || mob[k] == null) delete mob[k];
      if (!mob.height && cfg.height) mob.height = 'auto';   // vazio no telemóvel = altura normal, e não a do computador
      cfg.mobile = { ...had, ...mob }; if (!mob.height) delete cfg.mobile.height;
    } else if (had) this._lastMobile = had;   // se voltar a separar, não perde o que tinha escolhido
    return cfg;
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) {
      this._form = document.createElement('ha-form');
      this._form.computeLabel = s => this._label(s);
      this._form.computeHelper = s => this._helper(s);
      this._form.addEventListener('value-changed', e => {
        const cfg = this._config = this._fromForm(e.detail.value);
        this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: cfg }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    const h = this._hass, dev = this._config.device_id || findTeslaVehicle(h), found = detectEntities(h, dev);
    const data = Object.assign({ car_model: 'model3_highland', color: 'pearl_white', interior: 'white', theme: 'auto', drive_side: 'lhd', charger: 'plugged', feedback: true }, this._config);
    const access = ACCESS_KEYS.filter(k => this._has(found, k) || (k === 'charge_port' && (found.charging || data.entities?.charging)));   // só leitura (TeslaMate): a etiqueta da porta de carga vem do estado da carga
    this._actions = Object.keys(SLOTS).some(k => SLOTS[k].kind === 'action' && this._has(found, k));
    const pick = l => ({ ...(access.length ? { access_controls: l.access_controls } : {}), shortcuts: l.shortcuts, menu: l.menu });
    const c = this._config, pc = this._lists(c, found, access), mob = c.mobile && this._lists({ ...c, ...c.mobile }, found, access);
    Object.assign(data, pick(pc)); delete data.mobile;
    data.mobile_mode = mob ? 'own' : 'same';
    if (mob) {
      for (const [k, v] of Object.entries(pick(mob))) data[M + k] = v;
      const height = c.mobile.height ?? c.height; if (height && height !== 'auto') data.mobile_height = height;
    }
    this._form.hass = h; this._form.data = data; this._form.schema = this._schema(access, pc, mob);
  }
}
if (!customElements.get('garage-for-tesla-card-editor')) customElements.define('garage-for-tesla-card-editor', GarageForTeslaCardEditor);
