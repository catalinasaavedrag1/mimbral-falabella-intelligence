// Categorías. El export de pedidos no trae categoría: se infiere desde el nombre del producto con reglas
// de palabras clave (en orden, gana la primera). La categoría inferida siempre se marca como «Inferida».
// Prioridad de fuentes: corrección manual > maestro de productos cargado > inferida.

import { norm } from './util.js';

export const CATEGORY_RULES = [
  ['Navidad y decoración', /navidad|navidena|arbol de pascua|pesebre|guirnalda|esferas|adorno|luces de pascua/],
  ['Pinturas', /pintura|esmalte|\blatex|barniz|chilcorrofin|ceresita|cerestain|cereluxe|sherwin|\bsipa\b|tineta|anticorros|rodillo|brocha|diluyente|vitrolux|rust-?oleum|\boleum|impermeabiliz|sellador|fachada|tricolor|lasur|aguarras|convertidor de oxido|spray alta temp|aerosol/],
  ['Camping y coolers', /cooler|nevera|camping|carpa|saco de dormir|doite|hielera|colchon inflable|cortapluma/],
  ['Piscinas y playa', /piscina|\bpool\b|flotador|inflable|skimmer|limpiafondo|\bclor|salvavida|chaleco|natacion|buceo|snorkel|antiparra|colchoneta|inflador|alitas|aquastar|flow clear|cartucho filtro|\bbote\b|quitasol|sombrilla|playa|\bsurf|bodyboard|bestway|intex|ionizador/],
  ['Construcción', /sika|adhesivo|pegamento|\bpasta\b|concreto|cemento|mortero|membrana|hidrofug|aislante|fieltro|asfaltic|lana mineral|lana de vidrio|espuma|yeso|volcan|tablero|\bosb\b|\bmdf\b|silicona|fragua|ceramic|porcelanato|\balero|bajada|canaleta|policarbonato|cubierta|tapagotera|geotextil|polietileno|\blona\b|fulget/],
  ['Mallas y cercos', /malla|raschel|cerram|cerco|alambre|\breja|mosquitera|harnero|porton|celosia|enrejado|bizcocho/],
  ['Herramientas', /einhell|makita|bosch|stanley|truper|krafter|dewalt|black ?decker|sierra|broca|pistola|clavadora|engrapadora|taladro|esmeril|lijadora|atornillador|inalambric|bateria|cargador|\bllave\b|alicate|destornillador|huincha|\bnivel\b|carretilla|escalera|motobomba|hidrolavadora|compresor|soldadora|electrodo|herramienta|tecle|\bgata\b|aspiradora|generador|motosierra|orilladora|cortacesped|corta cesped|desbrozadora|\bhacha\b|diablo|yegua|carro de carga|\blija/],
  ['Ferretería y fijaciones', /tornillo|\bclavo|perno|tarugo|conector|burlete|corredera|grapa|huaipe|elastico para carga|cinta amarra|cadena|bisagra|abrazadera/],
  ['Muebles y terraza', /\bmesa\b|\bsilla|sillon|reposera|terraza|mueble|tecnomobili|ratan|escritorio|perchero|\bcama\b|colchon|apilable|comedor|\brack\b|estante|repisa|closet|velador|\bbanca\b|banqueta|escano|\bpisos?\b|sofa|futon|hamaca|columpio|\bbar\b/],
  ['Jardín y riego', /jardin|manguera|macetero|maceta|regadera|riego|aspersor|flores|cesped|sintetico|horqueta|\bpala\b|rastrillo|tijera de podar|semilla|tierra de hoja|abono|fertiliz|invernadero|toldo|\bvela (triangular|cuadrada|rectangular|sombra)|pergola|glorieta|pulverizador|azufrador|fumigad|rozon|piedra decorativa|compostera|sustrato/],
  ['Parrillas y calefacción', /parrilla|asado|brasero|chimenea|estufa|pellet|bosca|carbon|calefactor|\blena\b|lenero|quincho|kamado|ahumador|\bbbq\b|wayu|gorro (de )?(acero|galvanizado)/],
  ['Cerrajería y seguridad', /cerradura|candado|\bodis\b|scanavini|cerrojo|picaporte|manilla|\bpomo\b|caja fuerte|alarma|camara de seg|lentes de seguridad|respirador|\bbota\b|guante|\bcasco\b/],
  ['Electricidad e iluminación', /\bled\b|ampolleta|\bfoco|enchufe|alargador|\bcable|\bsolar\b|lampara|aplique|interruptor|zapatilla electrica|panel solar|farol/],
  ['Mascotas', /\bperro|\bgato\b|mascota|comedero|bebedero/],
  ['Cocina y baño', /\bbano\b|ducha|\bwc\b|lavamanos|lavaplato|griferia|monomando|calefont|destapador|cocina|tetera|\bmug\b|cuchill|frutero|asadera|pizza|horno|\bolla|sarten|vajilla|\bbowl|termo\b|jarro|botella|basurero|papelero|bidon|tabla de picar|sandwichera|panquequera|cafetera|salero|\bvasos?\b|\bmate\b/],
  ['Hogar y organización', /casa viva|bighouse|organizador|\bcaja\b|cajon|\bropa\b|tendedero|cortina|alfombra|cojin|plumon|frazada|sabana|toalla|cuadro|espejo|colgador|canasto|cesto|baul|escobill|limpia|balde|mopa|escoba|bolso|papel mural|autoadhesivo|portaretrato|reloj|carro de supermercado|planta artificial/],
  ['Infantil y juguetes', /spiderman|minnie|mickey|stitch|princesa|dinosaurio|juguete|pelota|basquet|infantil|ninos|bebe|disney|frozen|paw patrol|animales/],
];

export const SIN_CATEGORIA = 'Otros';

export function inferCategory(name) {
  const n = ' ' + norm(name) + ' ';
  for (const [cat, re] of CATEGORY_RULES) if (re.test(n)) return cat;
  return SIN_CATEGORIA;
}

/**
 * Resuelve la categoría de cada SKU.
 * @param {Map<string,string>} names   sku → nombre de producto
 * @param {Record<string,string>} master  sku → categoría del maestro cargado
 * @param {Record<string,string>} manual  sku → categoría corregida a mano
 */
export function resolveCategories(names, master = {}, manual = {}) {
  const out = new Map();
  for (const [sku, name] of names) {
    if (manual[sku]) out.set(sku, { cat: manual[sku], src: 'Manual' });
    else if (master[sku]) out.set(sku, { cat: master[sku], src: 'Maestro' });
    else out.set(sku, { cat: inferCategory(name), src: 'Inferida' });
  }
  return out;
}
