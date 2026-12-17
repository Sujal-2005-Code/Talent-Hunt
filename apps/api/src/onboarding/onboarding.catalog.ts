export interface TalentCategorySeedDefinition {
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
}

export interface SkillSeedDefinition {
  slug: string;
  name: string;
  categorySlug: string;
}

export const TALENT_CATEGORY_DEFINITIONS: readonly TalentCategorySeedDefinition[] = [
  {
    slug: 'singing',
    name: 'Singing',
    description: 'Vocal performance, soloists, harmonies, and live vocalists.',
    sortOrder: 1,
  },
  {
    slug: 'dancing',
    name: 'Dancing',
    description: 'Classical, contemporary, street, freestyle, and choreography.',
    sortOrder: 2,
  },
  {
    slug: 'music-instruments',
    name: 'Music & Instruments',
    description: 'Instrumentalists, composers, producers, and ensemble musicians.',
    sortOrder: 3,
  },
  {
    slug: 'coding-technology',
    name: 'Coding & Technology',
    description: 'Software engineering, AI, creative coding, and hardware builds.',
    sortOrder: 4,
  },
  {
    slug: 'sports',
    name: 'Sports',
    description: 'Athletics, team sports, martial arts, and competitive performance.',
    sortOrder: 5,
  },
  {
    slug: 'gymnastics',
    name: 'Gymnastics',
    description: 'Artistic, rhythmic, acrobatic gymnastics, and floor routines.',
    sortOrder: 6,
  },
  {
    slug: 'drawing-painting',
    name: 'Drawing & Painting',
    description: 'Illustration, fine art, sketching, oil, acrylic, and watercolour.',
    sortOrder: 7,
  },
  {
    slug: 'photography',
    name: 'Photography',
    description: 'Editorial, portrait, street, documentary, and studio photography.',
    sortOrder: 8,
  },
  {
    slug: 'crafting',
    name: 'Crafting',
    description: 'Handmade ceramics, textiles, woodworking, and tactile craft.',
    sortOrder: 9,
  },
  {
    slug: 'artwork-decoration',
    name: 'Artwork & Decoration',
    description: 'Sculpture, mural work, spatial design, and mixed-media art.',
    sortOrder: 10,
  },
  {
    slug: 'content-creation',
    name: 'Content Creation',
    description: 'Video storytelling, directing, editing, and digital production.',
    sortOrder: 11,
  },
  {
    slug: 'other',
    name: 'Other Creative & Technical Abilities',
    description: 'Multidisciplinary, emerging, or specialized talent disciplines.',
    sortOrder: 12,
  },
] as const;

export const SKILL_SEED_DEFINITIONS: readonly SkillSeedDefinition[] = [
  { slug: 'classical-vocals', name: 'Classical Vocals', categorySlug: 'singing' },
  { slug: 'contemporary-vocals', name: 'Contemporary Vocals', categorySlug: 'singing' },
  { slug: 'contemporary-dance', name: 'Contemporary Dance', categorySlug: 'dancing' },
  { slug: 'choreography', name: 'Choreography', categorySlug: 'dancing' },
  { slug: 'hip-hop-freestyle', name: 'Hip-Hop & Freestyle', categorySlug: 'dancing' },
  { slug: 'guitar-strings', name: 'Guitar & Strings', categorySlug: 'music-instruments' },
  { slug: 'piano-keys', name: 'Piano & Keys', categorySlug: 'music-instruments' },
  { slug: 'music-production', name: 'Music Production', categorySlug: 'music-instruments' },
  {
    slug: 'fullstack-development',
    name: 'Full-Stack Development',
    categorySlug: 'coding-technology',
  },
  { slug: 'ai-ml-engineering', name: 'AI & ML Engineering', categorySlug: 'coding-technology' },
  { slug: 'creative-coding', name: 'Creative Coding', categorySlug: 'coding-technology' },
  { slug: 'track-field', name: 'Track & Field', categorySlug: 'sports' },
  { slug: 'martial-arts', name: 'Martial Arts', categorySlug: 'sports' },
  { slug: 'artistic-gymnastics', name: 'Artistic Gymnastics', categorySlug: 'gymnastics' },
  { slug: 'rhythmic-acrobatics', name: 'Rhythmic & Acrobatics', categorySlug: 'gymnastics' },
  {
    slug: 'portrait-sketching',
    name: 'Portrait & Figure Sketching',
    categorySlug: 'drawing-painting',
  },
  {
    slug: 'oil-acrylic-painting',
    name: 'Oil & Acrylic Painting',
    categorySlug: 'drawing-painting',
  },
  { slug: 'editorial-photography', name: 'Editorial Photography', categorySlug: 'photography' },
  { slug: 'portrait-lighting', name: 'Portrait & Studio Lighting', categorySlug: 'photography' },
  { slug: 'ceramics-pottery', name: 'Ceramics & Pottery', categorySlug: 'crafting' },
  { slug: 'woodworking-craft', name: 'Woodworking & DIY Craft', categorySlug: 'crafting' },
  {
    slug: 'murals-installations',
    name: 'Murals & Installations',
    categorySlug: 'artwork-decoration',
  },
  { slug: 'spatial-set-design', name: 'Spatial & Set Design', categorySlug: 'artwork-decoration' },
  {
    slug: 'video-editing-directing',
    name: 'Video Editing & Directing',
    categorySlug: 'content-creation',
  },
  {
    slug: 'storytelling-scriptwriting',
    name: 'Storytelling & Scriptwriting',
    categorySlug: 'content-creation',
  },
  { slug: 'multidisciplinary-craft', name: 'Multidisciplinary Practice', categorySlug: 'other' },
] as const;

export const SHOWCASE_INTEREST_SUGGESTIONS = [
  'Live Auditions',
  'Online Competitions',
  'Portfolio Highlights',
  'Collaboration Projects',
  'Studio & Freelance Gigs',
  'Mentorship & Reviews',
] as const;
