/*
 * SHASN — Digital Edition
 * data.js · all static game content + small content helpers
 *
 * Faithful to the tabletop game:
 *   · 4 ideologues, each tied to one resource ("public reserve" coin)
 *   · 9 zones on a 3×3 grid, each with a majority/total threshold
 *   · voter cards in sizes 1 / 2 / 3, paid for with resource icons
 *   · ideology cards (blind-answer) that level up ideologues
 *   · conspiracy cards & headlines
 */
window.SHASN = window.SHASN || {};

(function (S) {
  'use strict';

  /* ------------------------------------------------------------------ *
   * RESOURCES — the 4 coins / public reserves
   * ------------------------------------------------------------------ */
  S.RESOURCES = [
    { key: 'funds', name: 'Campaign Funds',     ideologue: 'capitalist',  icon: '◆', color: '#5bbf5a' },
    { key: 'clout', name: 'Clout on the Street', ideologue: 'supremo',     icon: '✊', color: '#e0524e' },
    { key: 'media', name: 'Media Attention',     ideologue: 'showstopper', icon: '👁', color: '#4d8fd6' },
    { key: 'trust', name: "People's Trust",      ideologue: 'idealist',    icon: '★', color: '#e6b234' },
  ];
  S.RES_BY_KEY = {};
  S.RESOURCES.forEach(function (r) { S.RES_BY_KEY[r.key] = r; });
  S.RES_CAP = 12; // max resources a player may hold

  /* ------------------------------------------------------------------ *
   * IDEOLOGUES — your political platform; levels 3 & 5 unlock powers
   * ------------------------------------------------------------------ */
  S.IDEOLOGUES = [
    { key: 'capitalist',  name: 'The Capitalist',  resource: 'funds', color: '#5bbf5a',
      powers: { 3: { name: 'Prospecting',     desc: 'Trade 1 resource for 2 (better exchange).' },
                5: { name: 'Breaking Ground',  desc: 'Evict up to 3 unlocked voters.' } } },
    { key: 'supremo',     name: 'The Supremo',     resource: 'clout', color: '#e0524e',
      powers: { 3: { name: 'Donations',       desc: 'Snatch 2 resources from the richest rival.' },
                5: { name: 'Payback',          desc: 'Discard up to 2 unlocked rival voters.' } } },
    { key: 'showstopper', name: 'The Showstopper', resource: 'media', color: '#4d8fd6',
      powers: { 3: { name: 'Going Viral',     desc: 'Every voter card you buy yields +1 voter.' },
                5: { name: 'Election Fever',   desc: 'Gerrymander twice per turn.' } } },
    { key: 'idealist',    name: 'The Idealist',    resource: 'trust', color: '#e6b234',
      powers: { 3: { name: 'Helping Hands',   desc: 'Voter cards cost 2 fewer resources.' },
                5: { name: 'Tough Love',       desc: 'Convert up to 2 rival voters to you.' } } },
  ];
  S.IDG_BY_KEY = {};
  S.IDEOLOGUES.forEach(function (i) { S.IDG_BY_KEY[i.key] = i; });

  S.PLAYER_COLORS = [
    { key: 'crimson', hex: '#e0524e' }, { key: 'azure', hex: '#4d8fd6' },
    { key: 'emerald', hex: '#5bbf5a' }, { key: 'amber', hex: '#e6b234' },
    { key: 'violet', hex: '#9b6cd6' },
  ];

  /* ------------------------------------------------------------------ *
   * ZONES — 3×3 grid. majority = votes to win, total = slots.
   * Orthogonal neighbours are adjacent (for gerrymandering).
   * `volatile` lists slot indices that are volatile areas (11 total).
   * ------------------------------------------------------------------ */
  S.ZONES = [
    { id: 'nw', name: 'North West', row: 0, col: 0, majority: 6,  total: 11, volatile: [4] },
    { id: 'n',  name: 'North',      row: 0, col: 1, majority: 9,  total: 17, volatile: [3, 11] },
    { id: 'ne', name: 'North East', row: 0, col: 2, majority: 6,  total: 11, volatile: [7] },
    { id: 'w',  name: 'West',       row: 1, col: 0, majority: 11, total: 21, volatile: [9] },
    { id: 'c',  name: 'Central',    row: 1, col: 1, majority: 5,  total: 9,  volatile: [4] },
    { id: 'e',  name: 'East',       row: 1, col: 2, majority: 9,  total: 17, volatile: [12] },
    { id: 'sw', name: 'South West', row: 2, col: 0, majority: 6,  total: 11, volatile: [6] },
    { id: 's',  name: 'South',      row: 2, col: 1, majority: 11, total: 21, volatile: [5, 16] },
    { id: 'se', name: 'South East', row: 2, col: 2, majority: 6,  total: 11, volatile: [2] },
  ];
  S.ZONE_BY_ID = {};
  S.ZONES.forEach(function (z) { S.ZONE_BY_ID[z.id] = z; });
  // Precompute orthogonal adjacency.
  S.ZONES.forEach(function (z) {
    z.adj = S.ZONES.filter(function (o) {
      return (Math.abs(o.row - z.row) + Math.abs(o.col - z.col)) === 1;
    }).map(function (o) { return o.id; });
  });

  /* ------------------------------------------------------------------ *
   * VOTER DECK — sizes 1/2/3, cost = resource icons on the card.
   * Bigger voter cards cost more, with a mixed bill of resources.
   * ------------------------------------------------------------------ */
  var VOTER_TEMPLATES = [
    // size 1
    { size: 1, cost: { funds: 2, clout: 1 } },
    { size: 1, cost: { media: 2, trust: 1 } },
    { size: 1, cost: { funds: 1, trust: 1 } },
    { size: 1, cost: { clout: 2 } },
    { size: 1, cost: { media: 1, funds: 1 } },
    { size: 1, cost: { trust: 2 } },
    // size 2
    { size: 2, cost: { clout: 2, media: 2 } },
    { size: 2, cost: { funds: 2, trust: 2 } },
    { size: 2, cost: { funds: 2, clout: 1, media: 1 } },
    { size: 2, cost: { media: 2, trust: 1, clout: 1 } },
    { size: 2, cost: { funds: 3, clout: 1 } },
    { size: 2, cost: { trust: 3, media: 1 } },
    // size 3
    { size: 3, cost: { funds: 1, clout: 2, media: 1, trust: 1 } },
    { size: 3, cost: { funds: 2, clout: 2, trust: 2 } },
    { size: 3, cost: { media: 3, trust: 2, clout: 1 } },
    { size: 3, cost: { funds: 3, media: 2, clout: 1 } },
  ];
  // Build a 60-card deck weighted toward smaller voters.
  S.buildVoterDeck = function () {
    var deck = [], n = 0;
    var weights = { 1: 5, 2: 3, 3: 2 };
    VOTER_TEMPLATES.forEach(function (t) {
      for (var k = 0; k < weights[t.size]; k++) {
        deck.push({ id: 'V' + (n++), size: t.size, cost: Object.assign({}, t.cost) });
      }
    });
    return deck;
  };

  /* ------------------------------------------------------------------ *
   * IDEOLOGY DECK — question + two answers. Each answer levels an
   * ideologue and pays its resources. (Rewards stay hidden until chosen.)
   * Shape: { q, a:{ text, idg, res:{...} }, b:{ text, idg, res:{...} } }
   * ------------------------------------------------------------------ */
  function ideo(q, aTxt, aIdg, aRes, bTxt, bIdg, bRes) {
    return { q: q, a: { text: aTxt, idg: aIdg, res: aRes }, b: { text: bTxt, idg: bIdg, res: bRes } };
  }
  S.IDEOLOGY_CARDS = [
    ideo('Should the railways be privatised?',
      'Yes. Competition sharpens service.', 'capitalist', { funds: 2 },
      'No. Cheap, crowded trains are where I get my hugs.', 'showstopper', { media: 2, trust: 1 }),
    ideo('How do we fix unemployment?',
      'A bold public jobs guarantee.', 'idealist', { trust: 2, media: 1 },
      'Cut red tape and let business hire.', 'capitalist', { funds: 2, clout: 1 }),
    ideo('What about the protests downtown?',
      'Send in the riot squad. Order first.', 'supremo', { clout: 2, funds: 1 },
      'Go live and march with the people.', 'showstopper', { media: 2 }),
    ideo('Healthcare — public or private?',
      'Universal care, free at the point of use.', 'idealist', { trust: 2 },
      'A thriving private insurance market.', 'capitalist', { funds: 2, media: 1 }),
    ideo('Immigration policy?',
      'Open arms, open borders.', 'idealist', { trust: 2, media: 1 },
      'Walls, vetting, and order.', 'supremo', { clout: 2 }),
    ideo('How should we win the news cycle?',
      'A viral stunt nobody forgets.', 'showstopper', { media: 3 },
      'Quietly buy the front pages.', 'capitalist', { funds: 2, media: 1 }),
    ideo('The currency is sliding. Response?',
      'Strongman the central bank.', 'supremo', { clout: 2, funds: 1 },
      'Reassure markets, court investors.', 'capitalist', { funds: 3 }),
    ideo('Should we raise the minimum wage?',
      'Yes — dignity for every worker.', 'idealist', { trust: 2, clout: 1 },
      'No — it kills small business.', 'capitalist', { funds: 2 }),
    ideo('A rival smears you. You…',
      'Crush them with a counter-rally.', 'supremo', { clout: 2, media: 1 },
      'Turn it into a tearful TV moment.', 'showstopper', { media: 2, trust: 1 }),
    ideo('Climate crisis — your move?',
      'A people-powered green new deal.', 'idealist', { trust: 2, media: 1 },
      'Green tech subsidies for industry.', 'capitalist', { funds: 2, trust: 1 }),
    ideo('Education funding?',
      'Free schools and universities.', 'idealist', { trust: 3 },
      'Charter schools and choice.', 'capitalist', { funds: 2 }),
    ideo('Crime is rising. You promise…',
      'More police, tougher sentences.', 'supremo', { clout: 3 },
      'A prime-time town hall on safety.', 'showstopper', { media: 2, clout: 1 }),
    ideo('Big tech — regulate or court?',
      'Break them up, power to people.', 'idealist', { trust: 2, clout: 1 },
      'Partner with them for the spectacle.', 'showstopper', { media: 2, funds: 1 }),
    ideo('Tax policy?',
      'Tax the rich, fund the many.', 'idealist', { trust: 2, clout: 1 },
      'Flat, low taxes for growth.', 'capitalist', { funds: 3 }),
    ideo('A scandal breaks in your camp. You…',
      'Deny, deflect, dominate the mic.', 'supremo', { clout: 2 },
      'Spin it into a redemption arc.', 'showstopper', { media: 2, trust: 1 }),
    ideo('Housing crisis?',
      'Mass public housing now.', 'idealist', { trust: 2, funds: 1 },
      'Incentivise private developers.', 'capitalist', { funds: 2, clout: 1 }),
    ideo('Foreign policy stance?',
      'Project strength, demand respect.', 'supremo', { clout: 3 },
      'Soft power and global goodwill.', 'idealist', { trust: 2, media: 1 }),
    ideo('Your campaign anthem is…',
      'A stadium-shaking spectacle.', 'showstopper', { media: 3 },
      'A heartfelt grassroots singalong.', 'idealist', { trust: 2, media: 1 }),
    ideo('Energy independence?',
      'Nationalise the grid.', 'idealist', { trust: 2, clout: 1 },
      'Drill, baby, drill — for profit.', 'capitalist', { funds: 2, clout: 1 }),
    ideo('A natural disaster strikes. You…',
      'Command the relief like a general.', 'supremo', { clout: 2, trust: 1 },
      'Broadcast hope around the clock.', 'showstopper', { media: 2, trust: 1 }),
    ideo('Pension reform?',
      'Protect every retiree, forever.', 'idealist', { trust: 3 },
      'Privatise pensions for returns.', 'capitalist', { funds: 2, media: 1 }),
    ideo('How do you fund the campaign?',
      'Mega-donors and dark money.', 'capitalist', { funds: 3 },
      'A million small donations.', 'idealist', { trust: 2, funds: 1 }),
    ideo('The opposition rallies. You…',
      'Out-muscle them in the streets.', 'supremo', { clout: 3 },
      'Out-shine them on every screen.', 'showstopper', { media: 2, clout: 1 }),
    ideo('Your closing message is…',
      'Strength. Order. Victory.', 'supremo', { clout: 2, media: 1 },
      'Hope. Fairness. Together.', 'idealist', { trust: 2, media: 1 }),
  ];

  /* ------------------------------------------------------------------ *
   * CONSPIRACY DECK — cost 4-5, any resources. Played between turns.
   * ------------------------------------------------------------------ */
  S.CONSPIRACY_CARDS = [
    { id: 'C1', name: 'Smear Campaign',  cost: 4, effect: 'steal2',     desc: 'Snatch 2 resources from the richest rival.' },
    { id: 'C2', name: 'Voter Suppression', cost: 5, effect: 'evict1',  desc: "Evict one rival's unlocked voter." },
    { id: 'C3', name: 'Astroturf',       cost: 4, effect: 'freevoter', desc: 'Place a free single voter in any zone.' },
    { id: 'C4', name: 'Red Tape',        cost: 4, effect: 'blockgerry', desc: 'A rival cannot gerrymander on their next turn.' },
    { id: 'C5', name: 'War Chest',       cost: 5, effect: 'gain3',     desc: 'Draw 3 resources of your choice.' },
    { id: 'C6', name: 'Recount',         cost: 4, effect: 'refresh',   desc: 'Discard and redraw the entire voter market.' },
    { id: 'C7', name: 'Whistleblower',   cost: 5, effect: 'drain',     desc: 'Force every rival to discard 1 resource.' },
    { id: 'C8', name: 'Defection',       cost: 5, effect: 'convert1',  desc: "Convert one rival's unlocked voter to you." },
  ];

  /* ------------------------------------------------------------------ *
   * HEADLINES — resolved when a voter sits in a volatile area at round end.
   * Mostly bad. `good` flags positive outcomes. Effects in engine.
   * ------------------------------------------------------------------ */
  S.HEADLINES = [
    { id: 'H1', good: false, effect: 'lose3',     text: 'CORRUPTION PROBE: your war chest is frozen. Lose 3 resources.' },
    { id: 'H2', good: false, effect: 'lose2rand', text: 'GAFFE GOES VIRAL: a clip resurfaces. Lose 2 random resources.' },
    { id: 'H3', good: false, effect: 'taxidg',    text: 'BACKLASH: your loudest platform takes a hit. Lose 1 of your top resource.' },
    { id: 'H4', good: true,  effect: 'gain2',     text: 'SURPRISE ENDORSEMENT! Gain 2 resources of your choice.' },
    { id: 'H5', good: false, effect: 'lose3',     text: 'SCANDAL: donors flee. Lose 3 resources.' },
    { id: 'H6', good: true,  effect: 'gain2',     text: 'GROUNDSWELL! The crowd loves you. Gain 2 resources.' },
    { id: 'H7', good: false, effect: 'lose2rand', text: 'LEAKED MEMO: damage control. Lose 2 random resources.' },
    { id: 'H8', good: true,  effect: 'media2',    text: 'PRIME-TIME WIN: Gain 2 Media Attention.' },
    { id: 'H9', good: false, effect: 'lose3',     text: 'RIOT BLAMED ON YOU: Lose 3 resources.' },
    { id: 'H10', good: false, effect: 'lose2rand', text: 'FACT-CHECK FIASCO: Lose 2 random resources.' },
    { id: 'H11', good: true,  effect: 'gain2',     text: 'VIRAL MOMENT! Gain 2 resources of your choice.' },
    { id: 'H12', good: false, effect: 'taxidg',    text: 'PLATFORM WOBBLE: Lose 1 of your top resource.' },
  ];

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */
  S.resMeta = function (k) { return S.RES_BY_KEY[k]; };
  S.idgMeta = function (k) { return S.IDG_BY_KEY[k]; };
  S.zoneMeta = function (id) { return S.ZONE_BY_ID[id]; };

})(window.SHASN);
