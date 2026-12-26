/** Seaports and river ports a rubber shipment can call at, worldwide. The first one listed for a country is its main port. */

export interface Port {
  name: string;
  /** ISO 3166-1 alpha-2 */
  country: string;
  lat: number;
  lon: number;
  /** other names on shipping papers, in lower case without punctuation */
  aliases: string[];
}

/** name, latitude, longitude, other names */
type Row = [string, number, number, ...string[]];

const BY_COUNTRY: Record<string, Row[]> = {
  AE: [['Jebel Ali', 25.01, 55.06, 'dubai'], ['Khalifa Port', 24.8, 54.65, 'abu dhabi']],
  AR: [['Buenos Aires', -34.6, -58.37], ['Zarate', -34.1, -59.03]],
  AU: [['Melbourne', -37.83, 144.92], ['Sydney', -33.97, 151.22, 'port botany'], ['Brisbane', -27.38, 153.17], ['Fremantle', -32.05, 115.74]],
  BD: [['Chittagong', 22.31, 91.8, 'chattogram'], ['Mongla', 22.49, 89.6]],
  BE: [['Antwerp', 51.27, 4.33, 'antwerpen'], ['Zeebrugge', 51.33, 3.2]],
  BG: [['Varna', 43.2, 27.92], ['Burgas', 42.49, 27.48]],
  BH: [['Khalifa Bin Salman', 26.2, 50.71, 'bahrain']],
  BR: [['Santos', -23.96, -46.31], ['Paranagua', -25.5, -48.52], ['Rio de Janeiro', -22.88, -43.2], ['Itajai', -26.9, -48.66, 'navegantes'], ['Rio Grande', -32.07, -52.09], ['Salvador', -12.96, -38.51], ['Suape', -8.39, -34.96]],
  CA: [['Vancouver', 49.29, -123.09], ['Montreal', 45.55, -73.52], ['Halifax', 44.64, -63.57], ['Prince Rupert', 54.29, -130.35]],
  CI: [['Abidjan', 5.29, -4.01]],
  CL: [['San Antonio', -33.59, -71.61], ['Valparaiso', -33.04, -71.62]],
  CN: [
    ['Shanghai', 31.23, 121.49, 'yangshan'], ['Ningbo', 29.93, 121.85, 'zhoushan', 'beilun'], ['Qingdao', 36.07, 120.32, 'tsingtao'], ['Tianjin', 38.98, 117.74, 'xingang'],
    ['Dalian', 38.92, 121.64], ['Xiamen', 24.48, 118.07], ['Shenzhen', 22.54, 114.27, 'yantian', 'shekou', 'chiwan'], ['Guangzhou', 23.09, 113.43, 'huangpu', 'nansha'],
    ['Dongguan', 22.85, 113.62, 'humen', 'shatian', 'taiping'], ['Zhongshan', 22.52, 113.42], ['Zhuhai', 22.24, 113.58], ['Fuzhou', 26.0, 119.45, 'mawei'], ['Nantong', 32.0, 120.82],
    ['Zhangjiagang', 31.97, 120.4], ['Jiangyin', 31.92, 120.27], ['Taicang', 31.65, 121.2], ['Lianyungang', 34.74, 119.45], ['Yantai', 37.55, 121.39], ['Rizhao', 35.38, 119.55], ['Nanjing', 32.13, 118.76],
    ['Wuhan', 30.62, 114.32], ['Chongqing', 29.57, 106.58], ['Shantou', 23.35, 116.7], ['Haikou', 20.03, 110.28],
  ],
  CO: [['Cartagena', 10.4, -75.53], ['Buenaventura', 3.89, -77.07]],
  CR: [['Puerto Moin', 10.0, -83.08, 'limon']],
  DE: [['Hamburg', 53.53, 9.95], ['Bremerhaven', 53.58, 8.54, 'bremen'], ['Wilhelmshaven', 53.59, 8.15]],
  DK: [['Aarhus', 56.15, 10.22], ['Copenhagen', 55.7, 12.6]],
  DZ: [['Algiers', 36.77, 3.07, 'alger']],
  EC: [['Guayaquil', -2.28, -79.91]],
  EE: [['Tallinn', 59.45, 24.77, 'muuga']],
  EG: [['Alexandria', 31.18, 29.87], ['Damietta', 31.47, 31.76], ['Port Said', 31.25, 32.31], ['Ain Sokhna', 29.65, 32.35]],
  ES: [['Barcelona', 41.35, 2.16], ['Valencia', 39.44, -0.32], ['Algeciras', 36.13, -5.44], ['Bilbao', 43.35, -3.05]],
  FI: [['Helsinki', 60.21, 25.19, 'vuosaari'], ['Kotka', 60.44, 26.94]],
  FR: [['Le Havre', 49.48, 0.15], ['Fos sur Mer', 43.41, 4.87, 'marseille', 'fos'], ['Dunkirk', 51.02, 2.2, 'dunkerque']],
  GB: [['Felixstowe', 51.95, 1.31], ['Southampton', 50.9, -1.43], ['London Gateway', 51.5, 0.46, 'tilbury'], ['Liverpool', 53.46, -3.02]],
  GH: [['Tema', 5.64, 0.01]],
  GR: [['Piraeus', 37.94, 23.62], ['Thessaloniki', 40.64, 22.92]],
  GT: [['Puerto Quetzal', 13.92, -90.79]],
  HK: [['Hong Kong', 22.33, 114.13, 'kwai chung']],
  HR: [['Rijeka', 45.33, 14.43]],
  ID: [['Jakarta', -6.1, 106.88, 'tanjung priok', 'tg priok'], ['Surabaya', -7.2, 112.73, 'tanjung perak'], ['Semarang', -6.95, 110.42], ['Belawan', 3.79, 98.69, 'medan'], ['Palembang', -2.98, 104.77]],
  IE: [['Dublin', 53.35, -6.2], ['Cork', 51.84, -8.33]],
  IL: [['Haifa', 32.82, 35.0], ['Ashdod', 31.83, 34.64]],
  IN: [
    ['Nhava Sheva', 18.95, 72.95, 'jnpt', 'mumbai', 'jawaharlal nehru'], ['Chennai', 13.1, 80.3, 'madras'], ['Mundra', 22.74, 69.71], ['Pipavav', 20.92, 71.51], ['Hazira', 21.09, 72.62],
    ['Cochin', 9.97, 76.26, 'kochi'], ['Tuticorin', 8.75, 78.2, 'thoothukudi'], ['Kolkata', 22.55, 88.32, 'calcutta', 'haldia'], ['Visakhapatnam', 17.69, 83.29, 'vizag'], ['Ennore', 13.26, 80.34, 'kattupalli'], ['Kandla', 23.01, 70.22],
  ],
  IR: [['Bandar Abbas', 27.12, 56.07]],
  IT: [['Genoa', 44.41, 8.89, 'genova'], ['La Spezia', 44.1, 9.85], ['Gioia Tauro', 38.45, 15.9], ['Trieste', 45.64, 13.76], ['Ravenna', 44.45, 12.26], ['Naples', 40.84, 14.27, 'napoli'], ['Livorno', 43.55, 10.31]],
  JP: [
    ['Tokyo', 35.61, 139.79], ['Yokohama', 35.44, 139.66], ['Nagoya', 35.05, 136.85], ['Yokkaichi', 34.95, 136.65], ['Kobe', 34.67, 135.22], ['Osaka', 34.64, 135.43], ['Chiba', 35.57, 140.08],
    ['Ube', 33.93, 131.24], ['Tokuyama', 34.04, 131.8], ['Moji', 33.95, 130.97, 'kitakyushu'], ['Hakata', 33.61, 130.4, 'fukuoka'], ['Shimizu', 35.02, 138.51],
  ],
  KE: [['Mombasa', -4.05, 39.65]],
  KH: [['Sihanoukville', 10.64, 103.51], ['Phnom Penh', 11.58, 104.92]],
  KR: [['Busan', 35.1, 129.04, 'pusan'], ['Ulsan', 35.5, 129.38], ['Yeosu', 34.74, 127.75, 'gwangyang', 'kwangyang'], ['Incheon', 37.46, 126.6], ['Pyeongtaek', 36.97, 126.83], ['Daesan', 37.01, 126.42]],
  KW: [['Shuwaikh', 29.35, 47.93, 'kuwait']],
  LB: [['Beirut', 33.9, 35.52]],
  LK: [['Colombo', 6.95, 79.85]],
  LT: [['Klaipeda', 55.7, 21.13]],
  LV: [['Riga', 57.02, 24.08]],
  LY: [['Misrata', 32.37, 15.21]],
  MA: [['Casablanca', 33.61, -7.61], ['Tanger Med', 35.89, -5.5, 'tangier']],
  MM: [['Yangon', 16.77, 96.17, 'rangoon', 'thilawa']],
  MT: [['Marsaxlokk', 35.82, 14.54, 'malta']],
  MU: [['Port Louis', -20.15, 57.49]],
  MX: [['Manzanillo', 19.06, -104.3], ['Veracruz', 19.21, -96.13], ['Altamira', 22.49, -97.87], ['Lazaro Cardenas', 17.94, -102.18], ['Ensenada', 31.85, -116.63]],
  MY: [['Port Klang', 3.0, 101.36, 'port kelang'], ['Tanjung Pelepas', 1.36, 103.55], ['Penang', 5.42, 100.36, 'butterworth'], ['Pasir Gudang', 1.44, 103.91, 'johor'], ['Kuantan', 3.98, 103.43], ['Bintulu', 3.26, 113.07]],
  MZ: [['Maputo', -25.97, 32.57]],
  NG: [['Lagos', 6.44, 3.39, 'apapa', 'tin can'], ['Onne', 4.72, 7.15]],
  NL: [['Rotterdam', 51.95, 4.14], ['Amsterdam', 52.41, 4.8]],
  NO: [['Oslo', 59.9, 10.74]],
  NZ: [['Auckland', -36.84, 174.78], ['Tauranga', -37.65, 176.18]],
  OM: [['Sohar', 24.5, 56.63], ['Salalah', 16.95, 54.0]],
  PA: [['Colon', 9.35, -79.9], ['Balboa', 8.96, -79.57]],
  PE: [['Callao', -12.05, -77.15]],
  PH: [['Manila', 14.6, 120.95], ['Batangas', 13.76, 121.04], ['Subic Bay', 14.81, 120.28], ['Cebu', 10.31, 123.91]],
  PK: [['Karachi', 24.83, 66.98], ['Port Qasim', 24.77, 67.33]],
  PL: [['Gdynia', 54.53, 18.53], ['Gdansk', 54.38, 18.7]],
  PT: [['Lisbon', 38.7, -9.12, 'lisboa'], ['Sines', 37.95, -8.87], ['Leixoes', 41.18, -8.7]],
  QA: [['Hamad', 24.98, 51.62, 'doha']],
  RO: [['Constanta', 44.12, 28.65]],
  RU: [['St Petersburg', 59.89, 30.21, 'saint petersburg'], ['Vladivostok', 43.11, 131.89], ['Vostochny', 42.75, 133.08, 'nakhodka'], ['Novorossiysk', 44.72, 37.79]],
  SA: [['Jeddah', 21.47, 39.17], ['Dammam', 26.5, 50.2], ['Jubail', 27.03, 49.67]],
  SE: [['Gothenburg', 57.69, 11.86, 'goteborg'], ['Helsingborg', 56.03, 12.69]],
  SG: [['Singapore', 1.26, 103.83, 'jurong']],
  SI: [['Koper', 45.55, 13.74]],
  SN: [['Dakar', 14.68, -17.43]],
  TH: [['Laem Chabang', 13.08, 100.88], ['Bangkok', 13.7, 100.57], ['Map Ta Phut', 12.68, 101.15, 'rayong'], ['Songkhla', 7.22, 100.58]],
  TN: [['Rades', 36.8, 10.28, 'tunis']],
  TR: [['Ambarli', 40.97, 28.68, 'istanbul'], ['Gemlik', 40.43, 29.13], ['Izmir', 38.44, 27.15, 'aliaga'], ['Mersin', 36.79, 34.64], ['Izmit', 40.76, 29.85, 'gebze', 'kocaeli', 'derince']],
  TW: [['Kaohsiung', 22.6, 120.29], ['Keelung', 25.14, 121.75], ['Taichung', 24.27, 120.51], ['Taipei', 25.15, 121.38]],
  TZ: [['Dar es Salaam', -6.83, 39.29]],
  UA: [['Odessa', 46.5, 30.74, 'odesa']],
  US: [
    ['Los Angeles', 33.74, -118.26, 'long beach'], ['New York', 40.67, -74.04, 'newark'], ['Savannah', 32.12, -81.14], ['Charleston', 32.8, -79.92], ['Norfolk', 36.92, -76.33], ['Houston', 29.73, -95.02],
    ['New Orleans', 29.93, -90.06], ['Mobile', 30.71, -88.04], ['Oakland', 37.8, -122.32], ['Seattle', 47.58, -122.35, 'tacoma'], ['Baltimore', 39.25, -76.56], ['Miami', 25.77, -80.17], ['Jacksonville', 30.4, -81.55],
  ],
  UY: [['Montevideo', -34.9, -56.21]],
  VE: [['Puerto Cabello', 10.48, -68.0]],
  VN: [['Ho Chi Minh City', 10.76, 106.79, 'cat lai', 'hochiminh', 'ho chi minh', 'saigon', 'hcm'], ['Haiphong', 20.86, 106.69, 'hai phong', 'lach huyen'], ['Cai Mep', 10.54, 107.03, 'vung tau'], ['Da Nang', 16.12, 108.21, 'danang'], ['Quy Nhon', 13.77, 109.24]],
  ZA: [['Durban', -29.88, 31.03], ['Cape Town', -33.91, 18.44], ['Port Elizabeth', -33.96, 25.63, 'gqeberha', 'coega', 'ngqura']],
};

export const PORTS: Port[] = Object.entries(BY_COUNTRY).flatMap(([country, rows]) =>
  rows.map(([name, lat, lon, ...aliases]) => ({ name, country, lat, lon, aliases })));

export const portNamed = (name: string) => PORTS.find((port) => port.name === name);
export const mainPort = (country: string) => PORTS.find((port) => port.country === country);
