import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { DEFAULT_CENTER } from '../utils/constants';

function makePickerIcon() {
  return L.divIcon({
    className: 'civic-pin-wrapper',
    html: '<div class="civic-pin" style="background:#0f766e"><div class="civic-pin-inner"></div></div>',
    iconSize: [30, 30],
    iconAnchor: [15, 30],
  });
}

export function LocationPicker({ latitude, longitude, address, onChange }) {
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [geoMessage, setGeoMessage] = useState('');
  // True once the person placed the pin (map, GPS or search). Then a typed address never moves it.
  const pinPlacedRef = useRef(false);
  const lookedUpRef = useRef('');
  const lookupIdRef = useRef(0);

  const lat = Number.isFinite(Number(latitude)) ? Number(latitude) : DEFAULT_CENTER.lat;
  const lng = Number.isFinite(Number(longitude)) ? Number(longitude) : DEFAULT_CENTER.lng;

  const reverseGeocode = async (newLat, newLng) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${newLat}&lon=${newLng}`
      );
      if (!res.ok) return null;
      const data = await res.json();
      return data.display_name || null;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;

    const map = L.map(mapElRef.current, {
      center: [lat, lng],
      zoom: 14,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([lat, lng], {
      draggable: true,
      icon: makePickerIcon(),
    }).addTo(map);

    const handleCoords = async (nextLat, nextLng) => {
      pinPlacedRef.current = true;
      setGeoMessage('');
      onChange({ latitude: Number(nextLat.toFixed(6)), longitude: Number(nextLng.toFixed(6)), pinSet: true });
      const resolved = await reverseGeocode(nextLat, nextLng);
      if (resolved) {
        onChange({
          latitude: Number(nextLat.toFixed(6)),
          longitude: Number(nextLng.toFixed(6)),
          address: resolved,
        });
      }
    };

    map.on('click', (e) => {
      marker.setLatLng(e.latlng);
      handleCoords(e.latlng.lat, e.latlng.lng);
    });

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      handleCoords(pos.lat, pos.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mapRef.current && markerRef.current && Number.isFinite(lat) && Number.isFinite(lng)) {
      markerRef.current.setLatLng([lat, lng]);
    }
  }, [lat, lng]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGeoMessage('Geolocation is not supported in this browser. Click the map to place a pin.');
      return;
    }
    setLocating(true);
    setGeoMessage('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        pinPlacedRef.current = true;
        mapRef.current?.setView([nextLat, nextLng], 16);
        markerRef.current?.setLatLng([nextLat, nextLng]);
        const resolved = await reverseGeocode(nextLat, nextLng);
        onChange({
          latitude: nextLat,
          longitude: nextLng,
          pinSet: true,
          ...(resolved ? { address: resolved } : {}),
        });
        setLocating(false);
        setGeoMessage('Location pin updated from GPS.');
      },
      () => {
        setLocating(false);
        setGeoMessage('Could not access GPS permission. Click or drag the marker on the map instead.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Finds a place by name and moves the pin there.
  const findPlace = async (q, { keepAddress }) => {
    const id = ++lookupIdRef.current;
    setSearching(true);
    setGeoMessage('');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`
      );
      if (!res.ok) throw new Error('Search failed');
      const results = await res.json();
      // Ignore this answer if a newer lookup started or the person placed the pin meanwhile.
      if (id !== lookupIdRef.current || (keepAddress && pinPlacedRef.current)) return;
      if (!results.length) {
        if (keepAddress) onChange({ pinSet: false });
        setGeoMessage('No matching place found. Try a broader street name or drag the pin.');
      } else {
        if (!keepAddress) pinPlacedRef.current = true;
        const hit = results[0];
        const nextLat = Number(Number(hit.lat).toFixed(6));
        const nextLng = Number(Number(hit.lon).toFixed(6));
        mapRef.current?.setView([nextLat, nextLng], 16);
        markerRef.current?.setLatLng([nextLat, nextLng]);
        onChange({
          latitude: nextLat,
          longitude: nextLng,
          pinSet: true,
          ...(keepAddress ? {} : { address: hit.display_name }),
        });
        setGeoMessage(
          keepAddress
            ? 'Pin moved to this address. Please check it is in the right place.'
            : 'Pin moved to searched location.'
        );
      }
    } catch {
      setGeoMessage('Address lookup is unavailable offline. Enter the address manually and drag the pin.');
    } finally {
      if (id === lookupIdRef.current) setSearching(false);
    }
  };

  const handleSearch = () => {
    const q = searchQuery.trim();
    if (q) findPlace(q, { keepAddress: false });
  };

  // Runs when the person leaves the address box, so the pin matches what they typed.
  const handleAddressDone = () => {
    const q = address.trim();
    if (pinPlacedRef.current || q.length < 4 || q === lookedUpRef.current) return;
    lookedUpRef.current = q;
    findPlace(q, { keepAddress: true });
  };

  return (
    <div className="stack">
      <div className="flex flex-wrap gap-2">
        <div className="filter-search" style={{ flex: '1 1 220px' }}>
          <Search size={16} />
          <input
            type="text"
            className="input"
            placeholder="Search street, landmark, or area..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSearch();
              }
            }}
          />
        </div>
        <button type="button" className="btn btn-secondary" onClick={handleSearch} disabled={searching}>
          {searching ? 'Searching...' : 'Find'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={handleUseGps} disabled={locating}>
          <LocateFixed size={16} />
          {locating ? 'Locating...' : 'Use GPS'}
        </button>
      </div>

      <div
        ref={mapElRef}
        style={{
          height: 280,
          width: '100%',
          borderRadius: 10,
          overflow: 'hidden',
          border: '1px solid var(--border-strong)',
        }}
        aria-label="Interactive issue location map picker"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span className="flex items-center gap-1 tabular">
          <MapPin size={13} color="#0f766e" />
          Pin: {lat.toFixed(5)}, {lng.toFixed(5)} (click or drag pin to refine)
        </span>
        {geoMessage && <span style={{ color: 'var(--primary)', fontWeight: 500 }}>{geoMessage}</span>}
      </div>

      <div className="form-group">
        <label htmlFor="issue-address" className="form-label">
          Street Address / Area *
        </label>
        <input
          id="issue-address"
          type="text"
          className="input"
          placeholder="e.g., MG Road, near Trinity Metro Exit 2, Bengaluru"
          value={address}
          onChange={(e) =>
            onChange({ address: e.target.value, ...(pinPlacedRef.current ? {} : { pinSet: false }) })
          }
          onBlur={handleAddressDone}
          required
        />
      </div>
    </div>
  );
}
