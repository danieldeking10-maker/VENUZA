import aurumBallroomInterior from '../assets/images/aurum_ballroom_interior_1796445754338.jpg';
import aurumEntranceExterior from '../assets/images/aurum_entrance_exterior_1796445755258.jpg';
import osuGlassPavilion from '../assets/images/osu_glass_pavilion_1796445755475.jpg';
import heritageAuditoriumStage from '../assets/images/heritage_auditorium_stage_1796445755843.jpg';
import skylineRooftopTerrace from '../assets/images/skyline_rooftop_terrace_1796445756257.jpg';
import courtyardPrecinctGrounds from '../assets/images/courtyard_precinct_grounds_1796445757013.jpg';

export const AI_DEMO_IMAGES = {
  aurumInterior: '/src/assets/images/aurum_ballroom_interior_1796445754338.jpg',
  aurumExterior: '/src/assets/images/aurum_entrance_exterior_1796445755258.jpg',
  osuPavilion: '/src/assets/images/osu_glass_pavilion_1796445755475.jpg',
  heritageStage: '/src/assets/images/heritage_auditorium_stage_1796445755843.jpg',
  skylineTerrace: '/src/assets/images/skyline_rooftop_terrace_1796445756257.jpg',
  courtyardGrounds: '/src/assets/images/courtyard_precinct_grounds_1796445757013.jpg',
} as const;

const MEDIA_MAP: Record<string, string> = {
  // Exact generated paths -> Vite bundled image URLs
  [AI_DEMO_IMAGES.aurumInterior]: aurumBallroomInterior,
  [AI_DEMO_IMAGES.aurumExterior]: aurumEntranceExterior,
  [AI_DEMO_IMAGES.osuPavilion]: osuGlassPavilion,
  [AI_DEMO_IMAGES.heritageStage]: heritageAuditoriumStage,
  [AI_DEMO_IMAGES.skylineTerrace]: skylineRooftopTerrace,
  [AI_DEMO_IMAGES.courtyardGrounds]: courtyardPrecinctGrounds,

  // Preset mappings so existing seeded records also render AI photography
  'preset:grand_ballroom:interior': aurumBallroomInterior,
  'preset:grand_ballroom:exterior': aurumEntranceExterior,
  'preset:grand_ballroom:surroundings': courtyardPrecinctGrounds,

  'preset:glass_pavilion:interior': osuGlassPavilion,
  'preset:glass_pavilion:exterior': aurumEntranceExterior,
  'preset:glass_pavilion:surroundings': courtyardPrecinctGrounds,

  'preset:auditorium_stage:interior': heritageAuditoriumStage,
  'preset:auditorium_stage:exterior': aurumEntranceExterior,
  'preset:auditorium_stage:surroundings': courtyardPrecinctGrounds,

  'preset:rooftop_terrace:interior': skylineRooftopTerrace,
  'preset:rooftop_terrace:exterior': osuGlassPavilion,
  'preset:rooftop_terrace:surroundings': courtyardPrecinctGrounds,

  'preset:courtyard_garden:interior': aurumBallroomInterior,
  'preset:courtyard_garden:exterior': aurumEntranceExterior,
  'preset:courtyard_garden:surroundings': courtyardPrecinctGrounds,
};

export function resolveVenueMediaSrc(src: string): string {
  if (!src) return '';
  return MEDIA_MAP[src] || src;
}
