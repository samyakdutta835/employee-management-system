export const landmarkCategories = {
  transport: { label: 'Stations and bus stops', color: '#2563eb' },
  healthcare: { label: 'Hospitals and clinics', color: '#dc2626' },
  education: { label: 'Schools and colleges', color: '#7c3aed' },
  banking: { label: 'Banks and ATMs', color: '#b45309' },
  shopping: { label: 'Markets and shops', color: '#047857' },
  worship: { label: 'Places of worship', color: '#a21caf' },
  notable: { label: 'Historic and tourist sites', color: '#475569' },
};

const cache = new Map();
const endpoint = import.meta.env.VITE_OVERPASS_URL?.trim() || 'https://overpass-api.de/api/interpreter';

function categoryFor(tags) {
  const amenity = tags.amenity;
  if (['bus_station', 'bus_stop'].includes(amenity) || tags.highway === 'bus_stop' || tags.railway || tags.public_transport) return 'transport';
  if (['hospital', 'clinic', 'doctors', 'pharmacy'].includes(amenity)) return 'healthcare';
  if (['school', 'college', 'university', 'kindergarten'].includes(amenity)) return 'education';
  if (['bank', 'atm'].includes(amenity)) return 'banking';
  if (tags.shop || amenity === 'marketplace') return 'shopping';
  if (amenity === 'place_of_worship') return 'worship';
  if (tags.historic || tags.tourism) return 'notable';
  return null;
}

export async function nearbyLandmarks({ latitude, longitude }, signal) {
  const key = `${latitude.toFixed(3)},${longitude.toFixed(3)}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.time < 300000) return cached.places;
  const around = `(around:1500,${latitude.toFixed(6)},${longitude.toFixed(6)})`;
  const query = `[out:json][timeout:20];(
    nwr${around}["name"]["amenity"~"^(hospital|clinic|doctors|pharmacy|school|college|university|kindergarten|bank|atm|marketplace|place_of_worship|bus_station)$"];
    nwr${around}["name"]["railway"~"^(station|halt|tram_stop)$"];
    nwr${around}["name"]["highway"="bus_stop"];
    nwr${around}["name"]["public_transport"="station"];
    nwr${around}["name"]["shop"~"^(supermarket|mall|department_store|convenience)$"];
    nwr${around}["name"]["historic"];
    nwr${around}["name"]["tourism"~"^(attraction|museum|hotel|viewpoint)$"];
  );out center 300;`;
  const response = await fetch(endpoint, { method: 'POST', body: new URLSearchParams({ data: query }), signal });
  if (!response.ok) throw new Error('Landmark service is busy. Please try again later.');
  const data = await response.json();
  if (data.remark) throw new Error('Landmark service could not finish the search. Try again later.');
  const places = (data.elements ?? []).flatMap((element) => {
    const lat = element.lat ?? element.center?.lat, lon = element.lon ?? element.center?.lon;
    const category = categoryFor(element.tags ?? {});
    return element.tags?.name && category && Number.isFinite(lat) && Number.isFinite(lon)
      ? [{ id: `${element.type}/${element.id}`, name: element.tags.name, latitude: lat, longitude: lon, category }] : [];
  }).sort((a, b) => a.name.localeCompare(b.name));
  if (cache.size >= 30) cache.delete(cache.keys().next().value);
  cache.set(key, { time: Date.now(), places });
  return places;
}
