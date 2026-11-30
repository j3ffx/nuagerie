import 'maplibre-gl/dist/maplibre-gl.css';

import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useEffectEvent, useMemo, useRef } from 'react';
import { useData } from '../../data/dataContext.ts';
import type { MediaItem } from '../../data/model.ts';
import type { ThumbnailHandle } from '../../data/thumbnails/thumbnailStore.ts';
import { describeItem, formatCount } from '../../lib/format.ts';
import { language, localized } from '../../lib/i18n.ts';
import {
  buildClusterIndex,
  canExpand,
  expansionZoom,
  markersInView,
  MAX_ZOOM,
  photosOf,
  type Bounds,
} from './clusters.ts';
import styles from './MapScreen.module.css';
import { localizedLabels, normalizeBounds, STYLE_URL, ZOOM_OFFSET } from './mapStyle.ts';

// The worker comes from the app's own files: the page's policy allows no other (no blob: worker).
maplibregl.setWorkerUrl(workerUrl);

const t = localized({
  fr: {
    marker: (count: string, expands: boolean) =>
      `${count} éléments, ${expands ? 'agrandir' : 'ouvrir'}`,
    map: 'Carte',
    zoomIn: 'Zoomer',
    zoomOut: 'Dézoomer',
    credit: 'contributeurs OpenStreetMap',
    unavailable: 'La carte ne peut pas s’afficher sur cet appareil.',
  },
  en: {
    marker: (count: string, expands: boolean) => `${count} items, ${expands ? 'zoom in' : 'open'}`,
    map: 'Map',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    credit: 'OpenStreetMap contributors',
    unavailable: 'The map cannot be shown on this device.',
  },
});

const CREDIT = [
  '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>',
  '<a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a>',
  `<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© ${t.credit}</a>`,
].join(' ');

/** A tap that moved farther than this was a drag of the map, not a tap on the marker. */
const TAP_SLOP_PX = 8;

export interface MapViewState {
  latitude: number;
  longitude: number;
  /** In Leaflet's levels (256-pixel tiles), as saved views have always been. */
  zoom: number;
}

/**
 * The map itself (MapLibre, OpenFreeMap's vector tiles), loaded only when the
 * map screen opens. Groups and photos are redrawn after each move: only the
 * markers inside the view exist, each showing a cached thumbnail.
 */
export default function MapView({
  items,
  initial,
  focus,
  onMove,
  onOpen,
}: {
  /** Photos to place (those without a position are ignored). */
  items: readonly MediaItem[];
  /** Where to start: a remembered view, a focused photo, or all photos (null). */
  initial: MapViewState | Bounds | null;
  /** A photo to point at (coming from the viewer). */
  focus: MediaItem | null;
  onMove: (view: MapViewState, bounds: Bounds) => void;
  onOpen: (item: MediaItem) => void;
}) {
  const { store } = useData().thumbnails;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const handles = useRef<ThumbnailHandle[]>([]);
  /** Set once the map has a view: before that its bounds mean nothing. */
  const placed = useRef(false);
  const clusters = useMemo(() => buildClusterIndex(items), [items]);

  const clearMarkers = () => {
    handles.current.forEach((handle) => handle.release());
    handles.current = [];
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];
  };

  /**
   * A round thumbnail, with the number of photos for a group, as a button. The
   * disc is drawn by the marker itself, so it shows while the thumbnail loads.
   */
  const button = (
    item: MediaItem,
    count: number | null,
    focused: boolean,
    label: string,
    onTap: () => void,
  ) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = `${styles.marker ?? ''} ${focused ? (styles.focused ?? '') : ''}`;
    element.title = label;
    element.setAttribute('aria-label', label);
    const size = `${count === null ? 48 : 56}px`;
    element.style.width = size;
    element.style.height = size;
    const disc = document.createElement('span');
    disc.className = styles.disc ?? '';
    const image = document.createElement('img');
    image.alt = '';
    image.draggable = false;
    image.onload = () => (image.dataset.loaded = 'true');
    disc.append(image);
    element.append(disc);
    if (count !== null) {
      const badge = document.createElement('span');
      badge.className = styles.count ?? '';
      badge.textContent = formatCount(count);
      element.append(badge);
    }
    const handle = store.acquire(item, 'medium');
    handles.current.push(handle);
    handle.promise.then(
      (url) => {
        image.src = url;
      },
      () => undefined, // no thumbnail: the coloured disc stays
    );
    // A drag that starts on a marker moves the map; only a tap opens it.
    let start: { x: number; y: number } | null = null;
    element.addEventListener('pointerdown', (event) => {
      start = { x: event.clientX, y: event.clientY };
    });
    element.addEventListener('click', (event) => {
      event.stopPropagation();
      const moved =
        start !== null &&
        event.detail > 0 &&
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > TAP_SLOP_PX;
      start = null;
      if (!moved) onTap();
    });
    return element;
  };

  const redraw = useEffectEvent(() => {
    const map = mapRef.current;
    if (!map || !placed.current) return;
    const b = map.getBounds();
    const bounds = normalizeBounds([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
    const zoom = map.getZoom() + ZOOM_OFFSET;
    clearMarkers();
    for (const marker of markersInView(clusters, bounds, zoom)) {
      const position: [number, number] = [marker.longitude, marker.latitude];
      let element: HTMLButtonElement;
      if (marker.kind === 'cluster') {
        // Photos taken at the same spot never split: the group opens them.
        const expands = canExpand(clusters, marker.id);
        const focused =
          focus !== null && photosOf(clusters, marker.id).some((p) => p.id === focus.id);
        element = button(
          marker.cover,
          marker.count,
          focused,
          t.marker(formatCount(marker.count), expands),
          () => {
            if (!expands) {
              const first = photosOf(clusters, marker.id)[0];
              if (first) onOpen(first);
              return;
            }
            // Reduced motion: MapLibre jumps instead of gliding.
            map.easeTo({
              center: position,
              zoom: expansionZoom(clusters, marker.id) - ZOOM_OFFSET,
              duration: 400,
            });
          },
        );
      } else {
        element = button(
          marker.item,
          null,
          marker.item.id === focus?.id,
          describeItem(marker.item),
          () => onOpen(marker.item),
        );
      }
      markersRef.current.push(new maplibregl.Marker({ element }).setLngLat(position).addTo(map));
    }
    const center = map.getCenter().wrap();
    onMove({ latitude: center.lat, longitude: center.lng, zoom }, bounds);
  });

  // The map is created once; the markers follow the photos and the view.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container,
        // Offline or unreachable, nothing is drawn: the theme's background shows, and the
        // markers still work.
        style: STYLE_URL,
        center: [2.4, 46.6],
        zoom: 4,
        minZoom: 1,
        maxZoom: MAX_ZOOM - ZOOM_OFFSET,
        // A flat map, north up: no rotation nor tilt, by gesture or keyboard.
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        maxPitch: 0,
        attributionControl: false,
        locale: {
          'Map.Title': t.map,
          'NavigationControl.ZoomIn': t.zoomIn,
          'NavigationControl.ZoomOut': t.zoomOut,
        },
      });
    } catch {
      // No WebGL (an old device, or turned off): say so; the photos stay in the albums.
      container.textContent = t.unavailable;
      container.classList.add(styles.unavailable ?? '');
      return;
    }
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.getCanvas().classList.add(styles.tiles ?? '');
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    // The credit, in the app's language; MapLibre's own would add the tiles' English one.
    map.addControl(creditControl(), 'bottom-right');
    map.on('error', (event) => {
      if (import.meta.env.DEV) console.warn('Map:', event.error);
    });
    map.once('style.load', () => {
      for (const { id, textField } of localizedLabels(map.getStyle().layers, language)) {
        map.setLayoutProperty(id, 'text-field', textField);
      }
    });
    mapRef.current = map;
    map.on('moveend', () => {
      container.dataset.zoom = String(map.getZoom() + ZOOM_OFFSET); // for the tests
      container.dataset.north = String(map.getBounds().getNorth());
      redraw();
    });
    // The container's size changes with the screen (rotation, panel). Never
    // zoom out so far that the world is shorter than the map.
    const observer = new ResizeObserver(() => {
      map.resize();
      map.setMinZoom(Math.max(1, Math.ceil(Math.log2(container.clientHeight / 512))));
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      clearMarkers();
      map.remove();
      mapRef.current = null;
      placed.current = false;
    };
  }, []);

  // Starting view (and new targets: a photo from the viewer).
  const place = useEffectEvent(() => {
    const map = mapRef.current;
    if (!map) return;
    placed.current = true;
    if (focus?.latitude != null && focus.longitude != null) {
      map.jumpTo({ center: [focus.longitude, focus.latitude], zoom: 16 - ZOOM_OFFSET });
    } else if (initial && 'zoom' in initial) {
      map.jumpTo({
        center: [initial.longitude, initial.latitude],
        zoom: initial.zoom - ZOOM_OFFSET,
      });
    } else if (initial) {
      const [west, south, east, north] = initial;
      map.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        { padding: 24, maxZoom: 14 - ZOOM_OFFSET, animate: false },
      );
    } else {
      map.jumpTo({ center: [2.4, 46.6], zoom: 5 - ZOOM_OFFSET }); // France, when no photo has a position
    }
  });
  useEffect(() => place(), [focus?.id]);

  // New photos (filter, sync), or a new photo to point at: redraw in place.
  useEffect(() => redraw(), [clusters, focus?.id]);

  return <div ref={containerRef} className={styles.map} />;
}

/** The map's credit, required by OpenFreeMap and OpenStreetMap, styled as MapLibre's. */
function creditControl(): maplibregl.IControl {
  const element = document.createElement('div');
  element.className = 'maplibregl-ctrl maplibregl-ctrl-attrib';
  element.innerHTML = `<div class="maplibregl-ctrl-attrib-inner">${CREDIT}</div>`;
  return { onAdd: () => element, onRemove: () => element.remove() };
}
