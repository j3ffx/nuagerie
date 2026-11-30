import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import type { Bounds } from './clusters.ts';

/**
 * The map's background: OpenFreeMap's vector tiles (OpenStreetMap data, no key, no account),
 * drawn on the device by MapLibre. Being vectors, their labels are drawn here too, so countries,
 * seas and towns can be named in the app's language.
 */
export const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

/**
 * The app counts zoom levels as Leaflet did, on 256-pixel tiles (saved views, groups of
 * photos, the Maps link); MapLibre's tiles are 512 pixels, one level less for the same scale.
 */
export const ZOOM_OFFSET = 1;

/** Layers of places (countries, regions, towns) and waters (oceans, seas, lakes). */
const TRANSLATED_LAYERS = new Set(['place', 'water_name']);

/**
 * New labels for the style's place and water names: the name in the language when the map has
 * it, the style's own choice otherwise (the local name). Streets and shops keep theirs: they are
 * signs, read on the spot.
 */
export function localizedLabels(
  layers: readonly LayerSpecification[],
  language: string,
): { id: string; textField: ExpressionSpecification }[] {
  const labels: { id: string; textField: ExpressionSpecification }[] = [];
  for (const layer of layers) {
    if (layer.type !== 'symbol' || !TRANSLATED_LAYERS.has(layer['source-layer'] ?? '')) continue;
    const field = layer.layout?.['text-field'];
    if (field === undefined) continue;
    labels.push({
      id: layer.id,
      textField: ['coalesce', ['get', `name:${language}`], field as ExpressionSpecification],
    });
  }
  return labels;
}

/** A longitude brought back between -180 and 180 (the map shows copies of the world side by side). */
export function wrapLongitude(longitude: number): number {
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

/**
 * The view's bounds as the app uses them: longitudes between -180 and 180, with west > east when
 * the view crosses the date line, and the whole world when it shows all of it.
 */
export function normalizeBounds([west, south, east, north]: Bounds): Bounds {
  if (east - west >= 360) return [-180, south, 180, north];
  return [wrapLongitude(west), south, wrapLongitude(east), north];
}
