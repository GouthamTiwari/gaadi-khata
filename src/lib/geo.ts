// Places and distances for driver location. Pure and offline: "near Adilabad,
// 12 km" comes from this small list of Indian towns on the truck routes, so a
// driver's position is never sent to a geocoding service.

export interface LatLng {
  lat: number;
  lng: number;
}

export interface City extends LatLng {
  name: string;
  /** Other spellings people say or type. */
  also?: readonly string[];
}

/** City centres, rounded to about 1 km. Enough for "near X", not for navigation. */
export const CITIES: readonly City[] = [
  // Telangana and Andhra Pradesh
  { name: "Hyderabad", lat: 17.385, lng: 78.487, also: ["hyd", "secunderabad"] },
  { name: "Nizamabad", lat: 18.672, lng: 78.094 },
  { name: "Adilabad", lat: 19.664, lng: 78.532 },
  { name: "Nirmal", lat: 19.096, lng: 78.344 },
  { name: "Kamareddy", lat: 18.321, lng: 78.341 },
  { name: "Karimnagar", lat: 18.438, lng: 79.129 },
  { name: "Warangal", lat: 17.969, lng: 79.594, also: ["hanamkonda"] },
  { name: "Khammam", lat: 17.247, lng: 80.151 },
  { name: "Nalgonda", lat: 17.055, lng: 79.267 },
  { name: "Suryapet", lat: 17.14, lng: 79.62 },
  { name: "Mahbubnagar", lat: 16.743, lng: 77.986 },
  { name: "Vijayawada", lat: 16.506, lng: 80.648, also: ["bezawada"] },
  { name: "Guntur", lat: 16.307, lng: 80.437 },
  { name: "Eluru", lat: 16.711, lng: 81.095 },
  { name: "Rajahmundry", lat: 17.0, lng: 81.804 },
  { name: "Kakinada", lat: 16.989, lng: 82.248 },
  { name: "Visakhapatnam", lat: 17.687, lng: 83.219, also: ["vizag", "visakha"] },
  { name: "Srikakulam", lat: 18.295, lng: 83.894 },
  { name: "Ongole", lat: 15.506, lng: 80.05 },
  { name: "Nellore", lat: 14.443, lng: 79.987 },
  { name: "Tirupati", lat: 13.629, lng: 79.419 },
  { name: "Kurnool", lat: 15.828, lng: 78.037 },
  { name: "Anantapur", lat: 14.682, lng: 77.6 },
  { name: "Kadapa", lat: 14.467, lng: 78.824 },
  // Maharashtra and Goa
  { name: "Nagpur", lat: 21.146, lng: 79.088 },
  { name: "Wardha", lat: 20.745, lng: 78.602 },
  { name: "Hinganghat", lat: 20.549, lng: 78.839 },
  { name: "Yavatmal", lat: 20.389, lng: 78.121 },
  { name: "Pandharkawada", lat: 20.02, lng: 78.53 },
  { name: "Chandrapur", lat: 19.962, lng: 79.296 },
  { name: "Amravati", lat: 20.932, lng: 77.752 },
  { name: "Akola", lat: 20.709, lng: 77.002 },
  { name: "Nanded", lat: 19.138, lng: 77.321 },
  { name: "Latur", lat: 18.409, lng: 76.56 },
  { name: "Solapur", lat: 17.66, lng: 75.906 },
  { name: "Pune", lat: 18.52, lng: 73.857 },
  { name: "Mumbai", lat: 19.076, lng: 72.878, also: ["bombay", "bhiwandi", "navi mumbai"] },
  { name: "Nashik", lat: 19.998, lng: 73.79, also: ["nasik"] },
  { name: "Aurangabad", lat: 19.877, lng: 75.343, also: ["sambhajinagar"] },
  { name: "Dhule", lat: 20.902, lng: 74.775 },
  { name: "Jalgaon", lat: 21.008, lng: 75.563 },
  { name: "Ahmednagar", lat: 19.095, lng: 74.748, also: ["ahilyanagar"] },
  { name: "Satara", lat: 17.68, lng: 74.018 },
  { name: "Sangli", lat: 16.852, lng: 74.581 },
  { name: "Kolhapur", lat: 16.705, lng: 74.243 },
  { name: "Panaji", lat: 15.491, lng: 73.828, also: ["goa"] },
  // Karnataka, Tamil Nadu, Kerala, Puducherry
  { name: "Bengaluru", lat: 12.972, lng: 77.594, also: ["bangalore", "blr"] },
  { name: "Tumakuru", lat: 13.34, lng: 77.101, also: ["tumkur"] },
  { name: "Chitradurga", lat: 14.226, lng: 76.4 },
  { name: "Davanagere", lat: 14.464, lng: 75.921 },
  { name: "Hubballi", lat: 15.365, lng: 75.124, also: ["hubli", "dharwad"] },
  { name: "Belagavi", lat: 15.85, lng: 74.498, also: ["belgaum"] },
  { name: "Mangaluru", lat: 12.914, lng: 74.856, also: ["mangalore"] },
  { name: "Mysuru", lat: 12.296, lng: 76.639, also: ["mysore"] },
  { name: "Ballari", lat: 15.139, lng: 76.921, also: ["bellary"] },
  { name: "Raichur", lat: 16.212, lng: 77.344 },
  { name: "Kalaburagi", lat: 17.33, lng: 76.834, also: ["gulbarga"] },
  { name: "Vijayapura", lat: 16.83, lng: 75.71, also: ["bijapur"] },
  { name: "Chennai", lat: 13.083, lng: 80.271, also: ["madras"] },
  { name: "Vellore", lat: 12.917, lng: 79.133 },
  { name: "Krishnagiri", lat: 12.519, lng: 78.214 },
  { name: "Hosur", lat: 12.741, lng: 77.825 },
  { name: "Salem", lat: 11.664, lng: 78.146 },
  { name: "Erode", lat: 11.341, lng: 77.717 },
  { name: "Coimbatore", lat: 11.017, lng: 76.956 },
  { name: "Namakkal", lat: 11.219, lng: 78.168 },
  { name: "Tiruchirappalli", lat: 10.791, lng: 78.705, also: ["trichy", "tiruchi"] },
  { name: "Madurai", lat: 9.925, lng: 78.12 },
  { name: "Tirunelveli", lat: 8.714, lng: 77.757 },
  { name: "Thoothukudi", lat: 8.764, lng: 78.135, also: ["tuticorin"] },
  { name: "Puducherry", lat: 11.942, lng: 79.808, also: ["pondicherry"] },
  { name: "Kochi", lat: 9.931, lng: 76.267, also: ["cochin", "ernakulam"] },
  { name: "Palakkad", lat: 10.787, lng: 76.655 },
  { name: "Kozhikode", lat: 11.259, lng: 75.78, also: ["calicut"] },
  { name: "Thiruvananthapuram", lat: 8.524, lng: 76.936, also: ["trivandrum"] },
  // Gujarat and Rajasthan
  { name: "Ahmedabad", lat: 23.023, lng: 72.571 },
  { name: "Vadodara", lat: 22.307, lng: 73.181, also: ["baroda"] },
  { name: "Surat", lat: 21.17, lng: 72.831 },
  { name: "Vapi", lat: 20.372, lng: 72.905 },
  { name: "Rajkot", lat: 22.304, lng: 70.802 },
  { name: "Jamnagar", lat: 22.471, lng: 70.058 },
  { name: "Gandhidham", lat: 23.075, lng: 70.134, also: ["kandla", "mundra"] },
  { name: "Jaipur", lat: 26.912, lng: 75.787 },
  { name: "Ajmer", lat: 26.45, lng: 74.64 },
  { name: "Udaipur", lat: 24.585, lng: 73.713 },
  { name: "Jodhpur", lat: 26.239, lng: 73.024 },
  { name: "Kota", lat: 25.214, lng: 75.865 },
  { name: "Bikaner", lat: 28.023, lng: 73.312 },
  // North
  { name: "Delhi", lat: 28.614, lng: 77.209, also: ["new delhi", "dilli", "noida", "gurgaon", "gurugram"] },
  { name: "Ambala", lat: 30.378, lng: 76.777 },
  { name: "Ludhiana", lat: 30.901, lng: 75.857 },
  { name: "Amritsar", lat: 31.634, lng: 74.872 },
  { name: "Chandigarh", lat: 30.733, lng: 76.779 },
  { name: "Jammu", lat: 32.727, lng: 74.857 },
  { name: "Dehradun", lat: 30.317, lng: 78.032 },
  { name: "Meerut", lat: 28.985, lng: 77.706 },
  { name: "Agra", lat: 27.177, lng: 78.008 },
  { name: "Gwalior", lat: 26.218, lng: 78.183 },
  { name: "Jhansi", lat: 25.448, lng: 78.569 },
  { name: "Kanpur", lat: 26.45, lng: 80.332 },
  { name: "Lucknow", lat: 26.847, lng: 80.946 },
  { name: "Prayagraj", lat: 25.436, lng: 81.846, also: ["allahabad"] },
  { name: "Varanasi", lat: 25.318, lng: 82.974, also: ["banaras", "benares"] },
  { name: "Gorakhpur", lat: 26.76, lng: 83.373 },
  // Centre
  { name: "Bhopal", lat: 23.26, lng: 77.413 },
  { name: "Indore", lat: 22.72, lng: 75.858 },
  { name: "Jabalpur", lat: 23.181, lng: 79.987 },
  { name: "Sagar", lat: 23.839, lng: 78.738 },
  { name: "Seoni", lat: 22.087, lng: 79.543 },
  { name: "Betul", lat: 21.905, lng: 77.902 },
  { name: "Raipur", lat: 21.251, lng: 81.63 },
  { name: "Bilaspur", lat: 22.08, lng: 82.139 },
  { name: "Jagdalpur", lat: 19.074, lng: 82.008 },
  // East
  { name: "Patna", lat: 25.594, lng: 85.138 },
  { name: "Gaya", lat: 24.791, lng: 85.0 },
  { name: "Ranchi", lat: 23.344, lng: 85.31 },
  { name: "Jamshedpur", lat: 22.805, lng: 86.203, also: ["tatanagar"] },
  { name: "Dhanbad", lat: 23.796, lng: 86.43 },
  { name: "Kolkata", lat: 22.573, lng: 88.364, also: ["calcutta", "howrah"] },
  { name: "Durgapur", lat: 23.52, lng: 87.312 },
  { name: "Asansol", lat: 23.684, lng: 86.983 },
  { name: "Siliguri", lat: 26.727, lng: 88.395 },
  { name: "Guwahati", lat: 26.144, lng: 91.736 },
  { name: "Bhubaneswar", lat: 20.296, lng: 85.825 },
  { name: "Cuttack", lat: 20.463, lng: 85.883 },
  { name: "Berhampur", lat: 19.315, lng: 84.794, also: ["brahmapur"] },
  { name: "Sambalpur", lat: 21.467, lng: 83.976 },
  { name: "Rourkela", lat: 22.26, lng: 84.854 },
];

const EARTH_KM = 6371;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Straight-line distance in km (haversine). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function isLatLng(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" && typeof lng === "number" &&
    Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  );
}

/** Farther than this from every listed town we name none (e.g. a test abroad). */
const NEAR_MAX_KM = 120;

/** The closest listed town and how far it is (whole km), or null. */
export function nearestCity(p: LatLng): { city: string; km: number } | null {
  let best: { city: string; km: number } | null = null;
  for (const c of CITIES) {
    const km = distanceKm(p, c);
    if (!best || km < best.km) best = { city: c.name, km };
  }
  return best && best.km <= NEAR_MAX_KM ? { city: best.city, km: Math.round(best.km) } : null;
}

const BY_NAME = new Map<string, City>(
  CITIES.flatMap((c) => [c.name, ...(c.also ?? [])].map((n) => [n.toLowerCase(), c] as const)),
);

/** A town by the name someone typed or said ("Vizag", "bangalore "); null if not listed. */
export function cityByName(name: string | null | undefined): City | null {
  return name ? (BY_NAME.get(name.trim().toLowerCase()) ?? null) : null;
}

/**
 * How far along the trip a position is, 0…1: distance from the start against
 * distance from start plus distance to the end. Null when a town is unknown.
 */
export function tripProgress(from: string, to: string, p: LatLng): number | null {
  const a = cityByName(from);
  const b = cityByName(to);
  if (!a || !b || a === b) return null;
  const done = distanceKm(a, p);
  const left = distanceKm(p, b);
  return done + left === 0 ? null : Math.round((done / (done + left)) * 100) / 100;
}

/** A link that opens the position in the phone's maps app. */
export function mapsUrl(p: LatLng): string {
  return `https://www.google.com/maps?q=${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
}
