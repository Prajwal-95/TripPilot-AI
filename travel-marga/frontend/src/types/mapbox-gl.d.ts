// Ambient type declarations for mapbox-gl so the dynamic import type-checks
// even when the package is not installed. The import is guarded behind a
// NEXT_PUBLIC_MAPBOX_TOKEN check and caught at runtime, falling back to SVG.
declare module 'mapbox-gl' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapboxgl: any;
  export default mapboxgl;
  export namespace mapboxgl {}
  export class Map {}
  export class Marker {}
  export class LngLatBounds {}
  export class NavigationControl {}
  export class ScaleControl {}
  export type LngLatLike = [number, number] | { lng: number; lat: number };
  export type LngLatBoundsLike = [number, number][] | LngLatBounds;
}
