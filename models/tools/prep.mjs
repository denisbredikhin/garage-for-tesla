// Prepara um modelo .glb para o Garage for Tesla:
//  - roda para frente = +X, esquerda = −Z (como o Model 3 Highland)
//  - dá nomes fixos aos materiais que o cartão usa (Paint, Glass, Tyre, Rim, HeadLight, TailLight, RearLightBar, Seats)
//  - separa peças que estão misturadas no mesmo material (faróis da frente, bancos)
//  - comprime (meshopt) e tira o que não é usado
// uso: node models/tools/prep.mjs <m3_classic|my_juniper|my_classic|ms_plaid|mx_2016> <entrada.glb> <saída.glb>
// m3_classic: depois correr  node models/tools/drop.mjs <saída.glb> <saída.glb> --suporte BlackWash  (tira o suporte da matrícula)
//             e por fim  node models/tools/m3classic-front.mjs <saída.glb> <saída.glb>  (grelha preta da frente)
import { NodeIO, getBounds, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsTransmission } from '@gltf-transform/extensions';
import { dedup, prune, meshopt, weld, simplifyPrimitive } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const [key, inFile, outFile] = process.argv.slice(2);

// predicado dos bancos (por ilha de malha, em frações do carro orientado: fx 0 trás → 1 frente, fz 0 esquerda → 1 direita)
const seatIsland = (lo, hi) => lo[0] >= .22 && hi[0] <= .62 && lo[2] >= .12 && hi[2] <= .88 && lo[1] >= .12 && hi[1] <= .86
  && !(lo[0] >= .56 && lo[1] >= .5)                                   // volante
  && !(lo[0] > .42 && lo[2] < .5 && hi[2] > .5 && hi[2] - lo[2] < .3) // consola central
  && hi[2] - lo[2] >= .04 && !(lo[2] >= .8 || hi[2] <= .2);           // painéis das portas

// Model S: caixa do farol (frações do carro orientado), dos dois lados
const inHL = (lo, hi) => lo[0] > .86 && lo[1] > .4 && hi[1] < .57 && (hi[2] < .31 || lo[2] > .69);
const inYoke = (lo, hi) => lo[0] > .56 && hi[0] < .6 && lo[1] > .52 && hi[1] < .66 && lo[2] > .23 && hi[2] < .42;   // volante (sem a coluna)
const inTL = (lo, hi) => hi[0] < .16 && lo[1] > .45 && hi[1] < .75 && (hi[2] < .35 || lo[2] > .65);   // farolim

// Model X: peças das rodas (parafusos, válvulas), volante e bancos (três filas)
const inWheelMX = (lo, hi) => hi[1] < .36 && (hi[2] < .14 || lo[2] > .86) && hi[0] < .9;
const inSteerMX = (lo, hi) => lo[0] > .57 && hi[0] < .63 && lo[1] > .5 && hi[1] < .76 && lo[2] > .23 && hi[2] < .43;
const inSeatMX = (lo, hi) => lo[0] > .11 && hi[0] < .605 && lo[1] > .28 && hi[1] < .87 && lo[2] > .18 && hi[2] < .82 && !(lo[2] > .38 && hi[2] < .62 && lo[0] > .44);   // a última condição tira a consola

const CFG = {
  m3_classic: {
    rename: { carpaint: 'Paint', glass: 'Glass', glassDark: 'GlassDark', TireRubber: 'Tyre', Tire_Rims: 'Rim', RedLight: 'TailLight' },
    split: [{ from: 'innerLights', to: 'HeadLight', tri: f => f[0] > .5 }],   // a mesma peça tem o interior dos faróis da frente e de trás
    seats: 'GlossyInterior',
    drop: ['White', 'LicensePlateText', 'LicensePlateRed', 'LicensePlateYellow'],   // matrícula (frente e trás)
    tweak: {
      Glass: { color: [.01, .02, .03, .35], m: .05, r: 0 }, GlassDark: { color: [.01, .015, .02, .55], m: .05, r: 0 },
      HeadLight: { color: [.9, .9, .92, 1], m: .2, r: .2 }, TailLight: { color: [.25, 0, 0, 1], m: .6, r: .15 },
      Rim: { color: [.55, .56, .58, 1], m: .9, r: .25 },
    },
  },
  my_juniper: {
    rename: { Material_2125765635: 'Paint', glass_base: 'Glass', glass_roof_panorama: 'GlassRoof', glass_headlight222: 'GlassLamp',
      Rubber_Rough: 'Tyre', Material_2125767099: 'Rim', front_white_light: 'HeadLight', back_red_Light: 'TailLight', material: 'RearLightBar' },
    merge: { Rubber_Rough222: 'Tyre' },
    seats: 'black_base',
    tweak: {
      Glass: { color: [.01, .02, .03, .35], m: .05, r: 0 }, GlassRoof: { color: [.01, .015, .02, .55], m: .05, r: 0 },
      GlassLamp: { color: [.03, .03, .035, .3], m: .1, r: 0 },
      HeadLight: { color: [.9, .9, .92, 1], m: .2, r: .2 }, TailLight: { color: [.3, 0, 0, 1], m: .5, r: .15 }, RearLightBar: { color: [.35, .02, .01, 1], m: .5, r: .15 },
      Rim: { color: [.5, .51, .53, 1], m: .9, r: .28 }, Tyre: { color: [.06, .06, .06, 1], m: 0, r: .85 },
      chrome: { m: 1, r: .15 }, mirror: { color: [.85, .85, .85, 1], m: 1, r: .05 },
      black_reflection: { color: [.02, .02, .02, 1], m: .2, r: .15 }, black_base: { r: .5 }, black: { r: .4 }, red_plastic: { color: [.35, .02, .02, 1], m: .3, r: .2 },
      Material_111: { m: .6, r: .4 }, black222: { m: .6, r: .35 }, 'black.002': { m: .5, r: .4 },
    },
  },
  my_classic: {   // Model Y 2020–2024 — "Tesla Model Y 2021" de 763468712 (Sketchfab, CC BY 4.0); todos os materiais vêm baços (met 0, rough .89)
    rename: { body: 'Paint', glass_body: 'Glass', glass_lights: 'GlassLamp', tires: 'Tyre', wheels: 'Rim', chrome_rear_lights: 'TailLight' },
    merge: { glass_front_lights: 'GlassLamp' },
    split: [{ from: 'chrome', to: 'HeadLight', tri: f => f[0] > .88 && f[1] > .3 }, { from: 'Glass', to: 'GlassRoof', tri: f => f[1] > .9 }],   // faróis: o interior cromado vem no mesmo material que os outros cromados; tejadilho de vidro mais escuro, como no Juniper
    seats: 'interior',
    tweak: {
      Glass: { color: [.01, .02, .03, .35], m: .05, r: 0 }, GlassRoof: { color: [.01, .015, .02, .55], m: .05, r: 0 }, GlassLamp: { color: [.03, .03, .035, .3], m: .1, r: 0 },
      HeadLight: { color: [.9, .9, .92, 1], m: .2, r: .2 }, TailLight: { color: [.3, 0, 0, 1], m: .5, r: .15 },
      Rim: { color: [.42, .43, .45, 1], m: .9, r: .3 }, Tyre: { color: [.06, .06, .06, 1], m: 0, r: .85 },
      chrome: { color: [.8, .8, .8, 1], m: 1, r: .15 }, chrome_dark: { m: .8, r: .25 }, chrome_rear_2: { color: [.85, .85, .85, 1], m: .6, r: .15 },
      metal: { color: [.03, .03, .03, 1], m: .3, r: .35 },   // contorno das janelas: preto (a maioria dos Model Y já vinha sem cromados)
      alum: { m: .7, r: .35 }, calipers: { color: [.12, .12, .13, 1], m: .5, r: .4 }, calipers2: { m: .5, r: .4 }, brakedsk: { color: [.25, .25, .26, 1], m: .8, r: .4 },
      black: { r: .45 }, black2: { m: .2, r: .2 }, fenders: { r: .5 }, interior: { color: [.03, .03, .03, 1], r: .55 },
    },
  },
  ms_plaid: {   // Model S (2021+) — "Tesla Model S Plaid" de Lals (Sketchfab, CC BY 4.0); vem todo branco e com peças misturadas nos materiais → separa por ilhas (assign)
    rot: [0, 1, 0, 0],   // vem com a frente para −X: roda 180°
    // chapa: alisa as ondulações (fair) e recalcula as normais; FAIR=0 → normais originais (as normais suaves com smoothIter punham manchas no para-choques)
    fair: { mats: ['Paint'], iter: +(process.env.FAIR ?? 0), crease: 40 }, subdiv: { mats: ['Paint'], levels: +(process.env.SUBDIV ?? 1), crease: 40, minTris: 600, keepOld: !process.env.LOOPFULL,
    },   // só as chapas grandes: as peças pequenas (dobradiças, reforços) têm de continuar pequenas para o cartão as esconder
    smooth: +(process.env.FAIR ?? 0) || +(process.env.SUBDIV ?? 1) ? ['Paint'] : [], crease: 40, smoothIter: 0,
    drop: ['Meshpart15Mtl', 'PlaidBadge2Mtl'],   // tejadilho de vidro repetido (o mesmo vidro já está em windowlf2); placa "Plaid" atrás (sem letras, só um retângulo cinzento; Diogo, 07/12/2026)
    // assign: cada ilha de malha vai para o material que a função devolve (lo/hi: caixa da ilha em frações do carro orientado; t: triângulos)
    assign: {
      // carroçaria + bancos + interior no mesmo material. Chapas soltas (portas, capô, bagageira, guarda-lamas…) numa peça à parte da carroçaria:
      // comprimidas, as arestas colavam-se à carroçaria e o cartão deixava de distinguir as portas e o capô
      Color1Mtl: (lo, hi, t) => inHL(lo, hi) && t < 100 ? 'LampHousing'   // aro dentro do farol
        : lo[0] < .15 || hi[0] > .7 || lo[1] < .08 || hi[1] > .9 || lo[2] < .12 || hi[2] > .88 ? (t > 8000 ? 'Paint' : 'Paint#chapas')
        : lo[0] > .58 ? 'InteriorDecor' : lo[2] < .185 || hi[2] > .815 ? 'interior'
        : lo[2] > .4 && hi[2] < .6 ? 'interior'   // consola entre os bancos da frente (senão acendia com o aquecimento dos bancos)
        : 'Seats',   // friso do tablier; apoios das portas (senão aqueciam com os bancos)
      Wiper11Mtl: (lo, hi, t) => hi[0] < .04 && lo[1] > .46 && hi[1] < .51 && lo[2] > .7 && hi[2] < .77 && t < 30 ? null   // fundo da placa "Plaid" (tirada)
        : inHL(lo, hi) ? (t > 400 ? 'LampHousing' : 'LampChrome')   // caixa do farol e módulos das luzes (vistos pela tampa de vidro)
        : inTL(lo, hi) ? 'TailHousing'   // caixa do farolim (vista pela tampa de vidro vermelho)
        : hi[1] - lo[1] > .4 && hi[1] < .5 && t > 1500 ? 'Tyre' : t > 1700 && t < 1900 ? (hi[0] - lo[0] > .06 ? 'Brake' : 'Caliper') : 'Black',   // frisos e peças pretas — o nome não pode ter "rim" (o cartão trata como jante tudo o que tem "rim" no nome)
      MeshesteslaMdoelStrunk2mesh2400622Mtl: (lo, hi, t) => lo[0] > .5 ? (lo[1] > .38 ? (t > 300 ? 'GlassLamp' : 'HeadLight') : 'LampLow') : t > 300 ? 'GlassTail' : 'TailLight',   // faróis (tampa → vidro; o que acende fica por dentro) e farolins
      MeshesteslaMdoelSwindowlf2mesh021Mtl: (lo, hi) => lo[1] > .85 && hi[0] - lo[0] > .2 ? 'GlassRoof' : 'Glass',
      MeshesteslaMdoelSdoorcardlf2mesh321Mtl: 'interior', MeshesteslaMdoelSinteriorbody2mesh4901221Mtl: 'interior', Meshpart1Mtl: (lo, hi) => inYoke(lo, hi) ? 'Yoke' : 'interior',
      Lightbutton1Mtl: 'interior', MeshesteslaMdoelSdoorcardlfdecor2mesh221Mtl: 'InteriorDecor',
      Meshesinterior1object4010041Mtl: 'Yoke',   // o corpo do volante (yoke) e os botões
      MeshesteslaMdoelSsteeringwheelyoke2mesh2900221Mtl: lo => lo[0] < .5 ? 'interior' : 'Yoke',   // a peça mais atrás é o ecrã dos lugares de trás (acendia com o volante aquecido)
      Meshesuntitledobject7521Mtl: 'Rim', Meshestrimplane0111Mtl: 'Rim',   // jantes e tampões do centro
      Meshpart7Mtl: 'Badge', Stop1Mtl: 'TailLight', I1Mtl: 'HeadLight', Meshpart16Mtl: 'Reflector',
      Meshpart18Mtl: lo => lo[1] < .5 ? 'Reflector' : 'TailLight',   // refletores laterais baixos: senão o ponto da porta de carga ia para baixo do farolim
    },
    tweak: {
      Glass: { color: [.01, .02, .03, .35], m: .05, r: 0 }, GlassRoof: { color: [.01, .015, .02, .55], m: .05, r: 0 },
      HeadLight: { color: [.9, .9, .92, 1], m: .2, r: .2 }, GlassLamp: { color: [.03, .03, .035, .22], m: .1, r: 0 },
      LampHousing: { color: [.07, .07, .075, 1], m: .75, r: .3 }, LampChrome: { color: [.72, .72, .74, 1], m: 1, r: .12 },
      TailLight: { color: [.42, .01, .01, 1], m: .3, r: .2 }, GlassTail: { color: [.35, .01, .01, .45], m: .1, r: 0 }, TailHousing: { color: [.09, .01, .01, 1], m: .7, r: .3 },
      LampLow: { color: [.05, .05, .06, 1], m: .6, r: .2 },
      Rim: { color: [.36, .37, .39, 1], m: .85, r: .3 }, Tyre: { color: [.06, .06, .06, 1], m: 0, r: .85 },
      Brake: { color: [.25, .25, .26, 1], m: .8, r: .4 }, Caliper: { color: [.12, .12, .13, 1], m: .5, r: .4 },
      Black: { color: [.03, .03, .03, 1], m: .3, r: .4 }, interior: { color: [.03, .03, .03, 1], m: 0, r: .55 }, InteriorDecor: { color: [.08, .08, .085, 1], m: .3, r: .35 },
      Yoke: { color: [.03, .03, .03, 1], m: 0, r: .5 }, Badge: { color: [.8, .8, .8, 1], m: 1, r: .15 }, Reflector: { color: [.25, 0, 0, 1], m: .3, r: .3 },
      Seats: { color: [.85, .84, .8, 1], m: 0, r: .55 }, Paint: { color: [.9, .9, .9, 1], m: .1, r: .3 },
    },
  },
  mx_2016: {   // Model X (2016–2020) — "TESLA MODEL X (Part 1)" de Number1FanGuy98 (Sketchfab, CC BY 4.0); vem todo preto, com as peças bem separadas por material
    fresh: true,   // materiais novos (sem brilho próprio nem transparências do original), vistos dos dois lados
    drop: ['Color_M08', 'edge_color303030255'],   // avesso de todas as chapas (repete o carro inteiro a preto) e linhas soltas
    // frações do carro orientado: x 0 trás → 1 frente, y 0 chão → 1 tejadilho, z 0 esquerda → 1 direita
    assign: {
      Color_M00: 'Paint', Color_A05_1: 'Paint',   // chapa e aileron
      lob_steklo__spec: 'Glass', Matte__73000000: 'GlassLamp', Color_A05_2: 'GlassTail', Matte__91330000: 'GlassTail',
      vehiclelights2: lo => lo[1] < .4 ? 'LampLow' : 'HeadLight',   // as tiras de baixo à parte: o cartão põe o brilho dos faróis a meia altura desta peça
      vehiclelights4: 'LampChrome', Matte__FF333333: 'LampHousing',
      vehiclelights1: 'TailLight', Matte__FF999999: 'TailLight', Matte__FF202020: 'TailHousing', Matte__FF660000: 'TailHousing', Matte__CC330000: 'TailHousing', Matte__FF330000: 'Reflector',
      rightflash__spec: lo => lo[0] < .5 ? 'TailLight' : 'LampChrome', leftflash__spec: lo => lo[0] < .5 ? 'TailLight' : 'LampChrome',
      material_44: 'Tyre', Matte__FFFFFF1: 'Rim', b_rim__env_3_spe: lo => lo[1] < .4 ? 'Rim' : 'Black',   // jantes e tampões do centro; peças nos guarda-lamas
      Matte__FF7D7D7D: (lo, hi) => inWheelMX(lo, hi) ? 'Rim' : 'Badge', Matte__FF20201: (lo, hi) => inWheelMX(lo, hi) ? 'Rim' : 'Black',   // parafusos e válvulas das jantes
      Snow_1: 'Brake', Red_Glass_1: 'Brake', Charcoal_1: 'Brake', DarkGray: 'Brake',
      DarkRed: 'Caliper', Color_A01_1: 'Caliper', Color_A01_3: 'Caliper', Red_Glass_6: 'Caliper', Red_Glass_2: 'Caliper', Black: 'Caliper', LightGray: 'Caliper',
      Matte__FF66661: lo => lo[0] > .83 ? 'LampHousing' : 'Chrome', Matte__FF666666: 'Chrome', Matte__FF66717D: 'Mirror',   // caixa dos faróis; puxadores, frisos e contorno dos vidros
      Matte__FF0B0B0B: 'Cladding', Color_M09: 'Under', Matte__FFFFFFFF: 'Jamb', Matte__FF090909: 'Black', Matte__FF000000: 'Black', Matte__FF050505: 'Black', Matte__FF000000_29: 'Black', Matte__FFCCCCCC: 'Black',
      alck6__spec: (lo, hi) => inSteerMX(lo, hi) ? 'Wheel' : inSeatMX(lo, hi) ? 'Seats' : 'interior',
      b_fabric__spec: (lo, hi) => inSteerMX(lo, hi) ? 'Wheel' : 'interior',   // costas e bases dos bancos, topo do tablier
      d_fabric__spec: 'interior', g_seat__spec: 'interior', d_carpet__spec: 'interior', Matte__FF070707: 'interior', d_buttons__spec: 'interior', d_paddle__spec: 'interior', alcantara__spec: 'interior',
      Matte__FF99991: 'Chrome', Matte__FFCC99CC: 'Black', Matte__FFFFFFFF_40: 'Black', carbon_normal_sp: 'InteriorDecor', d_dash__spec: 'Screen',
    },
    simplify: { Brake: .12, Caliper: .25, Tyre: .5, Jamb: .5, interior: .6, Black: .6 },   // peças com detalhe a mais para o tamanho com que se veem
    tweak: {
      Paint: { color: [.9, .9, .9, 1], m: .1, r: .3 }, Glass: { color: [.01, .02, .03, .4], m: .05, r: 0 },
      GlassLamp: { color: [.03, .03, .035, .22], m: .1, r: 0 }, GlassTail: { color: [.35, .01, .01, .45], m: .1, r: 0 },
      HeadLight: { color: [.9, .9, .92, 1], m: .2, r: .2 }, LampHousing: { color: [.07, .07, .075, 1], m: .75, r: .3 }, LampChrome: { color: [.72, .72, .74, 1], m: 1, r: .12 },
      LampLow: { color: [.8, .8, .82, 1], m: .2, r: .2 }, TailLight: { color: [.42, .01, .01, 1], m: .3, r: .2 }, TailHousing: { color: [.09, .01, .01, 1], m: .7, r: .3 }, Reflector: { color: [.25, 0, 0, 1], m: .3, r: .3 },
      Rim: { color: [.42, .43, .45, 1], m: .85, r: .3 }, Tyre: { color: [.06, .06, .06, 1], m: 0, r: .85 },
      Brake: { color: [.25, .25, .26, 1], m: .8, r: .4 }, Caliper: { color: [.12, .12, .13, 1], m: .5, r: .4 },
      Chrome: { color: [.75, .75, .76, 1], m: 1, r: .18 }, Badge: { color: [.8, .8, .8, 1], m: 1, r: .15 }, Mirror: { color: [.85, .85, .85, 1], m: 1, r: .05 },
      Black: { color: [.02, .02, .02, 1], m: .2, r: .3 }, Cladding: { color: [.035, .035, .037, 1], m: 0, r: .6 }, Under: { color: [.015, .015, .015, 1], m: 0, r: .9 }, Jamb: { color: [.02, .02, .02, 1], m: 0, r: .7 },
      Seats: { color: [.85, .84, .8, 1], m: 0, r: .55 }, Wheel: { color: [.03, .03, .03, 1], m: 0, r: .5 }, interior: { color: [.03, .03, .03, 1], m: 0, r: .6 }, InteriorDecor: { color: [.08, .08, .085, 1], m: .3, r: .35 }, Screen: { color: [.012, .013, .016, 1], m: .1, r: .12 },
    },
  },
}[key];
if (!CFG) throw new Error('modelo desconhecido: ' + key);

await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(inFile);
const root = doc.getRoot();

// 1) orientação: os dois modelos vêm com a frente para +Z → roda 90° em Y (frente +X, esquerda −Z)
const scene = root.listScenes()[0];
const top = doc.createNode('GarageForTesla').setRotation(CFG.rot || [0, Math.SQRT1_2, 0, Math.SQRT1_2]);
for (const n of scene.listChildren()) { scene.removeChild(n); top.addChild(n); }
scene.addChild(top);

// 2) materiais: nomes, fusões, sem transmissão (obriga o three.js a um passo de render extra)
const byName = n => root.listMaterials().find(m => m.getName() === n);
for (const [a, b] of Object.entries(CFG.rename || {})) { const m = byName(a); if (!m) throw new Error('falta ' + a); m.setName(b); }
for (const [a, b] of Object.entries(CFG.merge || {})) { const src = byName(a), dst = byName(b); for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) if (p.getMaterial() === src) p.setMaterial(dst); }
for (const name of CFG.drop || []) { const m = byName(name); for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) if (p.getMaterial() === m) { mesh.removePrimitive(p); p.dispose(); } }
for (const m of root.listMaterials()) m.setExtension('KHR_materials_transmission', null);
root.listExtensionsUsed().filter(e => e.extensionName === 'KHR_materials_transmission').forEach(e => e.dispose());

// frações por vértice (no espaço do carro orientado)
const B = getBounds(scene), S = [0, 1, 2].map(i => B.max[i] - B.min[i]);
const frac = (M, v) => { const w = [0, 1, 2].map(r => M[r] * v[0] + M[4 + r] * v[1] + M[8 + r] * v[2] + M[12 + r]); return [(w[0] - B.min[0]) / S[0], (w[1] - B.min[1]) / S[1], (w[2] - B.min[2]) / S[2]]; };

// separa triângulos de um material para outro (novo primitivo, mesmos vértices)
const splitPrim = (node, prim, toMat, pick) => {
  const M = node.getWorldMatrix(), pos = prim.getAttribute('POSITION'), idx = prim.getIndices(), v = [0, 0, 0];
  const F = []; for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); F.push(frac(M, v)); }
  const keep = [], move = [];
  for (let t = 0; t < idx.getCount(); t += 3) { const tri = [idx.getScalar(t), idx.getScalar(t + 1), idx.getScalar(t + 2)]; (pick(tri, F) ? move : keep).push(...tri); }
  if (!move.length) return 0;
  if (!keep.length) { prim.setMaterial(toMat); return move.length / 3; }   // peça toda movida: só troca o material (um primitivo vazio rebenta o meshopt)
  const mk = arr => doc.createAccessor().setType('SCALAR').setArray(pos.getCount() > 65535 ? new Uint32Array(arr) : new Uint16Array(arr)).setBuffer(idx.getBuffer());
  prim.setIndices(mk(keep));
  const np = prim.clone().setIndices(mk(move)).setMaterial(toMat);
  node.getMesh().addPrimitive(np);
  return move.length / 3;
};
const centroid = (tri, F) => [0, 1, 2].map(j => (F[tri[0]][j] + F[tri[1]][j] + F[tri[2]][j]) / 3);

// assign: cada ilha de malha (vértices ligados) de um material vai para o material que CFG.assign[nome] escolher (texto = material todo)
const islandsOf = (node, prim) => {
  const M = node.getWorldMatrix(), pos = prim.getAttribute('POSITION'), idx = prim.getIndices(), cnt = pos.getCount(), v = [0, 0, 0];
  const par = new Int32Array(cnt).map((_, i) => i), find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const seen = new Map(), F = []; for (let i = 0; i < cnt; i++) { pos.getElement(i, v); F.push(frac(M, v)); const k = v.map(x => x.toFixed(4)).join(); const j = seen.get(k); if (j === undefined) seen.set(k, i); else join(i, j); }
  for (let t = 0; t < idx.getCount(); t += 3) { join(idx.getScalar(t), idx.getScalar(t + 1)); join(idx.getScalar(t), idx.getScalar(t + 2)); }
  const box = new Map(); for (let i = 0; i < cnt; i++) { const r = find(i); const b = box.get(r) || box.set(r, { lo: [9, 9, 9], hi: [-9, -9, -9], t: 0 }).get(r); for (let j = 0; j < 3; j++) { b.lo[j] = Math.min(b.lo[j], F[i][j]); b.hi[j] = Math.max(b.hi[j], F[i][j]); } }
  for (let t = 0; t < idx.getCount(); t += 3) box.get(find(idx.getScalar(t))).t++;
  return { find, box, idx };
};
const made = new Map();   // CFG.fresh: materiais criados de novo (um material do original pode ter o mesmo nome)
const matFor = (src, name) => { name = name.split('#')[0]; if (CFG.fresh) return made.get(name) || made.set(name, doc.createMaterial(name).setDoubleSided(true)).get(name); return byName(name) || src.clone().setName(name); };   // 'Mat#grupo': mesmo material, peça (primitivo) à parte
const orig = CFG.fresh ? new Map(root.listMaterials().map(m => [m, m.getName()])) : null; if (orig) for (const m of orig.keys()) m.setName('orig:' + m.getName());
for (const [from, to] of Object.entries(CFG.assign || {})) {
  const fromName = (orig ? 'orig:' : '') + from; if (!byName(fromName)) throw new Error('falta ' + from); const count = {};
  for (const node of root.listNodes()) for (const p of [...(node.getMesh()?.listPrimitives() || [])]) {
    const src = p.getMaterial(); if (src?.getName() !== fromName) continue;   // pelo nome: alguns modelos têm dois materiais com o mesmo nome (um sem uso)
    if (typeof to === 'string') { p.setMaterial(matFor(src, to)); count[to] = (count[to] || 0) + p.getIndices().getCount() / 3; continue; }
    const { find, box, idx } = islandsOf(node, p), groups = {};
    for (let t = 0; t < idx.getCount(); t += 3) { const b = box.get(find(idx.getScalar(t))), name = to(b.lo, b.hi, b.t); (groups[name] ||= []).push(idx.getScalar(t), idx.getScalar(t + 1), idx.getScalar(t + 2)); }
    const big = p.getAttribute('POSITION').getCount() > 65535;
    for (const [name, arr] of Object.entries(groups)) {
      if (name === 'null') continue;   // null: triângulos tirados
      const np = p.clone().setIndices(doc.createAccessor().setType('SCALAR').setArray(big ? new Uint32Array(arr) : new Uint16Array(arr)).setBuffer(idx.getBuffer())).setMaterial(matFor(src, name));
      node.getMesh().addPrimitive(np); count[name] = (count[name] || 0) + arr.length / 3;
    }
    node.getMesh().removePrimitive(p); p.dispose();
  }
  console.log(from, '→', JSON.stringify(count));
}
for (const s of CFG.split || []) {
  const src = byName(s.from), dst = src.clone().setName(s.to); let n = 0;
  for (const node of root.listNodes()) for (const p of node.getMesh()?.listPrimitives() || []) if (p.getMaterial() === src) n += splitPrim(node, p, dst, (tri, F) => s.tri(centroid(tri, F)));
  console.log(`${s.from} → ${s.to}: ${n} triângulos`);
}

// bancos: ilhas de malha dentro do habitáculo
if (CFG.seats) {
  const src = byName(CFG.seats), dst = src.clone().setName('Seats'); let n = 0;
  for (const node of root.listNodes()) for (const p of node.getMesh()?.listPrimitives() || []) {
    if (p.getMaterial() !== src) continue;
    const pos = p.getAttribute('POSITION'), idx = p.getIndices(), cnt = pos.getCount(), v = [0, 0, 0];
    const par = new Int32Array(cnt).map((_, i) => i), find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
    const seen = new Map(); for (let i = 0; i < cnt; i++) { pos.getElement(i, v); const k = v.map(x => x.toFixed(4)).join(); const j = seen.get(k); if (j === undefined) seen.set(k, i); else join(i, j); }
    for (let t = 0; t < idx.getCount(); t += 3) { join(idx.getScalar(t), idx.getScalar(t + 1)); join(idx.getScalar(t), idx.getScalar(t + 2)); }
    const M = node.getWorldMatrix(), box = new Map();
    for (let i = 0; i < cnt; i++) { pos.getElement(i, v); const f = frac(M, v), r = find(i); const b = box.get(r) || box.set(r, { lo: [9, 9, 9], hi: [-9, -9, -9] }).get(r); for (let j = 0; j < 3; j++) { b.lo[j] = Math.min(b.lo[j], f[j]); b.hi[j] = Math.max(b.hi[j], f[j]); } }
    // fz no carro orientado: 0 = lado esquerdo (−Z)
    const seat = new Set([...box].filter(([, b]) => seatIsland(b.lo, b.hi)).map(([r]) => r));
    n += splitPrim(node, p, dst, tri => seat.has(find(tri[0])));
  }
  console.log(`bancos: ${n} triângulos`);
}

// chapa alisada (CFG.fair): alisamento de Taubin nos pontos da chapa (λ/μ, não encolhe), com os contornos de cada peça e as arestas vivas
// (ângulo > crease) fixos — tira as ondulações de uma malha com poucos triângulos sem mudar a forma do carro
if (CFG.fair && CFG.fair.iter > 0) {
  const cosC = Math.cos((CFG.fair.crease || 40) * Math.PI / 180); let moved = 0;
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
    if (!CFG.fair.mats.includes(p.getMaterial()?.getName())) continue;
    const pos = p.getAttribute('POSITION'), idx = p.getIndices(), cnt = pos.getCount(), v = [0, 0, 0], nf = idx.getCount() / 3;
    const used = new Uint8Array(cnt); for (let t = 0; t < idx.getCount(); t++) used[idx.getScalar(t)] = 1;
    // pontos soldados (mesma posição): mexem juntos
    const key = new Int32Array(cnt).fill(-1), seen = new Map(), K = [];
    for (let i = 0; i < cnt; i++) { if (!used[i]) continue; pos.getElement(i, v); const k = v.map(x => x.toFixed(5)).join(); let j = seen.get(k); if (j === undefined) { seen.set(k, j = K.length); K.push([...v]); } key[i] = j; }
    const nk = K.length, nb = Array.from({ length: nk }, () => new Set()), edges = new Map(), FN = [];
    for (let f = 0; f < nf; f++) {
      const t = [0, 1, 2].map(j => key[idx.getScalar(f * 3 + j)]);
      const a = K[t[0]], b = K[t[1]], c = K[t[2]], u = [0, 1, 2].map(j => b[j] - a[j]), w = [0, 1, 2].map(j => c[j] - a[j]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; FN.push(n.map(x => x / l));
      for (let e = 0; e < 3; e++) { const x = t[e], y = t[(e + 1) % 3]; if (x === y) continue; nb[x].add(y); nb[y].add(x); const ek = x < y ? x + ',' + y : y + ',' + x; (edges.get(ek) || edges.set(ek, []).get(ek)).push(f); }
    }
    const fixed = new Uint8Array(nk);
    for (const [ek, fs] of edges) {
      const [x, y] = ek.split(',').map(Number);
      if (fs.length !== 2) { fixed[x] = fixed[y] = 1; continue; }   // contorno (ou aresta estranha)
      const a = FN[fs[0]], b = FN[fs[1]]; if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] < cosC) fixed[x] = fixed[y] = 1;   // aresta viva
    }
    const P = K.map(x => [...x]);
    // cada passo só mexe o ponto na direção da normal (para dentro/fora da chapa): tira as ondulações sem deslizar pontos ao longo da superfície
    const tris = []; for (let f = 0; f < nf; f++) tris.push([0, 1, 2].map(j => key[idx.getScalar(f * 3 + j)]));
    const normals = () => { const N = Array.from({ length: nk }, () => [0, 0, 0]); for (const [x, y, z] of tris) { const a = P[x], b = P[y], c = P[z], u = [0, 1, 2].map(j => b[j] - a[j]), w = [0, 1, 2].map(j => c[j] - a[j]); const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const k of [x, y, z]) for (let j = 0; j < 3; j++) N[k][j] += n[j]; } return N.map(n => { const l = Math.hypot(...n) || 1; return n.map(x => x / l); }); };
    const step = lam => { const N = normals(), Q = P.map(x => [...x]); for (let k = 0; k < nk; k++) { if (fixed[k] || !nb[k].size) continue; const m = [0, 0, 0]; for (const j of nb[k]) for (let c = 0; c < 3; c++) m[c] += P[j][c]; const d = [0, 1, 2].map(c => m[c] / nb[k].size - P[k][c]), dn = d[0] * N[k][0] + d[1] * N[k][1] + d[2] * N[k][2]; for (let c = 0; c < 3; c++) Q[k][c] = P[k][c] + lam * dn * N[k][c]; } for (let k = 0; k < nk; k++) P[k] = Q[k]; };
    for (let it = 0; it < CFG.fair.iter; it++) { step(.5); step(-.53); }
    for (let i = 0; i < cnt; i++) if (key[i] >= 0) { pos.setElement(i, P[key[i]]); moved++; }
  }
  console.log(`chapa alisada (${CFG.fair.iter}×): ${moved} pontos`);
}

const keepNormals = new WeakMap();   // primitivo → Map(vértice → normal a manter)
// chapa subdividida (CFG.subdiv): subdivisão de Loop (cada triângulo → 4, pontos novos numa superfície lisa); contornos das peças e
// arestas vivas (ângulo > crease) seguem as regras de contorno, para não arredondar os cantos nem abrir frestas
for (let lv = 0; CFG.subdiv && lv < CFG.subdiv.levels; lv++) {
  const cosC = Math.cos((CFG.subdiv.crease || 40) * Math.PI / 180); let tot = 0;
  for (const node of root.listNodes()) for (const p of node.getMesh()?.listPrimitives() || []) {
    if (!CFG.subdiv.mats.includes(p.getMaterial()?.getName())) continue;
    const Mw = node.getWorldMatrix();
    const pos = p.getAttribute('POSITION'), idx = p.getIndices(), v = [0, 0, 0], nf = idx.getCount() / 3;
    const seen = new Map(), K = [], tris = [];
    const nrmA = p.getAttribute('NORMAL'), KN = [], vn = [0, 0, 0];
    // pontos soldados pela posição E pela normal original: onde o modelo tem a aresta partida (duas normais no mesmo ponto) fica partida (contorno)
    for (let f = 0; f < nf; f++) tris.push([0, 1, 2].map(j => { const i = idx.getScalar(f * 3 + j); pos.getElement(i, v); if (nrmA) nrmA.getElement(i, vn); const k = v.map(x => x.toFixed(5)).join() + (nrmA ? '|' + vn.map(x => x.toFixed(2)).join() : ''); let q = seen.get(k); if (q === undefined) { seen.set(k, q = K.length); K.push([...v]); if (nrmA) { nrmA.getElement(i, vn); KN.push([...vn]); } } return q; }));
    const T0 = tris.filter(t => t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]), nk = K.length;
    // ilhas: as pequenas (< minTris) ficam como estão
    const par = new Int32Array(nk).map((_, i) => i), fd = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (const [a, b, c] of T0) { par[fd(a)] = fd(b); par[fd(b)] = fd(c); }
    const isz = new Map(); for (const t of T0) { const r = fd(t[0]); isz.set(r, (isz.get(r) || 0) + 1); }
    // CFG.subdiv.skip(lo, hi): ilhas que ficam como estão (caixa em frações do carro orientado)
    const ibox = new Map(); if (CFG.subdiv.skip) for (let k = 0; k < nk; k++) { const r = fd(k), f = frac(Mw, K[k]), b = ibox.get(r) || ibox.set(r, { lo: [9, 9, 9], hi: [-9, -9, -9] }).get(r); for (let j = 0; j < 3; j++) { b.lo[j] = Math.min(b.lo[j], f[j]); b.hi[j] = Math.max(b.hi[j], f[j]); } }
    const skipI = r => CFG.subdiv.skip && ibox.has(r) && CFG.subdiv.skip(ibox.get(r).lo, ibox.get(r).hi);
    const skipT = t => { if (!CFG.subdiv.skipTri) return false; const c = [0, 0, 0]; for (const k of t) { const f = frac(Mw, K[k]); for (let j = 0; j < 3; j++) c[j] += f[j] / 3; } return CFG.subdiv.skipTri(c); };
    const small = t => isz.get(fd(t[0])) < (lv === 0 ? CFG.subdiv.minTris || 0 : (CFG.subdiv.minTris || 0) * 4) || skipI(fd(t[0])) || skipT(t);
    const keepT = T0.filter(small), T = T0.filter(t => !small(t));
    const FN = T.map(([a, b, c]) => { const u = [0, 1, 2].map(j => K[b][j] - K[a][j]), w = [0, 1, 2].map(j => K[c][j] - K[a][j]); const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; return n.map(x => x / l); });
    const E = new Map(), ek = (a, b) => a < b ? a + ',' + b : b + ',' + a;
    T.forEach((t, f) => { for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3], k = ek(a, b); const r = E.get(k) || E.set(k, { a, b, f: [], opp: [] }).get(k); r.f.push(f); r.opp.push(t[(e + 2) % 3]); } });
    // aresta "dura": contorno, mais de 2 faces, ou ângulo vivo
    for (const r of E.values()) r.hard = r.f.length !== 2 || (FN[r.f[0]][0] * FN[r.f[1]][0] + FN[r.f[0]][1] * FN[r.f[1]][1] + FN[r.f[0]][2] * FN[r.f[1]][2]) < cosC;
    const nbr = Array.from({ length: nk }, () => new Set()), hardN = Array.from({ length: nk }, () => []), onBorder = new Uint8Array(nk);
    for (const r of E.values()) { nbr[r.a].add(r.b); nbr[r.b].add(r.a); if (r.hard) { hardN[r.a].push(r.b); hardN[r.b].push(r.a); } if (r.f.length !== 2) onBorder[r.a] = onBorder[r.b] = 1; }
    const hardV = k => onBorder[k] || hardN[k].length > 0;
    for (const r of E.values()) r.lin = r.hard || hardV(r.a) || hardV(r.b);   // arestas que tocam num contorno ou aresta viva: ponto novo no meio exato (senão o ponto era puxado para a dobra da junta e fazia um vale escuro)
    const out = [], inSmall = new Uint8Array(nk); for (const t of keepT) for (const k of t) inSmall[k] = 1;
    for (let k = 0; k < nk; k++) {   // pontos antigos
      if (inSmall[k] || CFG.subdiv.keepOld) { out.push([...K[k]]); continue; }   // keepOld: os pontos originais não mexem (não encolhe; as juntas ficam como estavam)
      const h = hardN[k], P = K[k];
      if (h.length > 2 || onBorder[k]) { out.push([...P]); continue; }   // canto ou contorno da peça: fica (senão abriam-se frestas entre as chapas)
      if (h.length === 2) { out.push([0, 1, 2].map(j => .75 * P[j] + .125 * (K[h[0]][j] + K[h[1]][j]))); continue; }
      const n = nbr[k].size; if (!n) { out.push([...P]); continue; }
      const be = n === 3 ? 3 / 16 : 3 / (8 * n), m = [0, 0, 0]; for (const j of nbr[k]) for (let c = 0; c < 3; c++) m[c] += K[j][c];
      out.push([0, 1, 2].map(c => (1 - n * be) * P[c] + be * m[c]));
    }
    for (const r of E.values()) {   // pontos novos, um por aresta
      r.i = out.length;
      out.push(r.lin ? [0, 1, 2].map(j => .5 * (K[r.a][j] + K[r.b][j]))   /* contorno/aresta viva: meio exato */ : [0, 1, 2].map(j => .375 * (K[r.a][j] + K[r.b][j]) + .125 * (K[r.opp[0]][j] + K[r.opp[1]][j])));
    }
    // rebordos das chapas: ficam com a normal original (as recalculadas punham as juntas escuras e tracejadas)
    if (KN.length) {
      const keepN = new Map(), nz = x => { const l = Math.hypot(...x) || 1; return x.map(y => y / l); };
      const low = new Uint8Array(nk); if (CFG.subdiv.keepNormalsBelow) for (let k = 0; k < nk; k++) low[k] = frac(Mw, K[k])[1] < CFG.subdiv.keepNormalsBelow ? 1 : 0;
      const edge = k => onBorder[k] || hardN[k].length > 0 || low[k];   // contorno, aresta viva (ex.: a dobra da chapa para dentro da junta) ou faixa de baixo
      for (let k = 0; k < nk; k++) if (edge(k) || inSmall[k]) keepN.set(k, KN[k]);
      for (const r of E.values()) if (edge(r.a) && edge(r.b)) keepN.set(r.i, nz([0, 1, 2].map(j => KN[r.a][j] + KN[r.b][j])));
      keepNormals.set(p, keepN);
    }
    const I = [];
    for (const [a, b, c] of T) { const ab = E.get(ek(a, b)).i, bc = E.get(ek(b, c)).i, ca = E.get(ek(c, a)).i; I.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); }
    for (const t of keepT) I.push(...t);
    const buf = pos.getBuffer();
    for (const sem of p.listSemantics()) if (sem !== 'POSITION') p.setAttribute(sem, null);   // a pintura não usa texturas; normais recalculadas a seguir
    p.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(out.flat())).setBuffer(buf));
    p.setIndices(doc.createAccessor().setType('SCALAR').setArray(out.length > 65535 ? new Uint32Array(I) : new Uint16Array(I)).setBuffer(buf));
    tot += I.length / 3;
  }
  console.log(`chapa subdividida (nível ${lv + 1}): ${tot} triângulos`);
}

// normais suaves: recalcula as normais dos materiais em CFG.smooth (média das faces à volta de cada ponto, sem passar arestas vivas acima de crease graus)
// (Model S: as normais originais da chapa são irregulares e os reflexos das cores metalizadas ficavam aos bocados)
for (const name of process.env.NOSMOOTH ? [] : CFG.smooth || []) {   // NOSMOOTH=1: sem normais suaves (para comparar)
  const cosC = Math.cos((CFG.crease || 45) * Math.PI / 180); let nv = 0;
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
    if (p.getMaterial()?.getName() !== name) continue;
    const pos = p.getAttribute('POSITION'), idx = p.getIndices(), cnt = pos.getCount(), v = [0, 0, 0];
    const P = new Float64Array(cnt * 3); for (let i = 0; i < cnt; i++) { pos.getElement(i, v); P.set(v, i * 3); }
    const key = new Int32Array(cnt), seen = new Map(); for (let i = 0; i < cnt; i++) { const k = P[i * 3].toFixed(5) + ',' + P[i * 3 + 1].toFixed(5) + ',' + P[i * 3 + 2].toFixed(5); let j = seen.get(k); if (j === undefined) seen.set(k, j = seen.size); key[i] = j; }
    const nf = idx.getCount() / 3, FN = new Float64Array(nf * 3), byKey = Array.from({ length: seen.size }, () => []), own = new Float64Array(cnt * 3);
    for (let f = 0; f < nf; f++) {
      const a = idx.getScalar(f * 3), b = idx.getScalar(f * 3 + 1), c = idx.getScalar(f * 3 + 2);
      const u = [0, 1, 2].map(j => P[b * 3 + j] - P[a * 3 + j]), w = [0, 1, 2].map(j => P[c * 3 + j] - P[a * 3 + j]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];   // com área (faces grandes pesam mais)
      FN.set(n, f * 3); for (const i of [a, b, c]) { byKey[key[i]].push(f); for (let j = 0; j < 3; j++) own[i * 3 + j] += n[j]; }
    }
    const nrm = x => { const l = Math.hypot(x[0], x[1], x[2]) || 1; return [x[0] / l, x[1] / l, x[2] / l]; };
    const out = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) {
      const o = nrm([own[i * 3], own[i * 3 + 1], own[i * 3 + 2]]), acc = [0, 0, 0];
      for (const f of byKey[key[i]]) { const fn = [FN[f * 3], FN[f * 3 + 1], FN[f * 3 + 2]], u = nrm(fn); if (u[0] * o[0] + u[1] * o[1] + u[2] * o[2] >= cosC) for (let j = 0; j < 3; j++) acc[j] += fn[j]; }
      out.set(nrm(acc[0] || acc[1] || acc[2] ? acc : o), i * 3);
    }
    // CFG.smoothIter: passa ainda a média com os vizinhos (arestas) N vezes — tira as ondulações de uma chapa com poucos triângulos
    if (CFG.smoothIter) {
      const nb = Array.from({ length: cnt }, () => new Set());
      for (let f = 0; f < nf; f++) { const t = [0, 1, 2].map(j => idx.getScalar(f * 3 + j)); for (const a of t) for (const b of t) if (a !== b) nb[a].add(b); }
      const atKey = Array.from({ length: seen.size }, () => []); for (let i = 0; i < cnt; i++) atKey[key[i]].push(i);
      for (let it = 0; it < CFG.smoothIter; it++) {
        const nx = new Float32Array(out);
        for (let i = 0; i < cnt; i++) {
          const me = [out[i * 3], out[i * 3 + 1], out[i * 3 + 2]], acc = [...me];
          for (const k of atKey[key[i]]) for (const j of nb[k]) { const d = out[j * 3] * me[0] + out[j * 3 + 1] * me[1] + out[j * 3 + 2] * me[2]; if (d >= cosC) for (let c = 0; c < 3; c++) acc[c] += out[j * 3 + c]; }
          nx.set(nrm(acc), i * 3);
        }
        out.set(nx);
      }
    }
    const kn = keepNormals.get(p); if (kn) for (const [i, nv] of kn) out.set(nv, i * 3);
    let na = p.getAttribute('NORMAL'); if (!na) { na = doc.createAccessor().setType('VEC3').setBuffer(pos.getBuffer()); p.setAttribute('NORMAL', na); }
    if (na.listParents().filter(x => x !== root).length > 1) { na = na.clone(); p.setAttribute('NORMAL', na); }   // acessor partilhado com outro primitivo: cópia própria
    na.setArray(out); nv += cnt;
  }
  console.log(`normais suaves em ${name}: ${nv} vértices`);
}

// 3) acabamentos
for (const [name, t] of Object.entries(CFG.tweak || {})) {
  const m = byName(name); if (!m) { console.warn('sem material', name); continue; }
  if (t.color) { m.setBaseColorFactor(t.color); if (t.color[3] < 1) m.setAlphaMode('BLEND'); } if (t.m !== undefined) m.setMetallicFactor(t.m); if (t.r !== undefined) m.setRoughnessFactor(t.r);   // cor com transparência → BLEND (o Model Y 2020–2024 vinha com os vidros opacos)
}

if (orig) for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) if (orig.has(p.getMaterial())) console.warn('sem destino:', p.getMaterial().getName());

// CFG.simplify: menos triângulos nas peças com detalhe a mais (material → fração que fica)
if (CFG.simplify) {
  await MeshoptSimplifier.ready; await doc.transform(weld()); const n = p => p.getIndices().getCount() / 3; let a = 0, b = 0;
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) { a += n(p); const r = CFG.simplify[p.getMaterial()?.getName()]; if (r) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: r, error: .003, lockBorder: false }); b += n(p); }
  console.log('triângulos', Math.round(a), '→', Math.round(b));
}

await doc.transform(dedup({ propertyTypes: ['Accessor', 'Mesh', 'Texture'] }), prune(), ...(process.env.NOCOMP ? [] : [meshopt({ encoder: MeshoptEncoder, level: 'medium' })]));
await io.write(outFile, doc);
console.log('ok', outFile);
