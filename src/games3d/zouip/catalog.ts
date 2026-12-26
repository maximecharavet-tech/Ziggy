import type { L } from '@/lib/i18n-text';

/**
 * Everything the saucer can lift, world by world. `cls` is the size class: a
 * saucer of level n lifts classes 1…n. Class 7 is the giant of the island (it
 * opens the sky), 8 and 9 float around it, 10 is the giant of the sky.
 */

export type SizeClass = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export type Voice = 'pop' | 'moo' | 'quack' | 'meow' | 'woof' | 'baa' | 'ribbit' | 'tweet' | 'ding' | 'honk' | 'boing' | 'bubble' | 'roar' | 'beep';

export interface ItemType {
  id: string;
  /** Model to build (`models.ts`); several objects can share one with another tint. */
  model: string;
  cls: SizeClass;
  emoji: string;
  /** Singular and plural, without article. */
  one: L;
  many: L;
  voice: Voice;
  /** Turns and hops a little on its own. */
  alive?: boolean;
  /** Floats above the ground (space, clouds). */
  float?: number;
  /** The hidden golden friend of a world. */
  golden?: boolean;
  /** Travels around the island: turn per second, in radians (+ or −). */
  turn?: number;
  /** Drives on the round road of this radius. */
  road?: number;
}

const it = (id: string, model: string, cls: SizeClass, emoji: string, fr: [string, string], en: [string, string], voice: Voice = 'pop', extra: Partial<ItemType> = {}): ItemType => ({
  id, model, cls, emoji, one: { fr: fr[0], en: en[0] }, many: { fr: fr[1], en: en[1] }, voice, ...extra,
});
const alive = { alive: true } as const;
/** The round road of the town (`makeGroundDecor` paints it). */
export const ROAD = 41.5;
const drives = { turn: 0.115, road: ROAD } as const;

export type WorldId = 'jardin' | 'ville' | 'plage' | 'neige' | 'espace';

export interface ZouipWorld {
  id: WorldId;
  emoji: string;
  name: L;
  /** Said when the world opens. */
  hello: L;
  /** Said when the giant of the island is lifted: the sky opens. */
  bravo: L;
  /** Said when the giant of the sky is lifted, at the very end. */
  hooray: L;
  sky: [string, string];
  ground: [string, string];
  fog: string;
  items: ItemType[];
}

export const WORLDS: ZouipWorld[] = [
  {
    id: 'jardin',
    emoji: '🍓',
    name: { fr: 'Le jardin', en: 'The garden' },
    hello: { fr: 'Bienvenue au jardin ! Ma soucoupe est toute petite. Commençons par les fraises !', en: 'Welcome to the garden! My saucer is very small. Let’s start with the strawberries!' },
    bravo: { fr: 'Ouah ! Tu as soulevé le grand moulin ! Regarde, on s’envole vers les îles du ciel !', en: 'Wow! You lifted the big windmill! Look, we are flying up to the sky islands!' },
    hooray: { fr: 'Incroyable ! Même le château des nuages est monté dans la soucoupe !', en: 'Incredible! Even the cloud castle came aboard!' },
    sky: ['#58b7ff', '#d9f3ff'],
    ground: ['#7ed957', '#5cbf45'],
    fog: '#cdeeff',
    items: [
      it('fraise', 'strawberry', 1, '🍓', ['fraise', 'fraises'], ['strawberry', 'strawberries']),
      it('escargot', 'p:snail', 1, '🐌', ['escargot', 'escargots'], ['snail', 'snails'], 'pop', alive),
      it('coccinelle', 'ladybird', 1, '🐞', ['coccinelle', 'coccinelles'], ['ladybird', 'ladybirds'], 'pop', alive),
      it('carotte', 'carrot', 2, '🥕', ['carotte', 'carottes'], ['carrot', 'carrots']),
      it('champignon', 'p:mushroom', 2, '🍄', ['champignon', 'champignons'], ['mushroom', 'mushrooms'], 'boing'),
      it('poussin', 'p:chick', 2, '🐥', ['poussin', 'poussins'], ['chick', 'chicks'], 'tweet', alive),
      it('fleur', 'p:flower', 2, '🌸', ['fleur', 'fleurs'], ['flower', 'flowers'], 'ding'),
      it('grenouille', 'p:frog', 3, '🐸', ['grenouille', 'grenouilles'], ['frog', 'frogs'], 'ribbit', alive),
      it('canard', 'p:duck', 3, '🦆', ['canard', 'canards'], ['duck', 'ducks'], 'quack', alive),
      it('lapin', 'p:rabbit', 3, '🐰', ['lapin', 'lapins'], ['rabbit', 'rabbits'], 'boing', alive),
      it('chat', 'p:cat', 4, '🐱', ['chat', 'chats'], ['cat', 'cats'], 'meow', alive),
      it('mouton', 'p:sheep', 4, '🐑', ['mouton', 'moutons'], ['sheep', 'sheep'], 'baa', alive),
      it('nain', 'gnome', 4, '🧙', ['nain de jardin', 'nains de jardin'], ['garden gnome', 'garden gnomes'], 'ding'),
      it('vache', 'p:cow', 5, '🐮', ['vache', 'vaches'], ['cow', 'cows'], 'moo', alive),
      it('arbre', 'p:tree', 5, '🌳', ['arbre', 'arbres'], ['tree', 'trees'], 'boing'),
      it('tracteur', 'tractor', 6, '🚜', ['tracteur', 'tracteurs'], ['tractor', 'tractors'], 'honk'),
      it('grange', 'barn', 6, '🏚️', ['grange', 'granges'], ['barn', 'barns'], 'boing'),
      it('moulin', 'mill', 7, '🌬️', ['grand moulin', 'grands moulins'], ['big windmill', 'big windmills'], 'roar'),
      it('montgolfiere', 'balloon', 8, '🎈', ['montgolfière', 'montgolfières'], ['hot-air balloon', 'hot-air balloons'], 'boing', { float: 0.1, turn: 0.012 }),
      it('nuage_mouton', 'sheepcloud', 8, '☁️', ['nuage-mouton', 'nuages-moutons'], ['sheep cloud', 'sheep clouds'], 'baa', { float: 0.15, turn: -0.018 }),
      it('ile_volante', 'islet', 9, '⛰️', ['île volante', 'îles volantes'], ['flying island', 'flying islands'], 'boing', { float: 0.05 }),
      it('arc_en_ciel', 'rainbow', 9, '🌈', ['arc-en-ciel', 'arcs-en-ciel'], ['rainbow', 'rainbows'], 'ding', { float: 0.05 }),
      it('chateau_nuages', 'skycastle', 10, '🏰', ['château des nuages', 'châteaux des nuages'], ['cloud castle', 'cloud castles'], 'roar', { float: 0.02 }),
      it('canard_dore', 'p:duck', 3, '🏆', ['canard doré', 'canards dorés'], ['golden duck', 'golden ducks'], 'quack', { alive: true, golden: true }),
    ],
  },
  {
    id: 'ville',
    emoji: '🚌',
    name: { fr: 'La ville', en: 'The town' },
    hello: { fr: 'Nous voilà en ville ! Je vois des donuts. Zouip, zouip !', en: 'Here we are in town! I can see doughnuts. Zouip, zouip!' },
    bravo: { fr: 'Incroyable ! Tu as soulevé la tour de l’horloge ! On monte au-dessus de la ville !', en: 'Incredible! You lifted the clock tower! We are flying above the town!' },
    hooray: { fr: 'Extraordinaire ! Une ville entière dans notre soucoupe !', en: 'Extraordinary! A whole city in our saucer!' },
    sky: ['#ff9e7a', '#ffe9c9'],
    ground: ['#e9d9c0', '#cdb898'],
    fog: '#ffe3cc',
    items: [
      it('donut', 'donut', 1, '🍩', ['donut', 'donuts'], ['doughnut', 'doughnuts']),
      it('pomme', 'p:apple', 1, '🍎', ['pomme', 'pommes'], ['apple', 'apples']),
      it('cornet', 'icecream', 1, '🍦', ['glace', 'glaces'], ['ice cream', 'ice creams']),
      it('plot', 'cone', 2, '🚧', ['plot', 'plots'], ['cone', 'cones'], 'boing'),
      it('pigeon', 'p:bird', 2, '🐦', ['oiseau', 'oiseaux'], ['bird', 'birds'], 'tweet', alive),
      it('ballon', 'p:ball', 2, '⚽', ['ballon', 'ballons'], ['ball', 'balls'], 'boing'),
      it('velo', 'p:bike', 3, '🚲', ['vélo', 'vélos'], ['bike', 'bikes'], 'ding'),
      it('chien', 'p:dog', 3, '🐶', ['chien', 'chiens'], ['dog', 'dogs'], 'woof', alive),
      it('borne', 'hydrant', 3, '🧯', ['borne à eau', 'bornes à eau'], ['fire hydrant', 'fire hydrants'], 'bubble'),
      it('feu', 'trafficlight', 4, '🚦', ['feu tricolore', 'feux tricolores'], ['traffic light', 'traffic lights'], 'beep'),
      it('robot', 'p:robot', 4, '🤖', ['robot', 'robots'], ['robot', 'robots'], 'beep', alive),
      it('banc', 'bench', 4, '🪑', ['banc', 'bancs'], ['bench', 'benches'], 'boing'),
      it('voiture', 'car', 5, '🚗', ['voiture', 'voitures'], ['car', 'cars'], 'honk', drives),
      it('bus', 'p:bus', 5, '🚌', ['bus', 'bus'], ['bus', 'buses'], 'honk', drives),
      it('maison', 'p:house', 6, '🏠', ['maison', 'maisons'], ['house', 'houses'], 'boing'),
      it('immeuble', 'building', 6, '🏢', ['immeuble', 'immeubles'], ['building', 'buildings'], 'boing'),
      it('tour', 'clocktower', 7, '🕰️', ['tour de l’horloge', 'tours de l’horloge'], ['clock tower', 'clock towers'], 'roar'),
      it('avion', 'p:plane', 8, '✈️', ['avion', 'avions'], ['plane', 'planes'], 'honk', { float: 0.3, turn: 0.05 }),
      it('helicoptere', 'helicopter', 8, '🚁', ['hélicoptère', 'hélicoptères'], ['helicopter', 'helicopters'], 'beep', { float: 0.2, turn: -0.032 }),
      it('grande_roue', 'ferris', 9, '🎡', ['grande roue', 'grandes roues'], ['big wheel', 'big wheels'], 'ding', { float: 0.04 }),
      it('stade', 'stadium', 9, '🏟️', ['stade', 'stades'], ['stadium', 'stadiums'], 'honk', { float: 0.08 }),
      it('ville_volante', 'skytown', 10, '🏙️', ['ville volante', 'villes volantes'], ['flying city', 'flying cities'], 'roar', { float: 0.02 }),
      it('robot_dore', 'p:robot', 3, '🏆', ['robot doré', 'robots dorés'], ['golden robot', 'golden robots'], 'beep', { alive: true, golden: true }),
    ],
  },
  {
    id: 'plage',
    emoji: '🏝️',
    name: { fr: 'La plage', en: 'The beach' },
    hello: { fr: 'Ça sent bon la mer ! Attrapons des coquillages !', en: 'What a lovely sea breeze! Let’s catch some shells!' },
    bravo: { fr: 'Oh là là ! Tu as soulevé le volcan tout entier ! En route pour le grand large !', en: 'Oh my! You lifted the whole volcano! Off to the open sea!' },
    hooray: { fr: 'Mille sabords ! Tu as soulevé le bateau pirate !', en: 'Shiver me timbers! You lifted the pirate ship!' },
    sky: ['#2fc4e8', '#fff3d6'],
    ground: ['#ffe3a3', '#f7cf83'],
    fog: '#d8f5f5',
    items: [
      it('coquillage', 'shell', 1, '🐚', ['coquillage', 'coquillages'], ['shell', 'shells'], 'bubble'),
      it('etoile_mer', 'starfish', 1, '⭐', ['étoile de mer', 'étoiles de mer'], ['starfish', 'starfish'], 'bubble'),
      it('banane', 'p:banana', 1, '🍌', ['banane', 'bananes'], ['banana', 'bananas']),
      it('crabe', 'crab', 2, '🦀', ['crabe', 'crabes'], ['crab', 'crabs'], 'pop', alive),
      it('seau', 'bucket', 2, '🪣', ['seau', 'seaux'], ['bucket', 'buckets'], 'ding'),
      it('poisson', 'p:fish', 2, '🐠', ['poisson', 'poissons'], ['fish', 'fish'], 'bubble', { alive: true, float: 0.5 }),
      it('tortue', 'p:turtle', 3, '🐢', ['tortue', 'tortues'], ['turtle', 'turtles'], 'bubble', alive),
      it('chateau', 'sandcastle', 3, '🏰', ['château de sable', 'châteaux de sable'], ['sandcastle', 'sandcastles'], 'boing'),
      it('manchot', 'p:penguin', 3, '🐧', ['manchot', 'manchots'], ['penguin', 'penguins'], 'quack', alive),
      it('parasol', 'parasol', 4, '⛱️', ['parasol', 'parasols'], ['parasol', 'parasols'], 'boing'),
      it('dauphin', 'p:dolphin', 4, '🐬', ['dauphin', 'dauphins'], ['dolphin', 'dolphins'], 'tweet', { alive: true, float: 0.6 }),
      it('palmier', 'palm', 5, '🌴', ['palmier', 'palmiers'], ['palm tree', 'palm trees'], 'boing'),
      it('bateau', 'p:boat', 5, '⛵', ['bateau', 'bateaux'], ['boat', 'boats'], 'honk'),
      it('baleine', 'p:whale', 6, '🐋', ['baleine', 'baleines'], ['whale', 'whales'], 'roar', alive),
      it('phare', 'lighthouse', 6, '🗼', ['phare', 'phares'], ['lighthouse', 'lighthouses'], 'honk'),
      it('volcan', 'volcano', 7, '🌋', ['volcan', 'volcans'], ['volcano', 'volcanoes'], 'roar'),
      it('paquebot', 'liner', 8, '🛳️', ['paquebot', 'paquebots'], ['ocean liner', 'ocean liners'], 'honk', { turn: 0.02 }),
      it('pieuvre', 'octopus', 8, '🐙', ['pieuvre géante', 'pieuvres géantes'], ['giant octopus', 'giant octopuses'], 'bubble', alive),
      it('ile_tresor', 'treasure', 9, '🏝️', ['île au trésor', 'îles au trésor'], ['treasure island', 'treasure islands'], 'ding'),
      it('recif', 'reef', 9, '🪸', ['récif de corail', 'récifs de corail'], ['coral reef', 'coral reefs'], 'bubble'),
      it('bateau_pirate', 'pirate', 10, '🏴‍☠️', ['bateau pirate', 'bateaux pirates'], ['pirate ship', 'pirate ships'], 'roar'),
      it('tortue_doree', 'p:turtle', 3, '🏆', ['tortue dorée', 'tortues dorées'], ['golden turtle', 'golden turtles'], 'ding', { alive: true, golden: true }),
    ],
  },
  {
    id: 'neige',
    emoji: '⛄',
    name: { fr: 'Le village de neige', en: 'The snowy village' },
    hello: { fr: 'Brrr, il neige ! Il y a des sucres d’orge partout. Miam !', en: 'Brrr, it’s snowing! There are candy canes everywhere. Yum!' },
    bravo: { fr: 'Hourra ! Tu as soulevé le sapin géant ! On s’envole au-dessus des nuages de neige !', en: 'Hooray! You lifted the giant tree! We are flying above the snow clouds!' },
    hooray: { fr: 'Magnifique ! Le château de glace brille dans notre soucoupe !', en: 'Beautiful! The ice castle is sparkling in our saucer!' },
    sky: ['#7fa8ff', '#f3e9ff'],
    ground: ['#eef5ff', '#cfe0fa'],
    fog: '#e6eeff',
    items: [
      it('sucre', 'candy', 1, '🍭', ['sucre d’orge', 'sucres d’orge'], ['candy cane', 'candy canes']),
      it('boule', 'bauble', 1, '🔴', ['boule de Noël', 'boules de Noël'], ['bauble', 'baubles'], 'ding'),
      it('biscuit', 'gingerbread', 1, '🍪', ['petit biscuit', 'petits biscuits'], ['little biscuit', 'little biscuits']),
      it('cadeau', 'gift', 2, '🎁', ['cadeau', 'cadeaux'], ['present', 'presents'], 'ding'),
      it('manchot_neige', 'p:penguin', 2, '🐧', ['manchot', 'manchots'], ['penguin', 'penguins'], 'quack', alive),
      it('chapeau', 'p:hat', 2, '🎩', ['chapeau', 'chapeaux'], ['hat', 'hats'], 'boing'),
      it('bonhomme', 'snowman', 3, '⛄', ['bonhomme de neige', 'bonshommes de neige'], ['snowman', 'snowmen'], 'boing', alive),
      it('luge', 'sled', 3, '🛷', ['luge', 'luges'], ['sled', 'sleds'], 'boing'),
      it('gateau', 'p:cake', 3, '🎂', ['gâteau', 'gâteaux'], ['cake', 'cakes']),
      it('ours', 'p:bear', 4, '🐻', ['ours', 'ours'], ['bear', 'bears'], 'roar', alive),
      it('renne', 'reindeer', 4, '🦌', ['renne', 'rennes'], ['reindeer', 'reindeer'], 'baa', alive),
      it('sapin', 'pine', 5, '🌲', ['sapin', 'sapins'], ['fir tree', 'fir trees'], 'boing'),
      it('igloo', 'igloo', 5, '🛖', ['igloo', 'igloos'], ['igloo', 'igloos'], 'boing'),
      it('train', 'p:train', 6, '🚂', ['train', 'trains'], ['train', 'trains'], 'honk'),
      it('chalet', 'chalet', 6, '🏡', ['chalet', 'chalets'], ['chalet', 'chalets'], 'boing'),
      it('sapin_geant', 'bigtree', 7, '🎄', ['sapin géant', 'sapins géants'], ['giant tree', 'giant trees'], 'roar'),
      it('traineau', 'sleigh', 8, '🎅', ['traîneau volant', 'traîneaux volants'], ['flying sleigh', 'flying sleighs'], 'ding', { float: 0.2, turn: 0.055 }),
      it('nuage_neige', 'snowcloud', 8, '🌨️', ['nuage de neige', 'nuages de neige'], ['snow cloud', 'snow clouds'], 'pop', { float: 0.2, turn: -0.014 }),
      it('iceberg', 'iceberg', 9, '🧊', ['iceberg', 'icebergs'], ['iceberg', 'icebergs'], 'ding'),
      it('montagne', 'p:mountain', 9, '🏔️', ['montagne', 'montagnes'], ['mountain', 'mountains'], 'boing'),
      it('chateau_glace', 'icecastle', 10, '❄️', ['château de glace', 'châteaux de glace'], ['ice castle', 'ice castles'], 'roar', { float: 0.02 }),
      it('ours_dore', 'p:bear', 3, '🏆', ['ours doré', 'ours dorés'], ['golden bear', 'golden bears'], 'roar', { alive: true, golden: true }),
    ],
  },
  {
    id: 'espace',
    emoji: '🪐',
    name: { fr: 'L’espace', en: 'Space' },
    hello: { fr: 'Trois, deux, un… nous voilà dans l’espace ! Attrapons les étoiles !', en: 'Three, two, one… here we are in space! Let’s catch the stars!' },
    bravo: { fr: 'Mille comètes ! Tu as soulevé la lune en fromage ! Allons voir les planètes géantes !', en: 'Goodness gracious comets! You lifted the cheese moon! Let’s go and see the giant planets!' },
    hooray: { fr: 'Une galaxie ! Tu as soulevé une galaxie entière !', en: 'A galaxy! You lifted a whole galaxy!' },
    sky: ['#120a3a', '#5b2a86'],
    ground: ['#3b2a78', '#2c1f60'],
    fog: '#2b1a5c',
    items: [
      it('etoile', 'p:star', 1, '⭐', ['étoile', 'étoiles'], ['star', 'stars'], 'ding', { float: 0.4 }),
      it('cristal', 'crystal', 1, '💎', ['cristal', 'cristaux'], ['crystal', 'crystals'], 'ding'),
      it('oeuf', 'p:egg', 1, '🥚', ['œuf de l’espace', 'œufs de l’espace'], ['space egg', 'space eggs'], 'bubble'),
      it('petit_vert', 'alien', 2, '👽', ['petit bonhomme vert', 'petits bonshommes verts'], ['little green friend', 'little green friends'], 'bubble', alive),
      it('caillou', 'asteroid', 2, '☄️', ['météorite', 'météorites'], ['meteorite', 'meteorites'], 'boing', { float: 0.5 }),
      it('satellite', 'satellite', 3, '🛰️', ['satellite', 'satellites'], ['satellite', 'satellites'], 'beep', { float: 0.7 }),
      it('robot_espace', 'p:robot', 3, '🤖', ['robot', 'robots'], ['robot', 'robots'], 'beep', alive),
      it('vache_espace', 'p:cow', 4, '🐮', ['vache de l’espace', 'vaches de l’espace'], ['space cow', 'space cows'], 'moo', { alive: true, float: 0.8 }),
      it('fusee', 'p:rocket', 4, '🚀', ['fusée', 'fusées'], ['rocket', 'rockets'], 'honk'),
      it('croissant', 'p:moon', 4, '🌙', ['petite lune', 'petites lunes'], ['little moon', 'little moons'], 'ding', { float: 0.8 }),
      it('planete_bleue', 'planet', 5, '🌍', ['planète bleue', 'planètes bleues'], ['blue planet', 'blue planets'], 'bubble', { float: 0.6 }),
      it('planete_anneau', 'ringed', 5, '🪐', ['planète à anneau', 'planètes à anneau'], ['ringed planet', 'ringed planets'], 'bubble', { float: 0.7 }),
      it('soleil', 'p:sun', 6, '☀️', ['petit soleil', 'petits soleils'], ['little sun', 'little suns'], 'ding', { float: 0.5 }),
      it('station', 'station', 6, '🛸', ['station spatiale', 'stations spatiales'], ['space station', 'space stations'], 'beep', { float: 0.4 }),
      it('lune_fromage', 'cheesemoon', 7, '🧀', ['lune en fromage', 'lunes en fromage'], ['cheese moon', 'cheese moons'], 'roar'),
      it('comete', 'comet', 8, '💫', ['comète', 'comètes'], ['comet', 'comets'], 'ding', { float: 0.3, turn: 0.06 }),
      it('vaisseau', 'mothership', 8, '👾', ['grand vaisseau', 'grands vaisseaux'], ['mother ship', 'mother ships'], 'beep', { float: 0.25, turn: -0.024 }),
      it('planete_donut', 'donutplanet', 9, '🍩', ['planète donut', 'planètes donut'], ['doughnut planet', 'doughnut planets'], 'boing', { float: 0.1 }),
      it('planete_bonbon', 'candyplanet', 9, '🍬', ['planète bonbon', 'planètes bonbon'], ['candy planet', 'candy planets'], 'bubble', { float: 0.1 }),
      it('galaxie', 'galaxy', 10, '🌌', ['galaxie', 'galaxies'], ['galaxy', 'galaxies'], 'roar', { float: 0.1 }),
      it('vache_doree', 'p:cow', 3, '🏆', ['vache dorée', 'vaches dorées'], ['golden cow', 'golden cows'], 'moo', { alive: true, golden: true }),
    ],
  },
];

export const worldById = (id: string): ZouipWorld => WORLDS.find((w) => w.id === id) ?? WORLDS[0];
export const ALBUM_TOTAL = WORLDS.reduce((n, w) => n + w.items.length, 0);

/** Saucer paints, unlocked by the album (never by luck, never for sale). */
export interface Paint {
  id: string;
  need: number;
  name: L;
  hull: string;
  rim: string;
  lights: string[];
  beam: string;
}
export const PAINTS: Paint[] = [
  { id: 'menthe', need: 0, name: { fr: 'Menthe', en: 'Mint' }, hull: '#7be0c3', rim: '#ff8fb8', lights: ['#ffe066', '#ffffff'], beam: '#b8fff0' },
  { id: 'bonbon', need: 12, name: { fr: 'Bonbon', en: 'Candy' }, hull: '#ff8fc7', rim: '#fff3b0', lights: ['#7cc4ff', '#ffffff'], beam: '#ffd0ea' },
  { id: 'citrouille', need: 32, name: { fr: 'Citrouille', en: 'Pumpkin' }, hull: '#ff9d3d', rim: '#6bbf59', lights: ['#fff3b0', '#ff6b6b'], beam: '#ffe0a8' },
  { id: 'nuit', need: 56, name: { fr: 'Nuit étoilée', en: 'Starry night' }, hull: '#3d3a8c', rim: '#b79cff', lights: ['#ffe066', '#8ee8ff'], beam: '#c9c2ff' },
  { id: 'arc', need: 82, name: { fr: 'Arc-en-ciel', en: 'Rainbow' }, hull: '#ffffff', rim: '#ff6b6b', lights: ['#ff6b6b', '#ffd43b', '#69db7c', '#4dabf7', '#b197fc'], beam: '#ffffff' },
  { id: 'or', need: ALBUM_TOTAL, name: { fr: 'Toute en or', en: 'All gold' }, hull: '#ffd23f', rim: '#fff6c9', lights: ['#ffffff', '#ff9f43'], beam: '#fff2a8' },
];
export const paintsFor = (found: number): Paint[] => PAINTS.filter((p) => found >= p.need);
