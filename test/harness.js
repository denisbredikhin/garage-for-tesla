// Banco de ensaio: simula o Home Assistant (ha-card, ha-icon, hass) para ver o cartão fora do HA
import mdi from './icons.js';
import { MODELS, COLORS } from '../src/slots.js';
import { lang, languages, locale, t } from '../src/i18n.js';

const camel = n => 'mdi' + n.replace(/^mdi:/, '').split('-').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join('');
class HaIcon extends HTMLElement {
  static get observedAttributes() { return ['icon']; }
  constructor() { super(); this.attachShadow({ mode: 'open' }); }
  connectedCallback() { this._r(); }
  attributeChangedCallback() { this._r(); }
  _r() { const d = mdi[camel(this.getAttribute('icon') || '')] || ''; this.shadowRoot.innerHTML = `<style>:host{display:inline-flex;width:var(--mdc-icon-size,24px);height:var(--mdc-icon-size,24px)}svg{width:100%;height:100%;fill:currentColor}</style><svg viewBox="0 0 24 24"><path d="${d}"/></svg>`; }
}
customElements.define('ha-icon', HaIcon);
customElements.define('ha-card', class extends HTMLElement { connectedCallback() { this.style.display = 'block'; } });
// imitação simples do ha-form do HA: só para ver o editor do cartão no simulador
class HaForm extends HTMLElement {
  set hass(h) { this._h = h; } set data(d) { this._d = d; this._r(); } set schema(s) { this._s = s; this._r(); }
  _r() {
    if (!this._s || !this._d || !this._h) return;
    const flat = []; for (const f of this._s) f.type === 'grid' ? flat.push(...f.schema) : flat.push(f);
    this.innerHTML = '';
    for (const f of flat) {
      const w = document.createElement(f.selector?.select?.multiple ? 'div' : 'label'); w.className = 'hf';
      const lab = document.createElement('span'); lab.className = 'hl'; lab.textContent = this.computeLabel ? this.computeLabel(f) : f.name; w.appendChild(lab);
      const sel = f.selector || {}, v = this._d[f.name];
      const set = val => { const d = { ...this._d }; if (val === '' || val == null) delete d[f.name]; else d[f.name] = val; this._d = d; this.dispatchEvent(new CustomEvent('value-changed', { detail: { value: d } })); };
      let el;
      if (sel.device) {
        el = document.createElement('select'); const flt = sel.device.filter || {};
        const ok = id => { const d = this._h.devices[id]; if (flt.manufacturer && d.manufacturer !== flt.manufacturer) return false; if (flt.integration) return Object.values(this._h.entities).some(e => e.device_id === id && e.platform === flt.integration); return true; };
        el.innerHTML = '<option value="">—</option>' + Object.keys(this._h.devices).filter(ok).map(id => `<option value="${id}"${id === v ? ' selected' : ''}>${this._h.devices[id].name_by_user || this._h.devices[id].name}</option>`).join('');
        el.onchange = () => set(el.value);
      } else if (sel.select && sel.select.multiple) {
        el = document.createElement('div'); el.className = 'hm';
        for (const option of sel.select.options) {
          const label = document.createElement('label'), input = document.createElement('input');
          input.type = 'checkbox'; input.checked = (v || []).includes(option.value);
          input.onchange = () => set(input.checked ? [...(v || []), option.value] : v.filter(k => k !== option.value));
          label.append(input, ' ' + option.label); el.appendChild(label);
        }
      } else if (sel.select) {
        el = document.createElement('select');
        el.innerHTML = sel.select.options.map(o => `<option value="${o.value}"${o.value === v ? ' selected' : ''}>${o.label}</option>`).join('');
        el.onchange = () => set(el.value);
      } else if (sel.boolean) {
        el = document.createElement('input'); el.type = 'checkbox'; el.checked = !!v; el.onchange = () => set(el.checked);
      } else { el = document.createElement('input'); el.value = v || ''; el.onchange = () => set(el.value); }
      w.appendChild(el);
      const hp = this.computeHelper ? this.computeHelper(f) : '';
      if (hp) { const h = document.createElement('small'); h.className = 'hh'; h.textContent = hp; w.appendChild(h); }
      this.appendChild(w);
    }
  }
}
customElements.define('ha-form', HaForm);

const q = new URLSearchParams(location.search);
const demo = document.getElementById('demo');
// no mockup publicado o .glb vai embutido (o alojamento não serve .glb)
// cada modelo num ficheiro à parte (car-model-<chave>.js), carregado só quando é escolhido
const GLB = window.CAR_GLB_B64S || (window.CAR_GLB_B64S = {});
if (window.CAR_GLB_B64) GLB.model3_highland = window.CAR_GLB_B64;
const MOCK = !!window.CAR_GLB_B64;
const bufs = {};
const glbFor = key => new Promise(res => {
  if (!MOCK) return res({});
  const done = () => res({ model_buffer: bufs[key] ||= Uint8Array.from(atob(GLB[key]), c => c.charCodeAt(0)).buffer });
  if (GLB[key]) return done();
  const sc = document.createElement('script'); sc.src = './car-model-' + key + '.js'; sc.onload = done; document.head.appendChild(sc);
});
let extra = {};
const MODEL = q.get('model') || 'model3_highland';
const DEV = 'dev_kitt';
const P = 'k_i_t_t_';
// [domínio.object_id, translation_key, estado, atributos]
// integ: tessie (por omissão) | custom (Tesla Custom) | teslamate (só TeslaMate) | fleet_tm (Tesla Fleet + TeslaMate)
let INTEG = q.get('integ') || 'tessie', CUSTOM = INTEG === 'custom';   // no mockup muda com a opção "Integração"
const TC_STATE = { charging: 'Charging', complete: 'Complete', stopped: 'Stopped', disconnected: 'Disconnected' };
// ?fast=1: carga rápida (Supercharger): o carregador do carro fica a 0 A e a potência é alta
let FAST = q.get('fast') === '1';
// Tesla Custom: o tipo de carregador vem nos atributos do sensor do cabo (como no HA do Diogo)
const tcFast = on => ({ fast_charger_present: !!(on && FAST), fast_charger_brand: on ? 'Tesla' : '<invalid>', fast_charger_type: !on ? '<invalid>' : FAST ? 'Supercharger' : 'ACSingleWireCAN' });
const FRONT_COOL_HEAT =['Off', 'Heat Low', 'Heat Medium', 'Heat High', 'Auto', 'Cool Low', 'Cool Medium', 'Cool High'];
const mkE = () => [
  ['sensor.' + P + 'nivel_da_bateria', 'charge_state_usable_battery_level', q.get('bat') || '78', { unit_of_measurement: '%' }],
  ['sensor.' + P + 'autonomia_da_bateria', 'charge_state_battery_range', q.get('rng') || '412', { unit_of_measurement: 'km' }],
  ...(CUSTOM ? [] : [['sensor.' + P + 'a_carregar', 'charge_state_charging_state', q.get('chg') || 'disconnected', {}]]),
  ['sensor.' + P + 'potencia_do_carregador', 'charge_state_charger_power', FAST ? '148' : '10.8', { unit_of_measurement: 'kW' }],
  ['sensor.' + P + 'corrente_do_carregador', 'charge_state_charger_actual_current', FAST ? '0' : '16', { unit_of_measurement: 'A' }],
  ['sensor.' + P + 'taxa_de_carregamento', 'charge_state_charge_rate', '62', { unit_of_measurement: 'km/h' }],
  CUSTOM ? ['sensor.' + P + 'energy_added', null, q.get('kwh') || '22.4', { unit_of_measurement: 'kWh' }] : ['sensor.' + P + 'energia_de_carga_adicionada', 'charge_state_charge_energy_added', q.get('kwh') || '22.4', { unit_of_measurement: 'kWh' }],
  // como o Tessie/Teslemetry/Tesla Fleet: hora de fim (timestamp); ?ttf=min → formato antigo em minutos
  CUSTOM
    ? ['sensor.' + P + 'time_charge_complete', null, new Date(Date.now() + 59 * 60000 + 30000).toISOString().replace(/\.\d+Z$/, '+00:00'), { device_class: 'timestamp' }]
    : q.get('ttf') === 'min'
    ? ['sensor.' + P + 'tempo_ate_a_carga_completa', 'charge_state_minutes_to_full_charge', '85', { unit_of_measurement: 'min' }]
    : ['sensor.' + P + 'tempo_ate_a_carga_completa', 'charge_state_minutes_to_full_charge', new Date(Date.now() + 59 * 60000 + 30000).toISOString().replace(/\.\d+Z$/, '+00:00'), { device_class: 'timestamp' }],
  CUSTOM
    ? ['binary_sensor.' + P + 'charger', null, q.get('chg') && q.get('chg') !== 'disconnected' ? 'on' : 'off', { device_class: 'plug', charging_state: TC_STATE[q.get('chg') || 'disconnected'] || 'Disconnected', ...tcFast(q.get('chg') && q.get('chg') !== 'disconnected') }]
    : ['binary_sensor.' + P + 'cabo_de_carregamento', 'charge_state_conn_charge_cable', q.get('chg') && q.get('chg') !== 'disconnected' ? 'on' : 'off', {}],
  ['sensor.' + P + 'odometro', 'vehicle_state_odometer', '23418', { unit_of_measurement: 'km' }],
  ['sensor.' + P + 'temperatura_interior', 'climate_state_inside_temp', '19.5', { unit_of_measurement: '°C' }],
  ['sensor.' + P + 'temperatura_exterior', 'climate_state_outside_temp', '14', { unit_of_measurement: '°C' }],
  ['sensor.' + P + 'pressao_do_pneu_dianteiro_esquerdo', 'vehicle_state_tpms_pressure_fl', '2.9', { unit_of_measurement: 'bar' }],
  ['sensor.' + P + 'pressao_do_pneu_dianteiro_direito', 'vehicle_state_tpms_pressure_fr', '2.9', { unit_of_measurement: 'bar' }],
  ['sensor.' + P + 'pressao_do_pneu_traseiro_esquerdo', 'vehicle_state_tpms_pressure_rl', q.get('tw') ? '2.4' : '2.9', { unit_of_measurement: 'bar' }],
  ['sensor.' + P + 'pressao_do_pneu_traseiro_direito', 'vehicle_state_tpms_pressure_rr', '3.0', { unit_of_measurement: 'bar' }],
  ['binary_sensor.' + P + 'aviso_de_pressao_do_pneu_traseiro_esquerdo', 'vehicle_state_tpms_soft_warning_rl', q.get('tw') ? 'on' : 'off', {}],
  ['sensor.' + P + 'estado_da_caixa', 'drive_state_shift_state', 'p', {}],
  ['sensor.' + P + 'velocidade', 'drive_state_speed', '0', { unit_of_measurement: 'km/h' }],
  ['device_tracker.' + P + 'localizacao', 'location', 'home', {}],
  ['binary_sensor.' + P + 'estado', 'state', 'on', {}],
  ['update.' + P + 'atualizacao', 'update', 'off', {}],
  ['binary_sensor.' + P + 'porta_da_frente_do_condutor', 'vehicle_state_df', q.get('door') ? 'on' : 'off', {}],
  ['binary_sensor.' + P + 'porta_traseira_do_condutor', 'vehicle_state_dr', q.get('doors') ? 'on' : 'off', {}],
  ['binary_sensor.' + P + 'porta_da_frente_do_passageiro', 'vehicle_state_pf', q.get('doors') ? 'on' : 'off', {}],
  ['binary_sensor.' + P + 'porta_traseira_do_passageiro', 'vehicle_state_pr', q.get('doors') ? 'on' : 'off', {}],
  ['lock.' + P + 'fechadura', 'vehicle_state_locked', q.get('lock') || 'locked', {}],
  ['switch.' + P + 'modo_sentinela', 'vehicle_state_sentry_mode', q.get('sentry') === 'on' ? 'on' : 'off', {}],   // tudo desligado por omissão (pedido do Diogo, 27/11/2026); ?sentry=on liga
  ['switch.' + P + 'modo_valet', 'vehicle_state_valet_mode', 'off', {}],
  // ?integ=custom imita a Tesla Custom Integration: sem TURN_ON/TURN_OFF, só set_hvac_mode (issue #1); por omissão imita o Tessie
  q.get('integ') === 'custom'
    ? ['climate.' + P + 'hvac_climate_system', 'primary', q.get('clim') || 'off', { hvac_modes: ['heat_cool', 'off'], supported_features: 25, temperature: 21, min_temp: 15, max_temp: 28, target_temp_step: .5, current_temperature: 19.5 }]
    : ['climate.' + P + 'climatizacao', 'primary', q.get('clim') || 'off', { hvac_modes: ['heat_cool', 'off'], supported_features: 401, temperature: 21, min_temp: 15, max_temp: 28, target_temp_step: .5, current_temperature: 19.5 }],
  ['switch.' + P + 'modo_de_descongelacao', 'climate_state_defrost_mode', 'off', {}],
  // Tesla Custom (carros mais novos): sem interruptor do volante, só o nível (select), e bancos da frente com ventilação (opções Heat/Cool, com maiúsculas); sem translation_key
  ...(CUSTOM ? [
    ['select.' + P + 'heated_steering_wheel', null, q.get('wheel') ? 'High' : 'Off', { options: ['Off', 'Low', 'High', 'Auto'] }],
    ['select.' + P + 'heated_seat_left', null, q.get('sfl') || 'Off', { options: FRONT_COOL_HEAT }],
    ['select.' + P + 'heated_seat_right', null, q.get('sfr') || 'Off', { options: FRONT_COOL_HEAT }],
  ] : [
    ['switch.' + P + 'aquecedor_do_volante', 'climate_state_steering_wheel_heater', q.get('wheel') ? 'on' : 'off', {}],
    ['select.' + P + 'aquecedor_do_assento_esquerdo', 'climate_state_seat_heater_left', q.get('sfl') || 'off', { options: ['off', 'low', 'medium', 'high'] }],
    ['select.' + P + 'aquecedor_do_assento_direito', 'climate_state_seat_heater_right', q.get('sfr') || 'off', { options: ['off', 'low', 'medium', 'high'] }],
    // Tessie/Teslemetry: ventilação dos bancos da frente numa entidade à parte
    ['select.' + P + 'ventilacao_do_assento_esquerdo', 'climate_state_seat_fan_front_left', q.get('cfl') || 'off', { options: ['off', 'low', 'medium', 'high'] }],
    ['select.' + P + 'ventilacao_do_assento_direito', 'climate_state_seat_fan_front_right', q.get('cfr') || 'off', { options: ['off', 'low', 'medium', 'high'] }],
  ]),
  ['select.' + P + 'aquecedor_do_assento_traseiro_da_esquerda', 'climate_state_seat_heater_rear_left', q.get('srl') || 'off', { options: ['off', 'low', 'medium', 'high'] }],
  ['select.' + P + 'aquecedor_do_assento_traseiro_da_direita', 'climate_state_seat_heater_rear_right', q.get('srr') || 'off', { options: ['off', 'low', 'medium', 'high'] }],
  CUSTOM ? ['switch.' + P + 'charger', null, q.get('chg') === 'charging' ? 'on' : 'off', {}] : ['switch.' + P + 'carregar', 'charge_state_charging_state', q.get('chg') === 'charging' ? 'on' : 'off', {}],
  ['cover.' + P + 'porta_da_porta_de_carregamento', 'charge_state_charge_port_door_open', q.get('port') ? 'open' : 'closed', {}],
  ['number.' + P + 'limite_de_carga', 'charge_state_charge_limit_soc', '80', { min: 50, max: 100, step: 1, unit_of_measurement: '%' }],
  ['number.' + P + 'corrente_de_carga', 'charge_state_charge_current_request', '16', { min: 5, max: 32, step: 1, unit_of_measurement: 'A' }],
  // frunk: em todas as integrações só abre (supported_features 1 = OPEN); bagageira: Tessie abre e fecha (3), Tesla Custom sem porta elétrica só abre (1)
  ['cover.' + P + 'bagageira_dianteira', 'vehicle_state_ft', q.get('frunk') ? 'open' : 'closed', { supported_features: 1 }],
  ['cover.' + P + 'bagageira', 'vehicle_state_rt', q.get('trunk') ? 'open' : 'closed', { supported_features: CUSTOM ? 1 : 3 }],
  ['cover.' + P + 'janelas_de_ventilacao', 'windows', 'closed', {}],
  ['button.' + P + 'piscar_as_luzes', 'flash_lights', 'unknown', {}],
  ['button.' + P + 'buzina', 'honk', 'unknown', {}],
  ['button.' + P + 'acordar', 'wake', 'unknown', {}],
  ['button.' + P + 'homelink', 'trigger_homelink', 'unknown', {}],
  ['button.' + P + 'reproduzir_peido', 'boombox', 'unknown', {}],
];

// TeslaMate (descoberta automática por MQTT): sensor.tesla_<nome>, sem translation_key, só leitura
const TM = 'dev_tm', TP = 'tesla_';
const mkTM = () => {
  const chg = q.get('chg') || 'disconnected', on = chg !== 'disconnected';
  return [
    ['sensor.' + TP + 'battery_level', '79', { unit_of_measurement: '%', device_class: 'battery' }],
    ['sensor.' + TP + 'usable_battery_level', q.get('bat') || '78', { unit_of_measurement: '%', device_class: 'battery' }],
    ['sensor.' + TP + 'rated_battery_range', q.get('rng') || '409', { unit_of_measurement: 'km' }],
    ['sensor.' + TP + 'est_battery_range', '371', { unit_of_measurement: 'km' }],
    ['sensor.' + TP + 'state', chg === 'charging' ? 'Charging' : 'Online', {}],
    ['sensor.' + TP + 'charging_state', { charging: 'Charging', complete: 'Complete', stopped: 'Stopped' }[chg] || 'Disconnected', {}],
    ['binary_sensor.' + TP + 'charging_state', chg === 'charging' ? 'on' : 'off', { device_class: 'battery_charging' }],
    ['sensor.' + TP + 'charger_power', chg === 'charging' ? (FAST ? '148' : '11') : '0', { unit_of_measurement: 'kW' }],
    ['sensor.' + TP + 'charger_actual_current', chg === 'charging' && !FAST ? '16' : '0', { unit_of_measurement: 'A' }],
    ['sensor.' + TP + 'charge_energy_added', q.get('kwh') || '22.4', { unit_of_measurement: 'kWh' }],
    ['sensor.' + TP + 'charge_limit_soc', '80', { unit_of_measurement: '%' }],
    ['sensor.' + TP + 'time_to_full_charge', '1.25', { unit_of_measurement: 'h', device_class: 'duration' }],
    ['binary_sensor.' + TP + 'plugged_in', on ? 'on' : 'off', { device_class: 'plug' }],
    ['binary_sensor.' + TP + 'charge_port_door_open', q.get('port') || on ? 'on' : 'off', { device_class: 'opening' }],
    ['sensor.' + TP + 'odometer', '23421', { unit_of_measurement: 'km' }],
    ['sensor.' + TP + 'inside_temp', '19.5', { unit_of_measurement: '°C' }],
    ['sensor.' + TP + 'outside_temp', '14', { unit_of_measurement: '°C' }],
    ['sensor.' + TP + 'tpms_pressure_fl', '2.9', { unit_of_measurement: 'bar' }],
    ['sensor.' + TP + 'tpms_pressure_fr', '2.9', { unit_of_measurement: 'bar' }],
    ['sensor.' + TP + 'tpms_pressure_rl', q.get('tw') ? '2.4' : '2.9', { unit_of_measurement: 'bar' }],
    ['sensor.' + TP + 'tpms_pressure_rr', '3.0', { unit_of_measurement: 'bar' }],
    ['binary_sensor.' + TP + 'tpms_soft_warning_fl', 'off', {}],
    ['binary_sensor.' + TP + 'tpms_soft_warning_fr', 'off', {}],
    ['binary_sensor.' + TP + 'tpms_soft_warning_rl', q.get('tw') ? 'on' : 'off', {}],
    ['binary_sensor.' + TP + 'tpms_soft_warning_rr', 'off', {}],
    ['sensor.' + TP + 'shift_state', 'P', {}],
    ['sensor.' + TP + 'speed', 'unknown', { unit_of_measurement: 'km/h' }],
    ['device_tracker.' + TP + 'location', 'home', { latitude: 38.7, longitude: -9.1 }],
    ['device_tracker.' + TP + 'active_route_location', 'unknown', {}],
    ['sensor.' + TP + 'location', '38.7,-9.1', {}],
    ['sensor.' + TP + 'since', '2026-11-27T08:00:00+00:00', { device_class: 'timestamp' }],
    ['sensor.' + TP + 'display_name', 'K.I.T.T.', {}],
    ['binary_sensor.' + TP + 'healthy', 'off', { device_class: 'problem' }],
    ['update.' + TP + 'update', 'off', {}],
    ['binary_sensor.' + TP + 'locked', q.get('lock') === 'unlocked' ? 'on' : 'off', { device_class: 'lock' }],
    ['binary_sensor.' + TP + 'sentry_mode', q.get('sentry') === 'on' ? 'on' : 'off', {}],
    ['binary_sensor.' + TP + 'is_climate_on', q.get('clim') && q.get('clim') !== 'off' ? 'on' : 'off', {}],
    ['binary_sensor.' + TP + 'frunk_open', q.get('frunk') ? 'on' : 'off', { device_class: 'door' }],
    ['binary_sensor.' + TP + 'trunk_open', q.get('trunk') ? 'on' : 'off', { device_class: 'door' }],
    ['binary_sensor.' + TP + 'doors_open', q.get('door') || q.get('doors') ? 'on' : 'off', { device_class: 'door' }],
    ['binary_sensor.' + TP + 'driver_front_door_open', q.get('door') ? 'on' : 'off', { device_class: 'door' }],
    ['binary_sensor.' + TP + 'driver_rear_door_open', q.get('doors') ? 'on' : 'off', { device_class: 'door' }],
    ['binary_sensor.' + TP + 'passenger_front_door_open', q.get('doors') ? 'on' : 'off', { device_class: 'door' }],
    ['binary_sensor.' + TP + 'passenger_rear_door_open', q.get('doors') ? 'on' : 'off', { device_class: 'door' }],
    ['binary_sensor.' + TP + 'windows_open', 'off', { device_class: 'window' }],
  ];
};

const states = {}, entities = {};
const T0 = new Date(Date.now() - 36e5).toISOString();   // estados iniciais: mudaram há uma hora (o cartão compara a hora dos bancos com a do clima)
function setup() {   // (re)cria as entidades da integração escolhida
  for (const k in states) delete states[k]; for (const k in entities) delete entities[k];
  if (INTEG !== 'teslamate') for (const [id, tk, st, attrs] of mkE()) {
    states[id] = { entity_id: id, state: st, attributes: attrs, last_changed: T0, last_updated: T0 };
    entities[id] = { entity_id: id, device_id: DEV, translation_key: tk, platform: CUSTOM ? 'tesla_custom' : INTEG === 'fleet_tm' ? 'tesla_fleet' : 'tessie' };
  }
  if (INTEG === 'teslamate' || INTEG === 'fleet_tm') for (const [id, st, attrs] of mkTM()) {
    states[id] = { entity_id: id, state: st, attributes: attrs, last_changed: T0, last_updated: T0 };
    entities[id] = { entity_id: id, device_id: TM, platform: 'mqtt' };
  }
}
setup();
// Wall Connector (integração local "Tesla Wall Connector"), com nomes e valores parecidos com os do HA do Diogo; ?wcd=0: sem a integração; ?wcd=3: três fases
const WCD = q.get('wcd') || '1', WCP = 'tesla_wall_connector_';
function setupWC() {
  if (WCD === '0') return;
  const cs = states['sensor.' + P + 'a_carregar'] || states['sensor.' + TP + 'charging_state'], cb = states['binary_sensor.' + P + 'charger'];
  const on = String(cs ? cs.state : cb ? cb.attributes.charging_state : 'disconnected').toLowerCase(), ch = on === 'charging' && !FAST, plug = on !== 'disconnected' && !FAST, tri = WCD === '3';
  const add = (o, tk, st, u, dc) => { const id = 'sensor.' + WCP + o; states[id] = { entity_id: id, state: String(st), attributes: u ? { unit_of_measurement: u, device_class: dc } : {}, last_changed: T0, last_updated: T0 }; entities[id] = { entity_id: id, device_id: 'dev_wc', translation_key: tk, platform: 'tesla_wall_connector' }; };
  add('estado', 'status', ch ? 'charging' : plug ? 'connected' : 'not_connected');
  add('energia_da_sessao', 'session_energy_wh', ch ? '22.4' : '24.81', 'kWh', 'energy'); add('energia', 'energy_kwh', '6155.21', 'kWh', 'energy');
  add('temperatura_da_pcb', 'pcba_temp_c', ch ? '38.6' : '25.1', '°C', 'temperature'); add('temperatura_da_pega', 'handle_temp_c', ch ? '31.2' : '21.2', '°C', 'temperature'); add('temperatura_do_mcu', 'mcu_temp_c', ch ? '45.3' : '32.3', '°C', 'temperature');
  ['a', 'b', 'c'].forEach((f, i) => { const act = ch && (!i || tri); add('corrente_da_fase_' + f, `current_${f}_a`, act ? '15.9' : i ? '0.0' : '0.4', 'A', 'current'); add('tensao_da_fase_' + f, `voltage_${f}_v`, act ? '231.4' : i ? '0.0' : '3.1', 'V', 'voltage'); });
}
const log = [];
// ?lag=segundos: atraso da Tesla Custom a mostrar o novo estado do clima (no mockup, 30 s com a opção Tesla Custom)
let LAG = (+q.get('lag') || 0) * 1000, lagT;
window.__calls = log;
const card = document.createElement('garage-for-tesla-card');
let hass;
// idioma do HA: ?lang=en (no mockup muda com a opção "Idioma"); 'en' é o que o HA usa com o perfil em English
let LANG = q.get('lang') || 'pt-PT';
// Simulator-only labels fall back to English for new card languages.
const simText = table => table[lang(hass)] ?? table[lang(hass).split('-')[0]] ?? table.en;
// sistema de unidades do HA: ?units=imperial (no mockup muda com a opção "Unidades")
// os estados guardam-se sempre em métrico; com imperial o HA entrega-os já convertidos (milhas, mph, °F, psi), como faz quando o sistema é "US customary"
let IMP = q.get('units') === 'imperial';
const r1 = x => Math.round(x * 10) / 10, cToF = c => c * 9 / 5 + 32, fToC = f => (f - 32) * 5 / 9;
const CONV = { km: ['mi', v => v * 0.621371], 'km/h': ['mph', v => v * 0.621371], '°C': ['°F', cToF], bar: ['psi', v => v * 14.5038] };
function view(s) {
  if (!IMP) return s;
  const a = s.attributes, c = CONV[a.unit_of_measurement];
  if (c) { const n = parseFloat(s.state); return { ...s, state: isNaN(n) ? s.state : String(r1(c[1](n))), attributes: { ...a, unit_of_measurement: c[0] } }; }
  if (s.entity_id.startsWith('climate.')) {   // clima em °F: graus inteiros, de 1 em 1
    const F = v => v == null ? v : Math.round(cToF(v));
    return { ...s, attributes: { ...a, temperature: F(a.temperature), min_temp: F(a.min_temp), max_temp: F(a.max_temp), current_temperature: a.current_temperature == null ? a.current_temperature : r1(cToF(a.current_temperature)), target_temp_step: 1 } };
  }
  return s;
}
const UNITS = () => IMP
  ? { length: 'mi', temperature: '°F', pressure: 'psi', mass: 'lb', volume: 'gal', wind_speed: 'mph', accumulated_precipitation: 'in' }
  : { length: 'km', temperature: '°C', pressure: 'Pa', mass: 'g', volume: 'L', wind_speed: 'm/s', accumulated_precipitation: 'mm' };
// como o HA: traduz os estados e junta a unidade
const WORDS = {
  pt: { home: 'Casa', not_connected: 'Não ligado', connected: 'Ligado', charging: 'A carregar', disconnected: 'Desligado', on: 'Ligado', off: 'Desligado', p: 'Estacionado', stopped: 'Parado' },
  de: { home: 'Zuhause', not_connected: 'Nicht verbunden', connected: 'Verbunden', charging: 'Lädt' },
  fr: { home: 'À domicile', not_connected: 'Non connecté', connected: 'Connecté', charging: 'En charge', disconnected: 'Déconnecté', on: 'Activé', off: 'Désactivé', p: 'En stationnement', stopped: 'Arrêté' },
  en: { home: 'Home', not_connected: 'Not connected', connected: 'Connected', charging: 'Charging', disconnected: 'Disconnected', on: 'On', off: 'Off', p: 'Parked', stopped: 'Stopped' } };
function fmtState(s) {
  const u = s.attributes.unit_of_measurement, n = parseFloat(s.state);
  if (u && !isNaN(n)) return new Intl.NumberFormat(locale(hass), { maximumFractionDigits: /wall_connector_energia/.test(s.entity_id) ? 2 : 1 }).format(n) + ' ' + u;
  return simText(WORDS)[String(s.state).toLowerCase()] || s.state;
}
function push() {
  setupWC();
  hass = { states: Object.fromEntries(Object.entries(states).map(([k, s]) => [k, view(s)])), entities, config: { version: '2026.11.2', unit_system: UNITS() }, devices: {
      ...(INTEG !== 'teslamate' ? { [DEV]: { id: DEV, name: 'K.I.T.T.', name_by_user: q.get('name') || 'K.I.T.T.', manufacturer: 'Tesla', model: 'Model 3' } } : {}),
      ...(INTEG === 'teslamate' || INTEG === 'fleet_tm' ? { [TM]: { id: TM, name: 'K.I.T.T.', name_by_user: null, manufacturer: 'Tesla', model: 'Model 3 LR' } } : {}) },
    locale: { language: LANG }, language: LANG, themes: { darkMode: q.get('theme') !== 'light' },
    formatEntityState: fmtState,
    user: { id: 'sim' },
    // dados do utilizador do HA (a ordem do menu); aqui ficam no navegador
    callWS: async m => {
      const k = 'gft-sim-' + m.key;
      try {
        if (m.type === 'frontend/get_user_data') return { value: JSON.parse(localStorage.getItem(k)) };
        if (m.type === 'frontend/set_user_data') { localStorage.setItem(k, JSON.stringify(m.value)); return null; }
      } catch (e) { return { value: null }; }
      throw new Error('unknown command');
    },
    callService: async (d, s, data) => {
      log.push([d, s, data]); await new Promise(r => setTimeout(r, 500));
      const id = data.entity_id, cur = states[id]; if (!cur) return;
      const set = v => { states[id] = { ...cur, state: v, last_changed: v === cur.state ? cur.last_changed : new Date().toISOString() }; };
      if (d === 'lock') set(s === 'lock' ? 'locked' : 'unlocked');
      if (d === 'switch') set(s === 'turn_on' ? 'on' : 'off');
      if (d === 'cover') {
        const f = cur.attributes.supported_features; // recusa como o HA quando a entidade não aceita o comando
        if (f != null && ((s === 'open_cover' && !(f & 1)) || (s === 'close_cover' && !(f & 2)))) throw new Error(`Entity ${id} does not support action cover.${s}`);
        set(s === 'open_cover' ? 'open' : 'closed');
      }
      if (d === 'climate') {
        const f = cur.attributes.supported_features || 0; // recusa como o HA quando a entidade não aceita o comando
        if ((s === 'turn_on' && !(f & 128)) || (s === 'turn_off' && !(f & 256))) throw new Error(`Entity ${id} does not support action climate.${s}`);
        if (s === 'set_temperature') states[id] = { ...cur, attributes: { ...cur.attributes, temperature: IMP ? fToC(data.temperature) : data.temperature } };   // com imperial o cartão envia °F
        else if (s === 'set_hvac_mode' && LAG) { clearTimeout(lagT); lagT = setTimeout(() => { states[id] = { ...states[id], state: data.hvac_mode }; push(); }, LAG); } // Tesla Custom: o HA só sabe na leitura seguinte (fica o último pedido)
        else if (s === 'set_hvac_mode') set(data.hvac_mode); else set(s === 'turn_on' ? 'heat_cool' : 'off');
      }
      if (d === 'select') set(data.option);
      if (d === 'number') set(String(data.value));
      push();
    } };
  card.hass = hass;
}
extra = await glbFor(MODEL);
const tmCfg = () => INTEG === 'fleet_tm' ? { teslamate_device_id: TM } : {};
card.setConfig({ car_model: MODEL, color: q.get('color') || 'pearl_white', interior: q.get('int') || 'white', theme: q.get('theme') || 'auto', ...extra, ...(q.get('wc') ? { charger: q.get('wc') } : {}), ...tmCfg(), ...(q.get('fb') === '0' ? { feedback: false } : {}), ...(q.get('nocar') ? { device_id: 'none' } : {}), ...(q.get('h') ? { height: q.get('h') } : {}), ...(q.get('ds') ? { drive_side: q.get('ds') } : {}) });
push();
document.getElementById('app').appendChild(card);
window.__card = card;

// imitação da janela "mais informações" do HA (a verdadeira é do próprio HA): valor + gráfico das últimas 24 h, com dados inventados
const MI_NAMES = { nivel_da_bateria: 'Nível da bateria', autonomia_da_bateria: 'Autonomia da bateria', odometro: 'Odómetro', temperatura_interior: 'Temperatura interior', temperatura_exterior: 'Temperatura exterior', localizacao: 'Localização', estado_da_caixa: 'Estado da caixa', a_carregar: 'Estado da carga', estado: 'Estado',
  energia_da_sessao: 'Energia da sessão', energia: 'Energia total', temperatura_da_pcb: 'Temperatura da placa', temperatura_da_pega: 'Temperatura da pega', temperatura_do_mcu: 'Temperatura do processador', tensao_da_fase_a: 'Tensão da fase A',
  pressao_do_pneu_dianteiro_esquerdo: 'Pressão do pneu dianteiro esquerdo', pressao_do_pneu_dianteiro_direito: 'Pressão do pneu dianteiro direito', pressao_do_pneu_traseiro_esquerdo: 'Pressão do pneu traseiro esquerdo', pressao_do_pneu_traseiro_direito: 'Pressão do pneu traseiro direito' };
window.__more = [];
document.addEventListener('hass-more-info', ev => {
  const id = ev.detail.entityId, s = hass.states[id]; window.__more.push(id); if (!s) return;
  const obj = id.split('.')[1].replace(P, '').replace(WCP, '').replace(TP, ''), pretty = obj.replace(/_/g, ' '), name = MI_NAMES[obj] || pretty[0].toUpperCase() + pretty.slice(1);
  const n = parseFloat(s.state), num = !isNaN(n) && !!s.attributes.unit_of_measurement, dk = !document.body.classList.contains('light') && q.get('theme') !== 'light';
  const C = dk ? { bg: '#1c1c1e', fg: '#f2f2f2', s: '#9aa0a8', l: '#3a3a3d' } : { bg: '#fff', fg: '#1b1d20', s: '#5b626b', l: '#e2e4e8' };
  const W = innerWidth < 640 ? 340 : 520, H = 190, N = 97;   // no telemóvel o gráfico é mais estreito (senão as letras ficam minúsculas)
  const steps = (k, pts) => { let i = 0; while (i < pts.length - 2 && k > pts[i + 1][0]) i++; const [a, b] = [pts[i], pts[i + 1]]; return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (k - a[0]) / (b[0] - a[0]))); };
  const f = k => {
    if (/bateria|battery/.test(obj)) return n * steps(k, [[0, .8], [.12, .8], [.2, .62], [.4, .6], [.48, .42], [.55, .42], [.8, 1.03], [.85, 1.03], [.9, 1], [1, 1]]);   // viagem, viagem, carga à noite
    if (/odomet/.test(obj)) return n - steps(k, [[0, 74], [.12, 74], [.2, 41], [.4, 41], [.48, 7], [.85, 7], [.9, 0], [1, 0]]);
    if (/^energia$/.test(obj)) return n - steps(k, [[0, 25], [.55, 25], [.8, 0], [1, 0]]);
    if (/energia|energy/.test(obj)) return k < .55 ? n * .72 : n * steps(k, [[.55, 0], [.8, 1], [1, 1]]);
    if (/temp/.test(obj)) return n + (3.5 * Math.sin(k * 6.3 + 1) + .4 * Math.sin(k * 31)) * (1 - k ** 6);
    if (/pneu|tpms/.test(obj)) return n + .06 * Math.sin(k * 6.3 + 1) * (1 - k ** 6);
    return n * (.8 + .2 * k ** 4 + .06 * Math.sin(k * 12) * (1 - k));
  };
  let g;
  if (num) {
    const v = [...Array(N)].map((_, i) => f(i / (N - 1))), lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * .12 || 1;
    const y = x => 10 + (H - 40) * (1 - (x - lo + pad) / (hi - lo + 2 * pad)), X = i => 62 + (W - 72) * i / (N - 1);
    const fm = x => new Intl.NumberFormat(locale(hass), { maximumFractionDigits: hi - lo < 3 ? 2 : 0 }).format(x);
    g = [lo, (lo + hi) / 2, hi].map(x => `<line x1="62" x2="${W - 10}" y1="${y(x)}" y2="${y(x)}" stroke="${C.l}"/><text x="56" y="${y(x) + 4}" font-size="12" text-anchor="end" fill="${C.s}">${fm(x)}</text>`).join('') + `<polyline fill="none" stroke="#03a9f4" stroke-width="2" points="${v.map((x, i) => X(i) + ',' + y(x)).join(' ')}"/>`;
  } else g = [['#4caf50', 0, .33], ['#7e57c2', .33, .41], ['#4caf50', .41, .74], ['#7e57c2', .74, .8], ['#4caf50', .8, 1]].map(([c, a, b]) => `<rect x="${62 + (W - 72) * a}" y="70" width="${(W - 72) * (b - a) - 1}" height="34" fill="${c}" rx="2"/>`).join('');
  g += ['-24 h', '-18 h', '-12 h', '-6 h', simText({ pt: 'agora', en: 'now', de: 'jetzt', fr: 'maintenant' })].map((x, i) => `<text x="${62 + (W - 72) * i / 4}" y="${H - 6}" font-size="12" text-anchor="${i === 4 ? 'end' : 'middle'}" fill="${C.s}">${x}</text>`).join('');
  const o = document.createElement('div'); o.id = 'mimock'; o.style.cssText = 'position:fixed;inset:0;z-index:99;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;overflow:hidden;font-family:Roboto,-apple-system,"Segoe UI",sans-serif';
  o.innerHTML = `<div style="flex:0 1 580px;min-width:0;max-width:calc(100vw - 32px);box-sizing:border-box;padding:20px;border-radius:24px;background:${C.bg};color:${C.fg}"><div style="display:flex;align-items:center;gap:12px"><button style="all:unset;cursor:pointer;width:40px;height:40px;text-align:center;font-size:20px" aria-label="${t(hass, 'close')}">✕</button><div style="font-size:20px">${name}</div></div><div style="font-size:32px;margin:16px 4px 8px">${fmtState(s)}</div><div style="font-size:14px;color:${C.s};margin:0 4px 4px">${simText({ pt: 'Histórico', en: 'History', de: 'Verlauf', fr: 'Historique' })}</div><svg viewBox="0 0 ${W} ${H}" width="100%" style="width:100%;min-width:0;max-width:100%;display:block">${g}</svg><div style="margin-top:12px;font-size:12.5px;color:${C.s}">${simText({ pt: 'Imitação, com dados inventados. No HA abre a janela do próprio HA, com o teu histórico.', en: 'Imitation with made-up data. In HA this opens Home Assistant’s own window, with your history.', fr: 'Simulation avec des données fictives. Dans Home Assistant, cette fenêtre affiche votre historique.' })}</div></div>`;
  o.onclick = e => { if (e.target === o || e.target.closest('button')) o.remove(); };
  document.body.appendChild(o);
});

// editor do cartão num painel por cima (mockup: opção "Editor"; teste: ?ed=1)
const edPanel = document.createElement('div'); edPanel.id = 'edpanel'; edPanel.style.display = 'none';
const edCss = document.createElement('style');
edCss.textContent = `#edpanel{position:fixed;z-index:50;right:16px;top:64px;width:380px;max-width:calc(100vw - 32px);max-height:calc(100vh - 80px);overflow:auto;box-sizing:border-box;padding:16px 18px;border-radius:14px;background:#1c1c1e;color:#e6e6e6;font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.5)}
#edpanel h3{margin:0 0 12px;font-size:16px}#edpanel .hf{display:block;margin-bottom:14px}#edpanel .hl{display:block;font-size:12px;color:#9aa0a8;margin-bottom:4px}
#edpanel select,#edpanel input:not([type=checkbox]){width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid #3a3a3c;background:#2c2c2e;color:#fff;font:inherit}
#edpanel .hh{display:block;margin-top:5px;font-size:12px;color:#9aa0a8}#edpanel .hm{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:13px}
body.light #edpanel{background:#fff;color:#1b1d20}body.light #edpanel select,body.light #edpanel input:not([type=checkbox]){background:#fff;color:#111;border-color:#ccc}`;
document.head.appendChild(edCss); document.body.appendChild(edPanel);
let edCfg = null, edEl = null;
// o que só se escolhe no editor mantém-se quando se mexe na barra do protótipo
const edKeep = () => Object.fromEntries(['access_controls', 'shortcuts', 'menu', 'mobile', 'name', 'height', 'feedback'].filter(k => edCfg && k in edCfg).map(k => [k, edCfg[k]]));
function showEditor() {
  if (!edEl) {
    edEl = document.createElement('garage-for-tesla-card-editor');
    edEl.addEventListener('config-changed', e => { edCfg = e.detail.config; card.setConfig({ ...edCfg, ...extra }); edEl.setConfig(edCfg); });
    edPanel.innerHTML = '<h3></h3>'; edPanel.appendChild(edEl);
  }
  edPanel.querySelector('h3').textContent = simText({ pt: 'Editor do cartão', de: 'Karten-Editor', fr: 'Éditeur de carte', en: 'Card editor' });
  const base = { car_model: card._config.car_model, color: card._config.color, interior: card._config.interior || 'white', theme: card._config.theme, ...(card._config.drive_side ? { drive_side: card._config.drive_side } : {}), ...(card._config.charger ? { charger: card._config.charger } : {}), ...edKeep(), ...tmCfg() };
  edEl.hass = hass; edEl.setConfig(base);
}
if (q.get('ed')) { edPanel.style.display = ''; showEditor(); }

// barra de demonstração (só no mockup publicado)
if (demo) {
  // imitação dos formulários de .github/ISSUE_TEMPLATE (os verdadeiros só existem depois de publicados)
  const FORMS = {
    'problem.yml': { name: 'Report a problem', intro: 'Thanks for helping!', f: [['What happened? *', 'What did you do, and what did the card show?', 4], ['What did you expect?', '', 2], ['Screenshot (optional)', 'Drag or paste an image here.', 2]] },
    'suggestion.yml': { name: 'Suggest an idea', intro: 'Thanks for the idea!', f: [['What would you like to see? *', '', 5]] },
  };
  card.shadowRoot.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('.fb a'); if (!a) return;
    e.preventDefault();
    const u = new URL(a.href), f = FORMS[u.searchParams.get('template')], dk = !document.body.classList.contains('light');
    const C = dk ? { bg: '#16181d', fg: '#e6e6e6', s: '#9aa0a8', l: '#343a43', i: '#0e1014' } : { bg: '#fff', fg: '#1b1d20', s: '#5b626b', l: '#cfd4da', i: '#fff' };
    const ta = (rows, v) => { const t = document.createElement('textarea'); t.rows = rows; t.value = v || ''; t.style.cssText = `width:100%;box-sizing:border-box;margin-top:6px;padding:8px 10px;border-radius:8px;border:1px solid ${C.l};background:${C.i};color:${C.fg};font:14px/1.45 inherit;font-family:inherit;resize:vertical`; return t; };
    const o = document.createElement('div'); o.id = 'fbmock'; o.style.cssText = 'position:fixed;inset:0;z-index:99;background:rgba(0,0,0,.55);overflow:auto;padding:24px 16px;box-sizing:border-box';
    const p = document.createElement('div'); p.style.cssText = `max-width:640px;margin:0 auto;padding:20px;box-sizing:border-box;border-radius:14px;background:${C.bg};color:${C.fg};font-size:14px;line-height:1.45`;
    p.innerHTML = `<div style="padding:8px 12px;border-radius:8px;margin-bottom:16px;background:rgba(255,159,10,.18);font-size:13px">${simText({ pt: 'Imitação só para o protótipo: no cartão a sério abre o formulário no GitHub. Nada é enviado daqui.', en: 'Prototype only: the real card opens this form on GitHub. Nothing is sent from here.', fr: 'Simulation uniquement. La carte ouvre ce formulaire sur GitHub. Rien ne sera envoyé depuis cette page.' })}</div><h2 style="margin:0 0 4px;font-size:20px">${f.name}</h2><p style="margin:0 0 16px;color:${C.s}">${f.intro} English or Portuguese, as you prefer. <i>(Podes escrever em português.)</i><br>This page is public: please leave out your licence plate, VIN and location.</p>`;
    const add = (l, d, t) => { const w = document.createElement('label'); w.style.cssText = 'display:block;margin-bottom:16px'; w.innerHTML = `<b>${l}</b>${d ? `<div style="color:${C.s};font-size:13px">${d}</div>` : ''}`; w.appendChild(t); p.appendChild(w); };
    add('Title *', '', ta(1)); f.f.forEach(([l, d, r]) => add(l, d, ta(r)));
    const info = u.searchParams.get('info') || ''; add('Card details', 'Filled in by the card. You can change or delete anything here.', ta(info.split('\n').length, info));
    const b = document.createElement('button'); b.textContent = t(hass, 'close'); b.style.cssText = `width:100%;height:44px;border:0;border-radius:10px;font:600 15px inherit;font-family:inherit;background:${C.fg};color:${C.bg};cursor:pointer`; b.onclick = () => o.remove(); p.appendChild(b);
    o.appendChild(p); document.body.appendChild(o);
  });
  const C = { model: MODEL, theme: 'dark', color: 'pearl_white', interior: 'white', ds: q.get('ds') || 'lhd', chg: 'off', wc: 'plugged', mobile: false };
  // textos da barra do simulador
  const BAR = {
    pt: { lang: 'Idioma', units: 'Unidades', metric: 'Métricas (km)', imperial: 'Imperiais (milhas)', model: 'Modelo', theme: 'Tema', dark: 'Escuro', light: 'Claro', color: 'Cor', int: 'Interior', white: 'Branco', black: 'Preto',
      chg: 'Carga', off: 'Cabo desligado', wc: 'A carregar (normal)', stopped: 'Cabo ligado, sem carregar', sc: 'A carregar (Supercharger)',
      wcl: 'Carregador', plugged: 'Só com o cabo ligado', always: 'Sempre', never: 'Nunca',
      tw: 'Aviso de pneu', door: 'Porta aberta', unl: 'Destrancado', mob: 'Telemóvel', intg: 'Integração', tmOnly: 'Só TeslaMate', ed: 'Editor' },
    en: { lang: 'Language', units: 'Units', metric: 'Metric (km)', imperial: 'Imperial (miles)', model: 'Model', theme: 'Theme', dark: 'Dark', light: 'Light', color: 'Colour', int: 'Interior', white: 'White', black: 'Black',
      chg: 'Charging', off: 'Cable unplugged', wc: 'Charging (normal)', stopped: 'Plugged in, not charging', sc: 'Charging (Supercharger)',
      wcl: 'Charger', plugged: 'Only when plugged in', always: 'Always', never: 'Never',
      tw: 'Tyre warning', door: 'Door open', unl: 'Unlocked', mob: 'Phone', intg: 'Integration', tmOnly: 'TeslaMate only', ed: 'Editor' },
    fr: { lang: 'Langue', units: 'Unités', metric: 'Métriques (km)', imperial: 'Impériales (miles)', model: 'Modèle', theme: 'Thème', dark: 'Sombre', light: 'Clair', color: 'Couleur', int: 'Intérieur', white: 'Blanc', black: 'Noir',
      chg: 'Recharge', off: 'Câble débranché', wc: 'En charge (normale)', stopped: 'Branché, sans recharge', sc: 'En charge (Superchargeur)',
      wcl: 'Borne', plugged: 'Véhicule branché uniquement', always: 'Toujours', never: 'Jamais',
      tw: 'Alerte pneu', door: 'Porte ouverte', unl: 'Déverrouillé', mob: 'Téléphone', intg: 'Intégration', tmOnly: 'TeslaMate uniquement', ed: 'Éditeur' },
    de: { lang: 'Sprache', units: 'Einheiten', metric: 'Metrisch (km)', imperial: 'Imperial (Meilen)', model: 'Modell', theme: 'Design', dark: 'Dunkel', light: 'Hell', color: 'Lackfarbe', int: 'Innenraum', white: 'Weiß', black: 'Schwarz',
      chg: 'Laden', off: 'Kabel nicht eingesteckt', wc: 'Lädt (normal)', stopped: 'Eingesteckt, lädt nicht', sc: 'Lädt (Supercharger)',
      wcl: 'Ladestation', plugged: 'Nur wenn eingesteckt', always: 'Immer', never: 'Nie',
      tw: 'Reifenwarnung', door: 'Tür offen', unl: 'Entriegelt', mob: 'Handy', intg: 'Integration', tmOnly: 'Nur TeslaMate', ed: 'Editor' },
  };
  const colOpts = () => MODELS[C.model].colors.map(k => `<option value="${k}"${k === C.color ? ' selected' : ''}>${t(hass, k)}</option>`).join('');
  const languageOptions = languages.map(code => {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code);
    return `<option value="${code}">${name[0].toLocaleUpperCase(code) + name.slice(1)}</option>`;
  }).join('');
  const bar = () => {
    const L = simText(BAR);
    document.documentElement.lang = LANG;
    demo.innerHTML = `<b>Mockup · Garage for Tesla</b><span class="sp"></span>
    <label>${L.lang} <select id="dLang">${languageOptions}</select></label>
    <label>${L.units} <select id="dUnits"><option value="metric">${L.metric}</option><option value="imperial">${L.imperial}</option></select></label>
    <label>${L.model} <select id="dModel">${Object.entries(MODELS).map(([k, m]) => `<option value="${k}">${m.name}</option>`).join('')}</select></label>
    <label>${L.theme} <select id="dTheme"><option value="dark">${L.dark}</option><option value="light">${L.light}</option></select></label>
    <label>${L.color} <select id="dColor">${colOpts()}</select></label>
    <label>${L.int} <select id="dInt"><option value="white">${L.white}</option><option value="black">${L.black}</option></select></label>
    <label>${t(hass, 'ed_drive_side')} <select id="dDs"><option value="lhd">${t(hass, 'ds_lhd')}</option><option value="rhd">${t(hass, 'ds_rhd')}</option></select></label>
    <label>${L.chg} <select id="dChg"><option value="off">${L.off}</option><option value="wc">${L.wc}</option><option value="stopped">${L.stopped}</option><option value="sc">${L.sc}</option></select></label>
    <label>${L.wcl} <select id="dWc"><option value="plugged">${L.plugged}</option><option value="always">${L.always}</option><option value="off">${L.never}</option></select></label>
    <label><input type="checkbox" id="dTw"> ${L.tw}</label>
    <label><input type="checkbox" id="dDoor"> ${L.door}</label>
    <label><input type="checkbox" id="dUnl"> ${L.unl}</label>
    <label><input type="checkbox" id="dMob"> ${L.mob}</label>
    <label>${L.intg} <select id="dIntg"><option value="tessie">Tessie / Teslemetry / Fleet</option><option value="custom">Tesla Custom</option><option value="teslamate">${L.tmOnly}</option><option value="fleet_tm">Tesla Fleet + TeslaMate</option></select></label>
    <label><input type="checkbox" id="dEd"> ${L.ed}</label>`;
    // repõe o que estava escolhido
    const $ = id => demo.querySelector('#' + id);
    $('dLang').value = lang(hass); $('dUnits').value = IMP ? 'imperial' : 'metric';$('dModel').value = C.model; $('dTheme').value = C.theme; $('dInt').value = C.interior; $('dDs').value = C.ds;
    $('dChg').value = C.chg; $('dWc').value = C.wc; $('dIntg').value = INTEG;
    $('dTw').checked = !!C.tw; $('dDoor').checked = !!C.door; $('dUnl').checked = !!C.unl; $('dMob').checked = !!C.mobile; $('dEd').checked = !!C.ed;
  };
  bar();
  const app = document.getElementById('app');
  const apply = () => {
    card.setConfig({ car_model: C.model, color: C.color, interior: C.interior, theme: C.theme, drive_side: C.ds, charger: C.wc, ...edKeep(), ...extra, ...tmCfg() });
    const plugged = C.chg !== 'off', charging = C.chg === 'wc' || C.chg === 'sc'; FAST = C.chg === 'sc';
    const chg = charging ? 'charging' : plugged ? 'stopped' : 'disconnected';
    const put = (id, st) => { if (states[id]) states[id] = { ...states[id], state: st }; };
    put('sensor.' + P + 'potencia_do_carregador', charging ? (FAST ? '148' : '10.8') : '0'); put('sensor.' + P + 'corrente_do_carregador', charging && !FAST ? '16' : '0');
    put('sensor.' + TP + 'charger_actual_current', charging && !FAST ? '16' : '0');
    if (INTEG !== 'teslamate') {
      const cab = 'binary_sensor.' + P + (CUSTOM ? 'charger' : 'cabo_de_carregamento'), sw = 'switch.' + P + (CUSTOM ? 'charger' : 'carregar');
      if (!CUSTOM) states['sensor.' + P + 'a_carregar'] = { ...states['sensor.' + P + 'a_carregar'], state: chg };
      states[cab] = { ...states[cab], state: plugged ? 'on' : 'off', attributes: CUSTOM ? { ...states[cab].attributes, charging_state: TC_STATE[chg], ...tcFast(plugged) } : states[cab].attributes };
      states[sw] = { ...states[sw], state: charging ? 'on' : 'off' };
      states['binary_sensor.' + P + 'aviso_de_pressao_do_pneu_traseiro_esquerdo'] = { ...states['binary_sensor.' + P + 'aviso_de_pressao_do_pneu_traseiro_esquerdo'], state: C.tw ? 'on' : 'off' };
      states['sensor.' + P + 'pressao_do_pneu_traseiro_esquerdo'] = { ...states['sensor.' + P + 'pressao_do_pneu_traseiro_esquerdo'], state: C.tw ? '2.4' : '2.9' };
      states['binary_sensor.' + P + 'porta_da_frente_do_condutor'] = { ...states['binary_sensor.' + P + 'porta_da_frente_do_condutor'], state: C.door ? 'on' : 'off' };
    }
    // TeslaMate: os mesmos interruptores do mockup
    put('sensor.' + TP + 'charging_state', charging ? 'Charging' : plugged ? 'Stopped' : 'Disconnected'); put('binary_sensor.' + TP + 'charging_state', charging ? 'on' : 'off');
    put('sensor.' + TP + 'state', charging ? 'Charging' : 'Online'); put('sensor.' + TP + 'charger_power', charging ? (FAST ? '148' : '11') : '0');
    put('binary_sensor.' + TP + 'plugged_in', plugged ? 'on' : 'off'); put('binary_sensor.' + TP + 'charge_port_door_open', plugged ? 'on' : 'off');
    put('binary_sensor.' + TP + 'tpms_soft_warning_rl', C.tw ? 'on' : 'off'); put('sensor.' + TP + 'tpms_pressure_rl', C.tw ? '2.4' : '2.9');
    put('binary_sensor.' + TP + 'driver_front_door_open', C.door ? 'on' : 'off'); put('binary_sensor.' + TP + 'doors_open', C.door ? 'on' : 'off');
    put('lock.' + P + 'fechadura', C.unl ? 'unlocked' : 'locked'); put('binary_sensor.' + TP + 'locked', C.unl ? 'on' : 'off');
    LAG = CUSTOM ? 30000 : 0;   // Tesla Custom: o HA só sabe do clima na leitura seguinte
    app.classList.toggle('mobile', C.mobile);
    document.body.classList.toggle('light', C.theme === 'light');
    push();
    edPanel.style.display = C.ed ? '' : 'none'; if (C.ed) showEditor();   // depois do push: o editor recebe o hass com o idioma certo
  };
  // um só ouvinte para a barra toda (a barra é refeita quando se muda o idioma)
  demo.addEventListener('change', async e => {
    const el = e.target, v = el.type === 'checkbox' ? el.checked : el.value;
    switch (el.id) {
      case 'dLang': LANG = v === 'pt' ? 'pt-PT' : v; push(); bar(); apply(); return;
      case 'dModel':
        el.disabled = true; C.model = v;
        if (!MODELS[C.model].colors.includes(C.color)) C.color = MODELS[C.model].colors[0];
        demo.querySelector('#dColor').innerHTML = colOpts();
        extra = await glbFor(C.model); el.disabled = false; break;
      case 'dUnits': IMP = v === 'imperial'; break;
      case 'dTheme': C.theme = v; break;
      case 'dColor': C.color = v; break;
      case 'dInt': C.interior = v; break;
      case 'dDs': C.ds = v; break;   // volante à esquerda/direita (PR #5)
      case 'dChg': C.chg = v; break;
      case 'dWc': C.wc = v; break;
      case 'dTw': C.tw = v; break;
      case 'dDoor': C.door = v; break;
      case 'dUnl': C.unl = v; break;
      case 'dMob': C.mobile = v; break;
      case 'dIntg': INTEG = v; CUSTOM = INTEG === 'custom'; setup(); break;
      case 'dEd': C.ed = v; break;
      default: return;
    }
    apply();
  });
  apply();
}
