export const upcomingHolidays = new Set(['labour-day','victory-day']);
export const offers = { personal: 99, team: 399 };

// The first published player used a pigeon stamp for all designs.
// Each second edition carries the motif already printed on its carousel cover.
function originalEditions(id, label, caption, preview, symbol) {
  const original = { id, version: 1, label, caption, preview, palette: id, symbol,
    coverImage: null, sceneImage: '/assets/shared/pigeon.png' };
  return {
    published: 2,
    versions: {
      1: original,
      2: { ...original, version: 2, sceneImage: null },
    },
  };
}

const designs = {
  'ded-moroz': {
    published: 1,
    versions: {
      1: {
        id: 'ded-moroz',
        version: 1,
        holiday: 'new-year',
        label: 'Дед Мороз и Снегурочка',
        caption: 'Дед Мороз и Снегурочка',
        palette: 'soviet',
        newYearScene: {
          kind: 'ded-moroz',
          label: 'Дед Мороз и Снегурочка',
          caption: 'Дед Мороз и Снегурочка',
          coverImage: '/assets/cards/new-year/ded-moroz/cover.webp',
          video: '/assets/cards/new-year/ded-moroz/card.mp4',
          music: '/assets/cards/new-year/ded-moroz/mix.m4a',
          mixedSoundtrack: true,
        },
      },
    },
  },
  soviet: originalEditions('soviet', 'Советская открытка', 'В стиле советской открытки', 'С праздником!', 'cover-rosette'),
  anime: originalEditions('anime', 'Аниме', 'В стиле аниме', 'Этот день — твой!', 'cover-moon'),
  handmade: originalEditions('handmade', 'Хэндмейд', 'В стиле хэндмейд', 'С любовью', 'icon-letter'),
  hero: originalEditions('hero', 'Супергеройская', 'В стиле супергероя', 'Герой дня!', 'cover-bolt'),
  funny: originalEditions('funny', 'В стиле шуточной открытки', 'В стиле шуточной открытки', 'Ура, гуляем!', 'cover-smile'),
};
const soviet = designs.soviet;
soviet.published = 4;
soviet.versions[3] = {
  ...soviet.versions[2],
  version: 3,
  newYearScene: {
    caption: 'В стиле советской открытки',
    coverImage: '/assets/cards/new-year/soviet/soviet-new-year.webp',
  },
  birthdayScene: {
    caption: 'В стиле советской открытки',
    preview: '',
    coverImage: '/assets/cards/birthday/soviet/soviet-birthday-cover.webp',
  },
};
soviet.versions[4] = {
  ...soviet.versions[3],
  version: 4,
  newYearScene: { ...soviet.versions[3].newYearScene, towerChimes: true },
};
const anime = designs.anime;
anime.published = 4;
anime.versions[3] = {
  ...anime.versions[2],
  version: 3,
  birthdayScene: {
    caption: 'В стиле аниме',
    preview: '',
    coverImage: '/assets/cards/birthday/anime/anime-birthday-cover.webp',
  },
};
anime.versions[4] = {
  ...anime.versions[3],
  version: 4,
  newYearScene: {
    kind: 'anime',
    label: 'В стиле аниме',
    caption: 'В стиле аниме',
    coverImage: '/assets/cards/new-year/anime/anime-new-year.webp',
    video: '/assets/cards/new-year/anime/anime-new-year.mp4?v=3',
    music: '/assets/cards/new-year/anime/anime-new-year.m4a',
  },
};
const handmade = designs.handmade;
handmade.published = 4;
handmade.versions[3] = {
  ...handmade.versions[2],
  version: 3,
  birthdayScene: {
    caption: 'В стиле хэндмейд',
    preview: 'С днём рождения!',
    coverImage: '/assets/cards/birthday/handmade/handmade-birthday-cover.webp',
  },
};
handmade.versions[4] = {
  ...handmade.versions[2],
  version: 4,
  birthdayScene: {
    kind: 'film',
    caption: 'В стиле бумажной аппликации',
    preview: '',
    coverImage: '/assets/cards/birthday/paper/paper-birthday-opening.webp',
  },
};
handmade.published = 5;
handmade.versions[5] = {
  ...handmade.versions[4],
  version: 5,
  newYearScene: {
    kind: 'paper',
    label: 'В стиле бумажной аппликации',
    caption: 'В стиле бумажной аппликации',
    coverImage: '/assets/cards/new-year/paper/paper-new-year.webp',
    video: '/assets/cards/new-year/paper/paper-new-year.mp4',
    music: '/assets/cards/new-year/paper/paper-new-year.m4a',
  },
};
const hero = designs.hero;
hero.published = 5;
hero.versions[3] = {
  ...hero.versions[2],
  version: 3,
  birthdayScene: {
    kind: 'film',
    label: 'В стиле Гэтсби',
    caption: 'В стиле Гэтсби',
    preview: '',
    coverImage: '/assets/cards/birthday/gatsby/gatsby-birthday-ending.webp',
  },
};
hero.versions[4] = {
  ...hero.versions[3],
  version: 4,
  newYearScene: {
    label: 'В стиле Гарри Поттера',
    caption: 'В стиле Гарри Поттера',
    coverImage: '/assets/cards/new-year/owl/owl-new-year.webp',
    video: '/assets/cards/new-year/owl/owl-new-year.mp4',
    music: '/assets/cards/new-year/owl/owl-new-year-music.mp3',
  },
};
hero.versions[5] = {
  ...hero.versions[4],
  version: 5,
  birthdayScene: { ...hero.versions[4].birthdayScene, confetti: true },
};
const funny = designs.funny;
funny.published = 4;
funny.versions[3] = {
  ...funny.versions[2],
  version: 3,
  birthdayScene: {
    kind: 'film',
    caption: 'В стиле Universal',
    preview: '',
    coverImage: '/assets/cards/birthday/orbit/cover.webp',
  },
};

funny.versions[4] = {
  ...funny.versions[3],
  version: 4,
  newYearScene: {
    kind: 'gatsby',
    label: 'В стиле Гэтсби',
    caption: 'В стиле Гэтсби',
    coverImage: '/assets/cards/new-year/gatsby/gatsby-greeting.webp',
    video: '/assets/cards/new-year/gatsby/gatsby-new-year.mp4?v=6',
    music: '/assets/cards/new-year/gatsby/jingle-bells-juliush.m4a',
  },
};

designs.nutcracker = {
  published: 1,
  versions: {
    1: {
      id: 'nutcracker',
      version: 1,
      holiday: 'new-year',
      label: 'Щелкунчик',
      caption: 'В стиле сказки «Щелкунчик»',
      palette: 'soviet',
      newYearScene: {
        kind: 'nutcracker',
        label: 'В стиле сказки «Щелкунчик»',
        caption: 'В стиле сказки «Щелкунчик»',
        coverImage: '/assets/cards/new-year/nutcracker/nutcracker-new-year.webp',
        video: '/assets/cards/new-year/nutcracker/nutcracker-new-year.mp4',
        music: '/assets/cards/new-year/nutcracker/nutcracker-new-year.m4a',
      },
    },
  },
};

designs['fire-goat'] = {
  published: 1,
  versions: {
    1: {
      id: 'fire-goat',
      version: 1,
      holiday: 'new-year',
      label: 'Огненная коза',
      caption: 'Огненная коза',
      palette: 'soviet',
      newYearScene: {
        kind: 'fire-goat',
        label: 'Огненная коза',
        caption: 'Огненная коза',
        coverImage: '/assets/cards/new-year/fire-goat/cover.webp',
        video: '/assets/cards/new-year/fire-goat/card.mp4?v=2',
        music: '/assets/cards/new-year/fire-goat/mix.m4a',
        mixedSoundtrack: true,
        greetingDelay: 1500,
      },
    },
  },
};

designs['christmas-watercolor'] = {
  published: 1,
  versions: {
    1: {
      id: 'christmas-watercolor',
      version: 1,
      holiday: 'christmas',
      label: 'В советском стиле',
      caption: 'В советском стиле',
      palette: 'handmade',
      coverImage: '/assets/cards/christmas/christmas-watercolor.webp',
      christmasScene: {
        kind: 'christmas',
        label: 'В советском стиле',
        coverImage: '/assets/cards/christmas/christmas-watercolor.webp',
        video: '/assets/cards/christmas/christmas-watercolor.mp4',
        music: '/assets/cards/christmas/christmas-music.m4a',
      },
    },
  },
};

designs['christmas-fairy-tale'] = {
  published: 1,
  versions: {
    1: {
      id: 'christmas-fairy-tale',
      version: 1,
      holiday: 'christmas',
      label: 'Рождественская сказка',
      caption: 'Рождественская сказка',
      palette: 'handmade',
      coverImage: '/assets/cards/christmas/christmas-fairy-tale.webp',
      christmasScene: {
        kind: 'christmas-fairy-tale',
        label: 'Рождественская сказка',
        coverImage: '/assets/cards/christmas/christmas-fairy-tale.webp',
        video: '/assets/cards/christmas/christmas-fairy-tale.mp4',
        music: '/assets/cards/christmas/christmas-fairy-tale.m4a',
      },
    },
  },
};

designs['christmas-glass-angel'] = {
  published: 1,
  versions: {
    1: {
      id: 'christmas-glass-angel',
      version: 1,
      holiday: 'christmas',
      label: 'Стеклянный ангел',
      caption: 'Стеклянный ангел',
      palette: 'handmade',
      coverImage: '/assets/cards/christmas/christmas-glass-angel.webp',
      christmasScene: {
        kind: 'christmas-glass-angel',
        label: 'Стеклянный ангел',
        coverImage: '/assets/cards/christmas/christmas-glass-angel.webp',
        video: '/assets/cards/christmas/christmas-glass-angel.mp4',
        music: '/assets/cards/christmas/christmas-glass-angel.m4a',
      },
    },
  },
};

designs['christmas-paper'] = {
  published: 1,
  versions: {
    1: {
      id: 'christmas-paper',
      version: 1,
      holiday: 'christmas',
      label: 'В бумажном стиле',
      caption: 'В бумажном стиле',
      palette: 'handmade',
      coverImage: '/assets/cards/christmas/christmas-paper.webp',
      christmasScene: {
        kind: 'christmas-paper',
        label: 'В бумажном стиле',
        coverImage: '/assets/cards/christmas/christmas-paper.webp',
        video: '/assets/cards/christmas/christmas-paper.mp4',
        greetingAt: 12,
      },
    },
  },
};

designs['christmas-oil-paint'] = {
  published: 1,
  versions: {
    1: {
      id: 'christmas-oil-paint',
      version: 1,
      holiday: 'christmas',
      label: 'Масляные краски',
      caption: 'Масляные краски',
      palette: 'handmade',
      coverImage: '/assets/cards/christmas/christmas-oil-paint.webp',
      christmasScene: {
        kind: 'christmas-oil-paint',
        label: 'Масляные краски',
        coverImage: '/assets/cards/christmas/christmas-oil-paint.webp',
        video: '/assets/cards/christmas/christmas-oil-paint.mp4',
        music: '/assets/cards/christmas/christmas-oil-paint.m4a',
        greetingDelay: 3000,
      },
    },
  },
};

const weddingLoveIsCaption = 'в стиле жвачки love is...';
const weddingLoveIsAssets = '/assets/cards/wedding/love-is';
designs['wedding-love-is'] = {
  published: 1,
  versions: {
    1: {
      id: 'wedding-love-is',
      version: 1,
      holiday: 'wedding',
      label: weddingLoveIsCaption,
      caption: weddingLoveIsCaption,
      palette: 'handmade',
      coverImage: `${weddingLoveIsAssets}/cover.webp`,
      weddingScene: {
        kind: 'wedding-love-is',
        label: weddingLoveIsCaption,
        coverImage: `${weddingLoveIsAssets}/cover.webp`,
        video: `${weddingLoveIsAssets}/love-is.mp4`,
        music: `${weddingLoveIsAssets}/waltz.m4a`,
      },
    },
  },
};

const floralWeddingCaption = 'Цветочная свадьба';
const floralWeddingAssets = '/assets/cards/wedding/floral';
designs['wedding-floral'] = {
  published: 1,
  versions: {
    1: {
      id: 'wedding-floral',
      version: 1,
      holiday: 'wedding',
      label: floralWeddingCaption,
      caption: floralWeddingCaption,
      palette: 'handmade',
      coverImage: floralWeddingAssets + '/cover.webp',
      weddingScene: {
        kind: 'wedding-floral',
        label: floralWeddingCaption,
        coverImage: floralWeddingAssets + '/cover.webp',
        video: floralWeddingAssets + '/floral.mp4',
        music: floralWeddingAssets + '/waltz.m4a',
      },
    },
  },
};

const birdsCaption = 'Сладкие птички';
const birdsAssets = '/assets/cards/wedding/birds';
const birdsCover = birdsAssets + '/cover.webp';
designs['wedding-birds'] = {
  published: 1,
  versions: {
    1: {
      id: 'wedding-birds',
      version: 1,
      holiday: 'wedding',
      label: birdsCaption,
      caption: birdsCaption,
      palette: 'handmade',
      coverImage: birdsCover,
      weddingScene: {
        kind: 'wedding-birds',
        label: birdsCaption,
        coverImage: birdsCover,
        video: birdsAssets + '/birds.mp4',
        greetingDelay: 1000,
      },
    },
  },
};

const catsCaption = 'Милые котики';
const catsAssets = '/assets/cards/wedding/cats';
const catsCover = catsAssets + '/cover.webp';
designs['wedding-cats'] = {
  published: 1,
  versions: {
    1: {
      id: 'wedding-cats',
      version: 1,
      holiday: 'wedding',
      label: catsCaption,
      caption: catsCaption,
      palette: 'handmade',
      coverImage: catsCover,
      weddingScene: {
        kind: 'wedding-cats',
        label: catsCaption,
        coverImage: catsCover,
        video: catsAssets + '/cats.mp4',
        music: catsAssets + '/music.m4a',
        greetingDelay: 1000,
      },
    },
  },
};

const barbieAssets = '/assets/cards/wedding/barbie';
const barbieCaption = 'в стиле Барби и Кен';
const barbieCover = barbieAssets + '/cover.webp';
designs['wedding-barbie'] = {
  published: 1,
  versions: {
    1: {
      id: 'wedding-barbie',
      version: 1,
      holiday: 'wedding',
      label: barbieCaption,
      caption: barbieCaption,
      palette: 'handmade',
      coverImage: barbieCover,
      weddingScene: {
        kind: 'wedding-barbie',
        label: barbieCaption,
        coverImage: barbieCover,
        video: barbieAssets + '/wedding.mp4',
        music: barbieAssets + '/waltz.m4a',
      },
    },
  },
};


const cakeCover='/assets/cards/birthday/paper-cake/cover.webp';
designs['paper-cake']={published:1,versions:{1:{
 id:'paper-cake',version:1,holiday:'birthday',palette:'handmade',
 label:'Бумажный торт',caption:'Бумажный торт',preview:'',coverImage:cakeCover,
 birthdayScene:{kind:'cake',caption:'Бумажный торт',coverImage:cakeCover}
}}};
export const catalog = Object.values(designs).map(design => design.versions[design.published]);

export function fitsHoliday(template, holiday) {
  if (holiday === 'birthday' && template.id === 'handmade') return false;
  if (holiday === 'christmas' || holiday === 'wedding') return template.holiday === holiday;
  return !template.holiday || template.holiday === holiday;
}

// Records saved before the catalogue was versioned belong to edition 1.
export function templateFor(id, version = 1) {
  if (!Object.hasOwn(designs, id) || !Number.isSafeInteger(version)) return undefined;
  return designs[id].versions[version];
}

export function editionsFor(id) {
  return Object.hasOwn(designs, id) ? Object.values(designs[id].versions) : [];
}

export function isPaperBirthday(template, holiday) {
  const scene = birthdaySceneFor(template, holiday);
  return template?.id === 'handmade' && Boolean(scene) && scene.kind !== 'film';
}

export const birthdayMusic = {
  "anime": "/assets/cards/birthday/anime/anime-birthday-music.m4a",
  "soviet": "/assets/cards/birthday/soviet/soviet-birthday-music.mp3",
  "handmade": "/assets/cards/birthday/paper/paper-birthday-music.m4a",
  "hero": "/assets/cards/birthday/gatsby/gatsby-birthday-music.m4a",
  "funny": "/assets/cards/birthday/orbit/music.m4a"
};

export function birthdaySceneFor(template, holiday) {
  return holiday === 'birthday' ? template?.birthdayScene : undefined;
}

export function newYearSceneFor(template, holiday) {
  return holiday === 'new-year' ? template?.newYearScene : undefined;
}

export function holidayFilmFor(template, holiday) {
  if (holiday === 'wedding') return template?.weddingScene;
  if (holiday === 'christmas') return template?.christmasScene;
  const scene = newYearSceneFor(template, holiday);
  return scene?.video ? scene : undefined;
}

export function styleName(template, holiday) {
  return (birthdaySceneFor(template, holiday) || newYearSceneFor(template, holiday))?.caption || template.caption;
}

export function availableHolidays(entries) {
  const holidays = new Set();
  for (const theme of entries) {
    if (theme.birthdayScene) holidays.add('birthday');
    if (theme.newYearScene) holidays.add('new-year');
    if (theme.holiday && !upcomingHolidays.has(theme.holiday)) holidays.add(theme.holiday);
  }
  return holidays;
}

export const featured = [
  ['handmade', 'new-year'], ['anime', 'birthday'], ['hero', 'new-year'], ['ded-moroz', 'new-year'],
  ['hero', 'birthday'], ['funny', 'new-year'],
].map(([theme,holiday]) => {
  const entry = catalog.find(t => t.id === theme);
  const scene = birthdaySceneFor(entry,holiday) || newYearSceneFor(entry,holiday);
  return {theme, holiday, label:styleName(entry,holiday), image:scene.coverImage};
});
