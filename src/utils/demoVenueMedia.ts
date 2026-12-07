import aurumBallroomInterior from '../assets/images/aurum_ballroom_interior_1796445754338.jpg';
import aurumEntranceExterior from '../assets/images/aurum_entrance_exterior_1796445755258.jpg';
import osuGlassPavilion from '../assets/images/osu_glass_pavilion_1796445755475.jpg';
import heritageAuditoriumStage from '../assets/images/heritage_auditorium_stage_1796445755843.jpg';
import skylineRooftopTerrace from '../assets/images/skyline_rooftop_terrace_1796445756257.jpg';
import courtyardPrecinctGrounds from '../assets/images/courtyard_precinct_grounds_1796445757013.jpg';

import aurumInterior from '../assets/images/aurum-interior.jpg';
import aurumExterior from '../assets/images/aurum-exterior.jpg';
import aurumStage from '../assets/images/aurum-stage.jpg';
import aurumSurroundings from '../assets/images/aurum-surroundings.jpg';
import osuInterior from '../assets/images/osu-interior.jpg';
import osuExterior from '../assets/images/osu-exterior.jpg';
import osuSurroundings from '../assets/images/osu-surroundings.jpg';
import kumasiInterior from '../assets/images/kumasi-interior.jpg';
import kumasiExterior from '../assets/images/kumasi-exterior.jpg';
import kumasiSurroundings from '../assets/images/kumasi-surroundings.jpg';
import takoradiInterior from '../assets/images/takoradi-interior.jpg';
import takoradiExterior from '../assets/images/takoradi-exterior.jpg';
import takoradiSurroundings from '../assets/images/takoradi-surroundings.jpg';
import lagosInterior from '../assets/images/lagos-interior.jpg';
import lagosExterior from '../assets/images/lagos-exterior.jpg';
import lagosSurroundings from '../assets/images/lagos-surroundings.jpg';
import londonInterior from '../assets/images/london-interior.jpg';
import londonExterior from '../assets/images/london-exterior.jpg';
import londonSurroundings from '../assets/images/london-surroundings.jpg';

export const AI_DEMO_IMAGES = {
  aurumInterior: '/src/assets/images/aurum_ballroom_interior_1796445754338.jpg',
  aurumExterior: '/src/assets/images/aurum_entrance_exterior_1796445755258.jpg',
  osuPavilion: '/src/assets/images/osu_glass_pavilion_1796445755475.jpg',
  heritageStage: '/src/assets/images/heritage_auditorium_stage_1796445755843.jpg',
  skylineTerrace: '/src/assets/images/skyline_rooftop_terrace_1796445756257.jpg',
  courtyardGrounds: '/src/assets/images/courtyard_precinct_grounds_1796445757013.jpg',
} as const;

const MEDIA_MAP: Record<string, string> = {
  // Generated AI images -> Vite bundled URLs
  [AI_DEMO_IMAGES.aurumInterior]: aurumBallroomInterior,
  [AI_DEMO_IMAGES.aurumExterior]: aurumEntranceExterior,
  [AI_DEMO_IMAGES.osuPavilion]: osuGlassPavilion,
  [AI_DEMO_IMAGES.heritageStage]: heritageAuditoriumStage,
  [AI_DEMO_IMAGES.skylineTerrace]: skylineRooftopTerrace,
  [AI_DEMO_IMAGES.courtyardGrounds]: courtyardPrecinctGrounds,

  // Seeded venue asset paths -> Vite bundled URLs (ensures both dev & dist work)
  '/src/assets/images/aurum-interior.jpg': aurumInterior,
  '/src/assets/images/aurum-exterior.jpg': aurumExterior,
  '/src/assets/images/aurum-stage.jpg': aurumStage,
  '/src/assets/images/aurum-surroundings.jpg': aurumSurroundings,
  '/src/assets/images/osu-interior.jpg': osuInterior,
  '/src/assets/images/osu-exterior.jpg': osuExterior,
  '/src/assets/images/osu-surroundings.jpg': osuSurroundings,
  '/src/assets/images/kumasi-interior.jpg': kumasiInterior,
  '/src/assets/images/kumasi-exterior.jpg': kumasiExterior,
  '/src/assets/images/kumasi-surroundings.jpg': kumasiSurroundings,
  '/src/assets/images/takoradi-interior.jpg': takoradiInterior,
  '/src/assets/images/takoradi-exterior.jpg': takoradiExterior,
  '/src/assets/images/takoradi-surroundings.jpg': takoradiSurroundings,
  '/src/assets/images/lagos-interior.jpg': lagosInterior,
  '/src/assets/images/lagos-exterior.jpg': lagosExterior,
  '/src/assets/images/lagos-surroundings.jpg': lagosSurroundings,
  '/src/assets/images/london-interior.jpg': londonInterior,
  '/src/assets/images/london-exterior.jpg': londonExterior,
  '/src/assets/images/london-surroundings.jpg': londonSurroundings,

  // Preset mappings so seeded or newly created preset records render AI photography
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
