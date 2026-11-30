import type { LayerSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { localizedLabels, normalizeBounds, wrapLongitude } from './mapStyle.ts';

const label = (id: string, sourceLayer: string): LayerSpecification => ({
  id,
  type: 'symbol',
  source: 'openmaptiles',
  'source-layer': sourceLayer,
  layout: { 'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name']] },
});

describe('localizedLabels', () => {
  it('names countries, towns and seas in the language, the local name otherwise', () => {
    const labels = localizedLabels(
      [label('label_country_1', 'place'), label('water_name_point_label', 'water_name')],
      'fr',
    );
    expect(labels).toEqual([
      {
        id: 'label_country_1',
        textField: [
          'coalesce',
          ['get', 'name:fr'],
          ['coalesce', ['get', 'name_en'], ['get', 'name']],
        ],
      },
      {
        id: 'water_name_point_label',
        textField: [
          'coalesce',
          ['get', 'name:fr'],
          ['coalesce', ['get', 'name_en'], ['get', 'name']],
        ],
      },
    ]);
  });

  it('leaves streets, shops and anything without a label as they are', () => {
    const background: LayerSpecification = { id: 'background', type: 'background' };
    const noText: LayerSpecification = {
      id: 'place_dot',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      layout: { 'icon-image': 'dot' },
    };
    expect(
      localizedLabels(
        [
          background,
          noText,
          label('highway-name-major', 'transportation_name'),
          label('poi_r1', 'poi'),
        ],
        'en',
      ),
    ).toEqual([]);
  });
});

describe('normalizeBounds', () => {
  it('keeps a view inside the world as it is', () => {
    expect(normalizeBounds([-5, 41, 10, 51])).toEqual([-5, 41, 10, 51]);
  });

  it('brings a view of a copy of the world back between -180 and 180', () => {
    expect(normalizeBounds([355, 41, 370, 51])).toEqual([-5, 41, 10, 51]);
  });

  it('gives west > east for a view across the date line', () => {
    expect(normalizeBounds([170, -50, 190, -30])).toEqual([170, -50, -170, -30]);
  });

  it('gives the whole world when the view shows all of it', () => {
    expect(normalizeBounds([-300, -80, 200, 80])).toEqual([-180, -80, 180, 80]);
  });
});

describe('wrapLongitude', () => {
  it('wraps any longitude between -180 and 180', () => {
    expect(wrapLongitude(190)).toBe(-170);
    expect(wrapLongitude(-190)).toBe(170);
    expect(wrapLongitude(45)).toBe(45);
  });
});
