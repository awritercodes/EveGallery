import { ClubLogoRecord } from '../types/evegallery';

export const SEED_CLUB_LOGOS: Omit<ClubLogoRecord, 'createdBy'>[] = [
  {
    id: 'logo_the_zerone',
    clubName: 'The Zerone',
    aliases: [
      'THE ZERONE',
      'Zerone',
      'Zerone Magazine',
      '@thezeronemag',
      'ioezerone',
      'ZEADNE',
    ],
    logoUrl: '/assets/club-logos/the-zerone.svg',
    visualDescription:
      'Rectangular framed badge containing tall condensed geometric THE ZERONE lettering, often positioned in the top-left of technical/article writing competition posters.',
    isPreconfigured: true,
  },
  {
    id: 'logo_locus_2027',
    clubName: 'LOCUS 2027',
    aliases: ['LOCUS', 'LOCUS 2027', '23rd National Technological Festival', 'IOE LOCUS'],
    logoUrl: '/assets/club-logos/locus.svg',
    visualDescription:
      'Faceted geodesic wireframe sphere emblem paired with vertical divider and bold sans-serif LOCUS 2027 festival title.',
    isPreconfigured: true,
  },
  {
    id: 'logo_kucc',
    clubName: 'Kathmandu University Computer Club (KUCC)',
    aliases: ['KUCC', 'Kathmandu University Computer Club', 'KU Computer Club'],
    logoUrl: '/assets/club-logos/kucc.svg',
    visualDescription:
      'Amber-bordered hexagonal crest enclosing white angle-bracket code glyphs and amber slash.',
    isPreconfigured: true,
  },
  {
    id: 'logo_open_source_society',
    clubName: 'Open Source Society',
    aliases: ['OSS', 'Open Source Society', 'FOSS Society'],
    logoUrl: '/assets/club-logos/open-source-society.svg',
    visualDescription:
      'Emerald circular open-keyhole ring mark inside a dark rounded square emblem.',
    isPreconfigured: true,
  },
  {
    id: 'logo_ai_robotics_circle',
    clubName: 'AI & Robotics Circle',
    aliases: ['AI Circle', 'AI & Robotics Circle', 'AIRC'],
    logoUrl: '/assets/club-logos/ai-robotics-circle.svg',
    visualDescription:
      'Sunset coral circular neural emblem with three connected outer white node circles around a glowing core.',
    isPreconfigured: true,
  },
  {
    id: 'logo_robotics_mechatronics',
    clubName: 'Robotics & Mechatronics Club',
    aliases: ['RMC', 'Robotics & Mechatronics Club', 'Robotics Club'],
    logoUrl: '/assets/club-logos/robotics-mechatronics.svg',
    visualDescription:
      'Dual interlocking dashed gear circles (amber and white) over a horizontal base bar.',
    isPreconfigured: true,
  },
  {
    id: 'logo_acm_student_chapter',
    clubName: 'ACM Student Chapter',
    aliases: ['ACM', 'ACM Student Chapter', 'ACM Chapter'],
    logoUrl: '/assets/club-logos/acm-student-chapter.svg',
    visualDescription:
      'Cyan-bordered rotated diamond emblem with bold centered lowercase acm monogram.',
    isPreconfigured: true,
  },
  {
    id: 'logo_music_cultural_guild',
    clubName: 'Music & Cultural Guild',
    aliases: ['Music & Cultural Guild', 'Cultural Guild', 'MCG'],
    logoUrl: '/assets/club-logos/music-cultural-guild.svg',
    visualDescription:
      'Circular acoustic equalizer badge with five vertical frequency bars in amber, white, and coral.',
    isPreconfigured: true,
  },
  {
    id: 'logo_pixelcraft_collective',
    clubName: 'PixelCraft Collective',
    aliases: ['PixelCraft', 'PixelCraft Collective', 'Pixel Craft'],
    logoUrl: '/assets/club-logos/pixelcraft-collective.svg',
    visualDescription:
      'Violet-bordered rounded badge holding a geometric fountain pen nib emblem with amber center pivot.',
    isPreconfigured: true,
  },
];
