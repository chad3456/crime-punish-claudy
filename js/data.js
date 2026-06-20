/*
 * Shashn — Digital Edition
 * data.js  ·  All game content
 *
 *   108 Ideology Cards  (54 policy topics × 2 opposing stances)
 *   120 Resources       (5 types × 24 tokens, held in a shared bank)
 *    60 Voter Cards      (voter blocs with a political leaning)
 *    20 Conspiracy Cards (one-time disruptive events)
 *
 * Everything is exposed on the global `SHASN` namespace so the game can be
 * opened straight from the filesystem (no build step, no modules).
 */
window.SHASN = window.SHASN || {};

(function (S) {
  'use strict';

  /* ----------------------------------------------------------------------
   * Political axes
   * Every ideology stance and every voter bloc is described as a vector on
   * four classic political axes. Alignment between a player's persona and a
   * voter bloc is just the dot product of these vectors.
   * -------------------------------------------------------------------- */
  S.AXES = [
    { key: 'eco', name: 'Economy',    left: 'State',        right: 'Market'      },
    { key: 'soc', name: 'Society',    left: 'Progressive',  right: 'Conservative'},
    { key: 'gov', name: 'Governance', left: 'Liberty',      right: 'Authority'   },
    { key: 'nat', name: 'Nation',     left: 'Globalist',    right: 'Nationalist' },
  ];

  /* ----------------------------------------------------------------------
   * Resource types — the five levers of political power.
   * 24 tokens of each type => 120 resources total.
   * -------------------------------------------------------------------- */
  S.RESOURCES = [
    { key: 'funds',    name: 'Funds',    icon: '💰', blurb: 'Campaign cash & war chest.' },
    { key: 'media',    name: 'Media',    icon: '📺', blurb: 'Airtime, headlines & narrative.' },
    { key: 'cadre',    name: 'Cadre',    icon: '👥', blurb: 'Boots on the ground & party workers.' },
    { key: 'intel',    name: 'Intel',    icon: '🕵️', blurb: 'Information, files & opposition research.' },
    { key: 'charisma', name: 'Charisma', icon: '🎤', blurb: 'Personal appeal & oratory.' },
  ];
  S.RESOURCE_TOTAL_EACH = 24; // 5 * 24 = 120

  S.PLAYER_COLORS = [
    { key: 'red',    name: 'Red',    hex: '#e23b3b' },
    { key: 'blue',   name: 'Blue',   hex: '#2f7ce0' },
    { key: 'green',  name: 'Green',  hex: '#2faa55' },
    { key: 'yellow', name: 'Yellow', hex: '#e0b62f' },
    { key: 'purple', name: 'Purple', hex: '#8a4fd0' },
  ];

  /* ----------------------------------------------------------------------
   * 54 policy topics. Each becomes TWO ideology cards (stance A & stance B)
   * pulling the persona in opposite directions on one axis.
   *
   *   axis  : which political axis this topic moves
   *   a / b : the two opposing stances
   *           label  - the slogan printed on the card
   *           pull   - signed magnitude applied to the axis (a is +, b is -)
   *           res    - resource type rewarded for taking this stand
   * -------------------------------------------------------------------- */
  S.TOPICS = [
    // ---- ECONOMY (eco) ----
    { topic: 'Healthcare', axis: 'eco', a: { label: 'Universal Public Care',  pull: 2, res: 'cadre'    }, b: { label: 'Private Insurance Market', pull: -2, res: 'funds'    } },
    { topic: 'Taxation',   axis: 'eco', a: { label: 'Tax the Rich',           pull: 2, res: 'cadre'    }, b: { label: 'Flat Low Taxes',          pull: -2, res: 'funds'    } },
    { topic: 'Banks',      axis: 'eco', a: { label: 'Nationalize the Banks',  pull: 2, res: 'cadre'    }, b: { label: 'Deregulate Finance',      pull: -2, res: 'funds'    } },
    { topic: 'Labour',     axis: 'eco', a: { label: 'Strong Unions',          pull: 2, res: 'cadre'    }, b: { label: 'Flexible Labour Market',  pull: -2, res: 'funds'    } },
    { topic: 'Welfare',    axis: 'eco', a: { label: 'Universal Basic Income', pull: 2, res: 'charisma' }, b: { label: 'Workfare Only',           pull: -2, res: 'funds'    } },
    { topic: 'Industry',   axis: 'eco', a: { label: 'Public Sector Giants',   pull: 2, res: 'cadre'    }, b: { label: 'Privatize Everything',    pull: -2, res: 'funds'    } },
    { topic: 'Trade',      axis: 'eco', a: { label: 'Protect Local Jobs',     pull: 2, res: 'cadre'    }, b: { label: 'Free Trade Deals',        pull: -2, res: 'media'    } },
    { topic: 'Housing',    axis: 'eco', a: { label: 'Public Housing for All', pull: 2, res: 'cadre'    }, b: { label: 'Let Developers Build',    pull: -2, res: 'funds'    } },
    { topic: 'Farming',    axis: 'eco', a: { label: 'Guaranteed Crop Prices', pull: 2, res: 'cadre'    }, b: { label: 'Open Farm Markets',       pull: -2, res: 'funds'    } },
    { topic: 'Energy',     axis: 'eco', a: { label: 'State Energy Grid',      pull: 2, res: 'cadre'    }, b: { label: 'Private Energy Players',  pull: -2, res: 'funds'    } },
    { topic: 'Pensions',   axis: 'eco', a: { label: 'State Pension Guarantee',pull: 2, res: 'charisma' }, b: { label: 'Private Retirement Funds',pull: -2, res: 'funds'    } },
    { topic: 'Wages',      axis: 'eco', a: { label: 'Living Wage Law',        pull: 2, res: 'cadre'    }, b: { label: 'Market-Set Wages',        pull: -2, res: 'funds'    } },
    { topic: 'Data',       axis: 'eco', a: { label: 'Data Belongs to People', pull: 2, res: 'intel'    }, b: { label: 'Data Drives Growth',      pull: -2, res: 'funds'    } },
    { topic: 'Water',      axis: 'eco', a: { label: 'Water is a Human Right', pull: 2, res: 'charisma' }, b: { label: 'Price the Water',         pull: -2, res: 'funds'    } },

    // ---- SOCIETY (soc) ----
    { topic: 'Marriage',   axis: 'soc', a: { label: 'Marriage Equality',      pull: 2, res: 'charisma' }, b: { label: 'Traditional Marriage',    pull: -2, res: 'cadre'    } },
    { topic: 'Religion',   axis: 'soc', a: { label: 'Strict Secular State',   pull: 2, res: 'intel'    }, b: { label: 'Faith in Public Life',    pull: -2, res: 'cadre'    } },
    { topic: 'Drugs',      axis: 'soc', a: { label: 'Legalize & Treat',       pull: 2, res: 'charisma' }, b: { label: 'Tough on Drugs',          pull: -2, res: 'cadre'    } },
    { topic: 'Education',  axis: 'soc', a: { label: 'Progressive Curriculum', pull: 2, res: 'media'    }, b: { label: 'Back to Basics',          pull: -2, res: 'cadre'    } },
    { topic: 'Gender',     axis: 'soc', a: { label: 'Gender Self-ID',         pull: 2, res: 'charisma' }, b: { label: 'Binary Definitions',      pull: -2, res: 'cadre'    } },
    { topic: 'Family',     axis: 'soc', a: { label: 'Modern Families',        pull: 2, res: 'media'    }, b: { label: 'Family Values',           pull: -2, res: 'cadre'    } },
    { topic: 'Choice',     axis: 'soc', a: { label: 'Right to Choose',        pull: 2, res: 'charisma' }, b: { label: 'Right to Life',           pull: -2, res: 'cadre'    } },
    { topic: 'Speech',     axis: 'soc', a: { label: 'Hate-Speech Laws',       pull: 2, res: 'intel'    }, b: { label: 'Absolute Free Speech',    pull: -2, res: 'media'    } },
    { topic: 'Heritage',   axis: 'soc', a: { label: 'Reframe Our History',    pull: 2, res: 'media'    }, b: { label: 'Honour the Past',         pull: -2, res: 'cadre'    } },
    { topic: 'Diet',       axis: 'soc', a: { label: 'Plant-Forward Policy',   pull: 2, res: 'media'    }, b: { label: 'Food Freedom',            pull: -2, res: 'charisma' } },
    { topic: 'Arts',       axis: 'soc', a: { label: 'Fund Radical Art',       pull: 2, res: 'media'    }, b: { label: 'Protect Public Decency',  pull: -2, res: 'cadre'    } },
    { topic: 'Youth',      axis: 'soc', a: { label: 'Lower the Voting Age',   pull: 2, res: 'charisma' }, b: { label: 'Respect the Elders',      pull: -2, res: 'cadre'    } },
    { topic: 'Vaccines',   axis: 'soc', a: { label: 'Mandate for All',        pull: 2, res: 'intel'    }, b: { label: 'My Body, My Choice',      pull: -2, res: 'charisma' } },

    // ---- GOVERNANCE (gov) ----
    { topic: 'Policing',   axis: 'gov', a: { label: 'Community Policing',     pull: 2, res: 'charisma' }, b: { label: 'Iron-Fist Order',         pull: -2, res: 'cadre'    } },
    { topic: 'Privacy',    axis: 'gov', a: { label: 'Privacy is a Right',     pull: 2, res: 'intel'    }, b: { label: 'Mass Surveillance',       pull: -2, res: 'intel'    } },
    { topic: 'Guns',       axis: 'gov', a: { label: 'Strict Gun Control',     pull: 2, res: 'cadre'    }, b: { label: 'Right to Bear Arms',      pull: -2, res: 'cadre'    } },
    { topic: 'Courts',     axis: 'gov', a: { label: 'Independent Judiciary',  pull: 2, res: 'intel'    }, b: { label: 'Executive Power',         pull: -2, res: 'funds'    } },
    { topic: 'Press',      axis: 'gov', a: { label: 'Shield the Free Press',  pull: 2, res: 'media'    }, b: { label: 'Regulate the Media',      pull: -2, res: 'media'    } },
    { topic: 'Protest',    axis: 'gov', a: { label: 'Right to Protest',       pull: 2, res: 'cadre'    }, b: { label: 'Ban Disruption',          pull: -2, res: 'intel'    } },
    { topic: 'Emergency',  axis: 'gov', a: { label: 'Civil Liberties First',  pull: 2, res: 'charisma' }, b: { label: 'Emergency Powers',        pull: -2, res: 'intel'    } },
    { topic: 'Power',      axis: 'gov', a: { label: 'Rotate the Power',       pull: 2, res: 'charisma' }, b: { label: 'A Stable Strongman',      pull: -2, res: 'cadre'    } },
    { topic: 'Encryption', axis: 'gov', a: { label: 'Citizen Encryption',     pull: 2, res: 'intel'    }, b: { label: 'Lawful Backdoors',        pull: -2, res: 'intel'    } },
    { topic: 'Service',    axis: 'gov', a: { label: 'Volunteer Army',         pull: 2, res: 'funds'    }, b: { label: 'National Service',        pull: -2, res: 'cadre'    } },
    { topic: 'Justice',    axis: 'gov', a: { label: 'Abolish Execution',      pull: 2, res: 'charisma' }, b: { label: 'Capital Punishment',      pull: -2, res: 'cadre'    } },
    { topic: 'AI',         axis: 'gov', a: { label: 'Regulate AI Hard',       pull: 2, res: 'intel'    }, b: { label: 'Unleash Innovation',      pull: -2, res: 'funds'    } },

    // ---- NATION (nat) ----
    { topic: 'Immigration',axis: 'nat', a: { label: 'Welcome Migrants',       pull: 2, res: 'charisma' }, b: { label: 'Cap Immigration',         pull: -2, res: 'cadre'    } },
    { topic: 'Defense',    axis: 'nat', a: { label: 'Diplomacy First',        pull: 2, res: 'intel'    }, b: { label: 'Military Strength',       pull: -2, res: 'funds'    } },
    { topic: 'Climate',    axis: 'nat', a: { label: 'Global Climate Pact',    pull: 2, res: 'media'    }, b: { label: 'Nation-First Growth',     pull: -2, res: 'funds'    } },
    { topic: 'Language',   axis: 'nat', a: { label: 'A Multilingual Nation',  pull: 2, res: 'charisma' }, b: { label: 'One National Language',   pull: -2, res: 'cadre'    } },
    { topic: 'Aid',        axis: 'nat', a: { label: 'Generous Foreign Aid',   pull: 2, res: 'media'    }, b: { label: 'Charity at Home',         pull: -2, res: 'cadre'    } },
    { topic: 'Alliances',  axis: 'nat', a: { label: 'Global Institutions',    pull: 2, res: 'intel'    }, b: { label: 'Sovereignty First',       pull: -2, res: 'cadre'    } },
    { topic: 'Culture',    axis: 'nat', a: { label: 'Cosmopolitan Culture',   pull: 2, res: 'media'    }, b: { label: 'Cultural Pride',          pull: -2, res: 'cadre'    } },
    { topic: 'Tech',       axis: 'nat', a: { label: 'Global Tech Standards',  pull: 2, res: 'intel'    }, b: { label: 'Homegrown Tech',          pull: -2, res: 'funds'    } },
    { topic: 'Currency',   axis: 'nat', a: { label: 'Join a Common Currency', pull: 2, res: 'funds'    }, b: { label: 'Keep Our Currency',       pull: -2, res: 'cadre'    } },
    { topic: 'Diaspora',   axis: 'nat', a: { label: 'Court the Diaspora',     pull: 2, res: 'media'    }, b: { label: 'Roots Over Routes',       pull: -2, res: 'cadre'    } },
    { topic: 'Internet',   axis: 'nat', a: { label: 'Free, Open Internet',    pull: 2, res: 'intel'    }, b: { label: 'A National Firewall',     pull: -2, res: 'intel'    } },
    { topic: 'Space',      axis: 'nat', a: { label: 'International Space',     pull: 2, res: 'intel'    }, b: { label: 'A National Space Race',   pull: -2, res: 'funds'    } },
    { topic: 'Sports',     axis: 'nat', a: { label: 'The Global Games',       pull: 2, res: 'media'    }, b: { label: 'National Pride Events',   pull: -2, res: 'charisma' } },
    { topic: 'Borders',    axis: 'nat', a: { label: 'Open the Borders',       pull: 2, res: 'charisma' }, b: { label: 'Seal the Borders',        pull: -2, res: 'cadre'    } },
    { topic: 'Transit',    axis: 'eco', a: { label: 'Free Public Transit',    pull: 2, res: 'cadre'    }, b: { label: 'Toll the Roads',          pull: -2, res: 'funds'    } },
  ];

  /* Build the 108 ideology cards from the 54 topics. */
  S.buildIdeologyDeck = function () {
    var deck = [];
    var id = 1;
    S.TOPICS.forEach(function (t, i) {
      [['A', t.a], ['B', t.b]].forEach(function (pair) {
        var side = pair[0], stance = pair[1];
        var vec = { eco: 0, soc: 0, gov: 0, nat: 0 };
        vec[t.axis] = stance.pull;
        deck.push({
          id: 'I' + (id++),
          kind: 'ideology',
          topic: t.topic,
          axis: t.axis,
          side: side,
          label: stance.label,
          pull: stance.pull,
          res: stance.res,         // resource rewarded for taking this stand
          reward: 2,               // amount of that resource granted
          vec: vec,
        });
      });
    });
    return deck; // exactly 108
  };

  /* ----------------------------------------------------------------------
   * 60 Voter Cards — the masses you must influence.
   *   lean : the bloc's leaning vector across the four axes
   *   votes: how many voter pegs the bloc is worth (its weight)
   * Influence cost scales with votes and is discounted by alignment.
   * -------------------------------------------------------------------- */
  S.VOTER_BLOCS = [
    { name: 'Factory Workers',     lean: { eco: 2, soc:-1, gov: 0, nat: 1 }, votes: 3 },
    { name: 'Tech Founders',       lean: { eco:-2, soc: 1, gov:-1, nat:-1 }, votes: 2 },
    { name: 'Farmers Union',       lean: { eco: 2, soc:-1, gov: 0, nat: 1 }, votes: 3 },
    { name: 'Urban Professionals', lean: { eco:-1, soc: 2, gov: 1, nat:-1 }, votes: 2 },
    { name: 'Devout Faithful',     lean: { eco: 0, soc:-2, gov:-1, nat: 1 }, votes: 3 },
    { name: 'Student Movement',    lean: { eco: 1, soc: 2, gov: 1, nat:-1 }, votes: 2 },
    { name: 'Small Shopkeepers',   lean: { eco:-1, soc:-1, gov: 0, nat: 1 }, votes: 2 },
    { name: 'Trade Unionists',     lean: { eco: 2, soc: 0, gov: 1, nat: 0 }, votes: 3 },
    { name: 'Retired Pensioners',  lean: { eco: 1, soc:-1, gov:-1, nat: 1 }, votes: 3 },
    { name: 'Suburban Families',   lean: { eco:-1, soc:-1, gov:-1, nat: 0 }, votes: 2 },
    { name: 'Slum Dwellers',       lean: { eco: 2, soc: 0, gov: 1, nat: 0 }, votes: 3 },
    { name: 'Bankers Guild',       lean: { eco:-2, soc:-1, gov:-1, nat:-1 }, votes: 2 },
    { name: 'Environmentalists',   lean: { eco: 1, soc: 2, gov: 1, nat: 2 }, votes: 2 },
    { name: 'Military Veterans',   lean: { eco: 0, soc:-2, gov:-2, nat:-2 }, votes: 2 },
    { name: 'Migrant Communities', lean: { eco: 1, soc: 1, gov: 1, nat: 2 }, votes: 2 },
    { name: 'Old Money Elite',     lean: { eco:-2, soc:-1, gov:-1, nat:-1 }, votes: 1 },
    { name: 'Gig Economy Riders',  lean: { eco: 1, soc: 1, gov: 1, nat: 0 }, votes: 2 },
    { name: 'Civil Servants',      lean: { eco: 1, soc: 0, gov:-1, nat: 0 }, votes: 2 },
    { name: 'Startup Hustlers',    lean: { eco:-2, soc: 1, gov: 0, nat:-1 }, votes: 2 },
    { name: 'Fishing Communities', lean: { eco: 1, soc:-1, gov: 0, nat: 1 }, votes: 1 },
    { name: 'Miners Collective',   lean: { eco: 2, soc:-1, gov: 1, nat: 0 }, votes: 2 },
    { name: 'Doctors Association',  lean: { eco: 0, soc: 1, gov:-1, nat:-1 }, votes: 1 },
    { name: 'Teachers Front',      lean: { eco: 1, soc: 1, gov: 1, nat: 0 }, votes: 2 },
    { name: 'Truckers League',     lean: { eco:-1, soc:-1, gov:-1, nat: 1 }, votes: 2 },
    { name: 'Artists Collective',  lean: { eco: 1, soc: 2, gov: 2, nat: 1 }, votes: 1 },
    { name: 'Gamers & Streamers',  lean: { eco:-1, soc: 1, gov: 2, nat:-1 }, votes: 2 },
    { name: 'Tribal Councils',     lean: { eco: 1, soc:-1, gov: 1, nat: 1 }, votes: 2 },
    { name: 'Coastal Liberals',    lean: { eco:-1, soc: 2, gov: 1, nat:-2 }, votes: 2 },
    { name: 'Heartland Voters',    lean: { eco: 0, soc:-2, gov:-1, nat: 2 }, votes: 3 },
    { name: 'Women\'s Coalition',  lean: { eco: 1, soc: 2, gov: 1, nat: 0 }, votes: 3 },
    { name: 'Youth Wing',          lean: { eco: 1, soc: 2, gov: 1, nat:-1 }, votes: 2 },
    { name: 'Real Estate Lobby',   lean: { eco:-2, soc:-1, gov:-1, nat: 0 }, votes: 1 },
    { name: 'Healthcare Workers',  lean: { eco: 2, soc: 1, gov: 0, nat: 0 }, votes: 2 },
    { name: 'Day Labourers',       lean: { eco: 2, soc: 0, gov: 0, nat: 1 }, votes: 3 },
    { name: 'Crypto Believers',    lean: { eco:-2, soc: 0, gov: 2, nat:-1 }, votes: 1 },
    { name: 'Defense Contractors', lean: { eco:-1, soc:-1, gov:-2, nat:-2 }, votes: 1 },
    { name: 'Indie Press Corps',   lean: { eco: 0, soc: 1, gov: 2, nat: 0 }, votes: 1 },
    { name: 'Diaspora Network',    lean: { eco:-1, soc: 1, gov: 0, nat: 2 }, votes: 2 },
    { name: 'Vegan Activists',     lean: { eco: 1, soc: 2, gov: 1, nat: 1 }, votes: 1 },
    { name: 'Gun Owners Club',     lean: { eco:-1, soc:-2, gov:-2, nat: 0 }, votes: 2 },
    { name: 'Public Bus Riders',   lean: { eco: 2, soc: 0, gov: 1, nat: 0 }, votes: 2 },
    { name: 'Landlords Guild',     lean: { eco:-2, soc:-1, gov:-1, nat: 0 }, votes: 1 },
    { name: 'Climate Strikers',    lean: { eco: 1, soc: 2, gov: 2, nat: 2 }, votes: 2 },
    { name: 'Pious Traders',       lean: { eco:-1, soc:-2, gov:-1, nat: 1 }, votes: 2 },
    { name: 'Sports Fans',         lean: { eco: 0, soc: 0, gov: 0, nat: 1 }, votes: 2 },
    { name: 'Disability Rights',   lean: { eco: 2, soc: 1, gov: 1, nat: 0 }, votes: 1 },
    { name: 'Single Renters',      lean: { eco: 1, soc: 1, gov: 1, nat:-1 }, votes: 2 },
    { name: 'Rural Elders',        lean: { eco: 1, soc:-2, gov:-1, nat: 2 }, votes: 3 },
    { name: 'Hacktivists',         lean: { eco: 1, soc: 1, gov: 2, nat: 0 }, votes: 1 },
    { name: 'Auto Dealers',        lean: { eco:-2, soc:-1, gov:-1, nat: 1 }, votes: 1 },
    { name: 'Nurses Union',        lean: { eco: 2, soc: 1, gov: 0, nat: 0 }, votes: 2 },
    { name: 'Border Towns',        lean: { eco: 0, soc:-1, gov:-1, nat:-2 }, votes: 2 },
    { name: 'Film Industry',       lean: { eco:-1, soc: 2, gov: 1, nat:-1 }, votes: 1 },
    { name: 'Temple Trusts',       lean: { eco:-1, soc:-2, gov:-1, nat: 2 }, votes: 2 },
    { name: 'Co-op Farmers',       lean: { eco: 2, soc: 0, gov: 1, nat: 1 }, votes: 2 },
    { name: 'IT Middle Class',     lean: { eco:-1, soc: 0, gov:-1, nat: 0 }, votes: 3 },
    { name: 'Street Vendors',      lean: { eco: 1, soc: 0, gov: 1, nat: 1 }, votes: 2 },
    { name: 'University Faculty',  lean: { eco: 1, soc: 2, gov: 1, nat:-1 }, votes: 1 },
    { name: 'Patriot Militia',     lean: { eco:-1, soc:-2, gov:-2, nat:-2 }, votes: 1 },
    { name: 'New Parents',         lean: { eco: 1, soc: 0, gov: 0, nat: 0 }, votes: 2 },
  ];

  S.buildVoterDeck = function () {
    return S.VOTER_BLOCS.map(function (b, i) {
      return {
        id: 'V' + (i + 1),
        kind: 'voter',
        name: b.name,
        lean: b.lean,
        votes: b.votes,
        baseCost: b.votes * 4 + 4, // raw influence cost before alignment discount
      };
    }); // exactly 60
  };

  /* ----------------------------------------------------------------------
   * 20 Conspiracy Cards — adapt and create problems.
   * Each has a coded `effect` the engine knows how to resolve, plus the
   * target type ('opponent', 'self', 'market', or 'none').
   * -------------------------------------------------------------------- */
  S.CONSPIRACIES = [
    { name: 'Scandal Leak',      target: 'opponent', effect: 'lose_voter',   blurb: 'Expose a rival — they lose their weakest voter bloc to the masses.' },
    { name: 'Midnight Raid',     target: 'opponent', effect: 'loot_half',    blurb: 'Raid a rival\'s war chest — they lose half of their resources.' },
    { name: 'Fake News Blitz',   target: 'market',   effect: 'grab_market',  blurb: 'Flood the airwaves — claim any one bloc from the market for free.' },
    { name: 'Defection',         target: 'opponent', effect: 'steal_3',      blurb: 'Poach their people — take 3 resources from a chosen rival.' },
    { name: 'Vote Bank Buyout',  target: 'opponent', effect: 'steal_voter',  blurb: 'Buy out a captured bloc — steal a rival\'s weakest voter bloc.' },
    { name: 'Smear Campaign',    target: 'opponent', effect: 'shift_ideology',blurb: 'Twist their record — nudge a rival\'s persona off course.' },
    { name: 'Insider Tip',       target: 'self',     effect: 'gain_intel',   blurb: 'A leaked file — gain 3 Intel.' },
    { name: 'Slush Fund',        target: 'self',     effect: 'gain_funds',   blurb: 'Off-the-books money — gain 3 Funds.' },
    { name: 'Astroturf Rally',   target: 'self',     effect: 'gain_cadre',   blurb: 'Manufacture a crowd — gain 3 Cadre.' },
    { name: 'Viral Moment',      target: 'self',     effect: 'gain_media',   blurb: 'You go viral — gain 3 Media.' },
    { name: 'Stirring Speech',   target: 'self',     effect: 'gain_charisma', blurb: 'A speech for the ages — gain 3 Charisma.' },
    { name: 'False Flag',        target: 'opponent', effect: 'skip_income',   blurb: 'Sabotage a rival — they collect no income next turn.' },
    { name: 'Bribery Sting',     target: 'opponent', effect: 'steal_2',       blurb: 'Caught in a sting — take 2 resources from a rival.' },
    { name: 'Media Blackout',    target: 'opponent', effect: 'lock_action',   blurb: 'Pull their coverage — a rival loses one action next turn.' },
    { name: 'Defamation Suit',   target: 'opponent', effect: 'loot_quarter',  blurb: 'Drag them to court — they lose a quarter of their resources.' },
    { name: 'Coalition Deal',    target: 'market',   effect: 'discount_next',  blurb: 'Backroom deal — your next bloc costs half.' },
    { name: 'Whisper Network',   target: 'opponent', effect: 'reveal_steal',   blurb: 'Pull their strings — steal their single richest resource type stash (up to 2).' },
    { name: 'Ballot Stuffing',   target: 'market',   effect: 'extra_peg',      blurb: 'Pad the count — add a phantom vote to one of your blocs.' },
    { name: 'Sabotaged Rally',   target: 'opponent', effect: 'shift_ideology', blurb: 'Crash their event — knock a rival\'s persona around.' },
    { name: 'Emergency Decree',  target: 'self',     effect: 'extra_action',   blurb: 'Seize the moment — take one extra action this turn.' },
  ];

  S.buildConspiracyDeck = function () {
    return S.CONSPIRACIES.map(function (c, i) {
      return {
        id: 'C' + (i + 1),
        kind: 'conspiracy',
        name: c.name,
        target: c.target,
        effect: c.effect,
        blurb: c.blurb,
      };
    }); // exactly 20
  };

  /* Sanity counts, surfaced in the UI footer. */
  S.COUNTS = {
    ideology: S.TOPICS.length * 2,                 // 108
    resources: S.RESOURCES.length * S.RESOURCE_TOTAL_EACH, // 120
    voters: S.VOTER_BLOCS.length,                  // 60
    conspiracy: S.CONSPIRACIES.length,             // 20
  };

})(window.SHASN);
