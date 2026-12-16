import { PlantType } from './enum/plant.enum';

// Gemello di PLANT_TYPE_LABEL in frontend/src/app/pages/plants/plant.model.ts:
// serve ai testi prodotti dal backend (inoltro degli avvisi e-distribuzione).
export const PLANT_TYPE_LABEL: Record<PlantType, string> = {
  THERMAL: 'Termico',
  ELEVATOR: 'Ascensore',
  FIRE_PROTECTION: 'Antincendio',
  PHOTOVOLTAIC: 'Fotovoltaico',
  PUBLIC_LIGHTING: 'Pubblica illuminazione',
  TRAFFIC_LIGHT: 'Semaforo',
  LIFTING_PUMP: 'Pompa di sollevamento',
  FOUNTAIN: 'Fontana',
  ELECTRICAL_CABIN: 'Cabina elettrica',
  WATER_KIOSK: "Casetta dell'acqua",
  VIDEO_SURVEILLANCE: 'Videosorveglianza e antenne',
  BIKE_STATION: 'Bike station',
  POWER_POINT: 'Punto presa / alimentazione eventi',
  WATER_POINT: "Presa d'acqua",
  SEWAGE: 'Depurazione e fognatura',
  IRRIGATION: 'Irrigazione',
  POWERED_STREET_FURNITURE: 'Arredo urbano alimentato',
  COMPACTOR: 'Ecocompattatore',
  STORMWATER: 'Impianto raccolta acque meteoriche',
  ELECTRICAL_SYSTEM: 'Impianto elettrico',
  ALARM_SYSTEM: 'Impianto di allarme',
};
