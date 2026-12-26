// Where goods go on the map. Pure functions.

import { middleOf } from './countries';
import { PORTS, mainPort, type Port } from './ports';

export interface Place {
  /** the same for every order that goes there */
  id: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
  /** only the country is known: the point is its middle */
  roughly: boolean;
}

const plain = (text: string) => ` ${text.toLowerCase().replace(/[^a-z]+/g, ' ').trim()} `;

const names = PORTS.map((port) => ({ port, words: [port.name, ...port.aliases].map(plain) }));

/** The port a place on the shipping papers means; "Cat Lai/Sp-Itc" is Ho Chi Minh City. */
function portIn(place: string, country: string): Port | undefined {
  const text = plain(place);
  const matches = names.filter(({ words }) => words.some((word) => text.includes(word)));
  return (matches.find(({ port }) => port.country === country) ?? matches[0])?.port;
}

/** A ship-to's place: its port when it is one, else the middle of the country. */
export function locate(country: string | null, place: string | null, countryName: (code: string) => string): Place | null {
  if (!country) return null;
  const port = place ? portIn(place, country) : undefined;
  if (port) return { id: `${country}/${port.name}`, name: port.name, country, lat: port.lat, lon: port.lon, roughly: false };
  const middle = middleOf(country) ?? mainPort(country);
  return middle ? { id: country, name: countryName(country), country, lat: middle.lat, lon: middle.lon, roughly: true } : null;
}

const RADIUS_KM = 6371;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Shortest distance over the globe. */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Days at sea for a tanker at 13 knots; ships sail about a third more than the shortest line. */
export const voyageDays = (from: { lat: number; lon: number }, to: { lat: number; lon: number }) =>
  Math.max(1, Math.round((distanceKm(from, to) * 1.33) / (13 * 1.852 * 24)));
