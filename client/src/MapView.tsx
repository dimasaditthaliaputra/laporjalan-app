import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Rectangle, CircleMarker, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import { Skeleton } from '@/components/ui/skeleton';
import { useTheme } from '@/theme';
import { STATUS_COLOR, DOT } from './ui';
import type { Config, LatLng, Laporan, Status } from './types';

export interface Focus extends LatLng {
  n: number; // pembeda agar fokus yang sama bisa dipicu ulang
}

function ClickToPick({ enabled, onPick }: { enabled: boolean; onPick: (p: LatLng) => void }) {
  useMapEvents({ click: (e) => { if (enabled) onPick({ lat: e.latlng.lat, lng: e.latlng.lng }); } });
  return null;
}

function FlyTo({ focus }: { focus: Focus | null }) {
  const map = useMap();
  useEffect(() => {
    if (focus) map.flyTo([focus.lat, focus.lng], Math.max(map.getZoom(), 15));
  }, [focus, map]);
  return null;
}

interface Props {
  config: Config;
  laporan: Laporan[];
  formOpen: boolean;
  pin: LatLng | null;
  onPick: (p: LatLng) => void;
  onSelect: (id: number) => void;
  focus: Focus | null;
}

export default function MapView({ config, laporan, formOpen, pin, onPick, onSelect, focus }: Props) {
  const { bounds, center } = config;
  const { resolved } = useTheme();
  const dark = resolved === 'dark';
  const [tilesReady, setTilesReady] = useState(false);

  // Skeleton menutupi peta sampai tile pertama selesai dimuat (atau 8 detik, jika jaringan lambat/diblokir).
  useEffect(() => {
    const t = setTimeout(() => setTilesReady(true), 8000);
    return () => clearTimeout(t);
  }, []);

  return (
    <section className="relative min-h-0" aria-label="Peta jalan yang dilaporkan">
      <MapContainer center={center} zoom={13} className="absolute inset-0">
        {/* URL tile (MapTiler dengan key, atau OpenStreetMap) ditentukan server lewat /api/config. */}
        <TileLayer
          key={`${config.tiles.provider}-${dark ? 'dark' : 'light'}`}
          url={dark ? config.tiles.dark : config.tiles.light}
          maxZoom={19}
          attribution={config.tiles.attribution}
          eventHandlers={{ load: () => setTilesReady(true) }}
        />
        <Rectangle
          bounds={[[bounds.latMin, bounds.lngMin], [bounds.latMax, bounds.lngMax]]}
          pathOptions={{ color: '#0f766e', weight: 1, dashArray: '6 6', fill: false }}
          interactive={false}
        />
        {laporan.map((l) => (
          <CircleMarker
            key={l.id}
            center={[l.latitude, l.longitude]}
            radius={6 + l.keparahan * 2}
            pathOptions={{
              color: l.milik_saya ? (dark ? '#f8fafc' : '#0f172a') : '#ffffff',
              weight: l.milik_saya ? 3 : 2,
              fillColor: STATUS_COLOR[l.status],
              fillOpacity: 0.9,
            }}
            eventHandlers={{ click: () => { if (!formOpen) onSelect(l.id); } }}
          >
            <Tooltip>{`#${l.id} · ${l.kelurahan} · ${l.status}`}</Tooltip>
          </CircleMarker>
        ))}
        {pin && (
          <CircleMarker
            center={[pin.lat, pin.lng]}
            radius={12}
            pathOptions={{ color: '#0f766e', weight: 3, dashArray: '4 4', fillColor: '#0f766e', fillOpacity: 0.25 }}
            interactive={false}
          />
        )}
        <ClickToPick enabled={formOpen} onPick={onPick} />
        <FlyTo focus={focus} />
      </MapContainer>

      <Skeleton
        aria-hidden
        // animate-pulse (bawaan Skeleton) mengalahkan opacity-0 dan membuat peta berkedip terus; matikan saat siap.
        className={`pointer-events-none absolute inset-0 z-500 rounded-none transition-opacity duration-500 ${tilesReady ? 'animate-none opacity-0' : 'opacity-100'}`}
      />

      <div
        className="absolute bottom-6 left-2.5 z-400 flex max-w-[calc(100%-20px)] flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card/95 px-2.5 py-1.5 text-sm shadow-sm backdrop-blur"
        aria-label="Legenda status"
      >
        {(Object.keys(DOT) as Status[]).map((s) => (
          <span key={s}><i className={`mr-1.5 inline-block size-2.5 rounded-full align-middle ${DOT[s]}`} />{s}</span>
        ))}
        <span className="text-xs text-muted-foreground">Ukuran titik = keparahan</span>
      </div>
    </section>
  );
}
